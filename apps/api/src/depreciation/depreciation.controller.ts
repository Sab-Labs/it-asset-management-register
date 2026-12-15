import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Patch, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AssetsModule } from '../assets/assets.controller';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { DepreciationRepository } from './depreciation.repository';
import { DepreciationResponseDto, UpdateDepreciationDto } from './dto/depreciation.dto';
import { ManageDepreciationUseCase } from './use-cases/manage-depreciation.use-case';

const ID = new ParseUUIDPipe();

@ApiTags('Asset depreciation')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('assets/:assetId/depreciation')
export class DepreciationController {
  constructor(private readonly depreciation: ManageDepreciationUseCase) {}

  @Get()
  @RequirePermissions('depreciation.read')
  @ApiOperation({
    summary: 'Straight-line depreciation, book value and yearly schedule, calculated on read.',
  })
  @ApiOkResponse({ type: DepreciationResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async get(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Req() request: AppRequest,
  ): Promise<DepreciationResponseDto> {
    return new DepreciationResponseDto(
      await this.depreciation.get(auth, assetId, getRequestOrigin(request)),
    );
  }

  @Patch()
  @RequirePermissions('depreciation.manage')
  @ApiOperation({ summary: "Set the asset's useful life and residual value." })
  @ApiOkResponse({ type: DepreciationResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or INVALID_RESIDUAL_VALUE',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'ASSET_RETIRED or STALE_UPDATE' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Body() body: UpdateDepreciationDto,
    @Req() request: AppRequest,
  ): Promise<DepreciationResponseDto> {
    return new DepreciationResponseDto(
      await this.depreciation.update(
        auth,
        assetId,
        { usefulLifeYears: body.usefulLifeYears, residualValue: body.residualValue },
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }
}

@Module({
  imports: [AssetsModule],
  controllers: [DepreciationController],
  providers: [DepreciationRepository, ManageDepreciationUseCase],
})
export class DepreciationModule {}
