import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  CODE_PROPERTY,
  CodeRules,
  EXPECTED_UPDATED_AT_PROPERTY,
  MasterDataListQueryDto,
  MAX_NAME_LENGTH,
  Trim,
  TrimOrNull,
} from '../../common/master-data';
import { PageMetaDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import { EMPLOYEE_SORT_FIELDS } from '../employee.repository';
import type { EmployeeRecord, EmployeeSortField } from '../employee.repository';

const MAX_EMAIL_LENGTH = 254;
const MAX_DESIGNATION_LENGTH = 100;
export const CONTACT_NUMBER_PATTERN = /^\+?[0-9][0-9 ()-]{4,28}$/;

const optionalId = (description: string): Record<string, unknown> => ({
  format: 'uuid',
  nullable: true,
  type: String,
  description,
});

export class ListEmployeesQueryDto extends MasterDataListQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({ enum: EMPLOYEE_SORT_FIELDS, default: 'fullName' })
  @IsOptional()
  @IsIn(EMPLOYEE_SORT_FIELDS)
  sortBy: EmployeeSortField = 'fullName';
}

class EmployeeFieldsDto {
  @ApiProperty({ example: 'Asha Rao', maxLength: MAX_NAME_LENGTH })
  @Trim()
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_NAME_LENGTH)
  fullName!: string;

  @ApiProperty({ example: 'asha.rao@example.test', maxLength: MAX_EMAIL_LENGTH })
  @Trim()
  @IsEmail()
  @MaxLength(MAX_EMAIL_LENGTH)
  email!: string;

  @ApiProperty({ nullable: true, type: String, example: '+91 98765 43210' })
  @TrimOrNull()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @Matches(CONTACT_NUMBER_PATTERN)
  contactNumber!: string | null;

  @ApiProperty({ nullable: true, type: String, maxLength: MAX_DESIGNATION_LENGTH })
  @TrimOrNull()
  @ValidateIf((_object, value) => value !== null)
  @IsString()
  @MaxLength(MAX_DESIGNATION_LENGTH)
  designation!: string | null;

  @ApiProperty(optionalId('An active department.'))
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  departmentId!: string | null;

  @ApiProperty(optionalId('An active office location.'))
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  locationId!: string | null;

  @ApiProperty(optionalId('An active employee; reporting lines cannot loop.'))
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  reportingManagerId!: string | null;

  @ApiProperty(optionalId('The user account that signs in as this employee, if any.'))
  @ValidateIf((_object, value) => value !== null)
  @IsUUID()
  userId!: string | null;
}

export class CreateEmployeeDto extends EmployeeFieldsDto {
  @ApiProperty({ ...CODE_PROPERTY, example: 'E-1001' })
  @CodeRules()
  employeeCode!: string;
}

export class UpdateEmployeeDto extends EmployeeFieldsDto {
  @ApiProperty(EXPECTED_UPDATED_AT_PROPERTY)
  @IsISO8601({ strict: true })
  expectedUpdatedAt!: string;
}

class NamedReferenceDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty()
  readonly name: string;

  constructor(id: string, name: string) {
    this.id = id;
    this.name = name;
  }
}

export class EmployeeResponseDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ example: 'E-1001' })
  readonly employeeCode: string;

  @ApiProperty()
  readonly fullName: string;

  @ApiProperty()
  readonly email: string;

  @ApiProperty({ nullable: true, type: String })
  readonly contactNumber: string | null;

  @ApiProperty({ nullable: true, type: String })
  readonly designation: string | null;

  @ApiProperty({ type: NamedReferenceDto, nullable: true })
  readonly department: NamedReferenceDto | null;

  @ApiProperty({ type: NamedReferenceDto, nullable: true })
  readonly location: NamedReferenceDto | null;

  @ApiProperty({ type: NamedReferenceDto, nullable: true })
  readonly reportingManager: NamedReferenceDto | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  readonly userId: string | null;

  @ApiProperty({ nullable: true, type: String })
  readonly userEmail: string | null;

  @ApiProperty()
  readonly isActive: boolean;

  @ApiProperty({ format: 'date-time' })
  readonly createdAt: string;

  @ApiProperty({ format: 'date-time', description: 'Send back as expectedUpdatedAt on edits.' })
  readonly updatedAt: string;

  constructor(employee: EmployeeRecord) {
    this.id = employee.id;
    this.employeeCode = employee.employeeCode;
    this.fullName = employee.fullName;
    this.email = employee.email;
    this.contactNumber = employee.contactNumber;
    this.designation = employee.designation;
    this.department =
      employee.department === null
        ? null
        : new NamedReferenceDto(employee.department.id, employee.department.name);
    this.location =
      employee.location === null
        ? null
        : new NamedReferenceDto(employee.location.id, employee.location.name);
    this.reportingManager =
      employee.reportingManager === null
        ? null
        : new NamedReferenceDto(employee.reportingManager.id, employee.reportingManager.fullName);
    this.userId = employee.user?.id ?? null;
    this.userEmail = employee.user?.email ?? null;
    this.isActive = employee.employmentStatus === 'ACTIVE';
    this.createdAt = employee.createdAt.toISOString();
    this.updatedAt = employee.updatedAt.toISOString();
  }
}

export class EmployeeListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [EmployeeResponseDto] })
  readonly items: EmployeeResponseDto[];

  constructor(request: PageRequest, result: PageResult<EmployeeRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((employee) => new EmployeeResponseDto(employee));
  }
}
