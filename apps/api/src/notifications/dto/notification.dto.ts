import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { PageMetaDto, PageQueryDto } from '../../common/pagination';
import type { PageRequest, PageResult } from '../../common/pagination';
import type { NotificationType } from '../../generated/prisma/enums';
import { NOTIFICATION_ENTITY_TYPES } from '../notification.repository';
import type { NotificationRecord, ReadFilter } from '../notification.repository';

export const READ_FILTERS = ['all', 'unread', 'read'] as const;

export const NOTIFICATION_TYPES = [
  'asset_allocated',
  'asset_returned',
  'asset_transferred',
  'maintenance_created',
  'maintenance_completed',
  'asset_retired',
  'warranty_expiry',
  'amc_expiry',
  'license_expiry',
] as const;
export type NotificationTypeCode = (typeof NOTIFICATION_TYPES)[number];

const TYPE_CODES: Record<NotificationType, NotificationTypeCode> = {
  ASSET_ALLOCATED: 'asset_allocated',
  ASSET_RETURNED: 'asset_returned',
  ASSET_TRANSFERRED: 'asset_transferred',
  MAINTENANCE_CREATED: 'maintenance_created',
  MAINTENANCE_COMPLETED: 'maintenance_completed',
  ASSET_RETIRED: 'asset_retired',
  WARRANTY_EXPIRY: 'warranty_expiry',
  AMC_EXPIRY: 'amc_expiry',
  LICENSE_EXPIRY: 'license_expiry',
};

function entityTypeOf(value: string | null): (typeof NOTIFICATION_ENTITY_TYPES)[number] | null {
  return NOTIFICATION_ENTITY_TYPES.find((type) => type === value) ?? null;
}

export class ListNotificationsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: READ_FILTERS, default: 'all' })
  @IsOptional()
  @IsIn(READ_FILTERS)
  status: ReadFilter = 'all';
}

export class NotificationResponseDto {
  @ApiProperty({ format: 'uuid' }) readonly id: string;
  @ApiProperty({ enum: NOTIFICATION_TYPES }) readonly type: NotificationTypeCode;
  @ApiProperty() readonly title: string;
  @ApiProperty() readonly message: string;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) readonly assetId: string | null;
  @ApiProperty({ type: String, enum: NOTIFICATION_ENTITY_TYPES, nullable: true })
  readonly entityType: (typeof NOTIFICATION_ENTITY_TYPES)[number] | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) readonly entityId: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readonly readAt:
    string | null;
  @ApiProperty({ format: 'date-time' }) readonly createdAt: string;

  constructor(notification: NotificationRecord) {
    this.id = notification.id;
    this.type = TYPE_CODES[notification.type];
    this.title = notification.title;
    this.message = notification.message;
    this.assetId = notification.assetId;
    this.entityType = entityTypeOf(notification.entityType);
    this.entityId = notification.entityId;
    this.readAt = notification.readAt === null ? null : notification.readAt.toISOString();
    this.createdAt = notification.createdAt.toISOString();
  }
}

export class NotificationListResponseDto extends PageMetaDto {
  @ApiProperty({ type: [NotificationResponseDto] })
  readonly items: NotificationResponseDto[];

  constructor(request: PageRequest, result: PageResult<NotificationRecord>) {
    super(request, result.totalItems);
    this.items = result.items.map((item) => new NotificationResponseDto(item));
  }
}

export class CountResponseDto {
  @ApiProperty() readonly count: number;

  constructor(count: number) {
    this.count = count;
  }
}
