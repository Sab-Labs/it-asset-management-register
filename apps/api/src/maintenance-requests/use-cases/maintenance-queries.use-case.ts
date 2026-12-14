import { Injectable, Logger } from '@nestjs/common';
import { notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import type { PageRequest, PageResult } from '../../common/pagination';
import type { MaintenancePriorityCode, MaintenanceStatusCode } from '../maintenance-rules';
import { toDbMaintenancePriority, toDbMaintenanceStatus } from '../maintenance-rules';
import { isMaintenanceVisible, resolveMaintenanceScope } from '../maintenance-scope';
import type { MaintenanceVisibility } from '../maintenance-scope';
import { MaintenanceRepository } from '../maintenance.repository';
import type {
  MaintenanceEventRecord,
  MaintenanceRecord,
  Technician,
} from '../maintenance.repository';

export interface MaintenanceListQuery extends PageRequest {
  readonly status: MaintenanceStatusCode | undefined;
  readonly priority: MaintenancePriorityCode | undefined;
  readonly assetId: string | undefined;
  readonly assignedToMe: boolean;
}

/** The facts the read scope is decided on, from a stored request. */
export function visibilityOf(record: MaintenanceRecord): MaintenanceVisibility {
  return {
    raisedById: record.raisedById,
    assignedToId: record.assignedToId,
    assetDepartmentId: record.asset.departmentId,
    holderDepartmentId: record.asset.assignments[0]?.employee.departmentId ?? null,
  };
}

/** Reads maintenance requests within the caller's scope; others are told nothing exists (T112). */
@Injectable()
export class MaintenanceQueriesUseCase {
  private readonly logger = new Logger(MaintenanceQueriesUseCase.name);

  constructor(private readonly requests: MaintenanceRepository) {}

  list(auth: AuthContext, query: MaintenanceListQuery): Promise<PageResult<MaintenanceRecord>> {
    return this.requests.list(
      {
        page: query.page,
        pageSize: query.pageSize,
        status: query.status === undefined ? undefined : toDbMaintenanceStatus(query.status),
        priority:
          query.priority === undefined ? undefined : toDbMaintenancePriority(query.priority),
        assetId: query.assetId,
        assignedToId: query.assignedToMe ? auth.userId : undefined,
      },
      resolveMaintenanceScope(auth),
    );
  }

  /** What the caller raised or is assigned, whatever else they may read. */
  mine(auth: AuthContext, page: PageRequest): Promise<PageResult<MaintenanceRecord>> {
    return this.requests.list(
      {
        ...page,
        status: undefined,
        priority: undefined,
        assetId: undefined,
        assignedToId: undefined,
      },
      { kind: 'own', userId: auth.userId },
    );
  }

  async getById(auth: AuthContext, id: string, origin: RequestOrigin): Promise<MaintenanceRecord> {
    const record = await this.requests.findById(id);
    if (record === null) {
      throw notFound('Maintenance request not found');
    }
    if (!isMaintenanceVisible(resolveMaintenanceScope(auth), visibilityOf(record))) {
      this.hidden(auth, id, origin);
    }
    return record;
  }

  async history(
    auth: AuthContext,
    id: string,
    origin: RequestOrigin,
  ): Promise<MaintenanceEventRecord[]> {
    await this.getById(auth, id, origin);
    return this.requests.history(id);
  }

  technicians(): Promise<Technician[]> {
    return this.requests.technicians();
  }

  hidden(auth: AuthContext, id: string, origin: RequestOrigin): never {
    this.logger.warn({
      event: 'authz.denied',
      traceId: origin.traceId,
      status: 404,
      code: 'NOT_FOUND',
      entityType: 'maintenance_request',
      entityId: id,
      actorId: auth.userId,
    });
    throw notFound('Maintenance request not found');
  }
}
