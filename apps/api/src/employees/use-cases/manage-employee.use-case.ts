import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { badRequest, conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale, codeTaken, staleUnlessWritten } from '../../common/master-data';
import { staleOnWriteConflict } from '../../common/write-conflict';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { EmployeeRepository } from '../employee.repository';
import type { EmployeeData, EmployeeRecord } from '../employee.repository';
import { wouldCreateCycle } from '../reporting-chain';

const LABEL = 'employee';

const EMPLOYEE_FIELDS: readonly (keyof EmployeeData)[] = [
  'fullName',
  'email',
  'contactNumber',
  'designation',
  'departmentId',
  'locationId',
  'reportingManagerId',
  'userId',
];

@Injectable()
export class ManageEmployeeUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly employees: EmployeeRepository,
    private readonly audit: AuditService,
  ) {}

  async create(
    auth: AuthContext,
    employeeCode: string,
    input: EmployeeData,
    origin: RequestOrigin,
  ): Promise<EmployeeRecord> {
    const data = normalize(input);
    return this.prisma.$transaction(
      async (transaction) => {
        if (await this.employees.isCodeTaken(transaction, employeeCode)) {
          codeTaken(LABEL);
        }
        await this.assertValidReferences(transaction, data, undefined);
        const created = await this.employees.create(transaction, employeeCode, data);
        await this.record(transaction, auth, 'employee.create', created.id, origin);
        return created;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async update(
    auth: AuthContext,
    id: string,
    input: EmployeeData,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<EmployeeRecord> {
    const data = normalize(input);
    // A serializable transaction that loses a race reports it as an out-of-date edit.
    return staleOnWriteConflict(
      () =>
        this.prisma.$transaction(
          async (transaction) => {
            const current = await this.load(transaction, id);
            assertNotStale(current, expectedUpdatedAt, LABEL);
            await this.assertValidReferences(transaction, data, current);
            const updated = staleUnlessWritten(
              await this.employees.update(transaction, id, data, current.updatedAt),
              LABEL,
            );
            await this.audit.record(transaction, {
              actorId: auth.userId,
              action: 'employee.update',
              entityType: 'employee',
              entityId: id,
              outcome: 'SUCCESS',
              metadata: { changedFields: changedFields(current, data) },
              origin,
            });
            return updated;
          },
          // Serializable: two edits cannot together create a reporting loop.
          { isolationLevel: 'Serializable' },
        ),
      LABEL,
    );
  }

  async setActive(
    auth: AuthContext,
    id: string,
    isActive: boolean,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<EmployeeRecord> {
    // A serializable transaction that loses a race reports it as an out-of-date edit.
    return staleOnWriteConflict(
      () =>
        this.prisma.$transaction(
          async (transaction) => {
            const current = await this.load(transaction, id);
            assertNotStale(current, expectedUpdatedAt, LABEL);
            if ((current.employmentStatus === 'ACTIVE') === isActive) {
              return current;
            }
            if (!isActive && current._count.managedDepartments > 0) {
              throw conflict(
                'EMPLOYEE_MANAGES_DEPARTMENT',
                'Choose another manager for the departments this employee heads first',
              );
            }
            // FUN-21, BR-07: assets are returned or transferred before the holder leaves (T84).
            if (!isActive && (await this.employees.holdsAssets(transaction, id))) {
              throw conflict(
                'EMPLOYEE_HOLDS_ASSETS',
                'This employee holds or is about to receive assets. Return or cancel them first',
              );
            }
            // LIC-2: a seat is released before its holder leaves, so it can be used again.
            if (!isActive && (await this.employees.holdsLicenses(transaction, id))) {
              throw conflict(
                'EMPLOYEE_HOLDS_LICENSES',
                'This employee holds software licence seats. Release them first',
              );
            }
            const updated = staleUnlessWritten(
              await this.employees.setActive(transaction, id, isActive, current.updatedAt),
              LABEL,
            );
            const action = isActive ? 'employee.activate' : 'employee.deactivate';
            await this.record(transaction, auth, action, id, origin);
            return updated;
          },
          { isolationLevel: 'Serializable' },
        ),
      LABEL,
    );
  }

  private async load(database: DatabaseClient, id: string): Promise<EmployeeRecord> {
    const employee = await this.employees.findById(id, database);
    if (employee === null) {
      throw notFound('Employee not found');
    }
    return employee;
  }

  /**
   * Checks every reference the record points at. A reference that is not changing is not
   * re-checked, so an employee whose department was deactivated can still be edited otherwise.
   */
  private async assertValidReferences(
    database: DatabaseClient,
    data: EmployeeData,
    current: EmployeeRecord | undefined,
  ): Promise<void> {
    const id = current?.id;
    if (await this.employees.isEmailTaken(database, data.email, id)) {
      throw conflict('EMAIL_TAKEN', 'An employee with this email already exists');
    }
    if (
      data.departmentId !== null &&
      data.departmentId !== current?.department?.id &&
      !(await this.employees.isDepartmentActive(database, data.departmentId))
    ) {
      throw badRequest('INVALID_DEPARTMENT', 'Choose an active department');
    }
    if (
      data.locationId !== null &&
      data.locationId !== current?.location?.id &&
      !(await this.employees.isLocationActive(database, data.locationId))
    ) {
      throw badRequest('INVALID_LOCATION', 'Choose an active location');
    }
    if (
      data.reportingManagerId !== null &&
      data.reportingManagerId !== current?.reportingManager?.id
    ) {
      await this.assertValidManager(database, id, data.reportingManagerId);
    }
    if (data.userId !== null && data.userId !== current?.user?.id) {
      if (!(await this.employees.userExists(database, data.userId))) {
        throw badRequest('INVALID_USER', 'The user account does not exist');
      }
      if (await this.employees.isUserLinked(database, data.userId, id)) {
        throw conflict('USER_ALREADY_LINKED', 'This user account belongs to another employee');
      }
    }
  }

  private async assertValidManager(
    database: DatabaseClient,
    employeeId: string | undefined,
    managerId: string,
  ): Promise<void> {
    if (!(await this.employees.isEmployeeActive(database, managerId))) {
      throw badRequest('INVALID_MANAGER', 'The reporting manager must be an active employee');
    }
    const isLoop =
      employeeId !== undefined &&
      (await wouldCreateCycle(employeeId, managerId, (next) =>
        this.employees.findManagerId(database, next),
      ));
    if (isLoop) {
      throw badRequest(
        'REPORTING_CYCLE',
        'An employee cannot report to themself or to someone who reports to them',
      );
    }
  }

  private record(
    database: DatabaseClient,
    auth: AuthContext,
    action: string,
    entityId: string,
    origin: RequestOrigin,
  ): Promise<void> {
    return this.audit.record(database, {
      actorId: auth.userId,
      action,
      entityType: 'employee',
      entityId,
      outcome: 'SUCCESS',
      origin,
    });
  }
}

function normalize(data: EmployeeData): EmployeeData {
  return { ...data, email: data.email.toLowerCase() };
}

/** Field names only: values are personal data and stay out of the audit log. */
function changedFields(current: EmployeeRecord, next: EmployeeData): string[] {
  const before: EmployeeData = {
    fullName: current.fullName,
    email: current.email,
    contactNumber: current.contactNumber,
    designation: current.designation,
    departmentId: current.department?.id ?? null,
    locationId: current.location?.id ?? null,
    reportingManagerId: current.reportingManager?.id ?? null,
    userId: current.user?.id ?? null,
  };
  return EMPLOYEE_FIELDS.filter((key) => before[key] !== next[key]);
}
