import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsDefined,
  ValidateBy,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  EXPECTED_UPDATED_AT_PROPERTY,
  SORT_DIRECTIONS,
  Trim,
  TrimOrNull,
} from '../../common/master-data';
import {
  ASSIGNMENT_STATUS_CODES,
  fromDbAssignmentStatus,
} from '../../assignments/assignment-rules';
import type { AssignmentStatusCode } from '../../assignments/assignment-rules';
import type { SortDirection } from '../../common/master-data';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import {
  ASSET_CONDITIONS,
  ASSET_STATUSES,
  COST_PATTERN,
  fromDbCondition,
  fromDbStatus,
} from '../asset-rules';
import type { AssetConditionCode, AssetStatusCode } from '../asset-rules';
import { EXPORT_COLUMNS, parseExportColumns } from '../asset-csv';
import { ASSET_SORT_FIELDS } from '../asset.repository';
import type { AssetEventRecord, AssetRecord, AssetSortField } from '../asset.repository';
import { readCustomValues } from '../custom-values';

export const MAX_ASSET_NAME_LENGTH = 200;
const MAX_SHORT_TEXT = 100;
const MAX_VENDOR_LENGTH = 200;
const MAX_LONG_TEXT = 2000;
export const MAX_REASON_LENGTH = 500;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * On registration an optional field may be left out. On an edit every field must be sent, null
 * to clear it, so a client that forgets a field cannot erase it by accident.
 */
type Mode = 'create' | 'edit';

function NullableField(mode: Mode): PropertyDecorator {
  return mode === 'create'
    ? IsOptional()
    : applyDecorators(
        ValidateIf((_object: object, value: unknown) => value !== null),
        IsDefined(),
      );
}

function OptionalText(mode: Mode, maxLength: number): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, maxLength }),
    TrimOrNull(),
    NullableField(mode),
    IsString(),
    MaxLength(maxLength),
  );
}

function OptionalDate(mode: Mode): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({ type: String, format: 'date', nullable: true, example: '2026-11-30' }),
    NullableField(mode),
    IsString(),
    Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' }),
    IsISO8601({ strict: true }),
  );
}

function OptionalId(mode: Mode): PropertyDecorator {
  return applyDecorators(
    ApiPropertyOptional({ type: String, format: 'uuid', nullable: true }),
    NullableField(mode),
    IsUUID(),
  );
}

function assetFields(mode: Mode) {
  class AssetFieldsDto {
    @ApiProperty({ example: 'Developer laptop', maxLength: MAX_ASSET_NAME_LENGTH })
    @Trim()
    @IsString()
    @IsNotEmpty()
    @MaxLength(MAX_ASSET_NAME_LENGTH)
    name!: string;

    @OptionalText(mode, MAX_SHORT_TEXT)
    manufacturer?: string | null;

    @OptionalText(mode, MAX_SHORT_TEXT)
    model?: string | null;

    @OptionalText(mode, MAX_SHORT_TEXT)
    serialNumber?: string | null;

    @OptionalText(mode, MAX_LONG_TEXT)
    description?: string | null;

    @OptionalDate(mode)
    purchaseDate?: string | null;

    @ApiPropertyOptional({
      type: String,
      nullable: true,
      example: '1250.00',
      description: 'A decimal string: up to 12 digits and 2 decimals, never a number.',
    })
    @NullableField(mode)
    @IsString()
    @Matches(COST_PATTERN, { message: '$property must be an amount such as 1250.00' })
    purchaseCost?: string | null;

    @OptionalText(mode, MAX_VENDOR_LENGTH)
    vendor?: string | null;

    @OptionalText(mode, MAX_SHORT_TEXT)
    invoiceNumber?: string | null;

    @OptionalDate(mode)
    warrantyStartDate?: string | null;

    @OptionalDate(mode)
    warrantyEndDate?: string | null;

    @OptionalText(mode, MAX_VENDOR_LENGTH)
    warrantyProvider?: string | null;

    @OptionalText(mode, MAX_SHORT_TEXT)
    warrantyReference?: string | null;

    @OptionalText(mode, MAX_LONG_TEXT)
    amcDetails?: string | null;

    @OptionalId(mode)
    locationId?: string | null;

    @OptionalId(mode)
    departmentId?: string | null;

    @ApiProperty({ enum: ASSET_CONDITIONS })
    @IsIn(ASSET_CONDITIONS)
    condition!: AssetConditionCode;

    @OptionalText(mode, MAX_LONG_TEXT)
    remarks?: string | null;
  }
  return AssetFieldsDto;
}

export class CreateAssetDto extends assetFields('create') {
  @ApiProperty({ format: 'uuid', description: 'Fixed at registration; it is part of the tag.' })
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: "Values for the category's custom fields.",
  })
  @IsOptional()
  @IsObject()
  customValues?: Record<string, unknown>;
}

export class UpdateAssetDto extends assetFields('edit') {
  @ApiProperty({ type: 'object', additionalProperties: true })
  @IsObject()
  customValues!: Record<string, unknown>;

  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class ChangeAssetStatusDto {
  @ApiProperty({ enum: ASSET_STATUSES, description: 'Only available ↔ lost is allowed here.' })
  @IsIn(ASSET_STATUSES)
  status!: AssetStatusCode;

  @ApiProperty({ maxLength: MAX_REASON_LENGTH, example: 'Left on a train' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON_LENGTH)
  reason!: string;

  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class ListAssetsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Part of the tag, name, serial number, manufacturer or model.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ASSET_STATUSES })
  @IsOptional()
  @IsIn(ASSET_STATUSES)
  status?: AssetStatusCode;

  @ApiPropertyOptional({ enum: ASSET_CONDITIONS })
  @IsOptional()
  @IsIn(ASSET_CONDITIONS)
  condition?: AssetConditionCode;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({ enum: ASSET_SORT_FIELDS, default: 'assetTag' })
  @IsOptional()
  @IsIn(ASSET_SORT_FIELDS)
  sortBy: AssetSortField = 'assetTag';

  @ApiPropertyOptional({ enum: SORT_DIRECTIONS, default: 'asc' })
  @IsOptional()
  @IsIn(SORT_DIRECTIONS)
  sortDirection: SortDirection = 'asc';
}

/** The list filters and sort, without paging, plus an optional column choice. */
export class ExportAssetsQueryDto extends OmitType(ListAssetsQueryDto, [
  'page',
  'pageSize',
] as const) {
  @ApiPropertyOptional({
    description: `Comma-separated columns, in the order wanted. Default: all. One of: ${EXPORT_COLUMNS.join(', ')}.`,
    example: 'assetTag,name,purchaseCost',
  })
  @IsOptional()
  @ValidateBy({
    name: 'isExportColumns',
    validator: {
      validate: (value: unknown) => typeof value === 'string' && parseExportColumns(value) !== null,
      defaultMessage: () => 'columns must be different known column names, separated by commas',
    },
  })
  columns?: string;
}

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

/** An employee as other records show them: id, code and name only. */
export class EmployeeReferenceDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly employeeCode: string;
  @ApiProperty() readonly fullName: string;

  constructor(employee: { id: string; employeeCode: string; fullName: string }) {
    this.id = employee.id;
    this.employeeCode = employee.employeeCode;
    this.fullName = employee.fullName;
  }
}

class ReferenceDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty()
  readonly name: string;

  constructor(reference: { id: string; name: string }) {
    this.id = reference.id;
    this.name = reference.name;
  }
}

class CategoryReferenceDto extends ReferenceDto {
  @ApiProperty({ example: 'LAPTOP' })
  readonly code: string;

  constructor(category: { id: string; code: string; name: string }) {
    super(category);
    this.code = category.code;
  }
}

/** The open assignment of an asset: who holds it and at what stage (M4). */
export class CurrentAssignmentDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ enum: ASSIGNMENT_STATUS_CODES }) readonly status: AssignmentStatusCode;
  @ApiProperty({ type: EmployeeReferenceDto }) readonly employee: EmployeeReferenceDto;

  constructor(assignment: AssetRecord['assignments'][number]) {
    this.id = assignment.id;
    this.status = fromDbAssignmentStatus(assignment.status);
    this.employee = new EmployeeReferenceDto(assignment.employee);
  }
}

export class AssetResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ example: 'AST-LAPTOP-000001' }) readonly assetTag: string;
  @ApiProperty() readonly name: string;
  @ApiProperty({ type: CategoryReferenceDto }) readonly category: CategoryReferenceDto;
  @ApiProperty({ type: String, nullable: true }) readonly manufacturer: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly model: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly serialNumber: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly description: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly purchaseDate:
    string | null;
  @ApiProperty({ type: String, nullable: true, example: '1250.00' }) readonly purchaseCost:
    string | null;
  @ApiProperty({ type: String, nullable: true }) readonly vendor: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly invoiceNumber: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly warrantyStartDate:
    string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly warrantyEndDate:
    string | null;
  @ApiProperty({ type: String, nullable: true }) readonly warrantyProvider: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly warrantyReference: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly amcDetails: string | null;
  @ApiProperty({ type: Number, nullable: true }) readonly usefulLifeYears: number | null;
  @ApiProperty({ type: String, nullable: true, example: '200.00' }) readonly residualValue:
    string | null;
  @ApiProperty({ type: ReferenceDto, nullable: true }) readonly location: ReferenceDto | null;
  @ApiProperty({ type: ReferenceDto, nullable: true }) readonly department: ReferenceDto | null;
  @ApiProperty({ enum: ASSET_CONDITIONS }) readonly condition: AssetConditionCode;
  @ApiProperty({ enum: ASSET_STATUSES }) readonly status: AssetStatusCode;
  @ApiProperty({ type: String, nullable: true }) readonly remarks: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true }) readonly customValues: Record<
    string,
    string | number | boolean
  >;
  @ApiProperty({ type: CurrentAssignmentDto, nullable: true })
  readonly currentAssignment: CurrentAssignmentDto | null;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The newest clean image, for the view route; null when there is none to show you.',
  })
  readonly photoDocumentId: string | null;
  @ApiProperty({ format: 'date-time' }) readonly createdAt: string;
  @ApiProperty({ format: 'date-time', description: 'Send back as expectedUpdatedAt on edits.' })
  readonly updatedAt: string;

  constructor(asset: AssetRecord) {
    this.id = asset.id;
    this.assetTag = asset.assetTag;
    this.name = asset.name;
    this.category = new CategoryReferenceDto(asset.category);
    this.manufacturer = asset.manufacturer;
    this.model = asset.model;
    this.serialNumber = asset.serialNumber;
    this.description = asset.description;
    this.purchaseDate = dateOnly(asset.purchaseDate);
    this.purchaseCost = asset.purchaseCost === null ? null : asset.purchaseCost.toFixed(2);
    this.vendor = asset.vendor;
    this.invoiceNumber = asset.invoiceNumber;
    this.warrantyStartDate = dateOnly(asset.warrantyStartDate);
    this.warrantyEndDate = dateOnly(asset.warrantyEndDate);
    this.warrantyProvider = asset.warrantyProvider;
    this.warrantyReference = asset.warrantyReference;
    this.amcDetails = asset.amcDetails;
    this.usefulLifeYears = asset.usefulLifeYears;
    this.residualValue = asset.residualValue === null ? null : asset.residualValue.toFixed(2);
    this.location = asset.location === null ? null : new ReferenceDto(asset.location);
    this.department = asset.department === null ? null : new ReferenceDto(asset.department);
    this.condition = fromDbCondition(asset.condition);
    this.status = fromDbStatus(asset.status);
    this.remarks = asset.remarks;
    this.customValues = readCustomValues(asset.customValues);
    const open = asset.assignments[0];
    this.currentAssignment = open === undefined ? null : new CurrentAssignmentDto(open);
    this.photoDocumentId = asset.documents[0]?.id ?? null;
    this.createdAt = asset.createdAt.toISOString();
    this.updatedAt = asset.updatedAt.toISOString();
  }
}

export class AssetListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [AssetResponseDto] })
  readonly items: AssetResponseDto[];

  constructor(request: PageRequest, result: PageResult<AssetRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((asset) => new AssetResponseDto(asset));
  }
}

export class AssetHistoryEntryDto {
  @ApiProperty({ enum: ASSET_STATUSES, nullable: true, type: String })
  readonly fromStatus: AssetStatusCode | null;

  @ApiProperty({ enum: ASSET_STATUSES })
  readonly toStatus: AssetStatusCode;

  @ApiProperty({ type: String, nullable: true })
  readonly reason: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Who made the change.' })
  readonly actorEmail: string | null;

  @ApiProperty({ format: 'date-time' })
  readonly createdAt: string;

  constructor(event: AssetEventRecord) {
    this.fromStatus = event.fromStatus === null ? null : fromDbStatus(event.fromStatus);
    this.toStatus = fromDbStatus(event.toStatus);
    this.reason = event.reason;
    this.actorEmail = event.actor.email;
    this.createdAt = event.createdAt.toISOString();
  }
}
