import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { conflict } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { PrismaService } from '../../database/prisma.service';
import { exportHeader, exportRow, toCsv } from '../asset-csv';
import type { ExportColumn } from '../asset-csv';
import { resolveAssetScope } from '../asset-scope';
import { AssetRepository } from '../asset.repository';
import type { AssetExportFilter, AssetRecord } from '../asset.repository';

/** The most rows one export may hold (plan A.6, T73). More is refused, never cut short. */
export const EXPORT_LIMIT = 5000;

const FILTER_NAMES = [
  'search',
  'status',
  'condition',
  'categoryId',
  'departmentId',
  'locationId',
] as const;

@Injectable()
export class ExportAssetsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assets: AssetRepository,
    private readonly audit: AuditService,
  ) {}

  async export(
    auth: AuthContext,
    filter: AssetExportFilter,
    columns: readonly ExportColumn[],
    origin: RequestOrigin,
  ): Promise<string> {
    const rows = await this.rowsInScope(auth, filter);
    if (rows.length > EXPORT_LIMIT) {
      throw conflict(
        'EXPORT_TOO_LARGE',
        `An export may hold at most ${String(EXPORT_LIMIT)} assets; narrow the filters.`,
      );
    }
    const csv = toCsv(
      exportHeader(columns),
      rows.map((asset) => exportRow(asset, columns)),
    );
    // Bulk data leaving the system is recorded (T74): how much and which columns, never values.
    await this.audit.record(this.prisma, {
      actorId: auth.userId,
      action: 'asset.export',
      entityType: 'asset',
      outcome: 'SUCCESS',
      metadata: {
        rowCount: rows.length,
        columns: [...columns],
        filters: FILTER_NAMES.filter((name) => filter[name] !== undefined),
      },
      origin,
    });
    return csv;
  }

  /** The same scope as the list (T72): a department reader only ever gets their department. */
  private async rowsInScope(auth: AuthContext, filter: AssetExportFilter): Promise<AssetRecord[]> {
    const scope = resolveAssetScope(auth);
    if (scope.kind === 'all') {
      return this.assets.exportRows(filter, EXPORT_LIMIT + 1);
    }
    if (filter.departmentId !== undefined && filter.departmentId !== scope.departmentId) {
      return [];
    }
    return this.assets.exportRows(
      { ...filter, departmentId: scope.departmentId },
      EXPORT_LIMIT + 1,
    );
  }
}
