import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/auth.decorators';
import { HealthResponseDto } from './health-response.dto';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  /** Liveness only: deliberately reports nothing about versions, hosts or dependencies. */
  @Get()
  @Public()
  @ApiOperation({ summary: 'Liveness check.' })
  @ApiOkResponse({ type: HealthResponseDto })
  getLiveness(): HealthResponseDto {
    return new HealthResponseDto('ok');
  }
}
