import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
const MAX_PAGE = 100_000;

/** Query parameters every list endpoint accepts. Bounded so a result set is never unlimited. */
export class PageQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: MAX_PAGE_SIZE, default: DEFAULT_PAGE_SIZE })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_SIZE)
  pageSize: number = DEFAULT_PAGE_SIZE;
}

export interface PageRequest {
  readonly page: number;
  readonly pageSize: number;
}

export interface PageResult<Item> {
  readonly items: readonly Item[];
  readonly totalItems: number;
}

export function toSkipTake(request: PageRequest): { skip: number; take: number } {
  return { skip: (request.page - 1) * request.pageSize, take: request.pageSize };
}

/** The paging fields every list response carries next to its items. */
export class PageMetaDto {
  @ApiProperty({ example: 1 })
  readonly page: number;

  @ApiProperty({ example: DEFAULT_PAGE_SIZE })
  readonly pageSize: number;

  @ApiProperty({ example: 42 })
  readonly totalItems: number;

  @ApiProperty({ example: 3 })
  readonly totalPages: number;

  constructor(request: PageRequest, totalItems: number) {
    this.page = request.page;
    this.pageSize = request.pageSize;
    this.totalItems = totalItems;
    this.totalPages = Math.ceil(totalItems / request.pageSize);
  }
}
