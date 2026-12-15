import { Injectable } from '@nestjs/common';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { AuditOutcome } from '../generated/prisma/enums';
import { addDays } from '../warranty/warranty-rules';

/** The audit log filters (M14b). All optional; together they narrow. */
export interface AuditLogFilter {
  readonly dateFrom: string | undefined;
  readonly dateTo: string | undefined;
  /** Text in the actor's email, case-insensitive. */
  readonly actor: string | undefined;
  /** The action, or its start: `asset.` matches `asset.create`. */
  readonly action: string | undefined;
  readonly entityType: string | undefined;
  readonly entityId: string | undefined;
  readonly outcome: AuditOutcome | undefined;
}

const AUDIT_LOG_SELECT = {
  id: true,
  createdAt: true,
  action: true,
  entityType: true,
  entityId: true,
  outcome: true,
  ipAddress: true,
  traceId: true,
  metadata: true,
  // Only who acted: never the password hash, token version or anything else (T150).
  actor: { select: { id: true, email: true } },
} satisfies Prisma.AuditLogSelect;

export type AuditLogRecord = Prisma.AuditLogGetPayload<{ select: typeof AUDIT_LOG_SELECT }>;

const startOfDay = (value: string): Date => new Date(`${value}T00:00:00Z`);

/** Whole UTC days, the end day included. Values arrive validated; Prisma sends them as parameters. */
export function auditLogWhere(filter: AuditLogFilter): Prisma.AuditLogWhereInput {
  const where: Prisma.AuditLogWhereInput = {};
  if (filter.dateFrom !== undefined || filter.dateTo !== undefined) {
    where.createdAt = {
      ...(filter.dateFrom === undefined ? {} : { gte: startOfDay(filter.dateFrom) }),
      ...(filter.dateTo === undefined ? {} : { lt: startOfDay(addDays(filter.dateTo, 1)) }),
    };
  }
  if (filter.actor !== undefined) {
    where.actor = { email: { contains: filter.actor, mode: 'insensitive' } };
  }
  if (filter.action !== undefined) {
    where.action = { startsWith: filter.action };
  }
  if (filter.entityType !== undefined) {
    where.entityType = filter.entityType;
  }
  if (filter.entityId !== undefined) {
    where.entityId = filter.entityId;
  }
  if (filter.outcome !== undefined) {
    where.outcome = filter.outcome;
  }
  return where;
}

/** Reads only: the audit log is append-only (BR-43), so nothing here writes. */
@Injectable()
export class AuditLogRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: AuditLogFilter, page: PageRequest): Promise<PageResult<AuditLogRecord>> {
    const where = auditLogWhere(filter);
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        select: AUDIT_LOG_SELECT,
        // Newest first; the id breaks ties between rows written in the same millisecond.
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toSkipTake(page),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(id: string): Promise<AuditLogRecord | null> {
    return this.prisma.auditLog.findUnique({ where: { id }, select: AUDIT_LOG_SELECT });
  }
}
