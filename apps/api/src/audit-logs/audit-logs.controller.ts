import { Controller, Get, Module, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RequirePermissions } from '../auth/auth.decorators';
import { ErrorResponseDto } from '../common/error-response.dto';
import { AuditLogRepository } from './audit-log.repository';
import {
  AuditLogListResponseDto,
  AuditLogResponseDto,
  ListAuditLogsQueryDto,
  toStoredOutcome,
} from './dto/audit-log.dto';
import { AuditLogQueriesUseCase } from './use-cases/audit-log-queries.use-case';

const ID = new ParseUUIDPipe();

/** Read-only: there are deliberately no write routes (BR-43, T147). */
@ApiTags('Audit log')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@RequirePermissions('admin.audit.read')
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogs: AuditLogQueriesUseCase) {}

  @Get()
  @ApiOperation({ summary: 'Search the audit log, newest first (Super Admin).' })
  @ApiOkResponse({ type: AuditLogListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(@Query() query: ListAuditLogsQueryDto): Promise<AuditLogListResponseDto> {
    const result = await this.auditLogs.list(
      {
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        actor: query.actor,
        action: query.action,
        entityType: query.entityType,
        entityId: query.entityId,
        outcome: toStoredOutcome(query.outcome),
      },
      query,
    );
    return new AuditLogListResponseDto(query, result);
  }

  @Get(':auditLogId')
  @ApiOperation({ summary: 'One audit log entry (Super Admin).' })
  @ApiOkResponse({ type: AuditLogResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async get(@Param('auditLogId', ID) auditLogId: string): Promise<AuditLogResponseDto> {
    return new AuditLogResponseDto(await this.auditLogs.get(auditLogId));
  }
}

@Module({
  controllers: [AuditLogsController],
  providers: [AuditLogRepository, AuditLogQueriesUseCase],
})
export class AuditLogsModule {}
