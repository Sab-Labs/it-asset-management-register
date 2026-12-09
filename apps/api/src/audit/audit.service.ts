import { Injectable } from '@nestjs/common';
import type { RequestOrigin } from '../common/app-request';
import type { DatabaseClient } from '../database/prisma.service';

export type AuditMetadataValue = string | number | boolean | null | readonly string[];
export type AuditMetadata = Readonly<Record<string, AuditMetadataValue>>;

export interface AuditEntry {
  /** Undefined for system actions and for failures where no user was identified. */
  readonly actorId?: string | undefined;
  readonly action: string;
  readonly entityType: string;
  readonly entityId?: string | undefined;
  readonly outcome: 'SUCCESS' | 'FAILURE';
  readonly metadata?: AuditMetadata;
  readonly origin?: RequestOrigin | undefined;
}

const FORBIDDEN_METADATA_KEY = /password|token|secret|hash|cookie/i;

/** Programming-error guard: credential material must never reach the audit log. */
export function assertSafeAuditMetadata(metadata: AuditMetadata): void {
  for (const key of Object.keys(metadata)) {
    if (FORBIDDEN_METADATA_KEY.test(key)) {
      throw new Error(`Audit metadata key "${key}" is not allowed`);
    }
  }
}

@Injectable()
export class AuditService {
  /**
   * Writes one audit row. Pass the open transaction so the row commits or rolls back
   * together with the change it describes.
   */
  async record(database: DatabaseClient, entry: AuditEntry): Promise<void> {
    if (entry.metadata !== undefined) {
      assertSafeAuditMetadata(entry.metadata);
    }
    await database.auditLog.create({
      data: {
        actorId: entry.actorId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        outcome: entry.outcome,
        ...(entry.metadata === undefined ? {} : { metadata: { ...entry.metadata } }),
        ipAddress: entry.origin?.ipAddress ?? null,
        traceId: entry.origin?.traceId ?? null,
      },
    });
  }
}
