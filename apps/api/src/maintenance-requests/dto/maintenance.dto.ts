import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { ASSET_CONDITIONS, COST_PATTERN, fromDbStatus } from '../../assets/asset-rules';
import type { AssetConditionCode } from '../../assets/asset-rules';
import { EXPECTED_UPDATED_AT_PROPERTY, Trim, TrimOrNull } from '../../common/master-data';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import {
  fromDbMaintenancePriority,
  fromDbMaintenanceStatus,
  MAINTENANCE_PRIORITIES,
  MAINTENANCE_STATUS_CODES,
} from '../maintenance-rules';
import type { MaintenancePriorityCode, MaintenanceStatusCode } from '../maintenance-rules';
import type {
  MaintenanceEventRecord,
  MaintenanceRecord,
  Technician,
} from '../maintenance.repository';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ISSUE = 2000;
const MAX_NOTES = 2000;
const MAX_PROVIDER = 200;
const MAX_REASON = 500;
export const SERVICE_DOCUMENT_KINDS = ['service_report', 'invoice'] as const;
export type ServiceDocumentKind = (typeof SERVICE_DOCUMENT_KINDS)[number];

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

const RequiredText = (maxLength: number): PropertyDecorator =>
  applyDecorators(
    ApiProperty({ maxLength }),
    Trim(),
    IsString(),
    IsNotEmpty(),
    MaxLength(maxLength),
  );

const Cost = (): PropertyDecorator =>
  applyDecorators(
    IsString(),
    Matches(COST_PATTERN, { message: '$property must be an amount such as 1250.00' }),
  );

/**
 * Status, requester, technician, dates and prior status are never accepted here (T106):
 * unknown fields fail.
 */
export class CreateMaintenanceRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  assetId!: string;

  @RequiredText(MAX_ISSUE)
  issueDescription!: string;

  @ApiProperty({ enum: MAINTENANCE_PRIORITIES })
  @IsIn(MAINTENANCE_PRIORITIES)
  priority!: MaintenancePriorityCode;
}

export class AssignMaintenanceDto {
  @ApiProperty({ format: 'uuid', description: 'A user who holds maintenance.work.' })
  @IsUUID()
  technicianId!: string;
}

export class MaintenanceNoteDto {
  @ApiPropertyOptional({ maxLength: MAX_REASON })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  note?: string;
}

export class CancelMaintenanceDto {
  @RequiredText(MAX_REASON)
  reason!: string;
}

export class CompleteMaintenanceDto {
  @ApiProperty({ type: String, format: 'date', example: '2026-12-14' })
  @IsString()
  @Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  completionDate!: string;

  @RequiredText(MAX_NOTES)
  resolutionNotes!: string;

  @ApiPropertyOptional({ type: String, example: '1250.00' })
  @IsOptional()
  @Cost()
  repairCost?: string;

  @ApiPropertyOptional({ maxLength: MAX_PROVIDER })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_PROVIDER)
  serviceProvider?: string;

  @ApiPropertyOptional({
    enum: ASSET_CONDITIONS,
    description: "The asset's condition after repair.",
  })
  @IsOptional()
  @IsIn(ASSET_CONDITIONS)
  condition?: AssetConditionCode;
}

/** Every field must be sent; null clears the provider or cost. */
export class UpdateMaintenanceDto {
  @ApiProperty({ enum: MAINTENANCE_PRIORITIES })
  @IsIn(MAINTENANCE_PRIORITIES)
  priority!: MaintenancePriorityCode;

  @ApiProperty({ type: String, nullable: true, maxLength: MAX_PROVIDER })
  @TrimOrNull()
  @ValidateIf((_object: object, value: unknown) => value !== null)
  @IsDefined()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_PROVIDER)
  serviceProvider!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '1250.00' })
  @ValidateIf((_object: object, value: unknown) => value !== null)
  @IsDefined()
  @Cost()
  repairCost!: string | null;

  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class ListMaintenanceQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: MAINTENANCE_STATUS_CODES })
  @IsOptional()
  @IsIn(MAINTENANCE_STATUS_CODES)
  status?: MaintenanceStatusCode;

  @ApiPropertyOptional({ enum: MAINTENANCE_PRIORITIES })
  @IsOptional()
  @IsIn(MAINTENANCE_PRIORITIES)
  priority?: MaintenancePriorityCode;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assetId?: string;

  @ApiPropertyOptional({ description: 'Only requests assigned to you.' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  assignedToMe?: boolean;
}

export class UploadServiceDocumentDto {
  @ApiProperty({ enum: SERVICE_DOCUMENT_KINDS })
  @IsIn(SERVICE_DOCUMENT_KINDS)
  kind!: ServiceDocumentKind;
}

class MaintenanceAssetDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly assetTag: string;
  @ApiProperty() readonly name: string;
  @ApiProperty() readonly status: string;

  constructor(asset: MaintenanceRecord['asset']) {
    this.id = asset.id;
    this.assetTag = asset.assetTag;
    this.name = asset.name;
    this.status = fromDbStatus(asset.status);
  }
}

export class UserReferenceDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly email: string;

  constructor(user: { id: string; email: string }) {
    this.id = user.id;
    this.email = user.email;
  }
}

export class MaintenanceResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ type: MaintenanceAssetDto }) readonly asset: MaintenanceAssetDto;
  @ApiProperty() readonly issueDescription: string;
  @ApiProperty({ enum: MAINTENANCE_PRIORITIES }) readonly priority: MaintenancePriorityCode;
  @ApiProperty({ enum: MAINTENANCE_STATUS_CODES }) readonly status: MaintenanceStatusCode;
  @ApiProperty({ type: UserReferenceDto, nullable: true })
  readonly assignedTo: UserReferenceDto | null;
  @ApiProperty({ type: String, nullable: true }) readonly serviceProvider: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly repairCost: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  readonly startDate: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  readonly completionDate: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly priorAssetStatus: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly resolutionNotes: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly cancelReason: string | null;
  @ApiProperty({ type: UserReferenceDto }) readonly raisedBy: UserReferenceDto;
  @ApiProperty({ format: 'date-time' }) readonly createdAt: string;
  @ApiProperty({ format: 'date-time' }) readonly updatedAt: string;

  constructor(record: MaintenanceRecord) {
    this.id = record.id;
    this.asset = new MaintenanceAssetDto(record.asset);
    this.issueDescription = record.issueDescription;
    this.priority = fromDbMaintenancePriority(record.priority);
    this.status = fromDbMaintenanceStatus(record.status);
    this.assignedTo = record.assignedTo === null ? null : new UserReferenceDto(record.assignedTo);
    this.serviceProvider = record.serviceProvider;
    this.repairCost = record.repairCost === null ? null : record.repairCost.toFixed(2);
    this.startDate = dateOnly(record.startDate);
    this.completionDate = dateOnly(record.completionDate);
    this.priorAssetStatus =
      record.priorAssetStatus === null ? null : fromDbStatus(record.priorAssetStatus);
    this.resolutionNotes = record.resolutionNotes;
    this.cancelReason = record.cancelReason;
    this.raisedBy = new UserReferenceDto(record.raisedBy);
    this.createdAt = record.createdAt.toISOString();
    this.updatedAt = record.updatedAt.toISOString();
  }
}

export class MaintenanceListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [MaintenanceResponseDto] }) readonly items: MaintenanceResponseDto[];

  constructor(request: PageRequest, result: PageResult<MaintenanceRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((item) => new MaintenanceResponseDto(item));
  }
}

export class MaintenanceEventDto {
  @ApiProperty({ enum: MAINTENANCE_STATUS_CODES, nullable: true })
  readonly fromStatus: MaintenanceStatusCode | null;
  @ApiProperty({ enum: MAINTENANCE_STATUS_CODES }) readonly toStatus: MaintenanceStatusCode;
  @ApiProperty({ type: String, nullable: true }) readonly note: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly actor: string | null;
  @ApiProperty({ format: 'date-time' }) readonly createdAt: string;

  constructor(event: MaintenanceEventRecord) {
    this.fromStatus = event.fromStatus === null ? null : fromDbMaintenanceStatus(event.fromStatus);
    this.toStatus = fromDbMaintenanceStatus(event.toStatus);
    this.note = event.note;
    this.actor = event.actor.email;
    this.createdAt = event.createdAt.toISOString();
  }
}

export class TechnicianDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly email: string;
  @ApiProperty({ type: String, nullable: true }) readonly fullName: string | null;

  constructor(technician: Technician) {
    this.id = technician.id;
    this.email = technician.email;
    this.fullName = technician.fullName;
  }
}
