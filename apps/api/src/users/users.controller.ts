import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, RequirePermissions, StrictRateLimit } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import {
  CreateUserDto,
  ListUsersQueryDto,
  ResetUserPasswordDto,
  SetUserRolesDto,
  SetUserStatusDto,
  UpdateUserDto,
} from './dto/user-request.dto';
import { UserListResponseDto, UserResponseDto } from './dto/user-response.dto';
import { CreateUserUseCase } from './use-cases/create-user.use-case';
import { ResetUserPasswordUseCase } from './use-cases/reset-user-password.use-case';
import { SetUserRolesUseCase } from './use-cases/set-user-roles.use-case';
import { SetUserStatusUseCase } from './use-cases/set-user-status.use-case';
import { UpdateUserUseCase } from './use-cases/update-user.use-case';
import { UserQueriesUseCase } from './use-cases/user-queries.use-case';

const USER_ID = new ParseUUIDPipe();

@ApiTags('Users')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('users')
export class UsersController {
  constructor(
    private readonly queries: UserQueriesUseCase,
    private readonly createUser: CreateUserUseCase,
    private readonly updateUser: UpdateUserUseCase,
    private readonly setUserStatus: SetUserStatusUseCase,
    private readonly setUserRoles: SetUserRolesUseCase,
    private readonly resetUserPassword: ResetUserPasswordUseCase,
  ) {}

  @Get()
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'List users, with search, filters, sorting and paging.' })
  @ApiOkResponse({ type: UserListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(@Query() query: ListUsersQueryDto): Promise<UserListResponseDto> {
    const result = await this.queries.list({
      page: query.page,
      pageSize: query.pageSize,
      search: query.search?.trim() || undefined,
      isActive: query.isActive === undefined ? undefined : query.isActive === 'true',
      roleCode: query.roleCode,
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    });
    return new UserListResponseDto(query, result);
  }

  @Post()
  @RequirePermissions('admin.users.manage')
  @ApiOperation({
    summary: 'Create a user with a temporary password. Also needs admin.roles.assign.',
  })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED, WEAK_PASSWORD or UNKNOWN_ROLE',
  })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'EMAIL_TAKEN' })
  async create(
    @CurrentUser() auth: AuthContext,
    @Body() body: CreateUserDto,
    @Req() request: AppRequest,
  ): Promise<UserResponseDto> {
    return new UserResponseDto(
      await this.createUser.execute(auth, body, getRequestOrigin(request)),
    );
  }

  @Get(':userId')
  @RequirePermissions('users.read')
  @ApiOperation({ summary: 'One user.' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(@Param('userId', USER_ID) userId: string): Promise<UserResponseDto> {
    return new UserResponseDto(await this.queries.getById(userId));
  }

  @Patch(':userId')
  @RequirePermissions('admin.users.manage')
  @ApiOperation({ summary: "Change a user's email." })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'EMAIL_TAKEN or STALE_UPDATE' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('userId', USER_ID) userId: string,
    @Body() body: UpdateUserDto,
    @Req() request: AppRequest,
  ): Promise<UserResponseDto> {
    return new UserResponseDto(
      await this.updateUser.execute(auth, userId, body, getRequestOrigin(request)),
    );
  }

  @Patch(':userId/status')
  @RequirePermissions('admin.users.manage')
  @ApiOperation({ summary: 'Activate or deactivate a user. Deactivating ends their sessions.' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'CANNOT_CHANGE_OWN_STATUS, LAST_SUPER_ADMIN or STALE_UPDATE',
  })
  async setStatus(
    @CurrentUser() auth: AuthContext,
    @Param('userId', USER_ID) userId: string,
    @Body() body: SetUserStatusDto,
    @Req() request: AppRequest,
  ): Promise<UserResponseDto> {
    return new UserResponseDto(
      await this.setUserStatus.execute(auth, userId, body, getRequestOrigin(request)),
    );
  }

  @Put(':userId/roles')
  @RequirePermissions('admin.roles.assign')
  @ApiOperation({ summary: "Replace a user's roles. Ends their sessions." })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or UNKNOWN_ROLE',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'CANNOT_CHANGE_OWN_ROLES, LAST_SUPER_ADMIN or STALE_UPDATE',
  })
  async setRoles(
    @CurrentUser() auth: AuthContext,
    @Param('userId', USER_ID) userId: string,
    @Body() body: SetUserRolesDto,
    @Req() request: AppRequest,
  ): Promise<UserResponseDto> {
    return new UserResponseDto(
      await this.setUserRoles.execute(auth, userId, body, getRequestOrigin(request)),
    );
  }

  @Post(':userId/reset-password')
  @RequirePermissions('admin.users.manage')
  @StrictRateLimit()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Set a temporary password for another user. Ends their sessions and any lock.',
  })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or WEAK_PASSWORD',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'USE_CHANGE_PASSWORD' })
  async resetPassword(
    @CurrentUser() auth: AuthContext,
    @Param('userId', USER_ID) userId: string,
    @Body() body: ResetUserPasswordDto,
    @Req() request: AppRequest,
  ): Promise<UserResponseDto> {
    return new UserResponseDto(
      await this.resetUserPassword.execute(
        auth,
        userId,
        body.temporaryPassword,
        getRequestOrigin(request),
      ),
    );
  }
}
