import { Injectable } from '@nestjs/common';
import { notFound } from '../../common/app-error';
import type { PageRequest, PageResult } from '../../common/pagination';
import { assertDateRange } from '../../reports/report-definitions';
import { AuditLogRepository } from '../audit-log.repository';
import type { AuditLogFilter, AuditLogRecord } from '../audit-log.repository';

/**
 * Reads the audit log (US-63). The controller allows the Super Admin only (AUD-1).
 * Reading is not itself audited (AUD-3), the same as every other view.
 */
@Injectable()
export class AuditLogQueriesUseCase {
  constructor(private readonly auditLogs: AuditLogRepository) {}

  list(filter: AuditLogFilter, page: PageRequest): Promise<PageResult<AuditLogRecord>> {
    assertDateRange(filter.dateFrom, filter.dateTo);
    return this.auditLogs.list(filter, page);
  }

  async get(id: string): Promise<AuditLogRecord> {
    const record = await this.auditLogs.findById(id);
    if (record === null) {
      throw notFound('Audit log entry not found.');
    }
    return record;
  }
}
