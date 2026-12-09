import { Controller, Get, Injectable, Module } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RequirePermissions } from '../auth/auth.decorators';
import { ErrorResponseDto } from '../common/error-response.dto';
import { PrismaService } from '../database/prisma.service';

interface RoleRecord {
  readonly code: string;
  readonly name: string;
  readonly isSystem: boolean;
  readonly rolePermissions: readonly { permission: { code: string; description: string } }[];
}

export class RolePermissionDto {
  @ApiProperty({ example: 'users.read' })
  readonly code: string;

  @ApiProperty({ example: 'View the user list and user details' })
  readonly description: string;

  constructor(code: string, description: string) {
    this.code = code;
    this.description = description;
  }
}

export class RoleResponseDto {
  @ApiProperty({ example: 'asset_manager' })
  readonly code: string;

  @ApiProperty({ example: 'Asset Manager' })
  readonly name: string;

  @ApiProperty({ description: 'Built-in roles cannot be removed.' })
  readonly isSystem: boolean;

  @ApiProperty({ type: [RolePermissionDto] })
  readonly permissions: RolePermissionDto[];

  constructor(role: RoleRecord) {
    this.code = role.code;
    this.name = role.name;
    this.isSystem = role.isSystem;
    this.permissions = role.rolePermissions
      .map(({ permission }) => new RolePermissionDto(permission.code, permission.description))
      .sort((left, right) => left.code.localeCompare(right.code));
  }
}

@Injectable()
export class RoleRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<RoleRecord[]> {
    return this.prisma.role.findMany({
      select: {
        code: true,
        name: true,
        isSystem: true,
        rolePermissions: { select: { permission: { select: { code: true, description: true } } } },
      },
      orderBy: { name: 'asc' },
    });
  }
}

@Injectable()
export class ListRolesUseCase {
  constructor(private readonly roles: RoleRepository) {}

  execute(): Promise<RoleRecord[]> {
    return this.roles.list();
  }
}

@ApiTags('Roles')
@ApiCookieAuth()
@Controller('roles')
export class RolesController {
  constructor(private readonly listRoles: ListRolesUseCase) {}

  @Get()
  @RequirePermissions('roles.read')
  @ApiOperation({ summary: 'Every role and the permissions it grants.' })
  @ApiOkResponse({ type: [RoleResponseDto] })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  async list(): Promise<RoleResponseDto[]> {
    return (await this.listRoles.execute()).map((role) => new RoleResponseDto(role));
  }
}

@Module({
  controllers: [RolesController],
  providers: [RoleRepository, ListRolesUseCase],
})
export class RolesModule {}
