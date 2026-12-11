import { Body, Controller, Get, Module, Patch, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { SettingsResponseDto, UpdateSettingsDto } from './dto/settings.dto';
import { SettingsRepository } from './settings.repository';
import {
  SettingsQueriesUseCase,
  UpdateSettingsUseCase,
} from './use-cases/manage-settings.use-case';

@ApiTags('Settings')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly queries: SettingsQueriesUseCase,
    private readonly update: UpdateSettingsUseCase,
  ) {}

  @Get()
  @RequirePermissions('settings.read')
  @ApiOperation({ summary: 'The organization settings.' })
  @ApiOkResponse({ type: SettingsResponseDto })
  async get(): Promise<SettingsResponseDto> {
    return new SettingsResponseDto(await this.queries.get());
  }

  @Patch()
  @RequirePermissions('admin.settings.manage')
  @ApiOperation({ summary: 'Replace the organization settings. Every field is required.' })
  @ApiOkResponse({ type: SettingsResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED, INVALID_CURRENCY, INVALID_TIME_ZONE or INVALID_REMINDER_DAYS',
  })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'STALE_UPDATE' })
  async replace(
    @CurrentUser() auth: AuthContext,
    @Body() body: UpdateSettingsDto,
    @Req() request: AppRequest,
  ): Promise<SettingsResponseDto> {
    const { expectedUpdatedAt, ...values } = body;
    return new SettingsResponseDto(
      await this.update.execute(auth, values, expectedUpdatedAt, getRequestOrigin(request)),
    );
  }
}

@Module({
  controllers: [SettingsController],
  providers: [SettingsRepository, SettingsQueriesUseCase, UpdateSettingsUseCase],
})
export class SettingsModule {}
