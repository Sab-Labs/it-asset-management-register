import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AssetsModule } from '../assets/assets.controller';
import { AssetDocumentResponseDto } from '../assets/documents/asset-document.dto';
import { MAX_UPLOAD_BYTES } from '../assets/documents/file-checks';
import { contentDisposition } from '../assets/documents/file-names';
import type { UploadedFile as UploadedFileData } from '../assets/documents/manage-documents.use-case';
import {
  CurrentUser,
  RequireAnyPermission,
  RequirePermissions,
  StrictRateLimit,
} from '../auth/auth.decorators';
import { badRequest } from '../common/app-error';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { PageQueryDto } from '../common/pagination';
import {
  AssignMaintenanceDto,
  CancelMaintenanceDto,
  CompleteMaintenanceDto,
  CreateMaintenanceRequestDto,
  ListMaintenanceQueryDto,
  MaintenanceEventDto,
  MaintenanceListResponseDto,
  MaintenanceNoteDto,
  MaintenanceResponseDto,
  SERVICE_DOCUMENT_KINDS,
  TechnicianDto,
  UpdateMaintenanceDto,
  UploadServiceDocumentDto,
} from './dto/maintenance.dto';
import { MaintenanceRepository } from './maintenance.repository';
import { MaintenanceQueriesUseCase } from './use-cases/maintenance-queries.use-case';
import { ManageMaintenanceUseCase } from './use-cases/manage-maintenance.use-case';

const ID = new ParseUUIDPipe();
const STATE_CONFLICT = 'INVALID_MAINTENANCE_STATE';

@ApiTags('Maintenance requests')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('maintenance-requests')
export class MaintenanceRequestsController {
  constructor(
    private readonly queries: MaintenanceQueriesUseCase,
    private readonly manage: ManageMaintenanceUseCase,
  ) {}

  @Get()
  @RequireAnyPermission('maintenance.read', 'maintenance.read.department', 'maintenance.work')
  @ApiOperation({ summary: 'The maintenance queue within your scope, newest first.' })
  @ApiOkResponse({ type: MaintenanceListResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListMaintenanceQueryDto,
  ): Promise<MaintenanceListResponseDto> {
    return new MaintenanceListResponseDto(
      query,
      await this.queries.list(auth, {
        page: query.page,
        pageSize: query.pageSize,
        status: query.status,
        priority: query.priority,
        assetId: query.assetId,
        assignedToMe: query.assignedToMe === true,
      }),
    );
  }

  @Post()
  @RequirePermissions('maintenance.request')
  @ApiOperation({ summary: 'Report a problem with an asset (MNT-1, MNT-5).' })
  @ApiCreatedResponse({ type: MaintenanceResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'MAINTENANCE_OPEN or ASSET_NOT_SERVICEABLE',
  })
  async raise(
    @CurrentUser() auth: AuthContext,
    @Body() body: CreateMaintenanceRequestDto,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(
      await this.manage.raise(auth, body, getRequestOrigin(request)),
    );
  }

  @Get('technicians')
  @RequirePermissions('maintenance.manage')
  @ApiOperation({ summary: 'Active users who can be assigned maintenance work.' })
  @ApiOkResponse({ type: [TechnicianDto] })
  async technicians(): Promise<TechnicianDto[]> {
    return (await this.queries.technicians()).map((technician) => new TechnicianDto(technician));
  }

  @Get(':requestId')
  @RequireAnyPermission(
    'maintenance.read',
    'maintenance.read.department',
    'maintenance.request',
    'maintenance.work',
  )
  @ApiOperation({ summary: 'One maintenance request within your scope.' })
  @ApiOkResponse({ type: MaintenanceResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async get(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(
      await this.queries.getById(auth, id, getRequestOrigin(request)),
    );
  }

  @Get(':requestId/history')
  @RequireAnyPermission(
    'maintenance.read',
    'maintenance.read.department',
    'maintenance.request',
    'maintenance.work',
  )
  @ApiOperation({ summary: 'Every status change of the request, newest first (BR-29).' })
  @ApiOkResponse({ type: [MaintenanceEventDto] })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async history(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<MaintenanceEventDto[]> {
    const events = await this.queries.history(auth, id, getRequestOrigin(request));
    return events.map((event) => new MaintenanceEventDto(event));
  }

  @Patch(':requestId')
  @RequireAnyPermission('maintenance.manage', 'maintenance.work')
  @ApiOperation({ summary: 'Change the priority, service provider or repair cost.' })
  @ApiOkResponse({ type: MaintenanceResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'STALE_UPDATE' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Body() body: UpdateMaintenanceDto,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(
      await this.manage.updateDetails(auth, id, body, getRequestOrigin(request)),
    );
  }

  @Post(':requestId/assign')
  @HttpCode(200)
  @RequirePermissions('maintenance.manage')
  @ApiOperation({ summary: 'Assign or reassign the request to a technician.' })
  @ApiOkResponse({ type: MaintenanceResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: 'INVALID_TECHNICIAN' })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async assign(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Body() body: AssignMaintenanceDto,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(
      await this.manage.assign(auth, id, body.technicianId, getRequestOrigin(request)),
    );
  }

  @Post(':requestId/start')
  @HttpCode(200)
  @RequireAnyPermission('maintenance.manage', 'maintenance.work')
  @ApiOperation({ summary: 'Start work: the asset goes to Maintenance (FUN-18).' })
  @ApiOkResponse({ type: MaintenanceResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: `${STATE_CONFLICT} or ASSET_NOT_SERVICEABLE`,
  })
  async start(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(await this.manage.start(auth, id, getRequestOrigin(request)));
  }

  @Post(':requestId/pause')
  @HttpCode(200)
  @RequireAnyPermission('maintenance.manage', 'maintenance.work')
  @ApiOperation({ summary: 'Wait for parts.' })
  @ApiOkResponse({ type: MaintenanceResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async pause(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Body() body: MaintenanceNoteDto,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(
      await this.manage.pause(auth, id, body.note ?? null, getRequestOrigin(request)),
    );
  }

  @Post(':requestId/resume')
  @HttpCode(200)
  @RequireAnyPermission('maintenance.manage', 'maintenance.work')
  @ApiOperation({ summary: 'Resume work once the parts arrived.' })
  @ApiOkResponse({ type: MaintenanceResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async resume(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(
      await this.manage.resume(auth, id, getRequestOrigin(request)),
    );
  }

  @Post(':requestId/complete')
  @HttpCode(200)
  @RequireAnyPermission('maintenance.manage', 'maintenance.work')
  @ApiOperation({ summary: 'Finish the repair; the asset status is restored (MNT-2).' })
  @ApiOkResponse({ type: MaintenanceResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto, description: 'INVALID_COMPLETION_DATE' })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async complete(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Body() body: CompleteMaintenanceDto,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(
      await this.manage.complete(auth, id, body, getRequestOrigin(request)),
    );
  }

  @Post(':requestId/cancel')
  @HttpCode(200)
  @RequireAnyPermission('maintenance.manage', 'maintenance.request')
  @ApiOperation({
    summary: 'Cancel with a reason: managers any open request, requesters while Open.',
  })
  @ApiOkResponse({ type: MaintenanceResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: STATE_CONFLICT })
  async cancel(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Body() body: CancelMaintenanceDto,
    @Req() request: AppRequest,
  ): Promise<MaintenanceResponseDto> {
    return new MaintenanceResponseDto(
      await this.manage.cancel(auth, id, body.reason, getRequestOrigin(request)),
    );
  }

  @Post(':requestId/documents')
  @RequireAnyPermission('maintenance.manage', 'maintenance.work')
  @StrictRateLimit()
  // Guards run before this interceptor, so refused callers never get a file parsed.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, parts: 6 },
    }),
  )
  @ApiOperation({
    summary: 'Attach a service report or invoice. It stays quarantined until scanned.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: { type: 'string', enum: [...SERVICE_DOCUMENT_KINDS] },
      },
    },
  })
  @ApiCreatedResponse({ type: AssetDocumentResponseDto })
  async upload(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Body() body: UploadServiceDocumentDto,
    @UploadedFile() file: UploadedFileData | undefined,
    @Req() request: AppRequest,
  ): Promise<AssetDocumentResponseDto> {
    if (file === undefined) {
      throw badRequest('FILE_REQUIRED', 'Choose a file to upload.');
    }
    return new AssetDocumentResponseDto(
      await this.manage.uploadDocument(auth, id, body.kind, file, getRequestOrigin(request)),
    );
  }

  @Get(':requestId/documents')
  @RequireAnyPermission('maintenance.read', 'maintenance.read.department', 'maintenance.work')
  @ApiOperation({ summary: 'The service reports and invoices of a request.' })
  @ApiOkResponse({ type: [AssetDocumentResponseDto] })
  async documents(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<AssetDocumentResponseDto[]> {
    const documents = await this.manage.listDocuments(auth, id, getRequestOrigin(request));
    return documents.map((document) => new AssetDocumentResponseDto(document));
  }

  @Get(':requestId/documents/:documentId/download')
  @RequireAnyPermission('maintenance.read', 'maintenance.read.department', 'maintenance.work')
  @ApiOperation({ summary: 'Download a scanned report, always as an attachment.' })
  @ApiOkResponse({ description: 'The file bytes.' })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'DOCUMENT_NOT_AVAILABLE' })
  async download(
    @CurrentUser() auth: AuthContext,
    @Param('requestId', ID) id: string,
    @Param('documentId', ID) documentId: string,
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const { document, content } = await this.manage.downloadDocument(
      auth,
      id,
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
}

@ApiTags('Maintenance requests')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('me/maintenance-requests')
export class MyMaintenanceRequestsController {
  constructor(private readonly queries: MaintenanceQueriesUseCase) {}

  @Get()
  @RequireAnyPermission('maintenance.request', 'maintenance.work')
  @ApiOperation({ summary: 'Requests you raised or are assigned.' })
  @ApiOkResponse({ type: MaintenanceListResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: PageQueryDto,
  ): Promise<MaintenanceListResponseDto> {
    return new MaintenanceListResponseDto(query, await this.queries.mine(auth, query));
  }
}

@Module({
  imports: [AssetsModule],
  controllers: [MaintenanceRequestsController, MyMaintenanceRequestsController],
  providers: [MaintenanceRepository, MaintenanceQueriesUseCase, ManageMaintenanceUseCase],
})
export class MaintenanceRequestsModule {}
