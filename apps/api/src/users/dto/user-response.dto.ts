import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import type { UserRecord } from '../user.repository';

type EmployeeRecord = NonNullable<UserRecord['employee']>;

export class UserRoleDto {
  @ApiProperty({ example: 'asset_manager' })
  readonly code: string;

  @ApiProperty({ example: 'Asset Manager' })
  readonly name: string;

  constructor(code: string, name: string) {
    this.code = code;
    this.name = name;
  }
}

export class UserEmployeeDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ example: 'E-001' })
  readonly employeeCode: string;

  @ApiProperty()
  readonly fullName: string;

  @ApiProperty({ nullable: true, type: String })
  readonly designation: string | null;

  @ApiProperty({ nullable: true, type: String })
  readonly contactNumber: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  readonly departmentId: string | null;

  @ApiProperty({ nullable: true, type: String })
  readonly departmentName: string | null;

  constructor(employee: EmployeeRecord) {
    this.id = employee.id;
    this.employeeCode = employee.employeeCode;
    this.fullName = employee.fullName;
    this.designation = employee.designation;
    this.contactNumber = employee.contactNumber;
    this.departmentId = employee.department?.id ?? null;
    this.departmentName = employee.department?.name ?? null;
  }
}

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ example: 'person@example.test' })
  readonly email: string;

  @ApiProperty()
  readonly isActive: boolean;

  @ApiProperty({ description: 'The user still has to replace a temporary password.' })
  readonly mustChangePassword: boolean;

  @ApiProperty({ description: 'Sign-in is temporarily blocked after repeated failures.' })
  readonly isLocked: boolean;

  @ApiProperty({ format: 'date-time', nullable: true, type: String })
  readonly lastLoginAt: string | null;

  @ApiProperty({ type: [UserRoleDto] })
  readonly roles: UserRoleDto[];

  @ApiProperty({ type: UserEmployeeDto, nullable: true })
  readonly employee: UserEmployeeDto | null;

  @ApiProperty({ format: 'date-time' })
  readonly createdAt: string;

  @ApiProperty({ format: 'date-time', description: 'Send back as expectedUpdatedAt on edits.' })
  readonly updatedAt: string;

  /** Copies only the listed fields, so nothing else on the record can reach the response. */
  constructor(user: UserRecord, now: Date = new Date()) {
    this.id = user.id;
    this.email = user.email;
    this.isActive = user.isActive;
    this.mustChangePassword = user.mustChangePassword;
    this.isLocked = user.lockedUntil !== null && user.lockedUntil.getTime() > now.getTime();
    this.lastLoginAt = user.lastLoginAt?.toISOString() ?? null;
    this.roles = user.userRoles.map(({ role }) => new UserRoleDto(role.code, role.name));
    this.employee = user.employee === null ? null : new UserEmployeeDto(user.employee);
    this.createdAt = user.createdAt.toISOString();
    this.updatedAt = user.updatedAt.toISOString();
  }
}

export class UserListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [UserResponseDto] })
  readonly items: UserResponseDto[];

  constructor(request: PageRequest, result: PageResult<UserRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((user) => new UserResponseDto(user));
  }
}
