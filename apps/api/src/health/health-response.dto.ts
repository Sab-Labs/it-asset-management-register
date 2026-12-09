import { ApiProperty } from '@nestjs/swagger';

export class HealthResponseDto {
  @ApiProperty({ enum: ['ok'] })
  readonly status: 'ok';

  constructor(status: 'ok') {
    this.status = status;
  }
}
