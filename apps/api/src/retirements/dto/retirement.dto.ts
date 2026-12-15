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
import { DISPOSAL_METHODS, fromDbDisposalMethod, LIFECYCLE_STAGES } from '../retirement-rules';
import type { DisposalMethodCode, LifecycleStage, StageReached } from '../retirement-rules';
import type { RetirementRecord } from '../retirement.repository';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REASON = 500;
const MAX_NOTES = 1000;

const DateOnly = (): PropertyDecorator =>
  applyDecorators(
    IsString(),
    Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' }),
    IsISO8601({ strict: true }),
  );

const Cost = (): PropertyDecorator =>
  applyDecorators(
    IsString(),
    Matches(COST_PATTERN, { message: '$property must be an amount such as 1250.00' }),
  );

const NOT_NULL = (_object: object, value: unknown): boolean => value !== null;

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

/** Status, retirer and asset come from the route and the session, never the body (T115). */
export class RetireAssetDto {
  @ApiProperty({ maxLength: MAX_REASON })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason!: string;

  @ApiProperty({ type: String, format: 'date', example: '2026-12-14' })
  @DateOnly()
  retirementDate!: string;

  @ApiPropertyOptional({ enum: DISPOSAL_METHODS })
  @IsOptional()
  @IsIn(DISPOSAL_METHODS)
  disposalMethod?: DisposalMethodCode;

  @ApiPropertyOptional({ type: String, format: 'date', example: '2026-12-14' })
  @IsOptional()
  @DateOnly()
  disposalDate?: string;

  @ApiPropertyOptional({ type: String, example: '120.00' })
  @IsOptional()
  @Cost()
  disposalValue?: string;

  @ApiPropertyOptional({ maxLength: MAX_NOTES })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NOTES)
  notes?: string;

  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

/** RTR-2: every disposal field is sent; null clears it. */
export class UpdateDisposalDto {
  @ApiProperty({ enum: DISPOSAL_METHODS, nullable: true })
  @ValidateIf(NOT_NULL)
  @IsDefined()
  @IsIn(DISPOSAL_METHODS)
  disposalMethod!: DisposalMethodCode | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  @ValidateIf(NOT_NULL)
  @IsDefined()
  @DateOnly()
  disposalDate!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '120.00' })
  @TrimOrNull()
  @ValidateIf(NOT_NULL)
  @IsDefined()
  @Cost()
  disposalValue!: string | null;

  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class RetirementResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly assetId: string;
  @ApiProperty() readonly reason: string;
  @ApiProperty({ type: String, format: 'date' }) readonly retirementDate: string;
  @ApiProperty({ enum: DISPOSAL_METHODS, nullable: true })
  readonly disposalMethod: DisposalMethodCode | null;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  readonly disposalDate: string | null;
  @ApiProperty({ type: String, nullable: true, example: '120.00' })
  readonly disposalValue: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly notes: string | null;
  @ApiProperty({ description: 'Email of the user who retired the asset.' })
  readonly retiredBy: string;
  @ApiProperty({ format: 'date-time' }) readonly createdAt: string;
  @ApiProperty({ format: 'date-time' }) readonly updatedAt: string;

  constructor(record: RetirementRecord) {
    this.assetId = record.assetId;
    this.reason = record.reason;
    this.retirementDate = record.retirementDate.toISOString().slice(0, 10);
    this.disposalMethod = fromDbDisposalMethod(record.disposalMethod);
    this.disposalDate = dateOnly(record.disposalDate);
    this.disposalValue = record.disposalValue === null ? null : record.disposalValue.toFixed(2);
    this.notes = record.notes;
    this.retiredBy = record.retiredBy.email;
    this.createdAt = record.createdAt.toISOString();
    this.updatedAt = record.updatedAt.toISOString();
  }
}

export class LifecycleStageDto {
  @ApiProperty({ enum: LIFECYCLE_STAGES }) readonly stage: LifecycleStage;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  readonly reachedAt: string | null;

  constructor(entry: StageReached) {
    this.stage = entry.stage;
    this.reachedAt = entry.reachedAt === null ? null : entry.reachedAt.toISOString();
  }
}

export class LifecycleResponseDto {
  @ApiProperty({
    enum: LIFECYCLE_STAGES,
    nullable: true,
    description: 'None while the asset is lost.',
  })
  readonly currentStage: LifecycleStage | null;
  @ApiProperty({ type: [LifecycleStageDto] }) readonly stages: LifecycleStageDto[];

  constructor(currentStage: LifecycleStage | null, stages: readonly StageReached[]) {
    this.currentStage = currentStage;
    this.stages = stages.map((entry) => new LifecycleStageDto(entry));
  }
}
