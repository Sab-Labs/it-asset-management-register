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
import { parseActiveFilter, SetActiveDto } from '../common/master-data';
import {
  CreateLocationDto,
  ListLocationsQueryDto,
  LocationListResponseDto,
  LocationResponseDto,
  UpdateLocationDto,
} from './dto/location.dto';
import { LocationRepository } from './location.repository';
import {
  LocationQueriesUseCase,
  ManageLocationUseCase,
} from './use-cases/manage-location.use-case';

const ID = new ParseUUIDPipe();

@ApiTags('Locations')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('locations')
export class LocationsController {
  constructor(
    private readonly queries: LocationQueriesUseCase,
    private readonly manage: ManageLocationUseCase,
  ) {}

  @Get()
  @RequirePermissions('locations.read')
  @ApiOperation({
    summary: 'List office locations, with search, status filter, sorting and paging.',
  })
  @ApiOkResponse({ type: LocationListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(@Query() query: ListLocationsQueryDto): Promise<LocationListResponseDto> {
    const result = await this.queries.list({
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      isActive: parseActiveFilter(query.isActive),
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    });
    return new LocationListResponseDto(query, result);
  }

  @Get(':locationId')
  @RequirePermissions('locations.read')
  @ApiOperation({ summary: 'One location.' })
  @ApiOkResponse({ type: LocationResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(@Param('locationId', ID) id: string): Promise<LocationResponseDto> {
    return new LocationResponseDto(await this.queries.getById(id));
  }

  @Post()
  @RequirePermissions('admin.locations.manage')
  @ApiOperation({ summary: 'Create a location.' })
  @ApiCreatedResponse({ type: LocationResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'CODE_TAKEN' })
  async create(
    @CurrentUser() auth: AuthContext,
    @Body() body: CreateLocationDto,
    @Req() request: AppRequest,
  ): Promise<LocationResponseDto> {
    const { code, ...data } = body;
    return new LocationResponseDto(
      await this.manage.create(auth, code, data, getRequestOrigin(request)),
    );
  }

  @Patch(':locationId')
  @RequirePermissions('admin.locations.manage')
  @ApiOperation({ summary: 'Update a location. The code cannot change.' })
  @ApiOkResponse({ type: LocationResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'STALE_UPDATE' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('locationId', ID) id: string,
    @Body() body: UpdateLocationDto,
    @Req() request: AppRequest,
  ): Promise<LocationResponseDto> {
    const { expectedUpdatedAt, ...data } = body;
    return new LocationResponseDto(
      await this.manage.update(auth, id, data, expectedUpdatedAt, getRequestOrigin(request)),
    );
  }

  @Patch(':locationId/status')
  @RequirePermissions('admin.locations.manage')
  @ApiOperation({ summary: 'Activate or deactivate a location. There is no delete.' })
  @ApiOkResponse({ type: LocationResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({
    type: ErrorResponseDto,
    description: 'LOCATION_HAS_EMPLOYEES or STALE_UPDATE',
  })
  async setStatus(
    @CurrentUser() auth: AuthContext,
    @Param('locationId', ID) id: string,
    @Body() body: SetActiveDto,
    @Req() request: AppRequest,
  ): Promise<LocationResponseDto> {
    return new LocationResponseDto(
      await this.manage.setActive(
        auth,
        id,
        body.isActive,
        body.expectedUpdatedAt,
        getRequestOrigin(request),
      ),
    );
  }
}

@Module({
  controllers: [LocationsController],
  providers: [LocationRepository, LocationQueriesUseCase, ManageLocationUseCase],
})
export class LocationsModule {}
