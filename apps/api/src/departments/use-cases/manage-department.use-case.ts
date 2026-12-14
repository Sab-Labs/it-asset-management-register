import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { badRequest, conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale, codeTaken, staleUnlessWritten } from '../../common/master-data';
import { staleOnWriteConflict } from '../../common/write-conflict';
import type { PageResult } from '../../common/pagination';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { DepartmentRepository } from '../department.repository';
import type {
  DepartmentData,
  DepartmentListFilter,
  DepartmentRecord,
} from '../department.repository';

const LABEL = 'department';

@Injectable()
export class DepartmentQueriesUseCase {
  constructor(private readonly departments: DepartmentRepository) {}

  list(filter: DepartmentListFilter): Promise<PageResult<DepartmentRecord>> {
    return this.departments.list(filter);
  }

  async getById(id: string): Promise<DepartmentRecord> {
    const department = await this.departments.findById(id);
    if (department === null) {
      throw notFound('Department not found');
    }
    return department;
  }
}

@Injectable()
export class ManageDepartmentUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly departments: DepartmentRepository,
    private readonly audit: AuditService,
  ) {}

  async create(
    auth: AuthContext,
    code: string,
    data: DepartmentData,
    origin: RequestOrigin,
  ): Promise<DepartmentRecord> {
    return this.prisma.$transaction(async (transaction) => {
      if (await this.departments.isCodeTaken(transaction, code)) {
        codeTaken(LABEL);
      }
      await this.assertValidManager(transaction, data.managerEmployeeId);
      const created = await this.departments.create(transaction, code, data);
      await this.record(transaction, auth, 'department.create', created.id, origin);
      return created;
    });
  }

  async update(
    auth: AuthContext,
    id: string,
    data: DepartmentData,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<DepartmentRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.load(transaction, id);
      assertNotStale(current, expectedUpdatedAt, LABEL);
      if (data.managerEmployeeId !== current.manager?.id) {
        await this.assertValidManager(transaction, data.managerEmployeeId);
      }
      const updated = staleUnlessWritten(
        await this.departments.update(transaction, id, data, current.updatedAt),
        LABEL,
      );
      await this.record(transaction, auth, 'department.update', id, origin);
      return updated;
    });
  }

  async setActive(
    auth: AuthContext,
    id: string,
    isActive: boolean,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<DepartmentRecord> {
    // A serializable transaction that loses a race reports it as an out-of-date edit.
    return staleOnWriteConflict(
      () =>
        this.prisma.$transaction(
          async (transaction) => {
            const current = await this.load(transaction, id);
            assertNotStale(current, expectedUpdatedAt, LABEL);
            if (current.isActive === isActive) {
              return current;
            }
            if (!isActive && current._count.employees > 0) {
              throw conflict(
                'DEPARTMENT_HAS_EMPLOYEES',
                'Move or deactivate the active employees in this department first',
              );
            }
            const updated = staleUnlessWritten(
              await this.departments.setActive(transaction, id, isActive, current.updatedAt),
              LABEL,
            );
            const action = isActive ? 'department.activate' : 'department.deactivate';
            await this.record(transaction, auth, action, id, origin);
            return updated;
          },
          // Serializable: an employee added at the same moment cannot slip past the check.
          { isolationLevel: 'Serializable' },
        ),
      LABEL,
    );
  }

  private async load(database: DatabaseClient, id: string): Promise<DepartmentRecord> {
    const department = await this.departments.findById(id, database);
    if (department === null) {
      throw notFound('Department not found');
    }
    return department;
  }

  private async assertValidManager(
    database: DatabaseClient,
    employeeId: string | null,
  ): Promise<void> {
    if (employeeId === null) {
      return;
    }
    const employee = await this.departments.findEmployeeStatus(database, employeeId);
    if (employee?.employmentStatus !== 'ACTIVE') {
      throw badRequest('INVALID_MANAGER', 'The department manager must be an active employee');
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
      entityType: 'department',
      entityId,
      outcome: 'SUCCESS',
      origin,
    });
  }
}
