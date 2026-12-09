import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { ApiPropertyOptions } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { MAX_PASSWORD_LENGTH } from '../../auth/password-hasher';
import { MIN_PASSWORD_LENGTH } from '../../auth/password-policy';
import { PageQueryDto } from '../../common/pagination';
import { USER_SORT_FIELDS } from '../user.repository';
import type { SortDirection, UserSortField } from '../user.repository';

const MAX_EMAIL_LENGTH = 254;
const MAX_ROLES_PER_USER = 10;
const ROLE_CODE_PATTERN = /^[a-z][a-z_]{1,49}$/;
const CONTACT_NUMBER_PATTERN = /^\+?[0-9][0-9 ()-]{4,28}$/;

const EXPECTED_UPDATED_AT = {
  format: 'date-time',
  description:
    'The updatedAt value of the copy you are editing. The request is refused with ' +
    'STALE_UPDATE if the user has changed since.',
} as const;

const TEMPORARY_PASSWORD = {
  minLength: MIN_PASSWORD_LENGTH,
  maxLength: MAX_PASSWORD_LENGTH,
  format: 'password',
  description:
    'Given to the user out of band. Valid for 72 hours and must be changed at first login.',
} as const;

const ROLE_CODES: ApiPropertyOptions = {
  type: [String],
  example: ['asset_manager'],
  description: 'Replaces the full set of roles. Codes come from GET /roles.',
};

export class ListUsersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Matches part of the email or name.' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: 'true' | 'false';

  @ApiPropertyOptional({ example: 'asset_manager' })
  @IsOptional()
  @Matches(ROLE_CODE_PATTERN)
  roleCode?: string;

  @ApiPropertyOptional({ enum: USER_SORT_FIELDS, default: 'email' })
  @IsOptional()
  @IsIn(USER_SORT_FIELDS)
  sortBy: UserSortField = 'email';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortDirection: SortDirection = 'asc';
}

export class CreateUserDto {
  @ApiProperty({ example: 'person@example.test', maxLength: MAX_EMAIL_LENGTH })
  @IsEmail()
  @MaxLength(MAX_EMAIL_LENGTH)
  email!: string;

  @ApiProperty(TEMPORARY_PASSWORD)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_PASSWORD_LENGTH)
  temporaryPassword!: string;

  @ApiProperty(ROLE_CODES)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ROLES_PER_USER)
  @ArrayUnique()
  @Matches(ROLE_CODE_PATTERN, { each: true })
  roleCodes!: string[];
}

export class UpdateUserDto {
  @ApiProperty({ example: 'person@example.test', maxLength: MAX_EMAIL_LENGTH })
  @IsEmail()
  @MaxLength(MAX_EMAIL_LENGTH)
  email!: string;

  @ApiProperty(EXPECTED_UPDATED_AT)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class SetUserStatusDto {
  @ApiProperty()
  @IsBoolean()
  isActive!: boolean;

  @ApiProperty(EXPECTED_UPDATED_AT)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class SetUserRolesDto {
  @ApiProperty(ROLE_CODES)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ROLES_PER_USER)
  @ArrayUnique()
  @Matches(ROLE_CODE_PATTERN, { each: true })
  roleCodes!: string[];

  @ApiProperty(EXPECTED_UPDATED_AT)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class ResetUserPasswordDto {
  @ApiProperty(TEMPORARY_PASSWORD)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_PASSWORD_LENGTH)
  temporaryPassword!: string;
}

export class UpdateProfileDto {
  @ApiProperty({
    nullable: true,
    type: String,
    example: '+91 98765 43210',
    description: 'Your contact number, or null to clear it.',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @Matches(CONTACT_NUMBER_PATTERN)
  contactNumber!: string | null;
}
