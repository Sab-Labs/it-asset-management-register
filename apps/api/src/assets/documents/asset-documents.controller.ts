import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import {
  CurrentUser,
  RequireAnyPermission,
  RequirePermissions,
  StrictRateLimit,
} from '../../auth/auth.decorators';
import { badRequest } from '../../common/app-error';
import { getRequestOrigin } from '../../common/app-request';
import type { AppRequest, AuthContext } from '../../common/app-request';
import { ErrorResponseDto } from '../../common/error-response.dto';
import { AssetDocumentResponseDto, UploadDocumentDto } from './asset-document.dto';
import { MAX_UPLOAD_BYTES } from './file-checks';
import { contentDisposition, inlineDisposition } from './file-names';
import { ManageDocumentsUseCase } from './manage-documents.use-case';
import type { UploadedFile as UploadedFileData } from './manage-documents.use-case';

const ID = new ParseUUIDPipe();

@ApiTags('Asset documents')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@ApiNotFoundResponse({ type: ErrorResponseDto })
@Controller('assets/:assetId/documents')
export class AssetDocumentsController {
  constructor(private readonly documents: ManageDocumentsUseCase) {}

  @Post()
  @RequirePermissions('assets.manage')
  @StrictRateLimit()
  // Guards run before this interceptor, so refused callers never get a file parsed.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, parts: 6 },
    }),
  )
  @ApiOperation({
    summary: 'Attach a PDF, PNG or JPEG to an asset. It stays quarantined until scanned.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: { type: 'string', enum: ['invoice', 'document', 'image'] },
      },
    },
  })
  @ApiCreatedResponse({ type: AssetDocumentResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED, FILE_REQUIRED or UNSUPPORTED_FILE',
  })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'TOO_MANY_DOCUMENTS' })
  @ApiPayloadTooLargeResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: 'FILE_REJECTED' })
  async upload(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Body() body: UploadDocumentDto,
    @UploadedFile() file: UploadedFileData | undefined,
    @Req() request: AppRequest,
  ): Promise<AssetDocumentResponseDto> {
    if (file === undefined) {
      throw badRequest('FILE_REQUIRED', 'Choose a file to upload.');
    }
    return new AssetDocumentResponseDto(
      await this.documents.upload(auth, assetId, body.kind, file, getRequestOrigin(request)),
    );
  }

  @Get()
  @RequireAnyPermission('assets.read', 'assets.read.department')
  @ApiOperation({ summary: 'The current documents of an asset, newest first.' })
  @ApiOkResponse({ type: [AssetDocumentResponseDto] })
  async list(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Req() request: AppRequest,
  ): Promise<AssetDocumentResponseDto[]> {
    const documents = await this.documents.list(auth, assetId, getRequestOrigin(request));
    return documents.map((document) => new AssetDocumentResponseDto(document));
  }

  @Get(':documentId/download')
  @RequireAnyPermission('assets.read', 'assets.read.department')
  @ApiOperation({ summary: 'Download a scanned document, always as an attachment.' })
  @ApiOkResponse({ description: 'The file bytes.' })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'DOCUMENT_NOT_AVAILABLE' })
  async download(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Param('documentId', ID) documentId: string,
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { document, content } = await this.documents.download(
      auth,
      assetId,
      documentId,
      getRequestOrigin(request),
    );
    // Stored content must never run in the browser (T52).
    response.setHeader('Content-Type', document.contentType);
    response.setHeader('Content-Disposition', contentDisposition(document.name));
    response.setHeader('Content-Security-Policy', "default-src 'none'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(content);
  }

  @Get(':documentId/view')
  @RequireAnyPermission('assets.read', 'assets.read.department')
  @ApiOperation({
    summary: 'Show a scanned PNG or JPEG image of the asset in place. Not audited (DOC-6).',
  })
  @ApiOkResponse({ description: 'The image bytes.' })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'DOCUMENT_NOT_AVAILABLE' })
  async view(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Param('documentId', ID) documentId: string,
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { document, content } = await this.documents.view(
      auth,
      assetId,
      documentId,
      getRequestOrigin(request),
    );
    // Same protections as the organization logo: rendered as an image, never as a page (T52).
    response.setHeader('Content-Type', document.contentType);
    response.setHeader('Content-Disposition', inlineDisposition(document.name));
    response.setHeader('Content-Security-Policy', "default-src 'none'");
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(content);
  }

  @Delete(':documentId')
  @RequirePermissions('assets.manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a document. Its record and bytes are kept for audit.' })
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) assetId: string,
    @Param('documentId', ID) documentId: string,
    @Req() request: AppRequest,
  ): Promise<void> {
    await this.documents.remove(auth, assetId, documentId, getRequestOrigin(request));
  }
}
