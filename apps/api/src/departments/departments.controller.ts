import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { parseActiveFilter, SetActiveDto } from '../common/master-data';
import { DepartmentRepository } from './department.repository';
import {
  CreateDepartmentDto,
  DepartmentListResponseDto,
  DepartmentResponseDto,
  ListDepartmentsQueryDto,
  UpdateDepartmentDto,
} from './dto/department.dto';
import {
  DepartmentQueriesUseCase,
  ManageDepartmentUseCase,
} from './use-cases/manage-department.use-case';

const ID = new ParseUUIDPipe();

@ApiTags('Departments')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('departments')
export class DepartmentsController {
  constructor(
    private readonly queries: DepartmentQueriesUseCase,
    private readonly manage: ManageDepartmentUseCase,
  ) {}

  @Get()
  @RequirePermissions('departments.read')
  @ApiOperation({ summary: 'List departments, with search, status filter, sorting and paging.' })
  @ApiOkResponse({ type: DepartmentListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(@Query() query: ListDepartmentsQueryDto): Promise<DepartmentListResponseDto> {
    const result = await this.queries.list({
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      isActive: parseActiveFilter(query.isActive),
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    });
    return new DepartmentListResponseDto(query, result);
  }

  @Get(':departmentId')
  @RequirePermissions('departments.read')
  @ApiOperation({ summary: 'One department.' })
  @ApiOkResponse({ type: DepartmentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(@Param('departmentId', ID) id: string): Promise<DepartmentResponseDto> {
    return new DepartmentResponseDto(await this.queries.getById(id));
  }

  @Post()
  @RequirePermissions('admin.departments.manage')
  @ApiOperation({ summary: 'Create a department.' })
  @ApiCreatedResponse({ type: DepartmentResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or INVALID_MANAGER',
  })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'CODE_TAKEN' })
  async create(
    @CurrentUser() auth: AuthContext,
    @Body() body: CreateDepartmentDto,
    @Req() request: AppRequest,
  ): Promise<DepartmentResponseDto> {
    const { code, ...data } = body;
    return new DepartmentResponseDto(
      await this.manage.create(auth, code, data, getRequestOrigin(request)),
    );
  }

  @Patch(':departmentId')
  @RequirePermissions('admin.departments.manage')
  @ApiOperation({ summary: 'Update a department. The code cannot change.' })
  @ApiOkResponse({ type: DepartmentResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or INVALID_MANAGER',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'STALE_UPDATE' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('departmentId', ID) id: string,
    @Body() body: UpdateDepartmentDto,
    @Req() request: AppRequest,
  ): Promise<DepartmentResponseDto> {
    const { expectedUpdatedAt, ...data } = body;
    return new DepartmentResponseDto(
      await this.manage.update(auth, id, data, expectedUpdatedAt, getRequestOrigin(request)),
    );
  }

  @Patch(':departmentId/status')
  @RequirePermissions('admin.departments.manage')
  @ApiOperation({ summary: 'Activate or deactivate a department. There is no delete.' })
  @ApiOkResponse({ type: DepartmentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'DEPARTMENT_HAS_EMPLOYEES or STALE_UPDATE',
  })
  async setStatus(
    @CurrentUser() auth: AuthContext,
    @Param('departmentId', ID) id: string,
    @Body() body: SetActiveDto,
    @Req() request: AppRequest,
  ): Promise<DepartmentResponseDto> {
    return new DepartmentResponseDto(
      await this.manage.setActive(
        auth,
        id,
        body.isActive,
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }
}

@Module({
  controllers: [DepartmentsController],
  providers: [DepartmentRepository, DepartmentQueriesUseCase, ManageDepartmentUseCase],
})
export class DepartmentsModule {}
