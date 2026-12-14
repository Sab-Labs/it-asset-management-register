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
import { EmployeeReferenceDto } from '../../assets/dto/asset.dto';
import { Trim } from '../../common/master-data';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import {
  fromDbTransferKind,
  fromDbTransferStatus,
  TRANSFER_KINDS,
  TRANSFER_STATUS_CODES,
} from '../transfer-rules';
import type { TransferKindCode, TransferStatusCode } from '../transfer-rules';
import type { TransferRecord } from '../transfer.repository';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_REASON = 500;

/** Status, requester and completion fields are never accepted here (T95): unknown fields fail. */
export class RequestTransferDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  assetId!: string;

  @ApiProperty({ enum: TRANSFER_KINDS })
  @IsIn(TRANSFER_KINDS)
  kind!: TransferKindCode;

  @ApiPropertyOptional({ format: 'uuid', description: 'The receiver, for an employee transfer.' })
  @IsOptional()
  @IsUUID()
  toEmployeeId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'For a department transfer.' })
  @IsOptional()
  @IsUUID()
  toDepartmentId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'For a location transfer.' })
  @IsOptional()
  @IsUUID()
  toLocationId?: string;

  @ApiProperty({ format: 'date', example: '2026-12-14' })
  @IsString()
  @Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' })
  @IsISO8601({ strict: true })
  transferDate!: string;

  @ApiProperty({ maxLength: MAX_REASON })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason!: string;
}

/** Rejection and cancellation always say why. */
export class TransferReasonDto {
  @ApiProperty({ maxLength: MAX_REASON })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason!: string;
}

export class ApproveTransferDto {
  @ApiPropertyOptional({ maxLength: MAX_REASON })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_REASON)
  reason?: string;
}

export class ListTransfersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: TRANSFER_STATUS_CODES })
  @IsOptional()
  @IsIn(TRANSFER_STATUS_CODES)
  status?: TransferStatusCode;

  @ApiPropertyOptional({ enum: TRANSFER_KINDS })
  @IsOptional()
  @IsIn(TRANSFER_KINDS)
  kind?: TransferKindCode;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  assetId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Transfers this employee sends or receives.',
  })
  @IsOptional()
  @IsUUID()
  employeeId?: string;
}

class TransferAssetDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly assetTag: string;
  @ApiProperty() readonly name: string;

  constructor(asset: { id: string; assetTag: string; name: string }) {
    this.id = asset.id;
    this.assetTag = asset.assetTag;
    this.name = asset.name;
  }
}

export class PlaceReferenceDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly code: string;
  @ApiProperty() readonly name: string;

  constructor(place: { id: string; code: string; name: string }) {
    this.id = place.id;
    this.code = place.code;
    this.name = place.name;
  }
}

function iso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

function employee(
  value: { id: string; employeeCode: string; fullName: string } | null,
): EmployeeReferenceDto | null {
  return value === null ? null : new EmployeeReferenceDto(value);
}

function place(value: { id: string; code: string; name: string } | null): PlaceReferenceDto | null {
  return value === null ? null : new PlaceReferenceDto(value);
}

export class TransferResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ enum: TRANSFER_KINDS }) readonly kind: TransferKindCode;
  @ApiProperty({ enum: TRANSFER_STATUS_CODES }) readonly status: TransferStatusCode;
  @ApiProperty({ type: TransferAssetDto }) readonly asset: TransferAssetDto;
  @ApiProperty({ type: EmployeeReferenceDto, nullable: true })
  readonly fromEmployee: EmployeeReferenceDto | null;
  @ApiProperty({ type: EmployeeReferenceDto, nullable: true })
  readonly toEmployee: EmployeeReferenceDto | null;
  @ApiProperty({ type: PlaceReferenceDto, nullable: true })
  readonly fromDepartment: PlaceReferenceDto | null;
  @ApiProperty({ type: PlaceReferenceDto, nullable: true })
  readonly toDepartment: PlaceReferenceDto | null;
  @ApiProperty({ type: PlaceReferenceDto, nullable: true })
  readonly fromLocation: PlaceReferenceDto | null;
  @ApiProperty({ type: PlaceReferenceDto, nullable: true })
  readonly toLocation: PlaceReferenceDto | null;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The handed-over assignment.',
  })
  readonly fromAssignmentId: string | null;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: "The receiver's new assignment.",
  })
  readonly toAssignmentId: string | null;
  @ApiProperty({ format: 'date' }) readonly transferDate: string;
  @ApiProperty() readonly reason: string;
  @ApiProperty({ type: String, nullable: true, description: 'Email of the requester.' })
  readonly requestedBy: string | null;
  @ApiProperty({ format: 'date-time' }) readonly requestedAt: string;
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
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readonly completedAt:
    string | null;
  @ApiProperty({ format: 'date-time' }) readonly updatedAt: string;

  constructor(transfer: TransferRecord) {
    this.id = transfer.id;
    this.kind = fromDbTransferKind(transfer.kind);
    this.status = fromDbTransferStatus(transfer.status);
    this.asset = new TransferAssetDto(transfer.asset);
    this.fromEmployee = employee(transfer.fromEmployee);
    this.toEmployee = employee(transfer.toEmployee);
    this.fromDepartment = place(transfer.fromDepartment);
    this.toDepartment = place(transfer.toDepartment);
    this.fromLocation = place(transfer.fromLocation);
    this.toLocation = place(transfer.toLocation);
    this.fromAssignmentId = transfer.fromAssignmentId;
    this.toAssignmentId = transfer.toAssignmentId;
    this.transferDate = transfer.transferDate.toISOString().slice(0, 10);
    this.reason = transfer.reason;
    this.requestedBy = transfer.requestedBy.email;
    this.requestedAt = transfer.requestedAt.toISOString();
    this.decidedBy = transfer.decidedBy?.email ?? null;
    this.decidedAt = iso(transfer.decidedAt);
    this.decisionReason = transfer.decisionReason;
    this.acknowledgedAt = iso(transfer.acknowledgedAt);
    this.cancelledBy = transfer.cancelledBy?.email ?? null;
    this.cancelledAt = iso(transfer.cancelledAt);
    this.cancelReason = transfer.cancelReason;
    this.completedAt = iso(transfer.completedAt);
    this.updatedAt = transfer.updatedAt.toISOString();
  }
}

export class TransferListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [TransferResponseDto] })
  readonly items: TransferResponseDto[];

  constructor(request: PageRequest, result: PageResult<TransferRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((transfer) => new TransferResponseDto(transfer));
  }
}
