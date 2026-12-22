// Shapes of the API responses the web app reads. They mirror the API's response DTOs.

export interface ApiErrorBody {
  readonly code: string;
  readonly message: string;
  readonly traceId: string;
  readonly details?: readonly string[];
}

export interface PageMeta {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly totalPages: number;
}

export interface Page<Item> extends PageMeta {
  readonly items: readonly Item[];
}

export interface RoleSummary {
  readonly code: string;
  readonly name: string;
}

export interface CurrentUser {
  readonly id: string;
  readonly email: string;
  readonly mustChangePassword: boolean;
  readonly roles: readonly RoleSummary[];
  readonly permissions: readonly string[];
  readonly employee: {
    readonly id: string;
    readonly employeeCode: string;
    readonly fullName: string;
    readonly departmentId: string | null;
    readonly departmentName: string | null;
  } | null;
}

export interface UserEmployee {
  readonly id: string;
  readonly employeeCode: string;
  readonly fullName: string;
  readonly designation: string | null;
  readonly contactNumber: string | null;
  readonly departmentId: string | null;
  readonly departmentName: string | null;
}

export interface User {
  readonly id: string;
  readonly email: string;
  readonly isActive: boolean;
  readonly mustChangePassword: boolean;
  readonly isLocked: boolean;
  readonly lastLoginAt: string | null;
  readonly roles: readonly RoleSummary[];
  readonly employee: UserEmployee | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Role extends RoleSummary {
  readonly isSystem: boolean;
  readonly permissions: readonly { readonly code: string; readonly description: string }[];
}

export interface NamedReference {
  readonly id: string;
  readonly name: string;
}

export interface Department {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly managerEmployeeId: string | null;
  readonly managerName: string | null;
  readonly activeEmployeeCount: number;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Location {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly address: string | null;
  readonly activeEmployeeCount: number;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type CustomFieldType = 'text' | 'number' | 'date' | 'boolean';

export interface CustomFieldDefinition {
  readonly key: string;
  readonly label: string;
  readonly type: CustomFieldType;
  readonly required: boolean;
}

export interface AssetCategory {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string | null;
  readonly customFieldDefinitions: readonly CustomFieldDefinition[];
  readonly defaultUsefulLifeYears: number | null;
  readonly defaultResidualPercent: string | null;
  readonly isSystem: boolean;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface Employee {
  readonly id: string;
  readonly employeeCode: string;
  readonly fullName: string;
  readonly email: string;
  readonly contactNumber: string | null;
  readonly designation: string | null;
  readonly department: NamedReference | null;
  readonly location: NamedReference | null;
  readonly reportingManager: NamedReference | null;
  readonly userId: string | null;
  readonly userEmail: string | null;
  readonly isActive: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface OrganizationSettings {
  readonly name: string;
  readonly currency: string;
  readonly timeZone: string;
  readonly assetTagPrefix: string;
  readonly allocationApprovalEnabled: boolean;
  readonly warrantyReminderDays: readonly number[];
  readonly updatedAt: string;
}

/** The organization logo; `url` is same-origin and changes whenever the logo does. */
export interface OrganizationLogo {
  readonly url: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly uploadedAt: string;
}

/** Public: read by the sign-in page and the sidebar. */
export interface Branding {
  readonly logo: OrganizationLogo | null;
}

export type AssetStatus =
  'available' | 'reserved' | 'assigned' | 'pending_inspection' | 'maintenance' | 'retired' | 'lost';

export type AssetCondition = 'new' | 'good' | 'fair' | 'damaged';

export type AssignmentStatus =
  | 'pending_approval'
  | 'pending_acknowledgement'
  | 'active'
  | 'rejected'
  | 'cancelled'
  | 'returned'
  | 'transferred';

export interface EmployeeReference {
  readonly id: string;
  readonly employeeCode: string;
  readonly fullName: string;
}

/** The asset's open assignment: who holds it, and at what stage. */
export interface CurrentAssignment {
  readonly id: string;
  readonly status: AssignmentStatus;
  readonly employee: EmployeeReference;
}

export interface Assignment {
  readonly id: string;
  readonly status: AssignmentStatus;
  readonly asset: { readonly id: string; readonly assetTag: string; readonly name: string };
  readonly employee: EmployeeReference;
  readonly allocatedOn: string;
  readonly condition: AssetCondition;
  readonly remarks: string | null;
  readonly allocatedBy: string | null;
  readonly allocatedAt: string;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly decisionReason: string | null;
  readonly acknowledgedAt: string | null;
  readonly cancelledBy: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly updatedAt: string;
}

export interface Asset {
  readonly id: string;
  readonly assetTag: string;
  readonly name: string;
  readonly category: { readonly id: string; readonly code: string; readonly name: string };
  readonly manufacturer: string | null;
  readonly model: string | null;
  readonly serialNumber: string | null;
  readonly description: string | null;
  readonly purchaseDate: string | null;
  readonly purchaseCost: string | null;
  readonly vendor: string | null;
  readonly invoiceNumber: string | null;
  readonly warrantyStartDate: string | null;
  readonly warrantyEndDate: string | null;
  readonly warrantyProvider: string | null;
  readonly warrantyReference: string | null;
  readonly amcDetails: string | null;
  readonly usefulLifeYears: number | null;
  readonly residualValue: string | null;
  readonly location: NamedReference | null;
  readonly department: NamedReference | null;
  readonly condition: AssetCondition;
  readonly status: AssetStatus;
  readonly remarks: string | null;
  readonly customValues: Readonly<Record<string, string | number | boolean>>;
  readonly currentAssignment: CurrentAssignment | null;
  /** The newest clean image (DOC-7); null without one, or when the caller may not see it. */
  readonly photoDocumentId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AssetHistoryEntry {
  readonly fromStatus: AssetStatus | null;
  readonly toStatus: AssetStatus;
  readonly reason: string | null;
  readonly actorEmail: string | null;
  readonly createdAt: string;
}

export interface AssetDocument {
  readonly id: string;
  readonly kind: 'invoice' | 'document' | 'image' | 'service_report';
  readonly name: string;
  readonly contentType: string;
  readonly sizeBytes: number;
  readonly scanStatus: 'quarantined' | 'clean' | 'infected';
  readonly uploadedBy: string | null;
  readonly uploadedAt: string;
}

export type ReturnStatus = 'pending_inspection' | 'completed';

/** 'retired' is recorded only when retirement closes a waiting return (RTR-1). */
export type InspectionOutcome = 'available' | 'maintenance' | 'lost' | 'retired';

export interface AssetReturn {
  readonly id: string;
  readonly status: ReturnStatus;
  readonly assignmentId: string;
  readonly asset: { readonly id: string; readonly assetTag: string; readonly name: string };
  readonly employee: EmployeeReference;
  readonly returnedOn: string;
  readonly condition: AssetCondition;
  readonly missingItems: string | null;
  readonly damageNotes: string | null;
  readonly remarks: string | null;
  readonly processedBy: string | null;
  readonly processedAt: string;
  readonly inspectionOutcome: InspectionOutcome | null;
  readonly inspectionCondition: AssetCondition | null;
  readonly inspectionNotes: string | null;
  readonly inspectedBy: string | null;
  readonly inspectedAt: string | null;
  readonly acknowledgedAt: string | null;
  readonly updatedAt: string;
}

export type TransferKind = 'employee' | 'department' | 'location';

export type TransferStatus =
  'pending_approval' | 'pending_acknowledgement' | 'completed' | 'rejected' | 'cancelled';

export interface PlaceReference {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** A move between employees, departments or locations (REQ Module 8). */
export interface Transfer {
  readonly id: string;
  readonly kind: TransferKind;
  readonly status: TransferStatus;
  readonly asset: { readonly id: string; readonly assetTag: string; readonly name: string };
  readonly fromEmployee: EmployeeReference | null;
  readonly toEmployee: EmployeeReference | null;
  readonly fromDepartment: PlaceReference | null;
  readonly toDepartment: PlaceReference | null;
  readonly fromLocation: PlaceReference | null;
  readonly toLocation: PlaceReference | null;
  readonly fromAssignmentId: string | null;
  readonly toAssignmentId: string | null;
  readonly transferDate: string;
  readonly reason: string;
  readonly requestedBy: string | null;
  readonly requestedAt: string;
  readonly decidedBy: string | null;
  readonly decidedAt: string | null;
  readonly decisionReason: string | null;
  readonly acknowledgedAt: string | null;
  readonly cancelledBy: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly completedAt: string | null;
  readonly updatedAt: string;
}

export type ExpiryState = 'active' | 'expiring' | 'expired';

/** Counted from today in the organization's time zone; reminderDay is the interval reached. */
export interface Expiry {
  readonly state: ExpiryState;
  readonly daysLeft: number;
  readonly reminderDay: number | null;
}

export interface AssetReference {
  readonly id: string;
  readonly assetTag: string;
  readonly name: string;
}

export interface AmcContract {
  readonly id: string;
  readonly assetId: string;
  readonly vendor: string;
  readonly contractReference: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly cost: string | null;
  readonly notes: string | null;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly expiry: Expiry;
}

export interface AssetWarranty {
  readonly warranty: {
    readonly provider: string | null;
    readonly reference: string | null;
    readonly startDate: string | null;
    readonly endDate: string | null;
    readonly expiry: Expiry | null;
  };
  readonly contracts: readonly AmcContract[];
}

export interface WarrantyItem {
  readonly asset: AssetReference;
  readonly warrantyProvider: string | null;
  readonly warrantyReference: string | null;
  readonly warrantyEndDate: string;
  readonly expiry: Expiry;
}

export interface AmcItem {
  readonly id: string;
  readonly asset: AssetReference;
  readonly vendor: string;
  readonly contractReference: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly expiry: Expiry;
}

export type MaintenancePriority = 'low' | 'medium' | 'high' | 'critical';

export type MaintenanceStatus =
  'open' | 'assigned' | 'in_progress' | 'pending_parts' | 'completed' | 'cancelled';

/** A repair ticket for one asset (REQ Module 10). */
export interface MaintenanceRequest {
  readonly id: string;
  readonly asset: {
    readonly id: string;
    readonly assetTag: string;
    readonly name: string;
    readonly status: AssetStatus;
  };
  readonly issueDescription: string;
  readonly priority: MaintenancePriority;
  readonly status: MaintenanceStatus;
  readonly assignedTo: { readonly id: string; readonly email: string } | null;
  readonly serviceProvider: string | null;
  readonly repairCost: string | null;
  readonly startDate: string | null;
  readonly completionDate: string | null;
  readonly priorAssetStatus: AssetStatus | null;
  readonly resolutionNotes: string | null;
  readonly cancelReason: string | null;
  readonly raisedBy: { readonly id: string; readonly email: string };
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface MaintenanceEvent {
  readonly fromStatus: MaintenanceStatus | null;
  readonly toStatus: MaintenanceStatus;
  readonly note: string | null;
  readonly actor: string | null;
  readonly createdAt: string;
}

export interface Technician {
  readonly id: string;
  readonly email: string;
  readonly fullName: string | null;
}

export type DisposalMethod =
  'sold' | 'donated' | 'recycled' | 'scrapped' | 'returned_to_vendor' | 'other';

export interface AssetRetirement {
  readonly assetId: string;
  readonly reason: string;
  readonly retirementDate: string;
  readonly disposalMethod: DisposalMethod | null;
  readonly disposalDate: string | null;
  readonly disposalValue: string | null;
  readonly notes: string | null;
  readonly retiredBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type LifecycleStage =
  | 'procurement'
  | 'registration'
  | 'available'
  | 'allocation'
  | 'active_usage'
  | 'maintenance'
  | 'return'
  | 'reallocation'
  | 'retirement';

export interface AssetLifecycle {
  readonly currentStage: LifecycleStage | null;
  readonly stages: readonly { readonly stage: LifecycleStage; readonly reachedAt: string | null }[];
}

export type DepreciationMissing = 'purchaseCost' | 'purchaseDate' | 'usefulLifeYears';

export interface DepreciationYear {
  readonly year: number;
  readonly startDate: string;
  readonly endDate: string;
  readonly depreciation: string;
  readonly closingBookValue: string;
}

/** Straight-line figures, calculated by the API on read (DEP-1). */
export interface AssetDepreciation {
  readonly assetId: string;
  readonly usefulLifeYears: number | null;
  readonly residualValue: string | null;
  readonly configured: boolean;
  readonly missing: readonly DepreciationMissing[];
  readonly purchaseCost: string | null;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly asOf: string | null;
  readonly monthsElapsed: number | null;
  readonly annualDepreciation: string | null;
  readonly accumulatedDepreciation: string | null;
  readonly bookValue: string | null;
  readonly fullyDepreciated: boolean | null;
  readonly schedule: readonly DepreciationYear[];
  readonly updatedAt: string;
}

export type LicenseType = 'subscription' | 'perpetual';
export type LicenseState = 'active' | 'expiring' | 'expired' | 'closed';

export interface SoftwareLicense {
  readonly id: string;
  readonly name: string;
  readonly publisher: string | null;
  readonly vendor: string | null;
  readonly type: LicenseType;
  readonly totalSeats: number;
  readonly usedSeats: number;
  readonly startDate: string | null;
  readonly expiryDate: string | null;
  readonly cost: string | null;
  readonly invoiceNumber: string | null;
  /** Where the licence key is kept, never the key. */
  readonly keyReference: string | null;
  readonly notes: string | null;
  readonly isClosed: boolean;
  readonly state: LicenseState;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface LicenseSeat {
  readonly id: string;
  readonly employee: EmployeeReference;
  readonly assignedAt: string;
  readonly releasedAt: string | null;
}

/** A licence as its holder sees it. */
export interface MyLicense {
  readonly id: string;
  readonly name: string;
  readonly publisher: string | null;
  readonly type: LicenseType;
  readonly expiryDate: string | null;
  readonly state: LicenseState;
  readonly assignedAt: string;
}

export type NotificationType =
  | 'asset_allocated'
  | 'asset_returned'
  | 'asset_transferred'
  | 'maintenance_created'
  | 'maintenance_completed'
  | 'asset_retired'
  | 'warranty_expiry'
  | 'amc_expiry'
  | 'license_expiry';

export type NotificationEntityType =
  | 'asset'
  | 'assignment'
  | 'return'
  | 'transfer'
  | 'maintenance_request'
  | 'amc_contract'
  | 'software_license';

export interface Notification {
  readonly id: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly message: string;
  readonly assetId: string | null;
  readonly entityType: NotificationEntityType | null;
  readonly entityId: string | null;
  readonly readAt: string | null;
  readonly createdAt: string;
}

export interface Count {
  readonly count: number;
}

export type DashboardScope = 'organization' | 'department' | 'own';

export interface DashboardGroup {
  readonly id: string | null;
  readonly name: string | null;
  readonly count: number;
}

export interface Dashboard {
  readonly scope: DashboardScope;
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
  readonly statusOverview: readonly { readonly status: AssetStatus; readonly count: number }[];
  readonly byCategory: readonly DashboardGroup[];
  readonly byDepartment: readonly DashboardGroup[];
  readonly byLocation: readonly DashboardGroup[];
  readonly warranty: {
    readonly expired: number;
    readonly days0To30: number;
    readonly days31To60: number;
    readonly days61To90: number;
    readonly over90: number;
    readonly notRecorded: number;
  };
  readonly procurement: {
    readonly months: readonly {
      readonly month: string;
      readonly count: number;
      readonly totalCost: string | null;
    }[];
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

/** How a report cell is shown: money in the organization currency, dates as calendar days. */
export type ReportColumnType = 'text' | 'date' | 'money' | 'number';

export interface ReportColumn {
  readonly key: string;
  readonly label: string;
  readonly type: ReportColumnType;
}

export interface ReportSummary {
  readonly id: string;
  readonly title: string;
  /** What the date filter applies to in this report. */
  readonly dateFilter: string;
  readonly columns: readonly ReportColumn[];
}

export type ReportCell = string | number | null;

export interface ReportPage extends ReportSummary, PageMeta {
  readonly rows: readonly Readonly<Record<string, ReportCell>>[];
}

export type AuditOutcome = 'success' | 'failure';

/** A JSON value as the audit log stores it in `metadata`. */
export type AuditJson =
  string | number | boolean | null | readonly AuditJson[] | { readonly [key: string]: AuditJson };

export interface AuditLogEntry {
  readonly id: string;
  readonly createdAt: string;
  /** Null for system actions, such as the daily expiry job. */
  readonly actor: { readonly id: string; readonly email: string } | null;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly outcome: AuditOutcome;
  readonly ipAddress: string | null;
  readonly traceId: string | null;
  readonly metadata: AuditJson;
}
