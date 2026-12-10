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
import { AssetCategoryRepository } from './asset-category.repository';
import {
  AssetCategoryListResponseDto,
  AssetCategoryResponseDto,
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
} from './dto/asset-category.dto';
import {
  AssetCategoryQueriesUseCase,
  ManageAssetCategoryUseCase,
} from './use-cases/manage-asset-category.use-case';

const ID = new ParseUUIDPipe();

@ApiTags('Asset categories')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('asset-categories')
export class AssetCategoriesController {
  constructor(
    private readonly queries: AssetCategoryQueriesUseCase,
    private readonly manage: ManageAssetCategoryUseCase,
  ) {}

  @Get()
  @RequirePermissions('categories.read')
  @ApiOperation({
    summary: 'List asset categories, with search, status filter, sorting and paging.',
  })
  @ApiOkResponse({ type: AssetCategoryListResponseDto })
  @ApiBadRequestResponse({ type: ErrorResponseDto })
  async list(@Query() query: ListCategoriesQueryDto): Promise<AssetCategoryListResponseDto> {
    const result = await this.queries.list({
      page: query.page,
      pageSize: query.pageSize,
      search: query.search,
      isActive: parseActiveFilter(query.isActive),
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    });
    return new AssetCategoryListResponseDto(query, result);
  }

  @Get(':categoryId')
  @RequirePermissions('categories.read')
  @ApiOperation({ summary: 'One asset category.' })
  @ApiOkResponse({ type: AssetCategoryResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async getById(@Param('categoryId', ID) id: string): Promise<AssetCategoryResponseDto> {
    return new AssetCategoryResponseDto(await this.queries.getById(id));
  }

  @Post()
  @RequirePermissions('admin.categories.manage')
  @ApiOperation({ summary: 'Create an asset category.' })
  @ApiCreatedResponse({ type: AssetCategoryResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or DUPLICATE_FIELD_KEY',
  })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'CODE_TAKEN or NAME_TAKEN' })
  async create(
    @CurrentUser() auth: AuthContext,
    @Body() body: CreateCategoryDto,
    @Req() request: AppRequest,
  ): Promise<AssetCategoryResponseDto> {
    const { code, ...data } = body;
    return new AssetCategoryResponseDto(
      await this.manage.create(auth, code, data, getRequestOrigin(request)),
    );
  }

  @Patch(':categoryId')
  @RequirePermissions('admin.categories.manage')
  @ApiOperation({ summary: 'Update an asset category. The code cannot change.' })
  @ApiOkResponse({ type: AssetCategoryResponseDto })
  @ApiBadRequestResponse({
    type: ErrorResponseDto,
    description: 'VALIDATION_FAILED or DUPLICATE_FIELD_KEY',
  })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'NAME_TAKEN or STALE_UPDATE' })
  async update(
    @CurrentUser() auth: AuthContext,
    @Param('categoryId', ID) id: string,
    @Body() body: UpdateCategoryDto,
    @Req() request: AppRequest,
  ): Promise<AssetCategoryResponseDto> {
    const { expectedUpdatedAt, ...data } = body;
    return new AssetCategoryResponseDto(
      await this.manage.update(auth, id, data, expectedUpdatedAt, getRequestOrigin(request)),
    );
  }

  @Patch(':categoryId/status')
  @RequirePermissions('admin.categories.manage')
  @ApiOperation({ summary: 'Activate or deactivate an asset category. There is no delete.' })
  @ApiOkResponse({ type: AssetCategoryResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  @ApiConflictResponse({ type: ErrorResponseDto, description: 'STALE_UPDATE' })
  async setStatus(
    @CurrentUser() auth: AuthContext,
    @Param('categoryId', ID) id: string,
    @Body() body: SetActiveDto,
    @Req() request: AppRequest,
  ): Promise<AssetCategoryResponseDto> {
    return new AssetCategoryResponseDto(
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
  controllers: [AssetCategoriesController],
  providers: [AssetCategoryRepository, AssetCategoryQueriesUseCase, ManageAssetCategoryUseCase],
})
export class AssetCategoriesModule {}
