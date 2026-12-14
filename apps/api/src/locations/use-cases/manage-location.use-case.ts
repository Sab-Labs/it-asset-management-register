import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale, codeTaken, staleUnlessWritten } from '../../common/master-data';
import { staleOnWriteConflict } from '../../common/write-conflict';
import type { PageResult } from '../../common/pagination';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { LocationRepository } from '../location.repository';
import type { LocationData, LocationListFilter, LocationRecord } from '../location.repository';

const LABEL = 'location';

@Injectable()
export class LocationQueriesUseCase {
  constructor(private readonly locations: LocationRepository) {}

  list(filter: LocationListFilter): Promise<PageResult<LocationRecord>> {
    return this.locations.list(filter);
  }

  async getById(id: string): Promise<LocationRecord> {
    const location = await this.locations.findById(id);
    if (location === null) {
      throw notFound('Location not found');
    }
    return location;
  }
}

@Injectable()
export class ManageLocationUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly locations: LocationRepository,
    private readonly audit: AuditService,
  ) {}

  async create(
    auth: AuthContext,
    code: string,
    data: LocationData,
    origin: RequestOrigin,
  ): Promise<LocationRecord> {
    return this.prisma.$transaction(async (transaction) => {
      if (await this.locations.isCodeTaken(transaction, code)) {
        codeTaken(LABEL);
      }
      const created = await this.locations.create(transaction, code, data);
      await this.record(transaction, auth, 'location.create', created.id, origin);
      return created;
    });
  }

  async update(
    auth: AuthContext,
    id: string,
    data: LocationData,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<LocationRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.load(transaction, id);
      assertNotStale(current, expectedUpdatedAt, LABEL);
      const updated = staleUnlessWritten(
        await this.locations.update(transaction, id, data, current.updatedAt),
        LABEL,
      );
      await this.record(transaction, auth, 'location.update', id, origin);
      return updated;
    });
  }

  async setActive(
    auth: AuthContext,
    id: string,
    isActive: boolean,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<LocationRecord> {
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
                'LOCATION_HAS_EMPLOYEES',
                'Move or deactivate the active employees at this location first',
              );
            }
            const updated = staleUnlessWritten(
              await this.locations.setActive(transaction, id, isActive, current.updatedAt),
              LABEL,
            );
            const action = isActive ? 'location.activate' : 'location.deactivate';
            await this.record(transaction, auth, action, id, origin);
            return updated;
          },
          // Serializable: an employee added at the same moment cannot slip past the check.
          { isolationLevel: 'Serializable' },
        ),
      LABEL,
    );
  }

  private async load(database: DatabaseClient, id: string): Promise<LocationRecord> {
    const location = await this.locations.findById(id, database);
    if (location === null) {
      throw notFound('Location not found');
    }
    return location;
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
      entityType: 'location',
      entityId,
      outcome: 'SUCCESS',
      origin,
    });
  }
}
