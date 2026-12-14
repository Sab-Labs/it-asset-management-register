import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDefined,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { COST_PATTERN } from '../../assets/asset-rules';
import { EXPECTED_UPDATED_AT_PROPERTY, Trim, TrimOrNull } from '../../common/master-data';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import type {
  AssetWarrantyRecord,
  ContractEndingRecord,
  ContractRecord,
  WarrantyEndingRecord,
} from '../warranty.repository';
import type { Expiry, ExpiryState } from '../warranty-rules';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_VENDOR_LENGTH = 200;
const MAX_REFERENCE_LENGTH = 100;
const MAX_NOTES_LENGTH = 1000;
const EXPIRY_STATES: readonly ExpiryState[] = ['active', 'expiring', 'expired'];
export const WARRANTY_VIEW_STATES = ['expiring', 'expired'] as const;
export const AMC_VIEW_STATES = ['due', 'expired'] as const;

export function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

const RequiredText = (maxLength: number): PropertyDecorator =>
  applyDecorators(
    ApiProperty({ maxLength }),
    Trim(),
    IsString(),
    IsNotEmpty(),
    MaxLength(maxLength),
  );

const RequiredDate = (): PropertyDecorator =>
  applyDecorators(
    ApiProperty({ type: String, format: 'date', example: '2026-12-31' }),
    IsString(),
    Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' }),
    IsISO8601({ strict: true }),
  );

/** Optional on create; on edit it must be sent, null to clear it, so nothing is erased by omission. */
const Nullable = (edit: boolean): PropertyDecorator =>
  edit
    ? applyDecorators(
        ValidateIf((_object: object, value: unknown) => value !== null),
        IsDefined(),
      )
    : IsOptional();

function contractFields(edit: boolean) {
  class ContractFieldsDto {
    @RequiredText(MAX_VENDOR_LENGTH)
    vendor!: string;

    @RequiredText(MAX_REFERENCE_LENGTH)
    contractReference!: string;

    @RequiredDate()
    startDate!: string;

    @RequiredDate()
    endDate!: string;

    @ApiPropertyOptional({
      type: String,
      nullable: true,
      example: '1250.00',
      description: 'A decimal string: up to 12 digits and 2 decimals, never a number.',
    })
    @Nullable(edit)
    @IsString()
    @Matches(COST_PATTERN, { message: '$property must be an amount such as 1250.00' })
    cost?: string | null;

    @ApiPropertyOptional({ type: String, nullable: true, maxLength: MAX_NOTES_LENGTH })
    @TrimOrNull()
    @Nullable(edit)
    @IsString()
    @MaxLength(MAX_NOTES_LENGTH)
    notes?: string | null;
  }
  return ContractFieldsDto;
}

export class CreateContractDto extends contractFields(false) {}

export class UpdateContractDto extends contractFields(true) {
  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class WarrantyViewQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: WARRANTY_VIEW_STATES, default: 'expiring' })
  @IsOptional()
  @IsIn(WARRANTY_VIEW_STATES)
  state: (typeof WARRANTY_VIEW_STATES)[number] = 'expiring';
}

export class AmcViewQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: AMC_VIEW_STATES, default: 'due' })
  @IsOptional()
  @IsIn(AMC_VIEW_STATES)
  state: (typeof AMC_VIEW_STATES)[number] = 'due';
}

export class ExpiryDto {
  @ApiProperty({ enum: EXPIRY_STATES }) readonly state: ExpiryState;
  @ApiProperty({ description: 'End date minus today; negative once expired.' })
  readonly daysLeft: number;
  @ApiProperty({ type: Number, nullable: true, description: 'Reminder interval reached.' })
  readonly reminderDay: number | null;

  constructor(expiry: Expiry) {
    this.state = expiry.state;
    this.daysLeft = expiry.daysLeft;
    this.reminderDay = expiry.reminderDay;
  }
}

export class AssetRefDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly assetTag: string;
  @ApiProperty() readonly name: string;

  constructor(id: string, assetTag: string, name: string) {
    this.id = id;
    this.assetTag = assetTag;
    this.name = name;
  }
}

export class ContractResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ format: 'uuid' }) readonly assetId: string;
  @ApiProperty() readonly vendor: string;
  @ApiProperty() readonly contractReference: string;
  @ApiProperty({ format: 'date' }) readonly startDate: string;
  @ApiProperty({ format: 'date' }) readonly endDate: string;
  @ApiProperty({ type: String, nullable: true, example: '1250.00' }) readonly cost: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly notes: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly createdBy: string | null;
  @ApiProperty({ format: 'date-time' }) readonly createdAt: string;
  @ApiProperty({ format: 'date-time' }) readonly updatedAt: string;
  @ApiProperty({ type: ExpiryDto }) readonly expiry: ExpiryDto;

  constructor(contract: ContractRecord, expiry: Expiry) {
    this.id = contract.id;
    this.assetId = contract.assetId;
    this.vendor = contract.vendor;
    this.contractReference = contract.contractReference;
    this.startDate = dateOnly(contract.startDate);
    this.endDate = dateOnly(contract.endDate);
    this.cost = contract.cost === null ? null : contract.cost.toFixed(2);
    this.notes = contract.notes;
    this.createdBy = contract.createdBy.email;
    this.createdAt = contract.createdAt.toISOString();
    this.updatedAt = contract.updatedAt.toISOString();
    this.expiry = new ExpiryDto(expiry);
  }
}

export class WarrantyDto {
  @ApiProperty({ type: String, nullable: true }) readonly provider: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly reference: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly startDate: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly endDate: string | null;
  @ApiProperty({ type: ExpiryDto, nullable: true }) readonly expiry: ExpiryDto | null;

  constructor(asset: AssetWarrantyRecord, expiry: Expiry | null) {
    this.provider = asset.warrantyProvider;
    this.reference = asset.warrantyReference;
    this.startDate = asset.warrantyStartDate === null ? null : dateOnly(asset.warrantyStartDate);
    this.endDate = asset.warrantyEndDate === null ? null : dateOnly(asset.warrantyEndDate);
    this.expiry = expiry === null ? null : new ExpiryDto(expiry);
  }
}

export class AssetWarrantyResponseDto {
  @ApiProperty({ type: WarrantyDto }) readonly warranty: WarrantyDto;
  @ApiProperty({ type: [ContractResponseDto] }) readonly contracts: ContractResponseDto[];

  constructor(warranty: WarrantyDto, contracts: ContractResponseDto[]) {
    this.warranty = warranty;
    this.contracts = contracts;
  }
}

export class WarrantyItemDto {
  @ApiProperty({ type: AssetRefDto }) readonly asset: AssetRefDto;
  @ApiProperty({ type: String, nullable: true }) readonly warrantyProvider: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly warrantyReference: string | null;
  @ApiProperty({ format: 'date' }) readonly warrantyEndDate: string;
  @ApiProperty({ type: ExpiryDto }) readonly expiry: ExpiryDto;

  constructor(row: WarrantyEndingRecord, expiry: Expiry) {
    this.asset = new AssetRefDto(row.id, row.assetTag, row.name);
    this.warrantyProvider = row.warrantyProvider;
    this.warrantyReference = row.warrantyReference;
    this.warrantyEndDate = dateOnly(row.warrantyEndDate);
    this.expiry = new ExpiryDto(expiry);
  }
}

export class AmcItemDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ type: AssetRefDto }) readonly asset: AssetRefDto;
  @ApiProperty() readonly vendor: string;
  @ApiProperty() readonly contractReference: string;
  @ApiProperty({ format: 'date' }) readonly startDate: string;
  @ApiProperty({ format: 'date' }) readonly endDate: string;
  @ApiProperty({ type: ExpiryDto }) readonly expiry: ExpiryDto;

  constructor(row: ContractEndingRecord, expiry: Expiry) {
    this.id = row.id;
    this.asset = new AssetRefDto(row.assetId, row.assetTag, row.assetName);
    this.vendor = row.vendor;
    this.contractReference = row.contractReference;
    this.startDate = dateOnly(row.startDate);
    this.endDate = dateOnly(row.endDate);
    this.expiry = new ExpiryDto(expiry);
  }
}

export class WarrantyListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [WarrantyItemDto] }) readonly items: WarrantyItemDto[];

  constructor(request: PageRequest, result: PageResult<WarrantyItemDto>) {
    super(request, result.totalItems);
    this.items = [...result.items];
  }
}

export class AmcListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [AmcItemDto] }) readonly items: AmcItemDto[];

  constructor(request: PageRequest, result: PageResult<AmcItemDto>) {
    super(request, result.totalItems);
    this.items = [...result.items];
  }
}
