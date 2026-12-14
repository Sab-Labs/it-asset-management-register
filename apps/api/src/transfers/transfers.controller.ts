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
  ApproveTransferDto,
  ListTransfersQueryDto,
  RequestTransferDto,
  TransferListResponseDto,
  TransferReasonDto,
  TransferResponseDto,
} from './dto/transfer.dto';
import { toDbTransferKind, toDbTransferStatus } from './transfer-rules';
import { TransferRepository } from './transfer.repository';
import type { TransferListFilter } from './transfer.repository';
import { ManageTransferUseCase } from './use-cases/manage-transfer.use-case';
import { TransferQueriesUseCase } from './use-cases/transfer-queries.use-case';

const ID = new ParseUUIDPipe();
const STATE_CONFLICT = 'INVALID_TRANSFER_STATE';

function toFilter(query: ListTransfersQueryDto): TransferListFilter {
  return {
    page: query.page,
    pageSize: query.pageSize,
    status: query.status === undefined ? undefined : toDbTransferStatus(query.status),
    kind: query.kind === undefined ? undefined : toDbTransferKind(query.kind),
    assetId: query.assetId,
    employeeId: query.employeeId,
  };
}

@ApiTags('Transfers')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('transfers')
export class TransfersController {
  constructor(
    private readonly queries: TransferQueriesUseCase,
    private readonly manage: ManageTransferUseCase,
  ) {}

  @Get()
  @RequireAnyPermission('transfers.read', 'transfers.read.department')
  @ApiOperation({
    summary: 'Transfers in scope, newest first; filter by status, kind, asset, employee.',
  })
  @ApiOkResponse({ type: TransferListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListTransfersQueryDto,
  ): Promise<TransferListResponseDto> {
    return new TransferListResponseDto(query, await this.queries.list(auth, toFilter(query)));
  }

  @Get(':transferId')
  @RequireAnyPermission('transfers.read', 'transfers.read.department', 'assets.read.own')
  @ApiOperation({ summary: 'One transfer, with the previous and new holder or place.' })
  @ApiOkResponse({ type: TransferResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(
    @CurrentUser() auth: AuthContext,
    @Param('transferId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<TransferResponseDto> {
    return new TransferResponseDto(await this.queries.getById(auth, id, getRequestOrigin(request)));
  }

  @Post()
  @RequirePermissions('transfers.manage')
  @ApiOperation({
    summary:
      'Transfer an asset to another employee (handed over when they acknowledge), department or location.',
  })
  @ApiCreatedResponse({ type: TransferResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description:
      'VALIDATION_FAILED, INVALID_TRANSFER_TARGET, INVALID_ASSET, INVALID_EMPLOYEE, INVALID_DEPARTMENT, INVALID_LOCATION, SAME_HOLDER, SAME_DEPARTMENT, SAME_LOCATION or INVALID_TRANSFER_DATE',
  })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description:
      'ASSET_NOT_HELD, EMPLOYEE_INACTIVE, NO_APPROVER, TRANSFER_FOLLOWS_HOLDER or TRANSFER_PENDING',
  })
  async request(
    @CurrentUser() auth: AuthContext,
    @Body() body: RequestTransferDto,
    @Req() request: AppRequest,
  ): Promise<TransferResponseDto> {
    return new TransferResponseDto(
      await this.manage.request(
        auth,
        {
          assetId: body.assetId,
          kind: body.kind,
          toEmployeeId: body.toEmployeeId,
          toDepartmentId: body.toDepartmentId,
          toLocationId: body.toLocationId,
          transferDate: body.transferDate,
          reason: body.reason,
        },
        getRequestOrigin(request),
      ),
    );
  }

  @Post(':transferId/approve')
  @HttpCode(200)
  @RequirePermissions('transfers.approve')
  @ApiOperation({ summary: 'Approve a transfer into your department.' })
  @ApiOkResponse({ type: TransferResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async approve(
    @CurrentUser() auth: AuthContext,
    @Param('transferId', ID) id: string,
    @Body() body: ApproveTransferDto,
    @Req() request: AppRequest,
  ): Promise<TransferResponseDto> {
    return new TransferResponseDto(
      await this.manage.approve(auth, id, body.reason ?? null, getRequestOrigin(request)),
    );
  }

  @Post(':transferId/reject')
  @HttpCode(200)
  @RequirePermissions('transfers.approve')
  @ApiOperation({ summary: 'Reject a transfer into your department, with a reason.' })
  @ApiOkResponse({ type: TransferResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async reject(
    @CurrentUser() auth: AuthContext,
    @Param('transferId', ID) id: string,
    @Body() body: TransferReasonDto,
    @Req() request: AppRequest,
  ): Promise<TransferResponseDto> {
    return new TransferResponseDto(
      await this.manage.reject(auth, id, body.reason, getRequestOrigin(request)),
    );
  }

  @Post(':transferId/acknowledge')
  @HttpCode(200)
  @RequirePermissions('assignments.acknowledge')
  @ApiOperation({ summary: 'Acknowledge a transfer to you. The asset is then yours.' })
  @ApiOkResponse({ type: TransferResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async acknowledge(
    @CurrentUser() auth: AuthContext,
    @Param('transferId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<TransferResponseDto> {
    return new TransferResponseDto(
      await this.manage.acknowledge(auth, id, getRequestOrigin(request)),
    );
  }

  @Post(':transferId/cancel')
  @HttpCode(200)
  @RequirePermissions('transfers.manage')
  @ApiOperation({ summary: 'Cancel a waiting transfer, with a reason.' })
  @ApiOkResponse({ type: TransferResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async cancel(
    @CurrentUser() auth: AuthContext,
    @Param('transferId', ID) id: string,
    @Body() body: TransferReasonDto,
    @Req() request: AppRequest,
  ): Promise<TransferResponseDto> {
    return new TransferResponseDto(
      await this.manage.cancel(auth, id, body.reason, getRequestOrigin(request)),
    );
  }
}

@ApiTags('Transfers')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('me/transfers')
export class MyTransfersController {
  constructor(private readonly queries: TransferQueriesUseCase) {}

  @Get()
  @RequirePermissions('assets.read.own')
  @ApiOperation({ summary: 'Transfers you send or receive.' })
  @ApiOkResponse({ type: TransferListResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListTransfersQueryDto,
  ): Promise<TransferListResponseDto> {
    return new TransferListResponseDto(query, await this.queries.mine(auth, toFilter(query)));
  }
}

@Module({
  controllers: [TransfersController, MyTransfersController],
  providers: [TransferRepository, TransferQueriesUseCase, ManageTransferUseCase],
})
export class TransfersModule {}
