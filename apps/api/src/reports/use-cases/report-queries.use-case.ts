import { Injectable } from '@nestjs/common';
import { toCsv } from '../../assets/asset-csv';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { AuditService } from '../../audit/audit.service';
import { conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { toSkipTake } from '../../common/pagination';
import type { PageRequest } from '../../common/pagination';
import { PrismaService } from '../../database/prisma.service';
import {
  assertDateRange,
  availableReports,
  isReportId,
  reportDefinition,
  reportScope,
} from '../report-definitions';
import type { ReportDefinition, ReportId, ReportRow } from '../report-definitions';
import { csvCells, exportFileName, xlsxCells } from '../report-export';
import type { ExportFormat } from '../report-export';
import { project, toRows } from '../report-rows';
import { ReportRepository } from '../report.repository';
import type { ReportFilter } from '../report.repository';
import { toXlsx } from '../report-xlsx';

/** The most rows one export may hold (RPT-1, T143). More is refused, never cut short. */
export const REPORT_EXPORT_LIMIT = 5000;

const FILTER_NAMES = [
  'dateFrom',
  'dateTo',
  'categoryId',
  'departmentId',
  'locationId',
  'status',
] as const;

export interface ReportPage {
  readonly definition: ReportDefinition;
  readonly rows: ReportRow[];
  readonly totalItems: number;
}

export interface ReportFile {
  readonly fileName: string;
  readonly format: ExportFormat;
  readonly content: string | Buffer;
}

@Injectable()
export class ReportQueriesUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportRepository,
    private readonly audit: AuditService,
  ) {}

  list(auth: AuthContext): ReportDefinition[] {
    return availableReports(auth);
  }

  async view(
    auth: AuthContext,
    rawId: string,
    filter: ReportFilter,
    page: PageRequest,
  ): Promise<ReportPage> {
    const id = this.knownReport(rawId);
    const scope = reportScope(auth, id);
    assertDateRange(filter.dateFrom, filter.dateTo);
    const [totalItems, records, today] = await Promise.all([
      this.reports.count(id, scope, filter),
      this.reports.read(id, scope, filter, toSkipTake(page)),
      this.today(),
    ]);
    const definition = reportDefinition(id);
    const rows = toRows(records, today).map((row) => project(definition.columns, row));
    return { definition, rows, totalItems };
  }

  async export(
    auth: AuthContext,
    rawId: string,
    filter: ReportFilter,
    format: ExportFormat,
    origin: RequestOrigin,
  ): Promise<ReportFile> {
    const id = this.knownReport(rawId);
    const scope = reportScope(auth, id);
    assertDateRange(filter.dateFrom, filter.dateTo);
    // Counted first, so an oversized export is refused before any rows are read (T143).
    const rowCount = await this.reports.count(id, scope, filter);
    if (rowCount > REPORT_EXPORT_LIMIT) {
      throw conflict(
        'EXPORT_TOO_LARGE',
        `An export may hold at most ${String(REPORT_EXPORT_LIMIT)} rows; narrow the filters.`,
      );
    }
    const [records, today] = await Promise.all([
      this.reports.read(id, scope, filter, { skip: 0, take: REPORT_EXPORT_LIMIT }),
      this.today(),
    ]);
    const definition = reportDefinition(id);
    const rows = toRows(records, today);
    const header = definition.columns.map((column) => column.label);
    const content =
      format === 'csv'
        ? toCsv(
            header,
            rows.map((row) => csvCells(definition.columns, row)),
          )
        : toXlsx(
            definition.title,
            header,
            rows.map((row) => xlsxCells(definition.columns, row)),
          );
    // Bulk data leaving the system is recorded: which report, how much, which filters; never values.
    await this.audit.record(this.prisma, {
      actorId: auth.userId,
      action: 'report.export',
      entityType: 'report',
      outcome: 'SUCCESS',
      metadata: {
        reportId: id,
        format,
        rowCount: rows.length,
        filters: FILTER_NAMES.filter((name) => filter[name] !== undefined),
      },
      origin,
    });
    return { fileName: exportFileName(id, today, format), format, content };
  }

  /** An unknown report is not found, whoever asks (T145). */
  private knownReport(rawId: string): ReportId {
    if (!isReportId(rawId)) {
      throw notFound('Report not found');
    }
    return rawId;
  }

  private async today(): Promise<string> {
    return todayInTimeZone(await this.reports.timeZone(), new Date());
  }
}
