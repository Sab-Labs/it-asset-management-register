import { ApiProperty } from '@nestjs/swagger';
import type { CurrentUserRecord } from '../auth-user.repository';

export class CurrentUserRoleDto {
  @ApiProperty({ example: 'asset_manager' })
  readonly code: string;

  @ApiProperty({ example: 'Asset Manager' })
  readonly name: string;

  constructor(code: string, name: string) {
    this.code = code;
    this.name = name;
  }
}

export class CurrentUserEmployeeDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ example: 'E-001' })
  readonly employeeCode: string;

  @ApiProperty()
  readonly fullName: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  readonly departmentId: string | null;

  @ApiProperty({ nullable: true, type: String })
  readonly departmentName: string | null;

  constructor(employee: NonNullable<CurrentUserRecord['employee']>) {
    this.id = employee.id;
    this.employeeCode = employee.employeeCode;
    this.fullName = employee.fullName;
    this.departmentId = employee.departmentId;
    this.departmentName = employee.departmentName;
  }
}

export class CurrentUserResponseDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ example: 'person@example.test' })
  readonly email: string;

  @ApiProperty({ description: 'When true, only the password-change endpoints are available.' })
  readonly mustChangePassword: boolean;

  @ApiProperty({ type: [CurrentUserRoleDto] })
  readonly roles: CurrentUserRoleDto[];

  @ApiProperty({ type: [String], example: ['departments.read', 'users.read'] })
  readonly permissions: string[];

  @ApiProperty({ type: CurrentUserEmployeeDto, nullable: true })
  readonly employee: CurrentUserEmployeeDto | null;

  /** Copies only the listed fields, so nothing else on the record can reach the response. */
  constructor(user: CurrentUserRecord) {
    this.id = user.id;
    this.email = user.email;
    this.mustChangePassword = user.mustChangePassword;
    this.roles = user.roles.map((role) => new CurrentUserRoleDto(role.code, role.name));
    this.permissions = [...user.permissions];
    this.employee = user.employee === undefined ? null : new CurrentUserEmployeeDto(user.employee);
  }
}
