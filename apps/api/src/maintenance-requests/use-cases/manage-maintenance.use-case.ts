import { Injectable } from '@nestjs/common';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { fromDbStatus, toDbCondition, toDbStatus } from '../../assets/asset-rules';
import type { AssetConditionCode } from '../../assets/asset-rules';
import { ManageDocumentsUseCase } from '../../assets/documents/manage-documents.use-case';
import type {
  TicketDocumentKind,
  UploadedFile,
} from '../../assets/documents/manage-documents.use-case';
import type { AssetDocumentRecord } from '../../assets/documents/asset-document.repository';
import { AuditService } from '../../audit/audit.service';
import { NotificationService } from '../../notifications/notification.service';
import { badRequest, conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { staleUnlessWritten } from '../../common/master-data';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import {
  assertCompletionDate,
  assertServiceable,
  canCancel,
  canRaiseForAnyAsset,
  canSeeDocuments,
  canWork,
  fromDbMaintenancePriority,
  fromDbMaintenanceStatus,
  nextMaintenanceStatus,
  priorStatusOnStart,
  restoredAssetStatus,
  toDbMaintenancePriority,
  toDbMaintenanceStatus,
} from '../maintenance-rules';
import type {
  MaintenanceAction,
  MaintenancePriorityCode,
  ServiceableStatus,
} from '../maintenance-rules';
import { isMaintenanceVisible, resolveMaintenanceScope } from '../maintenance-scope';
import { MaintenanceRepository } from '../maintenance.repository';
import type { MaintenanceRecord, MaintenanceStepData } from '../maintenance.repository';
import { MaintenanceQueriesUseCase, visibilityOf } from './maintenance-queries.use-case';

export interface RaiseInput {
  readonly assetId: string;
  readonly issueDescription: string;
  readonly priority: MaintenancePriorityCode;
}

export interface CompleteInput {
  readonly completionDate: string;
  readonly resolutionNotes: string;
  readonly repairCost?: string;
  readonly serviceProvider?: string;
  readonly condition?: AssetConditionCode;
}

export interface DetailsInput {
  readonly priority: MaintenancePriorityCode;
  readonly serviceProvider: string | null;
  readonly repairCost: string | null;
  readonly expectedUpdatedAt: string;
}

const SERIALIZABLE = { isolationLevel: 'Serializable' } as const;

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function changedByOthers(): never {
  throw conflict('INVALID_MAINTENANCE_STATE', 'This request was changed by someone else');
}

/** A step's extra fields, an optional event note, and whatever it did to the asset. */
interface StepPlan {
  readonly data: MaintenanceStepData;
  readonly note?: string | null;
}

/**
 * Maintenance requests (REQ Module 10). Each step checks the action and the ticket, then writes
 * the request, its event, any asset status change with its lifecycle row, and the audit row in one
 * serializable transaction (FUN-18, MNT-2). Rows carry ids, statuses and priority only (T109).
 */
@Injectable()
export class ManageMaintenanceUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: MaintenanceRepository,
    private readonly queries: MaintenanceQueriesUseCase,
    private readonly documents: ManageDocumentsUseCase,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  raise(auth: AuthContext, input: RaiseInput, origin: RequestOrigin): Promise<MaintenanceRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const asset = await this.requests.findAsset(transaction, input.assetId);
      if (asset === null) {
        throw notFound('Asset not found');
      }
      // MNT-1, MNT-5: without manage or work, only an asset the caller holds (T105).
      if (!canRaiseForAnyAsset(auth)) {
        const holder = await this.requests.holderOf(transaction, asset.id);
        if (auth.employeeId === undefined || holder !== auth.employeeId) {
          throw notFound('Asset not found');
        }
      }
      assertServiceable(fromDbStatus(asset.status));
      if (await this.requests.hasOpenRequest(transaction, asset.id)) {
        throw conflict('MAINTENANCE_OPEN', 'This asset already has an open maintenance request');
      }
      const created = await this.requests.create(transaction, {
        assetId: asset.id,
        issueDescription: input.issueDescription,
        priority: toDbMaintenancePriority(input.priority),
        status: 'OPEN',
        raisedById: auth.userId,
      });
      await this.requests.addEvent(transaction, {
        requestId: created.id,
        fromStatus: null,
        toStatus: 'OPEN',
        note: null,
        actorId: auth.userId,
      });
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'maintenance.create',
        entityType: 'maintenance_request',
        entityId: created.id,
        outcome: 'SUCCESS',
        metadata: { assetId: asset.id, priority: input.priority, status: 'open' },
        origin,
      });
      await this.notifications.notify(transaction, {
        type: 'MAINTENANCE_CREATED',
        actorId: auth.userId,
        assetId: asset.id,
        entityType: 'maintenance_request',
        entityId: created.id,
        employeeIds: [],
        userIds: [auth.userId],
        includeHolder: true,
      });
      return created;
    }, SERIALIZABLE);
  }

  assign(
    auth: AuthContext,
    id: string,
    technicianId: string,
    origin: RequestOrigin,
  ): Promise<MaintenanceRecord> {
    return this.step(auth, id, 'assign', origin, async (transaction) => {
      if (!(await this.requests.isTechnician(transaction, technicianId))) {
        throw badRequest(
          'INVALID_TECHNICIAN',
          'Choose an active user who works on maintenance requests',
        );
      }
      return { data: { assignedToId: technicianId } };
    });
  }

  /** FUN-18: the asset goes to Maintenance and its assignment stays open. */
  start(auth: AuthContext, id: string, origin: RequestOrigin): Promise<MaintenanceRecord> {
    return this.step(auth, id, 'start', origin, async (transaction, current) => {
      const prior = priorStatusOnStart(fromDbStatus(current.asset.status));
      if (prior !== 'maintenance') {
        await this.moveAsset(transaction, auth, current, prior, 'maintenance', 'Sent for repair');
      }
      const today = todayInTimeZone(await this.requests.timeZone(transaction), new Date());
      return {
        data: { startDate: new Date(`${today}T00:00:00Z`), priorAssetStatus: toDbStatus(prior) },
      };
    });
  }

  pause(
    auth: AuthContext,
    id: string,
    note: string | null,
    origin: RequestOrigin,
  ): Promise<MaintenanceRecord> {
    return this.step(auth, id, 'pause', origin, () => Promise.resolve({ data: {}, note }));
  }

  resume(auth: AuthContext, id: string, origin: RequestOrigin): Promise<MaintenanceRecord> {
    return this.step(auth, id, 'resume', origin, () => Promise.resolve({ data: {} }));
  }

  complete(
    auth: AuthContext,
    id: string,
    input: CompleteInput,
    origin: RequestOrigin,
  ): Promise<MaintenanceRecord> {
    return this.step(auth, id, 'complete', origin, async (transaction, current) => {
      if (current.startDate === null) {
        changedByOthers();
      }
      const today = todayInTimeZone(await this.requests.timeZone(transaction), new Date());
      assertCompletionDate(input.completionDate, dateOnly(current.startDate), today);
      await this.restoreAsset(transaction, auth, current, 'complete', input.condition);
      return {
        data: {
          completionDate: new Date(`${input.completionDate}T00:00:00Z`),
          resolutionNotes: input.resolutionNotes,
          ...(input.repairCost === undefined ? {} : { repairCost: input.repairCost }),
          ...(input.serviceProvider === undefined
            ? {}
            : { serviceProvider: input.serviceProvider }),
        },
      };
    });
  }

  cancel(
    auth: AuthContext,
    id: string,
    reason: string,
    origin: RequestOrigin,
  ): Promise<MaintenanceRecord> {
    return this.step(auth, id, 'cancel', origin, async (transaction, current) => {
      if (current.startDate !== null) {
        await this.restoreAsset(transaction, auth, current, 'cancel', undefined);
      }
      return { data: { cancelReason: reason } };
    });
  }

  updateDetails(
    auth: AuthContext,
    id: string,
    input: DetailsInput,
    origin: RequestOrigin,
  ): Promise<MaintenanceRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.load(transaction, auth, id, origin);
      if (!canWork(auth, current)) {
        this.queries.hidden(auth, id, origin);
      }
      if (current.status === 'CANCELLED') {
        throw conflict(
          'INVALID_MAINTENANCE_STATE',
          'This request is cancelled, so its details cannot be changed',
        );
      }
      const updated = staleUnlessWritten(
        await this.requests.updateDetails(transaction, id, new Date(input.expectedUpdatedAt), {
          priority: toDbMaintenancePriority(input.priority),
          serviceProvider: input.serviceProvider,
          repairCost: input.repairCost,
        }),
        'maintenance request',
      );
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: 'maintenance.update',
        entityType: 'maintenance_request',
        entityId: id,
        outcome: 'SUCCESS',
        metadata: {
          assetId: current.asset.id,
          priority: input.priority,
          status: fromDbMaintenanceStatus(current.status),
        },
        origin,
      });
      return updated;
    }, SERIALIZABLE);
  }

  /** MNT-6: the manager or the assigned technician attaches a service report or invoice. */
  async uploadDocument(
    auth: AuthContext,
    id: string,
    kind: TicketDocumentKind,
    file: UploadedFile,
    origin: RequestOrigin,
  ): Promise<AssetDocumentRecord> {
    const current = await this.load(this.prisma, auth, id, origin);
    if (!canWork(auth, current)) {
      this.queries.hidden(auth, id, origin);
    }
    return this.documents.uploadForTicket(
      auth,
      { id, assetId: current.asset.id },
      kind,
      file,
      origin,
    );
  }

  async listDocuments(
    auth: AuthContext,
    id: string,
    origin: RequestOrigin,
  ): Promise<AssetDocumentRecord[]> {
    await this.documentsVisible(auth, id, origin);
    return this.documents.listForTicket(id);
  }

  async downloadDocument(
    auth: AuthContext,
    id: string,
    documentId: string,
    origin: RequestOrigin,
  ): Promise<{ document: AssetDocumentRecord; content: Buffer }> {
    const current = await this.documentsVisible(auth, id, origin);
    return this.documents.downloadForTicket(
      auth,
      { id, assetId: current.asset.id },
      documentId,
      origin,
    );
  }

  private async documentsVisible(
    auth: AuthContext,
    id: string,
    origin: RequestOrigin,
  ): Promise<MaintenanceRecord> {
    const current = await this.queries.getById(auth, id, origin);
    if (!canSeeDocuments(auth, current)) {
      this.queries.hidden(auth, id, origin);
    }
    return current;
  }

  /** The request, if it exists and the caller may at least see it or is assigned to it. */
  private async load(
    database: DatabaseClient,
    auth: AuthContext,
    id: string,
    origin: RequestOrigin,
  ): Promise<MaintenanceRecord> {
    const current = await this.requests.findById(id, database);
    if (current === null) {
      throw notFound('Maintenance request not found');
    }
    if (!isMaintenanceVisible(resolveMaintenanceScope(auth), visibilityOf(current))) {
      this.queries.hidden(auth, id, origin);
    }
    return current;
  }

  private step(
    auth: AuthContext,
    id: string,
    action: MaintenanceAction,
    origin: RequestOrigin,
    plan: (transaction: DatabaseClient, current: MaintenanceRecord) => Promise<StepPlan>,
  ): Promise<MaintenanceRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.requests.findById(id, transaction);
      if (current === null) {
        throw notFound('Maintenance request not found');
      }
      const from = fromDbMaintenanceStatus(current.status);
      // BR-31, MNT-6: the object check of each action, after the guard checked the permission.
      const allowed =
        action === 'assign'
          ? true
          : action === 'cancel'
            ? canCancel(auth, current, from)
            : canWork(auth, current);
      if (!allowed) {
        this.queries.hidden(auth, id, origin);
      }
      const to = nextMaintenanceStatus(from, action);
      const { data, note } = await plan(transaction, current);
      const updated = await this.requests.step(
        transaction,
        current,
        toDbMaintenanceStatus(to),
        data,
      );
      if (updated === null) {
        changedByOthers();
      }
      await this.requests.addEvent(transaction, {
        requestId: id,
        fromStatus: current.status,
        toStatus: toDbMaintenanceStatus(to),
        note: note ?? null,
        actorId: auth.userId,
      });
      await this.audit.record(transaction, {
        actorId: auth.userId,
        action: `maintenance.${action}`,
        entityType: 'maintenance_request',
        entityId: id,
        outcome: 'SUCCESS',
        metadata: {
          assetId: current.asset.id,
          fromStatus: from,
          toStatus: to,
          priority: fromDbMaintenancePriority(current.priority),
        },
        origin,
      });
      if (action === 'complete') {
        await this.notifications.notify(transaction, {
          type: 'MAINTENANCE_COMPLETED',
          actorId: auth.userId,
          assetId: current.asset.id,
          entityType: 'maintenance_request',
          entityId: id,
          employeeIds: [],
          userIds: [current.raisedById],
          includeHolder: true,
        });
      }
      return updated;
    }, SERIALIZABLE);
  }

  /** MNT-2: back to the status recorded at the start, Assigned only while still held. */
  private async restoreAsset(
    transaction: DatabaseClient,
    auth: AuthContext,
    current: MaintenanceRecord,
    outcome: 'complete' | 'cancel',
    condition: AssetConditionCode | undefined,
  ): Promise<void> {
    if (current.priorAssetStatus === null) {
      changedByOthers();
    }
    const prior = assertServiceable(fromDbStatus(current.priorAssetStatus));
    const held = (await this.requests.holderOf(transaction, current.asset.id)) !== null;
    const target = restoredAssetStatus(prior, outcome, held);
    const reason = outcome === 'complete' ? 'Repaired' : 'Repair cancelled';
    await this.moveAsset(transaction, auth, current, 'maintenance', target, reason, condition);
  }

  /** A conditional status write plus its lifecycle row (BR-33); a no-op move only sets condition. */
  private async moveAsset(
    transaction: DatabaseClient,
    auth: AuthContext,
    current: MaintenanceRecord,
    from: ServiceableStatus,
    to: ServiceableStatus,
    reason: string,
    condition?: AssetConditionCode,
  ): Promise<void> {
    const moved = await this.requests.moveAsset(
      transaction,
      current.asset.id,
      toDbStatus(from),
      toDbStatus(to),
      condition === undefined ? undefined : toDbCondition(condition),
    );
    if (!moved) {
      throw conflict(
        'ASSET_NOT_SERVICEABLE',
        'The asset changed status meanwhile, so this maintenance step cannot run',
      );
    }
    if (from !== to) {
      await this.requests.addAssetEvent(transaction, {
        assetId: current.asset.id,
        from: toDbStatus(from),
        to: toDbStatus(to),
        reason: `${reason} (maintenance request)`,
        actorId: auth.userId,
      });
    }
  }
}
