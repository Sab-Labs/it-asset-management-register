import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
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
import { toDbAssignmentStatus } from './assignment-rules';
import { AssignmentRepository } from './assignment.repository';
import type { AssignmentListFilter } from './assignment.repository';
import {
  AllocateAssetDto,
  ApproveAssignmentDto,
  AssignmentListResponseDto,
  AssignmentResponseDto,
  ListAssignmentsQueryDto,
  ReasonDto,
} from './dto/assignment.dto';
import { AssignmentQueriesUseCase } from './use-cases/assignment-queries.use-case';
import { ManageAssignmentUseCase } from './use-cases/manage-assignment.use-case';

const ID = new ParseUUIDPipe();

function toFilter(query: ListAssignmentsQueryDto): AssignmentListFilter {
  return {
    page: query.page,
    pageSize: query.pageSize,
    status: query.status === undefined ? undefined : toDbAssignmentStatus(query.status),
    employeeId: query.employeeId,
    assetId: query.assetId,
  };
}

@ApiTags('Assignments')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('assignments')
export class AssignmentsController {
  constructor(
    private readonly queries: AssignmentQueriesUseCase,
    private readonly manage: ManageAssignmentUseCase,
  ) {}

  @Get()
  @RequireAnyPermission('assignments.read', 'assignments.read.department')
  @ApiOperation({
    summary: 'Assignments in scope, newest first; filter by status, employee, asset.',
  })
  @ApiOkResponse({ type: AssignmentListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListAssignmentsQueryDto,
  ): Promise<AssignmentListResponseDto> {
    return new AssignmentListResponseDto(query, await this.queries.list(auth, toFilter(query)));
  }

  @Get(':assignmentId')
  @RequireAnyPermission('assignments.read', 'assignments.read.department', 'assets.read.own')
  @ApiOperation({ summary: 'One assignment: the allocation record.' })
  @ApiOkResponse({ type: AssignmentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(
    @CurrentUser() auth: AuthContext,
    @Param('assignmentId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<AssignmentResponseDto> {
    return new AssignmentResponseDto(
      await this.queries.getById(auth, id, getRequestOrigin(request)),
    );
  }

  @Post()
  @RequirePermissions('assignments.manage')
  @ApiOperation({ summary: 'Allocate an Available asset to an active employee.' })
  @ApiCreatedResponse({ type: AssignmentResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED, INVALID_ASSET, INVALID_EMPLOYEE or INVALID_ALLOCATION_DATE',
  })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'ASSET_NOT_AVAILABLE, EMPLOYEE_INACTIVE, CATEGORY_INACTIVE or NO_APPROVER',
  })
  async allocate(
    @CurrentUser() auth: AuthContext,
    @Body() body: AllocateAssetDto,
    @Req() request: AppRequest,
  ): Promise<AssignmentResponseDto> {
    return new AssignmentResponseDto(
      await this.manage.allocate(
        auth,
        {
          assetId: body.assetId,
          employeeId: body.employeeId,
          allocatedOn: body.allocatedOn,
          condition: body.condition,
          remarks: body.remarks ?? null,
        },
        getRequestOrigin(request),
      ),
    );
  }

  @Post(':assignmentId/approve')
  @HttpCode(200)
  @RequirePermissions('assignments.approve')
  @ApiOperation({ summary: 'Approve an allocation to an employee of your department.' })
  @ApiOkResponse({ type: AssignmentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'INVALID_ASSIGNMENT_STATE' })
  async approve(
    @CurrentUser() auth: AuthContext,
    @Param('assignmentId', ID) id: string,
    @Body() body: ApproveAssignmentDto,
    @Req() request: AppRequest,
  ): Promise<AssignmentResponseDto> {
    return new AssignmentResponseDto(
      await this.manage.approve(auth, id, body.reason ?? null, getRequestOrigin(request)),
    );
  }

  @Post(':assignmentId/reject')
  @HttpCode(200)
  @RequirePermissions('assignments.approve')
  @ApiOperation({ summary: 'Reject an allocation, with a reason. The asset becomes Available.' })
  @ApiOkResponse({ type: AssignmentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'INVALID_ASSIGNMENT_STATE' })
  async reject(
    @CurrentUser() auth: AuthContext,
    @Param('assignmentId', ID) id: string,
    @Body() body: ReasonDto,
    @Req() request: AppRequest,
  ): Promise<AssignmentResponseDto> {
    return new AssignmentResponseDto(
      await this.manage.reject(auth, id, body.reason, getRequestOrigin(request)),
    );
  }

  @Post(':assignmentId/acknowledge')
  @HttpCode(200)
  @RequirePermissions('assignments.acknowledge')
  @ApiOperation({ summary: 'Acknowledge an allocation made to you. The asset becomes Assigned.' })
  @ApiOkResponse({ type: AssignmentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'INVALID_ASSIGNMENT_STATE' })
  async acknowledge(
    @CurrentUser() auth: AuthContext,
    @Param('assignmentId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<AssignmentResponseDto> {
    return new AssignmentResponseDto(
      await this.manage.acknowledge(auth, id, getRequestOrigin(request)),
    );
  }

  @Post(':assignmentId/cancel')
  @HttpCode(200)
  @RequirePermissions('assignments.manage')
  @ApiOperation({ summary: 'Cancel a pending allocation, with a reason.' })
  @ApiOkResponse({ type: AssignmentResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'INVALID_ASSIGNMENT_STATE' })
  async cancel(
    @CurrentUser() auth: AuthContext,
    @Param('assignmentId', ID) id: string,
    @Body() body: ReasonDto,
    @Req() request: AppRequest,
  ): Promise<AssignmentResponseDto> {
    return new AssignmentResponseDto(
      await this.manage.cancel(auth, id, body.reason, getRequestOrigin(request)),
    );
  }
}

@ApiTags('Assignments')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('me/assignments')
export class MyAssignmentsController {
  constructor(private readonly queries: AssignmentQueriesUseCase) {}

  @Get()
  @RequirePermissions('assets.read.own')
  @ApiOperation({ summary: 'Your own assignments, current and past.' })
  @ApiOkResponse({ type: AssignmentListResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListAssignmentsQueryDto,
  ): Promise<AssignmentListResponseDto> {
    return new AssignmentListResponseDto(query, await this.queries.mine(auth, toFilter(query)));
  }
}

@Module({
  controllers: [AssignmentsController, MyAssignmentsController],
  providers: [AssignmentRepository, AssignmentQueriesUseCase, ManageAssignmentUseCase],
})
export class AssignmentsModule {}
