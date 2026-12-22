import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { getRequestOrigin } from '../common/app-request';
import type { AppRequest, AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import { PageQueryDto } from '../common/pagination';
import {
  AssignSeatDto,
  CreateLicenseDto,
  LicenseListResponseDto,
  LicenseResponseDto,
  ListLicensesQueryDto,
  ListSeatsQueryDto,
  MyLicenseListResponseDto,
  SeatListResponseDto,
  SeatResponseDto,
  SetLicenseStatusDto,
  UpdateLicenseDto,
} from './dto/software-license.dto';
import { SoftwareLicenseRepository } from './software-license.repository';
import type { LicenseRecord } from './software-license.repository';
import { LicenseQueriesUseCase } from './use-cases/license-queries.use-case';
import { ManageLicenseSeatUseCase } from './use-cases/manage-license-seat.use-case';
import { ManageLicenseUseCase } from './use-cases/manage-license.use-case';
import type { LicenseInput } from './use-cases/manage-license.use-case';

const ID = new ParseUUIDPipe();

function toInput(body: CreateLicenseDto | UpdateLicenseDto): LicenseInput {
  return {
    name: body.name,
    publisher: body.publisher ?? null,
    vendor: body.vendor ?? null,
    type: body.type,
    totalSeats: body.totalSeats,
    startDate: body.startDate ?? null,
    expiryDate: body.expiryDate ?? null,
    cost: body.cost ?? null,
    invoiceNumber: body.invoiceNumber ?? null,
    keyReference: body.keyReference ?? null,
    notes: body.notes ?? null,
  };
}

@ApiTags('Software licences')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('software-licenses')
export class SoftwareLicensesController {
  constructor(
    private readonly queries: LicenseQueriesUseCase,
    private readonly licenses: ManageLicenseUseCase,
    private readonly seats: ManageLicenseSeatUseCase,
  ) {}

  @Get()
  @RequirePermissions('licenses.read')
  @ApiOperation({ summary: 'Software licences with their state and seats in use, by name.' })
  @ApiOkResponse({ type: LicenseListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(@Query() query: ListLicensesQueryDto): Promise<LicenseListResponseDto> {
    return new LicenseListResponseDto(query, await this.queries.list(query, query));
  }

  @Get(':licenseId')
  @RequirePermissions('licenses.read')
  @ApiOperation({ summary: 'One software licence.' })
  @ApiOkResponse({ type: LicenseResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async read(@Param('licenseId', ID) licenseId: string): Promise<LicenseResponseDto> {
    return new LicenseResponseDto(await this.queries.get(licenseId));
  }

  @Post()
  @RequirePermissions('licenses.manage')
  @ApiOperation({ summary: 'Add a software licence.' })
  @ApiCreatedResponse({ type: LicenseResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or INVALID_LICENSE_DATES',
  })
  async create(
    @CurrentUser() auth: AuthContext,
    @Body() body: CreateLicenseDto,
    @Req() request: AppRequest,
  ): Promise<LicenseResponseDto> {
    return this.respond(await this.licenses.create(auth, toInput(body), getRequestOrigin(request)));
  }

  @Patch(':licenseId')
  @RequirePermissions('licenses.manage')
  @ApiOperation({ summary: 'Replace the details of an open licence. Every field is sent.' })
  @ApiOkResponse({ type: LicenseResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or INVALID_LICENSE_DATES',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'LICENSE_CLOSED, SEATS_IN_USE or STALE_UPDATE',
  })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('licenseId', ID) licenseId: string,
    @Body() body: UpdateLicenseDto,
    @Req() request: AppRequest,
  ): Promise<LicenseResponseDto> {
    return this.respond(
      await this.licenses.update(
        auth,
        licenseId,
        toInput(body),
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }

  @Patch(':licenseId/status')
  @RequirePermissions('licenses.manage')
  @ApiOperation({ summary: 'Close a licence with no seats in use, or reopen it.' })
  @ApiOkResponse({ type: LicenseResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'SEATS_IN_USE or STALE_UPDATE' })
  async setStatus(
    @CurrentUser() auth: AuthContext,
    @Param('licenseId', ID) licenseId: string,
    @Body() body: SetLicenseStatusDto,
    @Req() request: AppRequest,
  ): Promise<LicenseResponseDto> {
    return this.respond(
      await this.licenses.setClosed(
        auth,
        licenseId,
        body.isClosed,
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }

  @Get(':licenseId/seats')
  @RequirePermissions('licenses.read')
  @ApiOperation({ summary: 'Who holds a seat now, or who held one before.' })
  @ApiOkResponse({ type: SeatListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async listSeats(
    @Param('licenseId', ID) licenseId: string,
    @Query() query: ListSeatsQueryDto,
  ): Promise<SeatListResponseDto> {
    return new SeatListResponseDto(query, await this.queries.seats(licenseId, query.status, query));
  }

  @Post(':licenseId/seats')
  @RequirePermissions('licenses.manage')
  @ApiOperation({ summary: 'Give an active employee a seat. Nobody assigns one to themselves.' })
  @ApiCreatedResponse({ type: SeatResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or INVALID_EMPLOYEE',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description:
      'EMPLOYEE_INACTIVE, SEAT_ALREADY_HELD, LICENSE_CLOSED, LICENSE_EXPIRED or NO_SEATS_FREE',
  })
  async assignSeat(
    @CurrentUser() auth: AuthContext,
    @Param('licenseId', ID) licenseId: string,
    @Body() body: AssignSeatDto,
    @Req() request: AppRequest,
  ): Promise<SeatResponseDto> {
    return new SeatResponseDto(
      await this.seats.assign(auth, licenseId, body.employeeId, getRequestOrigin(request)),
    );
  }

  @Post(':licenseId/seats/:seatId/release')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('licenses.manage')
  @ApiOperation({ summary: 'Release a seat. The record of who held it is kept.' })
  @ApiOkResponse({ type: SeatResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'SEAT_ALREADY_RELEASED' })
  async releaseSeat(
    @CurrentUser() auth: AuthContext,
    @Param('licenseId', ID) licenseId: string,
    @Param('seatId', ID) seatId: string,
    @Req() request: AppRequest,
  ): Promise<SeatResponseDto> {
    return new SeatResponseDto(
      await this.seats.release(auth, licenseId, seatId, getRequestOrigin(request)),
    );
  }

  private async respond(license: LicenseRecord): Promise<LicenseResponseDto> {
    return new LicenseResponseDto(await this.queries.view(license));
  }
}

@ApiTags('Software licences')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('me/software-licenses')
export class MySoftwareLicensesController {
  constructor(private readonly queries: LicenseQueriesUseCase) {}

  @Get()
  @RequirePermissions('assets.read.own')
  @ApiOperation({ summary: 'The software licences you hold a seat on now.' })
  @ApiOkResponse({ type: MyLicenseListResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: PageQueryDto,
  ): Promise<MyLicenseListResponseDto> {
    return new MyLicenseListResponseDto(query, await this.queries.mine(auth, query));
  }
}

@Module({
  controllers: [SoftwareLicensesController, MySoftwareLicensesController],
  providers: [
    SoftwareLicenseRepository,
    LicenseQueriesUseCase,
    ManageLicenseUseCase,
    ManageLicenseSeatUseCase,
  ],
})
export class SoftwareLicensesModule {}
