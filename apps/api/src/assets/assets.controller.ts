import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { EXPORT_COLUMNS, parseExportColumns } from './asset-csv';
import { AssetDocumentRepository } from './documents/asset-document.repository';
import { AssetDocumentsController } from './documents/asset-documents.controller';
import { DocumentStoreModule } from './documents/document-store.module';
import { ClamavFileScanner } from './documents/clamav-file-scanner';
import { DocumentRescanScheduler } from './documents/document-rescan-scheduler';
import { FILE_SCANNER } from './documents/file-scanner';
import { RescanDocumentsUseCase } from './documents/rescan-documents.use-case';
import { ManageDocumentsUseCase } from './documents/manage-documents.use-case';
import { toDbCondition, toDbStatus } from './asset-rules';
import { AssetRepository } from './asset.repository';
import {
  AssetHistoryEntryDto,
  AssetListResponseDto,
  AssetResponseDto,
  ChangeAssetStatusDto,
  CreateAssetDto,
  ExportAssetsQueryDto,
  ListAssetsQueryDto,
  UpdateAssetDto,
} from './dto/asset.dto';
import { ExportAssetsUseCase } from './use-cases/export-assets.use-case';
import { AssetQueriesUseCase, ManageAssetUseCase } from './use-cases/manage-asset.use-case';
import type { AssetInput } from './use-cases/manage-asset.use-case';

const ID = new ParseUUIDPipe();

/** Optional fields left out of a registration are stored as null. */
function toInput(body: CreateAssetDto | UpdateAssetDto): AssetInput {
  return {
    name: body.name,
    manufacturer: body.manufacturer ?? null,
    model: body.model ?? null,
    serialNumber: body.serialNumber ?? null,
    description: body.description ?? null,
    purchaseDate: body.purchaseDate ?? null,
    purchaseCost: body.purchaseCost ?? null,
    vendor: body.vendor ?? null,
    invoiceNumber: body.invoiceNumber ?? null,
    warrantyStartDate: body.warrantyStartDate ?? null,
    warrantyEndDate: body.warrantyEndDate ?? null,
    warrantyProvider: body.warrantyProvider ?? null,
    warrantyReference: body.warrantyReference ?? null,
    amcDetails: body.amcDetails ?? null,
    locationId: body.locationId ?? null,
    departmentId: body.departmentId ?? null,
    condition: body.condition,
    remarks: body.remarks ?? null,
    customValues: body.customValues ?? {},
  };
}

@ApiTags('Assets')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('assets')
export class AssetsController {
  constructor(
    private readonly queries: AssetQueriesUseCase,
    private readonly manage: ManageAssetUseCase,
    private readonly exporter: ExportAssetsUseCase,
  ) {}

  @Get()
  @RequireAnyPermission('assets.read', 'assets.read.department', 'assets.read.own')
  @ApiOperation({ summary: 'The asset register, with search, filters, sorting and paging.' })
  @ApiOkResponse({ type: AssetListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListAssetsQueryDto,
  ): Promise<AssetListResponseDto> {
    const result = await this.queries.list(auth, {
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      status: query.status === undefined ? undefined : toDbStatus(query.status),
      condition: query.condition === undefined ? undefined : toDbCondition(query.condition),
      categoryId: query.categoryId,
      departmentId: query.departmentId,
      locationId: query.locationId,
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    });
    return new AssetListResponseDto(query, result);
  }

  // Declared before ':assetId' so 'export' is never read as an asset id.
  @Get('export')
  @RequirePermissions('assets.export')
  @ApiOperation({
    summary: 'The register as a CSV download, with the list filters. At most 5,000 rows.',
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({ description: 'CSV file, UTF-8 with a byte-order mark.' })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'EXPORT_TOO_LARGE' })
  async export(
    @CurrentUser() auth: AuthContext,
    @Query() query: ExportAssetsQueryDto,
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<string> {
    const csv = await this.exporter.export(
      auth,
      {
        search: query.search,
        status: query.status === undefined ? undefined : toDbStatus(query.status),
        condition: query.condition === undefined ? undefined : toDbCondition(query.condition),
        categoryId: query.categoryId,
        departmentId: query.departmentId,
        locationId: query.locationId,
        sortBy: query.sortBy,
        sortDirection: query.sortDirection,
      },
      // The DTO has already refused a bad choice; the fallback only satisfies the type.
      parseExportColumns(query.columns) ?? EXPORT_COLUMNS,
      getRequestOrigin(request),
    );
    const day = new Date().toISOString().slice(0, 10);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="assets-${day}.csv"`);
    response.setHeader('Cache-Control', 'no-store');
    return csv;
  }

  @Get(':assetId')
  @RequireAnyPermission('assets.read', 'assets.read.department', 'assets.read.own')
  @ApiOperation({ summary: 'One asset. Outside your scope it is reported as not found.' })
  @ApiOkResponse({ type: AssetResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<AssetResponseDto> {
    return new AssetResponseDto(await this.queries.getById(auth, id, getRequestOrigin(request)));
  }

  @Get(':assetId/history')
  @RequireAnyPermission('assets.read', 'assets.read.department', 'assets.read.own')
  @ApiOperation({ summary: 'Status changes of an asset, newest first.' })
  @ApiOkResponse({ type: [AssetHistoryEntryDto] })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async history(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) id: string,
    @Req() request: AppRequest,
  ): Promise<AssetHistoryEntryDto[]> {
    const events = await this.queries.history(auth, id, getRequestOrigin(request));
    return events.map((event) => new AssetHistoryEntryDto(event));
  }

  @Post()
  @RequirePermissions('assets.manage')
  @ApiOperation({ summary: 'Register an asset. The tag is generated.' })
  @ApiCreatedResponse({ type: AssetResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description:
      'VALIDATION_FAILED, INVALID_CATEGORY, INVALID_LOCATION, INVALID_DEPARTMENT, INVALID_WARRANTY_DATES or INVALID_CUSTOM_VALUES',
  })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'SERIAL_TAKEN' })
  async create(
    @CurrentUser() auth: AuthContext,
    @Body() body: CreateAssetDto,
    @Req() request: AppRequest,
  ): Promise<AssetResponseDto> {
    return new AssetResponseDto(
      await this.manage.create(auth, body.categoryId, toInput(body), getRequestOrigin(request)),
    );
  }

  @Patch(':assetId')
  @RequirePermissions('assets.manage')
  @ApiOperation({
    summary: 'Edit an asset. Every editable field is sent; tag, category and status cannot change.',
  })
  @ApiOkResponse({ type: AssetResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'SERIAL_TAKEN or STALE_UPDATE' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) id: string,
    @Body() body: UpdateAssetDto,
    @Req() request: AppRequest,
  ): Promise<AssetResponseDto> {
    return new AssetResponseDto(
      await this.manage.update(
        auth,
        id,
        toInput(body),
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }

  @Patch(':assetId/status')
  @RequirePermissions('assets.manage')
  @ApiOperation({ summary: 'Mark an available asset lost, or a lost asset found, with a reason.' })
  @ApiOkResponse({ type: AssetResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'INVALID_STATUS_TRANSITION or STALE_UPDATE',
  })
  async changeStatus(
    @CurrentUser() auth: AuthContext,
    @Param('assetId', ID) id: string,
    @Body() body: ChangeAssetStatusDto,
    @Req() request: AppRequest,
  ): Promise<AssetResponseDto> {
    return new AssetResponseDto(
      await this.manage.changeStatus(
        auth,
        id,
        body.status,
        body.reason,
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }
}

@Module({
  imports: [DocumentStoreModule],
  controllers: [AssetsController, AssetDocumentsController],
  providers: [
    AssetRepository,
    AssetQueriesUseCase,
    ManageAssetUseCase,
    ExportAssetsUseCase,
    AssetDocumentRepository,
    ManageDocumentsUseCase,
    // ClamAV (SEC-12). With no verdict a file stays quarantined and is rescanned (DOC-3).
    { provide: FILE_SCANNER, useClass: ClamavFileScanner },
    RescanDocumentsUseCase,
    DocumentRescanScheduler,
  ],
  // Maintenance tickets attach service reports through the same checks and storage (MNT-6);
  // retirement reuses the asset read scope (RTR-4).
  exports: [ManageDocumentsUseCase, AssetQueriesUseCase],
})
export class AssetsModule {}
