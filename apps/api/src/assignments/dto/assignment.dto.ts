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
import { ASSIGNMENT_STATUS_CODES, fromDbAssignmentStatus } from '../assignment-rules';
import type { AssignmentStatusCode } from '../assignment-rules';
import type { AssignmentRecord } from '../assignment.repository';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REMARKS = 1000;
const MAX_REASON = 500;

/** Status, allocator and decision fields are never accepted here (T83): unknown fields fail. */
export class AllocateAssetDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  assetId!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  employeeId!: string;

  @ApiProperty({ format: 'date', example: '2026-12-11' })
  @IsString()
  @Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  allocatedOn!: string;

  @ApiProperty({ enum: ASSET_CONDITIONS, description: 'Condition at allocation.' })
  @IsIn(ASSET_CONDITIONS)
  condition!: AssetConditionCode;

  @ApiPropertyOptional({ maxLength: MAX_REMARKS })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REMARKS)
  remarks?: string;
}

/** Rejection and cancellation always say why. */
export class ReasonDto {
  @ApiProperty({ maxLength: MAX_REASON })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason!: string;
}

export class ApproveAssignmentDto {
  @ApiPropertyOptional({ maxLength: MAX_REASON })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason?: string;
}

export class ListAssignmentsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ASSIGNMENT_STATUS_CODES })
  @IsOptional()
  @IsIn(ASSIGNMENT_STATUS_CODES)
  status?: AssignmentStatusCode;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assetId?: string;
}

class AssetSummaryDto {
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

export class AssignmentResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ enum: ASSIGNMENT_STATUS_CODES }) readonly status: AssignmentStatusCode;
  @ApiProperty({ type: AssetSummaryDto }) readonly asset: AssetSummaryDto;
  @ApiProperty({ type: EmployeeReferenceDto }) readonly employee: EmployeeReferenceDto;
  @ApiProperty({ format: 'date' }) readonly allocatedOn: string;
  @ApiProperty({ enum: ASSET_CONDITIONS }) readonly condition: AssetConditionCode;
  @ApiProperty({ type: String, nullable: true }) readonly remarks: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Email of the allocator.' })
  readonly allocatedBy: string | null;
  @ApiProperty({ format: 'date-time' }) readonly allocatedAt: string;
  @ApiProperty({ type: String, nullable: true }) readonly decidedBy: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readonly decidedAt:
    string | null;
  @ApiProperty({ type: String, nullable: true }) readonly decisionReason: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readonly acknowledgedAt:
    string | null;
  @ApiProperty({ type: String, nullable: true }) readonly cancelledBy: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readonly cancelledAt:
    string | null;
  @ApiProperty({ type: String, nullable: true }) readonly cancelReason: string | null;
  @ApiProperty({ format: 'date-time' }) readonly updatedAt: string;

  constructor(assignment: AssignmentRecord) {
    this.id = assignment.id;
    this.status = fromDbAssignmentStatus(assignment.status);
    this.asset = new AssetSummaryDto(assignment.asset);
    this.employee = new EmployeeReferenceDto(assignment.employee);
    this.allocatedOn = assignment.allocatedOn.toISOString().slice(0, 10);
    this.condition = fromDbCondition(assignment.conditionAtAllocation);
    this.remarks = assignment.remarks;
    this.allocatedBy = assignment.allocatedBy.email;
    this.allocatedAt = assignment.allocatedAt.toISOString();
    this.decidedBy = assignment.decidedBy?.email ?? null;
    this.decidedAt = iso(assignment.decidedAt);
    this.decisionReason = assignment.decisionReason;
    this.acknowledgedAt = iso(assignment.acknowledgedAt);
    this.cancelledBy = assignment.cancelledBy?.email ?? null;
    this.cancelledAt = iso(assignment.cancelledAt);
    this.cancelReason = assignment.cancelReason;
    this.updatedAt = assignment.updatedAt.toISOString();
  }
}

export class AssignmentListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [AssignmentResponseDto] })
  readonly items: AssignmentResponseDto[];

  constructor(request: PageRequest, result: PageResult<AssignmentRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((assignment) => new AssignmentResponseDto(assignment));
  }
}
