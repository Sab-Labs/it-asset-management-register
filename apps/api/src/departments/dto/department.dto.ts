import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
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
import { DEPARTMENT_SORT_FIELDS } from '../department.repository';
import type { DepartmentRecord, DepartmentSortField } from '../department.repository';

export class ListDepartmentsQueryDto extends MasterDataListQueryDto {
  @ApiPropertyOptional({ enum: DEPARTMENT_SORT_FIELDS, default: 'name' })
  @IsOptional()
  @IsIn(DEPARTMENT_SORT_FIELDS)
  sortBy: DepartmentSortField = 'name';
}

class DepartmentFieldsDto {
  @ApiProperty({ example: 'Information Technology', maxLength: MAX_NAME_LENGTH })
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
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'An active employee who heads the department.',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  managerEmployeeId!: string | null;
}

export class CreateDepartmentDto extends DepartmentFieldsDto {
  @ApiProperty(CODE_PROPERTY)
  @CodeRules()
  code!: string;
}

export class UpdateDepartmentDto extends DepartmentFieldsDto {
  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

export class DepartmentResponseDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ example: 'IT' })
  readonly code: string;

  @ApiProperty({ example: 'Information Technology' })
  readonly name: string;

  @ApiProperty({ nullable: true, type: String })
  readonly description: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  readonly managerEmployeeId: string | null;

  @ApiProperty({ nullable: true, type: String })
  readonly managerName: string | null;

  @ApiProperty({ description: 'Active employees in the department.' })
  readonly activeEmployeeCount: number;

  @ApiProperty()
  readonly isActive: boolean;

  @ApiProperty({ format: 'date-time' })
  readonly createdAt: string;

  @ApiProperty({ format: 'date-time', description: 'Send back as expectedUpdatedAt on edits.' })
  readonly updatedAt: string;

  constructor(department: DepartmentRecord) {
    this.id = department.id;
    this.code = department.code;
    this.name = department.name;
    this.description = department.description;
    this.managerEmployeeId = department.manager?.id ?? null;
    this.managerName = department.manager?.fullName ?? null;
    this.activeEmployeeCount = department._count.employees;
    this.isActive = department.isActive;
    this.createdAt = department.createdAt.toISOString();
    this.updatedAt = department.updatedAt.toISOString();
  }
}

export class DepartmentListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [DepartmentResponseDto] })
  readonly items: DepartmentResponseDto[];

  constructor(request: PageRequest, result: PageResult<DepartmentRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((department) => new DepartmentResponseDto(department));
  }
}
