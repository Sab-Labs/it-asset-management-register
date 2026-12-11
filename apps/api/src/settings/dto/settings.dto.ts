import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { EXPECTED_UPDATED_AT_PROPERTY, Trim } from '../../common/master-data';
import {
  ASSET_TAG_PREFIX_PATTERN,
  CURRENCY_PATTERN,
  MAX_REMINDER_DAY,
  MAX_REMINDER_DAYS,
  MAX_SETTINGS_NAME_LENGTH,
  MAX_TIME_ZONE_LENGTH,
  MIN_REMINDER_DAY,
} from '../settings-rules';
import type { SettingsRecord } from '../settings.repository';

/**
 * Every field is required: the form always sends the whole set, so a missing field is a client
 * fault rather than "leave unchanged". Unknown fields are refused by the global pipe.
 */
export class UpdateSettingsDto {
  @ApiProperty({ example: 'My Organization', maxLength: MAX_SETTINGS_NAME_LENGTH })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_SETTINGS_NAME_LENGTH)
  name!: string;

  @ApiProperty({
    example: 'USD',
    description: 'ISO 4217 code; unknown codes get INVALID_CURRENCY.',
  })
  @IsString()
  @Matches(CURRENCY_PATTERN)
  currency!: string;

  @ApiProperty({
    example: 'Asia/Kolkata',
    description: 'IANA time-zone name; unknown names get INVALID_TIME_ZONE.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TIME_ZONE_LENGTH)
  timeZone!: string;

  @ApiProperty({ example: 'AST', description: '1 to 10 upper-case letters or digits.' })
  @IsString()
  @Matches(ASSET_TAG_PREFIX_PATTERN)
  assetTagPrefix!: string;

  @ApiProperty({ description: 'Whether a Department Manager must approve each allocation.' })
  @IsBoolean()
  allocationApprovalEnabled!: boolean;

  @ApiProperty({
    type: [Number],
    example: [90, 60, 30, 0],
    description: '1 to 6 different whole days before warranty expiry; 0 is the expiry day.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_REMINDER_DAYS)
  @IsInt({ each: true })
  @Min(MIN_REMINDER_DAY, { each: true })
  @Max(MAX_REMINDER_DAY, { each: true })
  warrantyReminderDays!: number[];

  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class SettingsResponseDto {
  @ApiProperty({ example: 'My Organization' })
  readonly name: string;

  @ApiProperty({ example: 'USD' })
  readonly currency: string;

  @ApiProperty({ example: 'UTC' })
  readonly timeZone: string;

  @ApiProperty({ example: 'AST' })
  readonly assetTagPrefix: string;

  @ApiProperty()
  readonly allocationApprovalEnabled: boolean;

  @ApiProperty({ type: [Number], example: [90, 60, 30, 0] })
  readonly warrantyReminderDays: number[];

  @ApiProperty({ format: 'date-time', description: 'Send back as expectedUpdatedAt on edits.' })
  readonly updatedAt: string;

  constructor(settings: SettingsRecord) {
    this.name = settings.name;
    this.currency = settings.currency;
    this.timeZone = settings.timeZone;
    this.assetTagPrefix = settings.assetTagPrefix;
    this.allocationApprovalEnabled = settings.allocationApprovalEnabled;
    this.warrantyReminderDays = [...settings.warrantyReminderDays];
    this.updatedAt = settings.updatedAt.toISOString();
  }
}
