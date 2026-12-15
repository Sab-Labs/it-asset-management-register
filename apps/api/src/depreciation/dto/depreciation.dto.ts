import { ApiProperty } from '@nestjs/swagger';
import {
  IsDefined,
  IsInt,
  IsISO8601,
  IsString,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { COST_PATTERN } from '../../assets/asset-rules';
import { EXPECTED_UPDATED_AT_PROPERTY } from '../../common/master-data';
import { MAX_USEFUL_LIFE_YEARS, MIN_USEFUL_LIFE_YEARS } from '../depreciation-rules';
import type { DepreciationResult, MissingSetting, ScheduleYear } from '../depreciation-rules';

export class UpdateDepreciationDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: MIN_USEFUL_LIFE_YEARS,
    maximum: MAX_USEFUL_LIFE_YEARS,
    description: 'Useful life in whole years; null clears it.',
  })
  @IsDefined()
  @ValidateIf((_object, value) => value !== null)
  @IsInt()
  @Min(MIN_USEFUL_LIFE_YEARS)
  @Max(MAX_USEFUL_LIFE_YEARS)
  usefulLifeYears!: number | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: '200.00',
    pattern: COST_PATTERN.source,
    description: 'Residual value; needs a purchase cost and may not exceed it (BR-38).',
  })
  @IsDefined()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @Matches(COST_PATTERN)
  residualValue!: string | null;

  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class ScheduleYearDto {
  @ApiProperty() readonly year: number;
  @ApiProperty({ format: 'date' }) readonly startDate: string;
  @ApiProperty({ format: 'date' }) readonly endDate: string;
  @ApiProperty({ example: '200.00' }) readonly depreciation: string;
  @ApiProperty({ example: '1000.00' }) readonly closingBookValue: string;

  constructor(row: ScheduleYear) {
    this.year = row.year;
    this.startDate = row.startDate;
    this.endDate = row.endDate;
    this.depreciation = row.depreciation;
    this.closingBookValue = row.closingBookValue;
  }
}

export interface DepreciationView {
  readonly assetId: string;
  readonly usefulLifeYears: number | null;
  readonly residualValue: string | null;
  readonly updatedAt: Date;
  readonly result: DepreciationResult;
}

/** Settings always; figures only when the asset has cost, purchase date and useful life. */
export class DepreciationResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly assetId: string;
  @ApiProperty({ type: Number, nullable: true }) readonly usefulLifeYears: number | null;
  @ApiProperty({ type: String, nullable: true }) readonly residualValue: string | null;
  @ApiProperty({ description: 'Whether the figures below could be calculated.' })
  readonly configured: boolean;
  @ApiProperty({
    type: [String],
    enum: ['purchaseCost', 'purchaseDate', 'usefulLifeYears'],
    description: 'What must be recorded before figures can be shown.',
  })
  readonly missing: MissingSetting[];
  @ApiProperty({ type: String, nullable: true }) readonly purchaseCost: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly startDate: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) readonly endDate: string | null;
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Today in the organization time zone, or the retirement date if earlier.',
  })
  readonly asOf: string | null;
  @ApiProperty({ type: Number, nullable: true }) readonly monthsElapsed: number | null;
  @ApiProperty({ type: String, nullable: true }) readonly annualDepreciation: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly accumulatedDepreciation: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly bookValue: string | null;
  @ApiProperty({ type: Boolean, nullable: true }) readonly fullyDepreciated: boolean | null;
  @ApiProperty({ type: [ScheduleYearDto] }) readonly schedule: ScheduleYearDto[];
  @ApiProperty({ format: 'date-time', description: "The asset's version; send back on edits." })
  readonly updatedAt: string;

  constructor(view: DepreciationView) {
    const { result } = view;
    const figures = result.configured ? result : null;
    this.assetId = view.assetId;
    this.usefulLifeYears = view.usefulLifeYears;
    this.residualValue = view.residualValue;
    this.configured = result.configured;
    this.missing = result.configured ? [] : [...result.missing];
    this.purchaseCost = figures?.purchaseCost ?? null;
    this.startDate = figures?.startDate ?? null;
    this.endDate = figures?.endDate ?? null;
    this.asOf = figures?.asOf ?? null;
    this.monthsElapsed = figures?.monthsElapsed ?? null;
    this.annualDepreciation = figures?.annualDepreciation ?? null;
    this.accumulatedDepreciation = figures?.accumulatedDepreciation ?? null;
    this.bookValue = figures?.bookValue ?? null;
    this.fullyDepreciated = figures?.fullyDepreciated ?? null;
    this.schedule = (figures?.schedule ?? []).map((row) => new ScheduleYearDto(row));
    this.updatedAt = view.updatedAt.toISOString();
  }
}
