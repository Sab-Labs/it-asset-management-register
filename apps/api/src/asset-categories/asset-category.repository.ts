import { Injectable } from '@nestjs/common';
import type { SortDirection } from '../common/master-data';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import { PrismaService } from '../database/prisma.service';
import type { DatabaseClient } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { CustomFieldDefinition } from './custom-fields';

const CATEGORY_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  customFieldDefinitions: true,
  defaultUsefulLifeYears: true,
  defaultResidualPercent: true,
  isSystem: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AssetCategorySelect;

export type AssetCategoryRecord = Prisma.AssetCategoryGetPayload<{
  select: typeof CATEGORY_SELECT;
}>;

export const CATEGORY_SORT_FIELDS = ['code', 'name', 'createdAt'] as const;
export type CategorySortField = (typeof CATEGORY_SORT_FIELDS)[number];

export interface CategoryListFilter extends PageRequest {
  readonly search: string | undefined;
  readonly isActive: boolean | undefined;
  readonly sortBy: CategorySortField;
  readonly sortDirection: SortDirection;
}

export interface CategoryData {
  readonly name: string;
  readonly description: string | null;
  readonly customFieldDefinitions: readonly CustomFieldDefinition[];
  /** Left out (undefined): unchanged on edit; null: cleared (DPR-3). */
  readonly defaultUsefulLifeYears?: number | null;
  readonly defaultResidualPercent?: string | null;
}

function toColumns(data: CategoryData): Prisma.AssetCategoryUpdateInput {
  return {
    name: data.name,
    description: data.description,
    // Rebuilt field by field so only the known keys are stored.
    customFieldDefinitions: data.customFieldDefinitions.map((field) => ({
      key: field.key,
      label: field.label,
      type: field.type,
      required: field.required,
    })),
    ...(data.defaultUsefulLifeYears === undefined
      ? {}
      : { defaultUsefulLifeYears: data.defaultUsefulLifeYears }),
    ...(data.defaultResidualPercent === undefined
      ? {}
      : { defaultResidualPercent: data.defaultResidualPercent }),
  };
}

@Injectable()
export class AssetCategoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  async list(filter: CategoryListFilter): Promise<PageResult<AssetCategoryRecord>> {
    const where: Prisma.AssetCategoryWhereInput = {
      ...(filter.isActive === undefined ? {} : { isActive: filter.isActive }),
      ...(filter.search === undefined
        ? {}
        : {
            OR: [
              { code: { contains: filter.search, mode: 'insensitive' } },
              { name: { contains: filter.search, mode: 'insensitive' } },
            ],
          }),
    };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.assetCategory.findMany({
        where,
        select: CATEGORY_SELECT,
        // Sort column comes from an allow-list; the id keeps pages stable.
        orderBy: [{ [filter.sortBy]: filter.sortDirection }, { id: 'asc' }],
        ...toSkipTake(filter),
      }),
      this.prisma.assetCategory.count({ where }),
    ]);
    return { items, totalItems };
  }

  findById(
    id: string,
    database: DatabaseClient = this.prisma,
  ): Promise<AssetCategoryRecord | null> {
    return database.assetCategory.findUnique({ where: { id }, select: CATEGORY_SELECT });
  }

  async isCodeTaken(database: DatabaseClient, code: string): Promise<boolean> {
    return (await database.assetCategory.count({ where: { code } })) > 0;
  }

  /** The name column is case-insensitive, so "laptop" and "Laptop" clash. */
  async isNameTaken(database: DatabaseClient, name: string, exceptId?: string): Promise<boolean> {
    const existing = await database.assetCategory.findUnique({
      where: { name },
      select: { id: true },
    });
    return existing !== null && existing.id !== exceptId;
  }

  create(database: DatabaseClient, code: string, data: CategoryData): Promise<AssetCategoryRecord> {
    const columns = toColumns(data);
    return database.assetCategory.create({
      data: {
        code,
        name: data.name,
        description: data.description,
        ...(columns.customFieldDefinitions === undefined
          ? {}
          : { customFieldDefinitions: columns.customFieldDefinitions }),
        defaultUsefulLifeYears: data.defaultUsefulLifeYears ?? null,
        defaultResidualPercent: data.defaultResidualPercent ?? null,
      },
      select: CATEGORY_SELECT,
    });
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing.
  async update(
    database: DatabaseClient,
    id: string,
    data: CategoryData,
    expectedUpdatedAt: Date,
  ): Promise<AssetCategoryRecord | null> {
    const { count } = await database.assetCategory.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data: toColumns(data),
    });
    return count === 0 ? null : this.findById(id, database);
  }

  // Conditional on the version the caller read: a simultaneous edit makes this match nothing.
  async setActive(
    database: DatabaseClient,
    id: string,
    isActive: boolean,
    expectedUpdatedAt: Date,
  ): Promise<AssetCategoryRecord | null> {
    const { count } = await database.assetCategory.updateMany({
      where: { id, updatedAt: expectedUpdatedAt },
      data: { isActive },
    });
    return count === 0 ? null : this.findById(id, database);
  }
}
