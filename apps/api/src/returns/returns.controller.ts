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
import {
  InspectReturnDto,
  ListReturnsQueryDto,
  ProcessReturnDto,
  ReturnListResponseDto,
  ReturnResponseDto,
} from './dto/return.dto';
import { toDbReturnStatus } from './return-rules';
import { ReturnRepository } from './return.repository';
import type { ReturnListFilter } from './return.repository';
import { ManageReturnUseCase } from './use-cases/manage-return.use-case';
import { ReturnQueriesUseCase } from './use-cases/return-queries.use-case';

const ID = new ParseUUIDPipe();

function toFilter(query: ListReturnsQueryDto): ReturnListFilter {
  return {
    page: query.page,
    pageSize: query.pageSize,
    status: query.status === undefined ? undefined : toDbReturnStatus(query.status),
    employeeId: query.employeeId,
    assetId: query.assetId,
  };
}

@ApiTags('Returns')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('returns')
export class ReturnsController {
  constructor(
    private readonly queries: ReturnQueriesUseCase,
    private readonly manage: ManageReturnUseCase,
  ) {}

  @Get()
  @RequireAnyPermission('assignments.read', 'assignments.read.department')
  @ApiOperation({ summary: 'Returns in scope, newest first; filter by status, employee, asset.' })
  @ApiOkResponse({ type: ReturnListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListReturnsQueryDto,
  ): Promise<ReturnListResponseDto> {
    return new ReturnListResponseDto(query, await this.queries.list(auth, toFilter(query)));
  }

  @Get(':returnId')
  @RequireAnyPermission('assignments.read', 'assignments.read.department', 'assets.read.own')
  @ApiOperation({ summary: 'One return with its inspection.' })
  @ApiOkResponse({ type: ReturnResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(
    @CurrentUser() auth: AuthContext,
    @Param('returnId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<ReturnResponseDto> {
    return new ReturnResponseDto(await this.queries.getById(auth, id, getRequestOrigin(request)));
  }

  @Post()
  @RequirePermissions('returns.manage')
  @ApiOperation({ summary: 'Process the return of an active assignment.' })
  @ApiCreatedResponse({ type: ReturnResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED, INVALID_ASSIGNMENT or INVALID_RETURN_DATE',
  })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'ASSIGNMENT_NOT_ACTIVE' })
  async process(
    @CurrentUser() auth: AuthContext,
    @Body() body: ProcessReturnDto,
    @Req() request: AppRequest,
  ): Promise<ReturnResponseDto> {
    return new ReturnResponseDto(
      await this.manage.process(
        auth,
        {
          assignmentId: body.assignmentId,
          returnedOn: body.returnedOn,
          condition: body.condition,
          missingItems: body.missingItems ?? null,
          damageNotes: body.damageNotes ?? null,
          remarks: body.remarks ?? null,
        },
        getRequestOrigin(request),
      ),
    );
  }

  @Post(':returnId/inspect')
  @HttpCode(200)
  @RequirePermissions('returns.manage')
  @ApiOperation({ summary: 'Inspect a returned asset and set its next status (BR-20).' })
  @ApiOkResponse({ type: ReturnResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: 'NOTES_REQUIRED' })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'INVALID_RETURN_STATE' })
  async inspect(
    @CurrentUser() auth: AuthContext,
    @Param('returnId', ID) id: string,
    @Body() body: InspectReturnDto,
    @Req() request: AppRequest,
  ): Promise<ReturnResponseDto> {
    return new ReturnResponseDto(
      await this.manage.inspect(
        auth,
        id,
        { outcome: body.outcome, condition: body.condition, notes: body.notes ?? null },
        getRequestOrigin(request),
      ),
    );
  }

  @Post(':returnId/acknowledge')
  @HttpCode(200)
  @RequirePermissions('returns.acknowledge')
  @ApiOperation({ summary: 'Acknowledge the return of an asset you held.' })
  @ApiOkResponse({ type: ReturnResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'ALREADY_ACKNOWLEDGED' })
  async acknowledge(
    @CurrentUser() auth: AuthContext,
    @Param('returnId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<ReturnResponseDto> {
    return new ReturnResponseDto(
      await this.manage.acknowledge(auth, id, getRequestOrigin(request)),
    );
  }
}

@ApiTags('Returns')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('me/returns')
export class MyReturnsController {
  constructor(private readonly queries: ReturnQueriesUseCase) {}

  @Get()
  @RequirePermissions('assets.read.own')
  @ApiOperation({ summary: 'Returns of assets you held.' })
  @ApiOkResponse({ type: ReturnListResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListReturnsQueryDto,
  ): Promise<ReturnListResponseDto> {
    return new ReturnListResponseDto(query, await this.queries.mine(auth, toFilter(query)));
  }
}

@Module({
  controllers: [ReturnsController, MyReturnsController],
  providers: [ReturnRepository, ReturnQueriesUseCase, ManageReturnUseCase],
})
export class ReturnsModule {}
