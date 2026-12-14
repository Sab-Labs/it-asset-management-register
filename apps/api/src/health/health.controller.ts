import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../common/error-response.dto';
import { Public } from '../auth/auth.decorators';
import { HealthResponseDto } from './health-response.dto';
import { CheckReadinessUseCase } from './use-cases/check-readiness.use-case';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly readiness: CheckReadinessUseCase) {}

  /** Liveness only: deliberately reports nothing about versions, hosts or dependencies. */
  @Get()
  @Public()
  @ApiOperation({ summary: 'Liveness check.' })
  @ApiOkResponse({ type: HealthResponseDto })
  getLiveness(): HealthResponseDto {
    return new HealthResponseDto('ok');
  }

  /** Readiness: the database and upload folder are usable. Names nothing about them. */
  @Get('ready')
  @Public()
  @ApiOperation({ summary: 'Readiness check for load balancers and monitoring.' })
  @ApiOkResponse({ type: HealthResponseDto })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto, description: 'NOT_READY' })
  async getReadiness(): Promise<HealthResponseDto> {
    return new HealthResponseDto(await this.readiness.execute());
  }
}
