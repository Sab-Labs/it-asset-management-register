import { Controller, Get, Module } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, RequireAnyPermission } from '../auth/auth.decorators';
import type { AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { DashboardRepository } from './dashboard.repository';
import { DashboardResponseDto } from './dto/dashboard.dto';
import { DashboardQueriesUseCase } from './use-cases/dashboard-queries.use-case';

@ApiTags('Dashboard')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardQueriesUseCase) {}

  @Get()
  // DSH-1: every role holds one of these; the figures follow that asset scope.
  @RequireAnyPermission('assets.read', 'assets.read.department', 'assets.read.own')
  @ApiOperation({ summary: 'Asset figures and charts within your asset scope.' })
  @ApiOkResponse({ type: DashboardResponseDto })
  async view(@CurrentUser() auth: AuthContext): Promise<DashboardResponseDto> {
    return new DashboardResponseDto(await this.dashboard.view(auth));
  }
}

@Module({
  controllers: [DashboardController],
  providers: [DashboardRepository, DashboardQueriesUseCase],
})
export class DashboardModule {}
