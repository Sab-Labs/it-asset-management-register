import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  CODE_PROPERTY,
  CodeRules,
  EXPECTED_UPDATED_AT_PROPERTY,
  MasterDataListQueryDto,
  MAX_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  Trim,
  TrimOrNull,
} from '../../common/master-data';
import { PageMetaDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import { LOCATION_SORT_FIELDS } from '../location.repository';
import type { LocationRecord, LocationSortField } from '../location.repository';

export class ListLocationsQueryDto extends MasterDataListQueryDto {
  @ApiPropertyOptional({ enum: LOCATION_SORT_FIELDS, default: 'name' })
  @IsOptional()
  @IsIn(LOCATION_SORT_FIELDS)
  sortBy: LocationSortField = 'name';
}

class LocationFieldsDto {
  @ApiProperty({ example: 'Bengaluru Head Office', maxLength: MAX_NAME_LENGTH })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_NAME_LENGTH)
  name!: string;

  @ApiProperty({ nullable: true, type: String, maxLength: MAX_DESCRIPTION_LENGTH })
  @TrimOrNull()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @MaxLength(MAX_DESCRIPTION_LENGTH)
  address!: string | null;
}

export class CreateLocationDto extends LocationFieldsDto {
  @ApiProperty({ ...CODE_PROPERTY, example: 'BLR_HQ' })
  @CodeRules()
  code!: string;
}

export class UpdateLocationDto extends LocationFieldsDto {
  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class LocationResponseDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ example: 'BLR_HQ' })
  readonly code: string;

  @ApiProperty({ example: 'Bengaluru Head Office' })
  readonly name: string;

  @ApiProperty({ nullable: true, type: String })
  readonly address: string | null;

  @ApiProperty({ description: 'Active employees based at this location.' })
  readonly activeEmployeeCount: number;

  @ApiProperty()
  readonly isActive: boolean;

  @ApiProperty({ format: 'date-time' })
  readonly createdAt: string;

  @ApiProperty({ format: 'date-time', description: 'Send back as expectedUpdatedAt on edits.' })
  readonly updatedAt: string;

  constructor(location: LocationRecord) {
    this.id = location.id;
    this.code = location.code;
    this.name = location.name;
    this.address = location.address;
    this.activeEmployeeCount = location._count.employees;
    this.isActive = location.isActive;
    this.createdAt = location.createdAt.toISOString();
    this.updatedAt = location.updatedAt.toISOString();
  }
}

export class LocationListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [LocationResponseDto] })
  readonly items: LocationResponseDto[];

  constructor(request: PageRequest, result: PageResult<LocationRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((location) => new LocationResponseDto(location));
  }
}
