import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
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
import { CATEGORY_SORT_FIELDS } from '../asset-category.repository';
import type { AssetCategoryRecord, CategorySortField } from '../asset-category.repository';
import {
  CUSTOM_FIELD_KEY_PATTERN,
  CUSTOM_FIELD_TYPES,
  MAX_CUSTOM_FIELD_LABEL_LENGTH,
  MAX_CUSTOM_FIELDS,
  readCustomFieldDefinitions,
} from '../custom-fields';
import type { CustomFieldDefinition, CustomFieldType } from '../custom-fields';

export class ListCategoriesQueryDto extends MasterDataListQueryDto {
  @ApiPropertyOptional({ enum: CATEGORY_SORT_FIELDS, default: 'name' })
  @IsOptional()
  @IsIn(CATEGORY_SORT_FIELDS)
  sortBy: CategorySortField = 'name';
}

export class CustomFieldDefinitionDto {
  @ApiProperty({ example: 'ramGb', pattern: CUSTOM_FIELD_KEY_PATTERN.source })
  @IsString()
  @Matches(CUSTOM_FIELD_KEY_PATTERN)
  key!: string;

  @ApiProperty({ example: 'RAM (GB)', maxLength: MAX_CUSTOM_FIELD_LABEL_LENGTH })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_CUSTOM_FIELD_LABEL_LENGTH)
  label!: string;

  @ApiProperty({ enum: CUSTOM_FIELD_TYPES })
  @IsIn(CUSTOM_FIELD_TYPES)
  type!: CustomFieldType;

  @ApiProperty()
  @IsBoolean()
  required!: boolean;
}

class CategoryFieldsDto {
  @ApiProperty({ example: 'Laptop', maxLength: MAX_NAME_LENGTH })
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
  description!: string | null;

  @ApiProperty({
    type: [CustomFieldDefinitionDto],
    maxItems: MAX_CUSTOM_FIELDS,
    description: 'Extra fields an asset of this category records. Replaces the whole list.',
  })
  @IsArray()
  @ArrayMaxSize(MAX_CUSTOM_FIELDS)
  @ValidateNested({ each: true })
  @Type(() => CustomFieldDefinitionDto)
  customFieldDefinitions!: CustomFieldDefinitionDto[];
}

export class CreateCategoryDto extends CategoryFieldsDto {
  @ApiProperty({ ...CODE_PROPERTY, example: 'LAPTOP' })
  @CodeRules()
  code!: string;
}

export class UpdateCategoryDto extends CategoryFieldsDto {
  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class CustomFieldResponseDto {
  @ApiProperty()
  readonly key: string;

  @ApiProperty()
  readonly label: string;

  @ApiProperty({ enum: CUSTOM_FIELD_TYPES })
  readonly type: CustomFieldType;

  @ApiProperty()
  readonly required: boolean;

  constructor(field: CustomFieldDefinition) {
    this.key = field.key;
    this.label = field.label;
    this.type = field.type;
    this.required = field.required;
  }
}

export class AssetCategoryResponseDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ example: 'LAPTOP' })
  readonly code: string;

  @ApiProperty({ example: 'Laptop' })
  readonly name: string;

  @ApiProperty({ nullable: true, type: String })
  readonly description: string | null;

  @ApiProperty({ type: [CustomFieldResponseDto] })
  readonly customFieldDefinitions: CustomFieldResponseDto[];

  @ApiProperty({ description: 'One of the default categories from the requirements.' })
  readonly isSystem: boolean;

  @ApiProperty()
  readonly isActive: boolean;

  @ApiProperty({ format: 'date-time' })
  readonly createdAt: string;

  @ApiProperty({ format: 'date-time', description: 'Send back as expectedUpdatedAt on edits.' })
  readonly updatedAt: string;

  constructor(category: AssetCategoryRecord) {
    this.id = category.id;
    this.code = category.code;
    this.name = category.name;
    this.description = category.description;
    this.customFieldDefinitions = readCustomFieldDefinitions(category.customFieldDefinitions).map(
      (field) => new CustomFieldResponseDto(field),
    );
    this.isSystem = category.isSystem;
    this.isActive = category.isActive;
    this.createdAt = category.createdAt.toISOString();
    this.updatedAt = category.updatedAt.toISOString();
  }
}

export class AssetCategoryListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [AssetCategoryResponseDto] })
  readonly items: AssetCategoryResponseDto[];

  constructor(request: PageRequest, result: PageResult<AssetCategoryRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((category) => new AssetCategoryResponseDto(category));
  }
}
