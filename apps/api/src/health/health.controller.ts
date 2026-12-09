import { Controller, Get } from '@nestjs/common';
import { HealthResponseDto } from './health-response.dto';

@Controller('health')
export class HealthController {
  /** Liveness only: deliberately reports nothing about versions, hosts or dependencies. */
  @Get()
  getLiveness(): HealthResponseDto {
    return new HealthResponseDto('ok');
  }
}
