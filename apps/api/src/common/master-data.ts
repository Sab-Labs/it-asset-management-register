import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { conflict } from './app-error';
import { PageQueryDto } from './pagination';

/** Codes are short, upper-case identifiers such as IT or HQ_BLR. Stored upper-case. */
export const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,29}$/;
export const MAX_NAME_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 500;
export const SORT_DIRECTIONS = ['asc', 'desc'] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

function trimmed(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function upperTrimmed(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

/** An optional free-text field: blank text is stored as null. */
function trimmedOrNull(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const result = value.trim();
  return result === '' ? null : result;
}

export const TrimCode = (): PropertyDecorator => Transform(({ value }) => upperTrimmed(value));
export const Trim = (): PropertyDecorator => Transform(({ value }) => trimmed(value));
export const TrimOrNull = (): PropertyDecorator => Transform(({ value }) => trimmedOrNull(value));

/** Search, status filter and sort direction shared by every master-data list. */
export class MasterDataListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Matches part of the code or name.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: 'true' | 'false';

  @ApiPropertyOptional({ enum: SORT_DIRECTIONS, default: 'asc' })
  @IsOptional()
  @IsIn(SORT_DIRECTIONS)
  sortDirection: SortDirection = 'asc';
}

export function parseActiveFilter(value: 'true' | 'false' | undefined): boolean | undefined {
  return value === undefined ? undefined : value === 'true';
}

export class SetActiveDto {
  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;

  @ApiProperty({
    format: 'date-time',
    description: 'The updatedAt of the copy you are editing. Refused with STALE_UPDATE if changed.',
  })
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export const EXPECTED_UPDATED_AT_PROPERTY = {
  format: 'date-time',
  description: 'The updatedAt of the copy you are editing. Refused with STALE_UPDATE if changed.',
} as const;

export const CODE_PROPERTY = {
  example: 'IT',
  pattern: CODE_PATTERN.source,
  description: 'Letters, digits, _ and -; stored in upper case. Cannot be changed later.',
} as const;

export const CodeRules = (): PropertyDecorator =>
  applyDecorators(TrimCode(), IsString(), Matches(CODE_PATTERN));

/** Refuses an edit based on a copy that someone else has changed since it was read. */
/** Refuses a write that matched nothing because someone else changed the record first (CC-02). */
export function staleUnlessWritten<T>(written: T | null, label: string): T {
  if (written === null) {
    throw conflict(
      'STALE_UPDATE',
      `This ${label} was changed by someone else. Reload and try again`,
    );
  }
  return written;
}

export function assertNotStale(
  current: { updatedAt: Date },
  expectedUpdatedAt: string,
  label: string,
): void {
  if (current.updatedAt.getTime() !== new Date(expectedUpdatedAt).getTime()) {
    throw conflict(
      'STALE_UPDATE',
      `This ${label} was changed by someone else. Reload and try again`,
    );
  }
}

export function codeTaken(label: string): never {
  throw conflict('CODE_TAKEN', `A ${label} with this code already exists`);
}
