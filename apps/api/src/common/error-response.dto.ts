import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** The shape of every error the API returns. */
export class ErrorResponseDto {
  @ApiProperty({ example: 'VALIDATION_FAILED', description: 'Stable machine-readable code.' })
  code!: string;

  @ApiProperty({ example: 'The request failed validation' })
  message!: string;

  @ApiProperty({ format: 'uuid', description: 'Quote this when reporting a problem.' })
  traceId!: string;

  @ApiPropertyOptional({ type: [String], description: 'Present for validation failures.' })
  details?: string[];
}
