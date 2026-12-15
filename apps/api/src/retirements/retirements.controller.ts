import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { AssetsModule } from '../assets/assets.controller';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import {
  LifecycleResponseDto,
  RetireAssetDto,
  RetirementResponseDto,
  UpdateDisposalDto,
} from './dto/retirement.dto';
import { RetirementRepository } from './retirement.repository';
import { ManageRetirementUseCase } from './use-cases/manage-retirement.use-case';

const ID = new ParseUUIDPipe();

@ApiTags('Asset retirement')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('assets/:assetId')
export class RetirementsController {
  constructor(private readonly retirements: ManageRetirementUseCase) {}

  @Post('retirement')
  @RequirePermissions('assets.retire')
  @ApiOperation({
    summary:
      'Retire an asset. Closes a waiting return and cancels an open repair in the same step.',
  })
  @ApiCreatedResponse({ type: RetirementResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED, INVALID_RETIREMENT_DATE or INVALID_DISPOSAL_DATE',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'ASSET_HELD, ASSET_RETIRED or STALE_UPDATE',
  })
  async retire(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Body() body: RetireAssetDto,
    @Req() request: AppRequest,
  ): Promise<RetirementResponseDto> {
    return new RetirementResponseDto(
      await this.retirements.retire(
        auth,
        assetId,
        {
          reason: body.reason,
          retirementDate: body.retirementDate,
          disposalMethod: body.disposalMethod ?? null,
          disposalDate: body.disposalDate ?? null,
          disposalValue: body.disposalValue ?? null,
          notes: body.notes ?? null,
        },
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }

  @Get('retirement')
  @RequireAnyPermission('assets.read', 'assets.read.department', 'assets.read.own')
  @ApiOperation({ summary: "A retired asset's retirement and disposal record." })
  @ApiOkResponse({ type: RetirementResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async get(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Req() request: AppRequest,
  ): Promise<RetirementResponseDto> {
    return new RetirementResponseDto(
      await this.retirements.get(auth, assetId, getRequestOrigin(request)),
    );
  }

  @Patch('retirement')
  @RequirePermissions('assets.retire')
  @ApiOperation({ summary: 'Record or change the disposal of a retired asset.' })
  @ApiOkResponse({ type: RetirementResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or INVALID_DISPOSAL_DATE',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'STALE_UPDATE' })
  async updateDisposal(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Body() body: UpdateDisposalDto,
    @Req() request: AppRequest,
  ): Promise<RetirementResponseDto> {
    return new RetirementResponseDto(
      await this.retirements.updateDisposal(
        auth,
        assetId,
        {
          disposalMethod: body.disposalMethod,
          disposalDate: body.disposalDate,
          disposalValue: body.disposalValue,
        },
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }

  @Get('lifecycle')
  @RequireAnyPermission('assets.read', 'assets.read.department', 'assets.read.own')
  @ApiOperation({ summary: 'The lifecycle stages the asset has reached, and its current one.' })
  @ApiOkResponse({ type: LifecycleResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async lifecycle(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Req() request: AppRequest,
  ): Promise<LifecycleResponseDto> {
    const result = await this.retirements.lifecycle(auth, assetId, getRequestOrigin(request));
    return new LifecycleResponseDto(result.currentStage, result.stages);
  }
}

@Module({
  imports: [AssetsModule],
  controllers: [RetirementsController],
  providers: [RetirementRepository, ManageRetirementUseCase],
})
export class RetirementsModule {}
