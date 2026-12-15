import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { ASSET_CONDITIONS, fromDbCondition } from '../../assets/asset-rules';
import type { AssetConditionCode } from '../../assets/asset-rules';
import { EmployeeReferenceDto } from '../../assets/dto/asset.dto';
import { Trim } from '../../common/master-data';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import {
  INSPECTION_OUTCOMES,
  RETURN_STATUS_CODES,
  fromDbOutcome,
  fromDbReturnStatus,
} from '../return-rules';
import type { InspectionOutcomeCode, RecordedOutcomeCode, ReturnStatusCode } from '../return-rules';
import type { ReturnRecord } from '../return.repository';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 1000;

/** Status, processor and inspection fields are never accepted here (T83): unknown fields fail. */
export class ProcessReturnDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  assignmentId!: string;

  @ApiProperty({ format: 'date', example: '2026-12-11' })
  @IsString()
  @Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  returnedOn!: string;

  @ApiProperty({ enum: ASSET_CONDITIONS, description: 'Condition at return.' })
  @IsIn(ASSET_CONDITIONS)
  condition!: AssetConditionCode;

  @ApiPropertyOptional({ maxLength: MAX_TEXT, description: 'Missing accessories or parts.' })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  missingItems?: string;

  @ApiPropertyOptional({ maxLength: MAX_TEXT })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  damageNotes?: string;

  @ApiPropertyOptional({ maxLength: MAX_TEXT })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  remarks?: string;
}

export class InspectReturnDto {
  @ApiProperty({ enum: INSPECTION_OUTCOMES, description: "The asset's next status." })
  @IsIn(INSPECTION_OUTCOMES)
  outcome!: InspectionOutcomeCode;

  @ApiProperty({ enum: ASSET_CONDITIONS, description: 'Condition found at inspection.' })
  @IsIn(ASSET_CONDITIONS)
  condition!: AssetConditionCode;

  @ApiPropertyOptional({ maxLength: MAX_TEXT, description: 'Required when the outcome is lost.' })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TEXT)
  notes?: string;
}

export class ListReturnsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: RETURN_STATUS_CODES })
  @IsOptional()
  @IsIn(RETURN_STATUS_CODES)
  status?: ReturnStatusCode;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assetId?: string;
}

class ReturnAssetDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly assetTag: string;
  @ApiProperty() readonly name: string;

  constructor(asset: { id: string; assetTag: string; name: string }) {
    this.id = asset.id;
    this.assetTag = asset.assetTag;
    this.name = asset.name;
  }
}

function iso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

export class ReturnResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ enum: RETURN_STATUS_CODES }) readonly status: ReturnStatusCode;
  @ApiProperty({ format: 'uuid' }) readonly assignmentId: string;
  @ApiProperty({ type: ReturnAssetDto }) readonly asset: ReturnAssetDto;
  @ApiProperty({ type: EmployeeReferenceDto }) readonly employee: EmployeeReferenceDto;
  @ApiProperty({ format: 'date' }) readonly returnedOn: string;
  @ApiProperty({ enum: ASSET_CONDITIONS }) readonly condition: AssetConditionCode;
  @ApiProperty({ type: String, nullable: true }) readonly missingItems: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly damageNotes: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly remarks: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Email of the processor.' })
  readonly processedBy: string | null;
  @ApiProperty({ format: 'date-time' }) readonly processedAt: string;
  @ApiProperty({ enum: [...INSPECTION_OUTCOMES, 'retired'], nullable: true })
  readonly inspectionOutcome: RecordedOutcomeCode | null;
  @ApiProperty({ enum: ASSET_CONDITIONS, nullable: true })
  readonly inspectionCondition: AssetConditionCode | null;
  @ApiProperty({ type: String, nullable: true }) readonly inspectionNotes: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly inspectedBy: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readonly inspectedAt:
    string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readonly acknowledgedAt:
    string | null;
  @ApiProperty({ format: 'date-time' }) readonly updatedAt: string;

  constructor(found: ReturnRecord) {
    this.id = found.id;
    this.status = fromDbReturnStatus(found.status);
    this.assignmentId = found.assignment.id;
    this.asset = new ReturnAssetDto(found.assignment.asset);
    this.employee = new EmployeeReferenceDto(found.assignment.employee);
    this.returnedOn = found.returnedOn.toISOString().slice(0, 10);
    this.condition = fromDbCondition(found.conditionAtReturn);
    this.missingItems = found.missingItems;
    this.damageNotes = found.damageNotes;
    this.remarks = found.remarks;
    this.processedBy = found.processedBy.email;
    this.processedAt = found.processedAt.toISOString();
    this.inspectionOutcome =
      found.inspectionOutcome === null ? null : fromDbOutcome(found.inspectionOutcome);
    this.inspectionCondition =
      found.inspectionCondition === null ? null : fromDbCondition(found.inspectionCondition);
    this.inspectionNotes = found.inspectionNotes;
    this.inspectedBy = found.inspectedBy?.email ?? null;
    this.inspectedAt = iso(found.inspectedAt);
    this.acknowledgedAt = iso(found.acknowledgedAt);
    this.updatedAt = found.updatedAt.toISOString();
  }
}

export class ReturnListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [ReturnResponseDto] })
  readonly items: ReturnResponseDto[];

  constructor(request: PageRequest, result: PageResult<ReturnRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((found) => new ReturnResponseDto(found));
  }
}
