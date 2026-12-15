import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import type { Prisma } from '../../generated/prisma/client';
import type { AuditOutcome } from '../../generated/prisma/enums';
import type { AuditLogRecord } from '../audit-log.repository';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
/** Action and entity names as the API writes them; anything else is refused (T148). */
const AUDIT_NAME = /^[a-z0-9_.]+$/;

export const AUDIT_OUTCOMES = ['success', 'failure'] as const;
export type AuditOutcomeCode = (typeof AUDIT_OUTCOMES)[number];

const TO_STORED: Readonly<Record<AuditOutcomeCode, AuditOutcome>> = {
  success: 'SUCCESS',
  failure: 'FAILURE',
};
const FROM_STORED: Readonly<Record<AuditOutcome, AuditOutcomeCode>> = {
  SUCCESS: 'success',
  FAILURE: 'failure',
};

export const toStoredOutcome = (code: AuditOutcomeCode | undefined): AuditOutcome | undefined =>
  code === undefined ? undefined : TO_STORED[code];

const OptionalDate = (): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({ type: String, format: 'date', example: '2026-12-31' }),
    IsOptional(),
    IsString(),
    Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' }),
    IsISO8601({ strict: true }),
  );

const OptionalName = (example: string): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({ example, maxLength: 100 }),
    IsOptional(),
    IsString(),
    MaxLength(100),
    Matches(AUDIT_NAME, {
      message: '$property may contain only lower-case letters, digits, dots and underscores',
    }),
  );

/** Audit log filters (AUD-A03). Unknown fields are refused by the global pipe. */
export class ListAuditLogsQueryDto extends PageQueryDto {
  @OptionalDate()
  dateFrom?: string;

  @OptionalDate()
  dateTo?: string;

  @ApiPropertyOptional({ description: 'Text in the actor’s email.', maxLength: 254 })
  @IsOptional()
  @IsString()
  @MaxLength(254)
  actor?: string;

  @OptionalName('asset.')
  action?: string;

  @OptionalName('asset')
  entityType?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  entityId?: string;

  @ApiPropertyOptional({ enum: AUDIT_OUTCOMES })
  @IsOptional()
  @IsIn(AUDIT_OUTCOMES)
  outcome?: AuditOutcomeCode;
}

export class AuditActorDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty() readonly email: string;

  constructor(actor: { id: string; email: string }) {
    this.id = actor.id;
    this.email = actor.email;
  }
}

/** One audit row. Only who acted is joined: never their password hash or tokens (T150). */
export class AuditLogResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ format: 'date-time' }) readonly createdAt: string;
  @ApiProperty({ type: AuditActorDto, nullable: true, description: 'Null for system actions.' })
  readonly actor: AuditActorDto | null;
  @ApiProperty({ example: 'asset.create' }) readonly action: string;
  @ApiProperty({ example: 'asset' }) readonly entityType: string;
  @ApiProperty({ type: String, nullable: true }) readonly entityId: string | null;
  @ApiProperty({ enum: AUDIT_OUTCOMES }) readonly outcome: AuditOutcomeCode;
  @ApiProperty({ type: String, nullable: true }) readonly ipAddress: string | null;
  @ApiProperty({ type: String, nullable: true }) readonly traceId: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'Allow-listed details written with the row; never secrets.',
  })
  readonly metadata: Prisma.JsonValue | null;

  constructor(record: AuditLogRecord) {
    this.id = record.id;
    this.createdAt = record.createdAt.toISOString();
    this.actor = record.actor === null ? null : new AuditActorDto(record.actor);
    this.action = record.action;
    this.entityType = record.entityType;
    this.entityId = record.entityId;
    this.outcome = FROM_STORED[record.outcome];
    this.ipAddress = record.ipAddress;
    this.traceId = record.traceId;
    this.metadata = record.metadata;
  }
}

export class AuditLogListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [AuditLogResponseDto] })
  readonly items: AuditLogResponseDto[];

  constructor(request: PageRequest, result: PageResult<AuditLogRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((item) => new AuditLogResponseDto(item));
  }
}
