import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Put,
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
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, Public, RequirePermissions, StrictRateLimit } from '../auth/auth.decorators';
import { badRequest } from '../common/app-error';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { BrandingResponseDto, LogoResponseDto } from './dto/logo.dto';
import { MAX_LOGO_BYTES } from './logo-rules';
import { LogoQueriesUseCase, ManageLogoUseCase } from './use-cases/manage-logo.use-case';

@ApiTags('Settings')
@Controller('settings')
export class OrganizationLogoController {
  constructor(
    private readonly queries: LogoQueriesUseCase,
    private readonly manage: ManageLogoUseCase,
  ) {}

  @Get('branding')
  @Public()
  @ApiOperation({
    summary: 'Whether a logo is set, and where it is. Public, for the sign-in page.',
  })
  @ApiOkResponse({ type: BrandingResponseDto })
  async branding(): Promise<BrandingResponseDto> {
    return new BrandingResponseDto(await this.queries.current());
  }

  @Get('logo')
  @Public()
  @ApiOperation({ summary: 'The logo image. Public, for the sign-in page.' })
  @ApiOkResponse({ description: 'The PNG or JPEG bytes.' })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: 'No logo is set.' })
  async image(@Res({ passthrough: true }) response: Response): Promise<StreamableFile> {
    const logo = await this.queries.content();
    response.setHeader('Content-Type', logo.contentType);
    // Stored bytes are only ever an image: never sniffed, run or embedded elsewhere (T52).
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Content-Security-Policy', "default-src 'none'");
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    // Revalidated on each use, so a replaced or removed logo disappears at once.
    response.setHeader('Cache-Control', 'no-cache');
    return new StreamableFile(Buffer.from(logo.content));
  }

  @Put('logo')
  @RequirePermissions('admin.settings.manage')
  @StrictRateLimit()
  @ApiCookieAuth()
  // Guards run before this interceptor, so refused callers never get a file parsed. The form
  // carries the file and nothing else.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_LOGO_BYTES, files: 1, fields: 0, parts: 1 },
    }),
  )
  @ApiOperation({ summary: 'Upload or replace the organization logo: a PNG or JPEG up to 512 KB.' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({ type: LogoResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'FILE_REQUIRED or UNSUPPORTED_FILE',
  })
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'STALE_UPDATE or CONFLICT' })
  @ApiPayloadTooLargeResponse({ type: ErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ErrorResponseDto, description: 'FILE_REJECTED' })
  @ApiServiceUnavailableResponse({ type: ErrorResponseDto, description: 'SCAN_UNAVAILABLE' })
  async upload(
    @CurrentUser() auth: AuthContext,
    @UploadedFile() file: { readonly buffer: Buffer } | undefined,
    @Req() request: AppRequest,
  ): Promise<LogoResponseDto> {
    if (file === undefined) {
      throw badRequest('FILE_REQUIRED', 'Choose a file to upload.');
    }
    return new LogoResponseDto(
      await this.manage.upload(auth, file.buffer, getRequestOrigin(request)),
    );
  }

  @Delete('logo')
  @RequirePermissions('admin.settings.manage')
  @ApiCookieAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove the logo; the default mark is shown again. History is kept.' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse({ type: ErrorResponseDto })
  @ApiForbiddenResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto, description: 'No logo is set.' })
  async remove(@CurrentUser() auth: AuthContext, @Req() request: AppRequest): Promise<void> {
    await this.manage.remove(auth, getRequestOrigin(request));
  }
}
