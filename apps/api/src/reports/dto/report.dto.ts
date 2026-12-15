import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { ASSET_STATUSES } from '../../assets/asset-rules';
import type { AssetStatusCode } from '../../assets/asset-rules';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest } from '../../common/pagination';
import type { ColumnType, ReportColumn, ReportDefinition, ReportRow } from '../report-definitions';
import { EXPORT_FORMATS } from '../report-export';
import type { ExportFormat } from '../report-export';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const OptionalDate = (): PropertyDecorator =>
  applyDecorators(
    ApiPropertyOptional({ type: String, format: 'date', example: '2026-12-31' }),
    IsOptional(),
    IsString(),
    Matches(DATE_ONLY, { message: '$property must be a date in the form YYYY-MM-DD' }),
    IsISO8601({ strict: true }),
  );

const OptionalId = (): PropertyDecorator =>
  applyDecorators(ApiPropertyOptional({ format: 'uuid' }), IsOptional(), IsUUID());

/** The filters every report accepts (RPT-A04). Unknown fields are refused by the global pipe. */
export class ReportQueryDto extends PageQueryDto {
  @OptionalDate()
  dateFrom?: string;

  @OptionalDate()
  dateTo?: string;

  @OptionalId()
  categoryId?: string;

  @OptionalId()
  departmentId?: string;

  @OptionalId()
  locationId?: string;

  @ApiPropertyOptional({ enum: ASSET_STATUSES })
  @IsOptional()
  @IsIn(ASSET_STATUSES)
  status?: AssetStatusCode;
}

/** The same filters without paging, plus the file format (T145: allow-listed). */
export class ExportReportQueryDto extends OmitType(ReportQueryDto, ['page', 'pageSize']) {
  @ApiProperty({ enum: EXPORT_FORMATS })
  @IsIn(EXPORT_FORMATS)
  format!: ExportFormat;
}

const COLUMN_TYPES: readonly ColumnType[] = ['text', 'date', 'money', 'number'];

export class ReportColumnDto {
  @ApiProperty({ example: 'assetTag' })
  readonly key: string;

  @ApiProperty({ example: 'Asset tag' })
  readonly label: string;

  @ApiProperty({ enum: COLUMN_TYPES })
  readonly type: ColumnType;

  constructor(column: ReportColumn) {
    this.key = column.key;
    this.label = column.label;
    this.type = column.type;
  }
}

export class ReportSummaryDto {
  @ApiProperty({ example: 'asset-register' })
  readonly id: string;

  @ApiProperty({ example: 'Complete asset register' })
  readonly title: string;

  @ApiProperty({ example: 'Purchase date', description: 'What the date filter applies to.' })
  readonly dateFilter: string;

  @ApiProperty({ type: [ReportColumnDto] })
  readonly columns: ReportColumnDto[];

  constructor(definition: ReportDefinition) {
    this.id = definition.id;
    this.title = definition.title;
    this.dateFilter = definition.dateFilter;
    this.columns = definition.columns.map((column) => new ReportColumnDto(column));
  }
}

export class ReportPageDto extends PageMetaDto {
  @ApiProperty({ example: 'asset-register' })
  readonly id: string;

  @ApiProperty({ example: 'Complete asset register' })
  readonly title: string;

  @ApiProperty({ example: 'Purchase date' })
  readonly dateFilter: string;

  @ApiProperty({ type: [ReportColumnDto] })
  readonly columns: ReportColumnDto[];

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: true },
    description:
      'One object per row, keyed by column. Money is two-decimal text, dates YYYY-MM-DD, missing values null.',
  })
  readonly rows: ReportRow[];

  constructor(
    definition: ReportDefinition,
    rows: ReportRow[],
    request: PageRequest,
    totalItems: number,
  ) {
    super(request, totalItems);
    const summary = new ReportSummaryDto(definition);
    this.id = summary.id;
    this.title = summary.title;
    this.dateFilter = summary.dateFilter;
    this.columns = summary.columns;
    this.rows = rows;
  }
}
