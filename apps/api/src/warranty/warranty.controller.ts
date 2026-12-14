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
import {
  AmcItemDto,
  AmcListResponseDto,
  AmcViewQueryDto,
  AssetWarrantyResponseDto,
  ContractResponseDto,
  CreateContractDto,
  UpdateContractDto,
  WarrantyDto,
  WarrantyItemDto,
  WarrantyListResponseDto,
  WarrantyViewQueryDto,
} from './dto/warranty.dto';
import { ManageAmcContractUseCase } from './use-cases/manage-amc-contract.use-case';
import type { ContractInput } from './use-cases/manage-amc-contract.use-case';
import { WarrantyQueriesUseCase } from './use-cases/warranty-queries.use-case';
import { WarrantyRepository } from './warranty.repository';
import type { ContractRecord } from './warranty.repository';

const ID = new ParseUUIDPipe();

function toInput(body: CreateContractDto | UpdateContractDto): ContractInput {
  return {
    vendor: body.vendor,
    contractReference: body.contractReference,
    startDate: body.startDate,
    endDate: body.endDate,
    cost: body.cost ?? null,
    notes: body.notes ?? null,
  };
}

@ApiTags('Warranty and AMC')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('assets/:assetId')
export class AssetWarrantyController {
  constructor(
    private readonly queries: WarrantyQueriesUseCase,
    private readonly manage: ManageAmcContractUseCase,
  ) {}

  @Get('warranty')
  @RequirePermissions('assets.read')
  @ApiOperation({ summary: "An asset's warranty and AMC contracts, with expiry states." })
  @ApiOkResponse({ type: AssetWarrantyResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async read(@Param('assetId', ID) assetId: string): Promise<AssetWarrantyResponseDto> {
    const view = await this.queries.forAsset(assetId);
    return new AssetWarrantyResponseDto(
      new WarrantyDto(view.asset, view.expiry),
      view.contracts.map(({ contract, expiry }) => new ContractResponseDto(contract, expiry)),
    );
  }

  @Post('amc-contracts')
  @RequirePermissions('warranty.manage')
  @ApiOperation({ summary: 'Record an AMC contract. It may not overlap another for the asset.' })
  @ApiCreatedResponse({ type: ContractResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'AMC_OVERLAP' })
  async create(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Body() body: CreateContractDto,
    @Req() request: AppRequest,
  ): Promise<ContractResponseDto> {
    return this.respond(
      await this.manage.create(auth, assetId, toInput(body), getRequestOrigin(request)),
    );
  }

  @Patch('amc-contracts/:contractId')
  @RequirePermissions('warranty.manage')
  @ApiOperation({ summary: 'Replace an AMC contract. Every field is sent; history is kept.' })
  @ApiOkResponse({ type: ContractResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'AMC_OVERLAP or STALE_UPDATE' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Param('contractId', ID) contractId: string,
    @Body() body: UpdateContractDto,
    @Req() request: AppRequest,
  ): Promise<ContractResponseDto> {
    return this.respond(
      await this.manage.update(
        auth,
        assetId,
        contractId,
        toInput(body),
        new Date(body.expectedUpdatedAt),
        getRequestOrigin(request),
      ),
    );
  }

  /** A written contract with its expiry state, counted the same way as the reads. */
  private async respond(contract: ContractRecord): Promise<ContractResponseDto> {
    return new ContractResponseDto(contract, await this.queries.expiryOf(contract.endDate));
  }
}

@ApiTags('Warranty and AMC')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller()
export class ExpiryViewsController {
  constructor(private readonly queries: WarrantyQueriesUseCase) {}

  @Get('warranties/expiring')
  @RequirePermissions('assets.read')
  @ApiOperation({ summary: 'Warranties expiring within the reminder intervals, or expired.' })
  @ApiOkResponse({ type: WarrantyListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async warranties(@Query() query: WarrantyViewQueryDto): Promise<WarrantyListResponseDto> {
    const page = await this.queries.expiringWarranties(query.state, query);
    return new WarrantyListResponseDto(query, {
      items: page.items.map(({ row, expiry }) => new WarrantyItemDto(row, expiry)),
      totalItems: page.totalItems,
    });
  }

  @Get('amc/expiring')
  @RequirePermissions('assets.read')
  @ApiOperation({ summary: "Each asset's latest AMC contract when due for renewal, or expired." })
  @ApiOkResponse({ type: AmcListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async contracts(@Query() query: AmcViewQueryDto): Promise<AmcListResponseDto> {
    const page = await this.queries.renewalsDue(query.state, query);
    return new AmcListResponseDto(query, {
      items: page.items.map(({ row, expiry }) => new AmcItemDto(row, expiry)),
      totalItems: page.totalItems,
    });
  }
}

@Module({
  controllers: [AssetWarrantyController, ExpiryViewsController],
  providers: [WarrantyRepository, WarrantyQueriesUseCase, ManageAmcContractUseCase],
})
export class WarrantyModule {}
