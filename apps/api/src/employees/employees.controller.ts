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
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { parseActiveFilter, SetActiveDto } from '../common/master-data';
import {
  CreateEmployeeDto,
  EmployeeListResponseDto,
  EmployeeResponseDto,
  ListEmployeesQueryDto,
  UpdateEmployeeDto,
} from './dto/employee.dto';
import { EmployeeRepository } from './employee.repository';
import { EmployeeQueriesUseCase } from './use-cases/employee-queries.use-case';
import { ManageEmployeeUseCase } from './use-cases/manage-employee.use-case';

const ID = new ParseUUIDPipe();
const REFERENCE_ERRORS =
  'VALIDATION_FAILED, INVALID_DEPARTMENT, INVALID_LOCATION, INVALID_MANAGER, REPORTING_CYCLE or INVALID_USER';

@ApiTags('Employees')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('employees')
export class EmployeesController {
  constructor(
    private readonly queries: EmployeeQueriesUseCase,
    private readonly manage: ManageEmployeeUseCase,
  ) {}

  @Get()
  @RequireAnyPermission('employees.read', 'employees.read.department')
  @ApiOperation({
    summary: 'List employees. Department managers see only their own department.',
  })
  @ApiOkResponse({ type: EmployeeListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListEmployeesQueryDto,
  ): Promise<EmployeeListResponseDto> {
    const result = await this.queries.list(auth, {
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      isActive: parseActiveFilter(query.isActive),
      departmentId: query.departmentId,
      locationId: query.locationId,
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    });
    return new EmployeeListResponseDto(query, result);
  }

  @Get(':employeeId')
  @RequireAnyPermission('employees.read', 'employees.read.department')
  @ApiOperation({ summary: 'One employee, if it is within your scope.' })
  @ApiOkResponse({ type: EmployeeResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(
    @CurrentUser() auth: AuthContext,
    @Param('employeeId', ID) id: string,
  ): Promise<EmployeeResponseDto> {
    return new EmployeeResponseDto(await this.queries.getById(auth, id));
  }

  @Post()
  @RequirePermissions('admin.employees.manage')
  @ApiOperation({ summary: 'Create an employee record.' })
  @ApiCreatedResponse({ type: EmployeeResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: REFERENCE_ERRORS })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'CODE_TAKEN, EMAIL_TAKEN or USER_ALREADY_LINKED',
  })
  async create(
    @CurrentUser() auth: AuthContext,
    @Body() body: CreateEmployeeDto,
    @Req() request: AppRequest,
  ): Promise<EmployeeResponseDto> {
    const { employeeCode, ...data } = body;
    return new EmployeeResponseDto(
      await this.manage.create(auth, employeeCode, data, getRequestOrigin(request)),
    );
  }

  @Patch(':employeeId')
  @RequirePermissions('admin.employees.manage')
  @ApiOperation({ summary: 'Update an employee record. The employee code cannot change.' })
  @ApiOkResponse({ type: EmployeeResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: REFERENCE_ERRORS })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'EMAIL_TAKEN, USER_ALREADY_LINKED or STALE_UPDATE',
  })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('employeeId', ID) id: string,
    @Body() body: UpdateEmployeeDto,
    @Req() request: AppRequest,
  ): Promise<EmployeeResponseDto> {
    const { expectedUpdatedAt, ...data } = body;
    return new EmployeeResponseDto(
      await this.manage.update(auth, id, data, expectedUpdatedAt, getRequestOrigin(request)),
    );
  }

  @Patch(':employeeId/status')
  @RequirePermissions('admin.employees.manage')
  @ApiOperation({ summary: 'Activate or deactivate an employee. There is no delete.' })
  @ApiOkResponse({ type: EmployeeResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description:
      'EMPLOYEE_MANAGES_DEPARTMENT, EMPLOYEE_HOLDS_ASSETS, EMPLOYEE_HOLDS_LICENSES or STALE_UPDATE',
  })
  async setStatus(
    @CurrentUser() auth: AuthContext,
    @Param('employeeId', ID) id: string,
    @Body() body: SetActiveDto,
    @Req() request: AppRequest,
  ): Promise<EmployeeResponseDto> {
    return new EmployeeResponseDto(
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
  controllers: [EmployeesController],
  providers: [EmployeeRepository, EmployeeQueriesUseCase, ManageEmployeeUseCase],
})
export class EmployeesModule {}
