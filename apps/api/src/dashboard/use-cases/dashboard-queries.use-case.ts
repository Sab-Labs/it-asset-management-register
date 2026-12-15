import { Injectable } from '@nestjs/common';
import { todayInTimeZone } from '../../assignments/assignment-rules';
import { fromDbStatus } from '../../assets/asset-rules';
import { resolveAssetScope } from '../../assets/asset-scope';
import type { AuthContext } from '../../common/app-request';
import type { MaintenanceStatus } from '../../generated/prisma/enums';
import { windowDays } from '../../warranty/warranty-rules';
import {
  foldProcurement,
  maintenanceAccess,
  procurementMonths,
  procurementWindow,
  sortGroups,
  statusCounts,
  statusOverview,
} from '../dashboard-rules';
import type { NamedCount, ProcurementMonth, StatusCount, WarrantyBand } from '../dashboard-rules';
import { DashboardRepository } from '../dashboard.repository';

export type DashboardScopeName = 'organization' | 'department' | 'own';

export interface DashboardView {
  readonly scope: DashboardScopeName;
  readonly asOf: string;
  readonly currency: string;
  readonly summary: {
    readonly total: number;
    readonly available: number;
    readonly assigned: number;
    readonly maintenance: number;
    readonly retired: number;
    readonly lostOrDamaged: number;
    readonly warrantyExpiring: number;
    readonly warrantyExpired: number;
  };
  readonly statusOverview: readonly StatusCount[];
  readonly byCategory: readonly NamedCount[];
  readonly byDepartment: readonly NamedCount[];
  readonly byLocation: readonly NamedCount[];
  readonly warranty: Readonly<Record<WarrantyBand | 'notRecorded', number>>;
  readonly procurement: {
    readonly months: readonly ProcurementMonth[];
    readonly withoutPurchaseDate: number;
    readonly costIncluded: boolean;
  };
  readonly maintenance: {
    readonly open: number;
    readonly assigned: number;
    readonly inProgress: number;
    readonly pendingParts: number;
    readonly assignedToMe: number | null;
  } | null;
}

const SCOPE_NAMES = { all: 'organization', department: 'department', own: 'own' } as const;

/** Read only and not audited, like the other list views (DSH-1). */
@Injectable()
export class DashboardQueriesUseCase {
  constructor(private readonly dashboard: DashboardRepository) {}

  async view(auth: AuthContext): Promise<DashboardView> {
    // Both scopes come from the session only; an uncertain scope is refused (T136).
    const scope = resolveAssetScope(auth);
    const access = maintenanceAccess(auth);
    const settings = await this.dashboard.settings();
    const today = todayInTimeZone(settings.timeZone, new Date());
    const window = procurementWindow(today);
    const data = await this.dashboard.load({
      scope,
      today,
      nearingDays: windowDays(settings.warrantyReminderDays),
      purchasesFrom: window.from,
      purchasesUntil: window.until,
      maintenance:
        access === null
          ? null
          : { scope: access.scope, mineUserId: access.includeMine ? auth.userId : null },
    });

    const statuses = data.statuses.map((row) => ({
      status: fromDbStatus(row.status),
      count: row.count,
    }));
    const counts = statusCounts(statuses);
    // T134: purchase cost only for organization-wide scope.
    const costIncluded = scope.kind === 'all';

    return {
      scope: SCOPE_NAMES[scope.kind],
      asOf: today,
      currency: settings.currency,
      summary: {
        total: statuses.reduce((sum, row) => sum + row.count, 0),
        available: counts.available,
        assigned: counts.assigned,
        maintenance: counts.maintenance,
        retired: counts.retired,
        lostOrDamaged: data.lostOrDamaged,
        warrantyExpiring: data.warrantyExpiring,
        warrantyExpired: data.warrantyExpired,
      },
      statusOverview: statusOverview(statuses),
      byCategory: sortGroups(data.categories),
      byDepartment: sortGroups(data.departments),
      byLocation: sortGroups(data.locations),
      warranty: { ...data.warrantyBands, notRecorded: data.warrantyNotRecorded },
      procurement: {
        months: foldProcurement(data.purchaseDays, procurementMonths(today), costIncluded),
        withoutPurchaseDate: data.withoutPurchaseDate,
        costIncluded,
      },
      maintenance: data.maintenance === null ? null : maintenancePanel(data.maintenance),
    };
  }
}

function maintenancePanel(maintenance: {
  readonly statuses: readonly { readonly status: MaintenanceStatus; readonly count: number }[];
  readonly mine: number | null;
}): NonNullable<DashboardView['maintenance']> {
  const counts: Record<MaintenanceStatus, number> = {
    OPEN: 0,
    ASSIGNED: 0,
    IN_PROGRESS: 0,
    PENDING_PARTS: 0,
    COMPLETED: 0,
    CANCELLED: 0,
  };
  for (const row of maintenance.statuses) {
    counts[row.status] += row.count;
  }
  return {
    open: counts.OPEN,
    assigned: counts.ASSIGNED,
    inProgress: counts.IN_PROGRESS,
    pendingParts: counts.PENDING_PARTS,
    assignedToMe: maintenance.mine,
  };
}
