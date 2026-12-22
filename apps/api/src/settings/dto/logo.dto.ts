import { ApiProperty } from '@nestjs/swagger';
import { logoUrl } from '../logo-rules';
import type { LogoRecord } from '../organization-logo.repository';

export class LogoResponseDto {
  @ApiProperty({
    example: '/api/v1/settings/logo?v=3f2a9c0d1e4b5a6f',
    description: 'Where the image is served; changes whenever the logo does.',
  })
  readonly url: string;

  @ApiProperty({ enum: ['image/png', 'image/jpeg'] })
  readonly contentType: string;

  @ApiProperty({ example: 20480 })
  readonly sizeBytes: number;

  @ApiProperty({ format: 'date-time' })
  readonly uploadedAt: string;

  constructor(logo: LogoRecord) {
    this.url = logoUrl(logo.sha256);
    this.contentType = logo.contentType;
    this.sizeBytes = logo.sizeBytes;
    this.uploadedAt = logo.uploadedAt.toISOString();
  }
}

/** What the sign-in page and the sidebar need; public, so it names nothing else. */
export class BrandingResponseDto {
  @ApiProperty({ type: LogoResponseDto, nullable: true, description: 'Null when none is set.' })
  readonly logo: LogoResponseDto | null;

  constructor(logo: LogoRecord | null) {
    this.logo = logo === null ? null : new LogoResponseDto(logo);
  }
}
