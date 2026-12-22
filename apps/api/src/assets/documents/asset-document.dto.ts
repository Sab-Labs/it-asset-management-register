import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import type { AssetDocumentRecord } from './asset-document.repository';
import { DOCUMENT_KINDS } from './file-checks';
import type { DocumentKindCode } from './file-checks';

/** The form fields sent next to the file. Unknown fields are refused. */
export class UploadDocumentDto {
  @ApiProperty({ enum: DOCUMENT_KINDS })
  @IsIn(DOCUMENT_KINDS)
  kind!: DocumentKindCode;
}

export class AssetDocumentResponseDto {
  @ApiProperty({ format: 'uuid' })
  readonly id: string;

  @ApiProperty({ enum: DOCUMENT_KINDS })
  readonly kind: string;

  @ApiProperty({ description: 'Display name only; never a path.' })
  readonly name: string;

  @ApiProperty({ enum: ['application/pdf', 'image/png', 'image/jpeg'] })
  readonly contentType: string;

  @ApiProperty()
  readonly sizeBytes: number;

  @ApiProperty({
    enum: ['quarantined', 'clean', 'infected'],
    description: 'Only clean documents can be downloaded.',
  })
  readonly scanStatus: string;

  @ApiProperty({ type: String, nullable: true })
  readonly uploadedBy: string | null;

  @ApiProperty({ format: 'date-time' })
  readonly uploadedAt: string;

  constructor(document: AssetDocumentRecord) {
    this.id = document.id;
    this.kind = document.kind.toLowerCase();
    this.name = document.name;
    this.contentType = document.contentType;
    this.sizeBytes = document.sizeBytes;
    this.scanStatus = document.scanStatus.toLowerCase();
    this.uploadedBy = document.uploadedBy.email;
    this.uploadedAt = document.uploadedAt.toISOString();
  }
}
