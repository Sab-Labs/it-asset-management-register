import { Injectable } from '@nestjs/common';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { AuditService } from '../../audit/audit.service';
import { badRequest, conflict, forbidden, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { termOf } from '../license-format';
import { assertSeatAssignable } from '../license-rules';
import { SoftwareLicenseRepository } from '../software-license.repository';
import type { SeatRecord } from '../software-license.repository';

const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;

/**
 * Assigns and releases seats (LIC-2). Serializable, so two requests cannot both take the last
 * seat, and an employee cannot be deactivated while a seat is being given to them.
 */
@Injectable()
export class ManageLicenseSeatUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly licenses: SoftwareLicenseRepository,
    private readonly audit: AuditService,
  ) {}

  async assign(
    auth: AuthContext,
    licenseId: string,
    employeeId: string,
    origin: RequestOrigin,
  ): Promise<SeatRecord> {
    // SOD-1: nobody gives a company resource to themselves.
    if (auth.employeeId !== undefined && auth.employeeId === employeeId) {
      throw forbidden('SELF_ALLOCATION', 'You cannot assign a licence seat to yourself');
    }
    return this.prisma.$transaction(async (transaction) => {
      const license = await this.licenses.findById(licenseId, transaction);
      if (license === null) {
        throw notFound('Licence not found');
      }
      const isActive = await this.licenses.isActiveEmployee(transaction, employeeId);
      if (isActive === null) {
        throw badRequest('INVALID_EMPLOYEE', 'The employee does not exist');
      }
      if (!isActive) {
        throw conflict('EMPLOYEE_INACTIVE', 'Only an active employee can hold a licence seat');
      }
      if (await this.licenses.holdsSeat(transaction, licenseId, employeeId)) {
        throw conflict('SEAT_ALREADY_HELD', 'This employee already holds a seat on this licence');
      }
      const { timeZone } = await this.licenses.settings(transaction);
      assertSeatAssignable(
        termOf(license),
        todayInTimeZone(timeZone, new Date()),
        license.totalSeats,
        license.usedSeats,
      );
      const seat = await this.licenses.createSeat(transaction, {
        licenseId,
        employeeId,
        assignedById: auth.userId,
      });
      await this.record(transaction, auth, 'license.seat.assign', licenseId, seat, origin);
      return seat;
    }, SERIALIZABLE);
  }

  /**
   * Allowed whatever the licence's state, so an expired licence can be cleared. The conditional
   * update settles a double click, so the default isolation is enough.
   */
  async release(
    auth: AuthContext,
    licenseId: string,
    seatId: string,
    origin: RequestOrigin,
  ): Promise<SeatRecord> {
    return this.prisma.$transaction(async (transaction) => {
      if ((await this.licenses.findSeat(transaction, licenseId, seatId)) === null) {
        throw notFound('Seat not found');
      }
      const seat = await this.licenses.releaseSeat(transaction, licenseId, seatId, auth.userId);
      if (seat === null) {
        throw conflict('SEAT_ALREADY_RELEASED', 'This seat has already been released');
      }
      await this.record(transaction, auth, 'license.seat.release', licenseId, seat, origin);
      return seat;
    });
  }

  private record(
    database: DatabaseClient,
    auth: AuthContext,
    action: 'license.seat.assign' | 'license.seat.release',
    licenseId: string,
    seat: SeatRecord,
    origin: RequestOrigin,
  ): Promise<void> {
    return this.audit.record(database, {
      actorId: auth.userId,
      action,
      entityType: 'software_license',
      entityId: licenseId,
      outcome: 'SUCCESS',
      metadata: { seatId: seat.id, employeeId: seat.employee.id },
      origin,
    });
  }
}
