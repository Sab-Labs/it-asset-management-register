import { Injectable } from '@nestjs/common';
import { AuditService } from '../../audit/audit.service';
import { badRequest, conflict, notFound } from '../../common/app-error';
import type { AuthContext, RequestOrigin } from '../../common/app-request';
import { assertNotStale, codeTaken, staleUnlessWritten } from '../../common/master-data';
import type { PageResult } from '../../common/pagination';
import { PrismaService } from '../../database/prisma.service';
import type { DatabaseClient } from '../../database/prisma.service';
import { AssetCategoryRepository } from '../asset-category.repository';
import type {
  AssetCategoryRecord,
  CategoryData,
  CategoryListFilter,
} from '../asset-category.repository';
import { findDuplicateKey } from '../custom-fields';

const LABEL = 'category';

@Injectable()
export class AssetCategoryQueriesUseCase {
  constructor(private readonly categories: AssetCategoryRepository) {}

  list(filter: CategoryListFilter): Promise<PageResult<AssetCategoryRecord>> {
    return this.categories.list(filter);
  }

  async getById(id: string): Promise<AssetCategoryRecord> {
    const category = await this.categories.findById(id);
    if (category === null) {
      throw notFound('Category not found');
    }
    return category;
  }
}

/**
 * Categories are never deleted, only deactivated, which also satisfies "prevent deletion of
 * categories associated with existing assets". When assets arrive (Week 2) deactivation keeps
 * existing assets valid and only stops new ones from using the category.
 */
@Injectable()
export class ManageAssetCategoryUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly categories: AssetCategoryRepository,
    private readonly audit: AuditService,
  ) {}

  async create(
    auth: AuthContext,
    code: string,
    data: CategoryData,
    origin: RequestOrigin,
  ): Promise<AssetCategoryRecord> {
    assertUniqueFieldKeys(data);
    return this.prisma.$transaction(async (transaction) => {
      if (await this.categories.isCodeTaken(transaction, code)) {
        codeTaken(LABEL);
      }
      await this.assertNameFree(transaction, data.name);
      const created = await this.categories.create(transaction, code, data);
      await this.record(transaction, auth, 'category.create', created.id, origin);
      return created;
    });
  }

  async update(
    auth: AuthContext,
    id: string,
    data: CategoryData,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<AssetCategoryRecord> {
    assertUniqueFieldKeys(data);
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.load(transaction, id);
      assertNotStale(current, expectedUpdatedAt, LABEL);
      await this.assertNameFree(transaction, data.name, id);
      const updated = staleUnlessWritten(
        await this.categories.update(transaction, id, data, current.updatedAt),
        LABEL,
      );
      await this.record(transaction, auth, 'category.update', id, origin);
      return updated;
    });
  }

  async setActive(
    auth: AuthContext,
    id: string,
    isActive: boolean,
    expectedUpdatedAt: string,
    origin: RequestOrigin,
  ): Promise<AssetCategoryRecord> {
    return this.prisma.$transaction(async (transaction) => {
      const current = await this.load(transaction, id);
      assertNotStale(current, expectedUpdatedAt, LABEL);
      if (current.isActive === isActive) {
        return current;
      }
      const updated = staleUnlessWritten(
        await this.categories.setActive(transaction, id, isActive, current.updatedAt),
        LABEL,
      );
      const action = isActive ? 'category.activate' : 'category.deactivate';
      await this.record(transaction, auth, action, id, origin);
      return updated;
    });
  }

  private async load(database: DatabaseClient, id: string): Promise<AssetCategoryRecord> {
    const category = await this.categories.findById(id, database);
    if (category === null) {
      throw notFound('Category not found');
    }
    return category;
  }

  private async assertNameFree(
    database: DatabaseClient,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    if (await this.categories.isNameTaken(database, name, exceptId)) {
      throw conflict('NAME_TAKEN', 'A category with this name already exists');
    }
  }

  private record(
    database: DatabaseClient,
    auth: AuthContext,
    action: string,
    entityId: string,
    origin: RequestOrigin,
  ): Promise<void> {
    return this.audit.record(database, {
      actorId: auth.userId,
      action,
      entityType: 'asset_category',
      entityId,
      outcome: 'SUCCESS',
      origin,
    });
  }
}

function assertUniqueFieldKeys(data: CategoryData): void {
  const duplicate = findDuplicateKey(data.customFieldDefinitions);
  if (duplicate !== undefined) {
    throw badRequest('DUPLICATE_FIELD_KEY', `The custom field key "${duplicate}" is used twice`);
  }
}
