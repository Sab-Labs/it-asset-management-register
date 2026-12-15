import { ApiProperty } from '@nestjs/swagger';
import { ASSET_STATUSES } from '../../assets/asset-rules';
import type { AssetStatusCode } from '../../assets/asset-rules';
import type { NamedCount, ProcurementMonth, StatusCount } from '../dashboard-rules';
import type { DashboardScopeName, DashboardView } from '../use-cases/dashboard-queries.use-case';

export class DashboardSummaryDto {
  @ApiProperty() readonly total: number;
  @ApiProperty() readonly available: number;
  @ApiProperty() readonly assigned: number;
  @ApiProperty() readonly maintenance: number;
  @ApiProperty() readonly retired: number;
  @ApiProperty({ description: 'Non-retired assets with status Lost or condition Damaged.' })
  readonly lostOrDamaged: number;
  @ApiProperty({ description: 'Non-retired; warranty ends within the longest reminder interval.' })
  readonly warrantyExpiring: number;
  @ApiProperty({ description: 'Non-retired; warranty ended before today.' })
  readonly warrantyExpired: number;

  constructor(summary: DashboardView['summary']) {
    this.total = summary.total;
    this.available = summary.available;
    this.assigned = summary.assigned;
    this.maintenance = summary.maintenance;
    this.retired = summary.retired;
    this.lostOrDamaged = summary.lostOrDamaged;
    this.warrantyExpiring = summary.warrantyExpiring;
    this.warrantyExpired = summary.warrantyExpired;
  }
}

export class StatusCountDto {
  @ApiProperty({ enum: ASSET_STATUSES }) readonly status: AssetStatusCode;
  @ApiProperty() readonly count: number;

  constructor(row: StatusCount) {
    this.status = row.status;
    this.count = row.count;
  }
}

export class GroupCountDto {
  @ApiProperty({ type: String, nullable: true, description: 'Null groups assets with none set.' })
  readonly id: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly name: string | null;
  @ApiProperty() readonly count: number;

  constructor(group: NamedCount) {
    this.id = group.id;
    this.name = group.name;
    this.count = group.count;
  }
}

export class WarrantyBandsDto {
  @ApiProperty() readonly expired: number;
  @ApiProperty() readonly days0To30: number;
  @ApiProperty() readonly days31To60: number;
  @ApiProperty() readonly days61To90: number;
  @ApiProperty() readonly over90: number;
  @ApiProperty() readonly notRecorded: number;

  constructor(bands: DashboardView['warranty']) {
    this.expired = bands.expired;
    this.days0To30 = bands.days0To30;
    this.days31To60 = bands.days31To60;
    this.days61To90 = bands.days61To90;
    this.over90 = bands.over90;
    this.notRecorded = bands.notRecorded;
  }
}

export class ProcurementMonthDto {
  @ApiProperty({ example: '2026-12' }) readonly month: string;
  @ApiProperty() readonly count: number;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '1250.00',
    description: 'Only for organization-wide scope.',
  })
  readonly totalCost: string | null;

  constructor(month: ProcurementMonth) {
    this.month = month.month;
    this.count = month.count;
    this.totalCost = month.totalCost;
  }
}

export class ProcurementDto {
  @ApiProperty({ type: [ProcurementMonthDto] }) readonly months: ProcurementMonthDto[];
  @ApiProperty() readonly withoutPurchaseDate: number;
  @ApiProperty() readonly costIncluded: boolean;

  constructor(procurement: DashboardView['procurement']) {
    this.months = procurement.months.map((month) => new ProcurementMonthDto(month));
    this.withoutPurchaseDate = procurement.withoutPurchaseDate;
    this.costIncluded = procurement.costIncluded;
  }
}

export class MaintenancePanelDto {
  @ApiProperty() readonly open: number;
  @ApiProperty() readonly assigned: number;
  @ApiProperty() readonly inProgress: number;
  @ApiProperty() readonly pendingParts: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Only for people who work on tickets.',
  })
  readonly assignedToMe: number | null;

  constructor(panel: NonNullable<DashboardView['maintenance']>) {
    this.open = panel.open;
    this.assigned = panel.assigned;
    this.inProgress = panel.inProgress;
    this.pendingParts = panel.pendingParts;
    this.assignedToMe = panel.assignedToMe;
  }
}

export class DashboardResponseDto {
  @ApiProperty({ enum: ['organization', 'department', 'own'] }) readonly scope: DashboardScopeName;
  @ApiProperty({ example: '2026-12-15', description: 'Today in the organization time zone.' })
  readonly asOf: string;
  @ApiProperty({ example: 'USD' }) readonly currency: string;
  @ApiProperty() readonly summary: DashboardSummaryDto;
  @ApiProperty({ type: [StatusCountDto] }) readonly statusOverview: StatusCountDto[];
  @ApiProperty({ type: [GroupCountDto] }) readonly byCategory: GroupCountDto[];
  @ApiProperty({ type: [GroupCountDto] }) readonly byDepartment: GroupCountDto[];
  @ApiProperty({ type: [GroupCountDto] }) readonly byLocation: GroupCountDto[];
  @ApiProperty() readonly warranty: WarrantyBandsDto;
  @ApiProperty() readonly procurement: ProcurementDto;
  @ApiProperty({ type: MaintenancePanelDto, nullable: true })
  readonly maintenance: MaintenancePanelDto | null;

  constructor(view: DashboardView) {
    this.scope = view.scope;
    this.asOf = view.asOf;
    this.currency = view.currency;
    this.summary = new DashboardSummaryDto(view.summary);
    this.statusOverview = view.statusOverview.map((row) => new StatusCountDto(row));
    this.byCategory = view.byCategory.map((group) => new GroupCountDto(group));
    this.byDepartment = view.byDepartment.map((group) => new GroupCountDto(group));
    this.byLocation = view.byLocation.map((group) => new GroupCountDto(group));
    this.warranty = new WarrantyBandsDto(view.warranty);
    this.procurement = new ProcurementDto(view.procurement);
    this.maintenance = view.maintenance === null ? null : new MaintenancePanelDto(view.maintenance);
  }
}
