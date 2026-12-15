import { Controller, Get, Module, Param, Query, Req, Res, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { toDbStatus } from '../assets/asset-rules';
import { CurrentUser, RequireAnyPermission } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import {
  ExportReportQueryDto,
  ReportPageDto,
  ReportQueryDto,
  ReportSummaryDto,
} from './dto/report.dto';
import { ReportRepository } from './report.repository';
import type { ReportFilter } from './report.repository';
import { ReportQueriesUseCase } from './use-cases/report-queries.use-case';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function toFilter(query: Omit<ReportQueryDto, 'page' | 'pageSize'>): ReportFilter {
  return {
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    categoryId: query.categoryId,
    departmentId: query.departmentId,
    locationId: query.locationId,
    status: query.status === undefined ? undefined : toDbStatus(query.status),
  };
}

@ApiTags('Reports')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('reports')
// RPT-1: which reports, and over which assets, is decided per report in the use case.
@RequireAnyPermission('reports.read', 'reports.read.department', 'reports.maintenance')
export class ReportsController {
  constructor(private readonly reports: ReportQueriesUseCase) {}

  @Get()
  @ApiOperation({ summary: 'The reports you may run, in REQ order.' })
  @ApiOkResponse({ type: [ReportSummaryDto] })
  list(@CurrentUser() auth: AuthContext): ReportSummaryDto[] {
    return this.reports.list(auth).map((definition) => new ReportSummaryDto(definition));
  }

  // Declared before ':reportId' so 'export' is matched first.
  @Get(':reportId/export')
  @ApiOperation({ summary: 'The filtered report as CSV or Excel. At most 5,000 rows; audited.' })
  @ApiProduces('text/csv', XLSX_TYPE)
  @ApiOkResponse({ description: 'The file, as an attachment.' })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'EXPORT_TOO_LARGE' })
  async export(
    @CurrentUser() auth: AuthContext,
    @Param('reportId') reportId: string,
    @Query() query: ExportReportQueryDto,
    @Req() request: AppRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const file = await this.reports.export(
      auth,
      reportId,
      toFilter(query),
      query.format,
      getRequestOrigin(request),
    );
    response.setHeader(
      'Content-Type',
      file.format === 'csv' ? 'text/csv; charset=utf-8' : XLSX_TYPE,
    );
    response.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    response.setHeader('Cache-Control', 'no-store');
    // A Buffer returned as-is would be sent as JSON; a StreamableFile is sent as bytes.
    return new StreamableFile(
      typeof file.content === 'string' ? Buffer.from(file.content, 'utf8') : file.content,
    );
  }

  @Get(':reportId')
  @ApiOperation({ summary: 'One page of a report, with the filters applied.' })
  @ApiOkResponse({ type: ReportPageDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async view(
    @CurrentUser() auth: AuthContext,
    @Param('reportId') reportId: string,
    @Query() query: ReportQueryDto,
  ): Promise<ReportPageDto> {
    const page = await this.reports.view(auth, reportId, toFilter(query), query);
    return new ReportPageDto(page.definition, page.rows, query, page.totalItems);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportRepository, ReportQueriesUseCase],
})
export class ReportsModule {}
