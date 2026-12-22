import { Injectable } from '@nestjs/common';
import { toSkipTake } from '../common/pagination';
import type { PageRequest, PageResult } from '../common/pagination';
import type { DatabaseClient } from '../database/prisma.service';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import type { NotificationType } from '../generated/prisma/enums';
import type { AssetLabel } from './notification-rules';

export const NOTIFICATION_ENTITY_TYPES = [
  'asset',
  'assignment',
  'return',
  'transfer',
  'maintenance_request',
  'amc_contract',
  'software_license',
] as const;
export type NotificationEntityType = (typeof NOTIFICATION_ENTITY_TYPES)[number];

const NOTIFICATION_SELECT = {
  id: true,
  type: true,
  title: true,
  message: true,
  assetId: true,
  entityType: true,
  entityId: true,
  readAt: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

export type NotificationRecord = Prisma.NotificationGetPayload<{
  select: typeof NOTIFICATION_SELECT;
}>;

export interface NewNotification {
  readonly recipientId: string;
  readonly type: NotificationType;
  readonly title: string;
  readonly message: string;
  /** Null for a software licence, which is not an asset. */
  readonly assetId: string | null;
  readonly entityType: NotificationEntityType;
  readonly entityId: string;
  readonly dedupeKey?: string;
}

export type ReadFilter = 'all' | 'unread' | 'read';

export interface ExpiringWarranty {
  readonly assetId: string;
  readonly assetTag: string;
  readonly name: string;
  readonly endDate: Date;
}

export interface ExpiringContract extends ExpiringWarranty {
  readonly contractId: string;
}

export interface ExpiringLicense {
  readonly licenseId: string;
  readonly name: string;
  readonly endDate: Date;
}

const ACTIVE_ROLE = (code: string): Prisma.UserWhereInput => ({
  isActive: true,
  userRoles: { some: { role: { code } } },
});

function readFilter(filter: ReadFilter): Prisma.NotificationWhereInput {
  if (filter === 'unread') return { readAt: null };
  if (filter === 'read') return { readAt: { not: null } };
  return {};
}

@Injectable()
export class NotificationRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Assets are never deleted, and every event passes one it has just read. */
  assetLabel(database: DatabaseClient, assetId: string): Promise<AssetLabel> {
    return database.asset.findUniqueOrThrow({
      where: { id: assetId },
      select: { assetTag: true, name: true },
    });
  }

  /**
   * NOT-2: active users of the affected employees, every active Asset Manager, and active
   * Department Managers whose employee record is in an affected employee's department.
   */
  async eventRecipients(
    database: DatabaseClient,
    employeeIds: readonly string[],
    userIds: readonly string[],
  ): Promise<string[]> {
    const employees =
      employeeIds.length === 0
        ? []
        : await database.employee.findMany({
            where: { id: { in: [...employeeIds] } },
            select: { userId: true, departmentId: true },
          });
    const departmentIds = employees.flatMap((employee) =>
      employee.departmentId === null ? [] : [employee.departmentId],
    );
    const directIds = [
      ...employees.flatMap((employee) => (employee.userId === null ? [] : [employee.userId])),
      ...userIds,
    ];
    const users = await database.user.findMany({
      where: {
        OR: [
          { id: { in: directIds }, isActive: true },
          ACTIVE_ROLE('asset_manager'),
          ...(departmentIds.length === 0
            ? []
            : [
                {
                  ...ACTIVE_ROLE('department_manager'),
                  employee: { departmentId: { in: departmentIds } },
                },
              ]),
        ],
      },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return users.map((user) => user.id);
  }

  /** The employee holding the asset through an active assignment, if any. */
  async holderOf(database: DatabaseClient, assetId: string): Promise<string | null> {
    const assignment = await database.assetAssignment.findFirst({
      where: { assetId, status: 'ACTIVE' },
      select: { employeeId: true },
    });
    return assignment?.employeeId ?? null;
  }

  async assetManagerIds(database: DatabaseClient = this.prisma): Promise<string[]> {
    const users = await database.user.findMany({
      where: ACTIVE_ROLE('asset_manager'),
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return users.map((user) => user.id);
  }

  /** A repeated de-duplication key for the same recipient is skipped (NOT-3, T130). */
  async createMany(database: DatabaseClient, rows: readonly NewNotification[]): Promise<number> {
    if (rows.length === 0) return 0;
    const { count } = await database.notification.createMany({
      data: [...rows],
      skipDuplicates: true,
    });
    return count;
  }

  async list(
    recipientId: string,
    filter: ReadFilter,
    page: PageRequest,
  ): Promise<PageResult<NotificationRecord>> {
    const where: Prisma.NotificationWhereInput = { recipientId, ...readFilter(filter) };
    const [items, totalItems] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        select: NOTIFICATION_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...toSkipTake(page),
      }),
      this.prisma.notification.count({ where }),
    ]);
    return { items, totalItems };
  }

  countUnread(recipientId: string): Promise<number> {
    return this.prisma.notification.count({ where: { recipientId, readAt: null } });
  }

  /** Only the owner's row; an already read one keeps its first read time. */
  async markRead(id: string, recipientId: string): Promise<NotificationRecord | null> {
    await this.prisma.notification.updateMany({
      where: { id, recipientId, readAt: null },
      data: { readAt: new Date() },
    });
    return this.prisma.notification.findFirst({
      where: { id, recipientId },
      select: NOTIFICATION_SELECT,
    });
  }

  async markAllRead(recipientId: string): Promise<number> {
    const { count } = await this.prisma.notification.updateMany({
      where: { recipientId, readAt: null },
      data: { readAt: new Date() },
    });
    return count;
  }

  async expirySettings(): Promise<{ timeZone: string; reminderDays: number[] }> {
    const settings = await this.prisma.organizationSettings.findFirstOrThrow({
      select: { timeZone: true, warrantyReminderDays: true },
    });
    return { timeZone: settings.timeZone, reminderDays: settings.warrantyReminderDays };
  }

  async warrantiesEnding(from: Date, to: Date): Promise<ExpiringWarranty[]> {
    const rows = await this.prisma.asset.findMany({
      where: { status: { not: 'RETIRED' }, warrantyEndDate: { gte: from, lte: to } },
      select: { id: true, assetTag: true, name: true, warrantyEndDate: true },
      orderBy: { assetTag: 'asc' },
    });
    return rows.flatMap((row) =>
      row.warrantyEndDate === null
        ? []
        : [
            {
              assetId: row.id,
              assetTag: row.assetTag,
              name: row.name,
              endDate: row.warrantyEndDate,
            },
          ],
    );
  }

  /** Open licences only; a perpetual licence has no expiry date (LIC-1). */
  async licensesEnding(from: Date, to: Date): Promise<ExpiringLicense[]> {
    const rows = await this.prisma.softwareLicense.findMany({
      where: { isClosed: false, expiryDate: { gte: from, lte: to } },
      select: { id: true, name: true, expiryDate: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.flatMap((row) =>
      row.expiryDate === null
        ? []
        : [{ licenseId: row.id, name: row.name, endDate: row.expiryDate }],
    );
  }

  /** Each non-retired asset's latest contract, when its end falls in the window (as M8). */
  async latestContractsEnding(from: Date, to: Date): Promise<ExpiringContract[]> {
    const rows = await this.prisma.$queryRaw<
      { id: string; asset_id: string; asset_tag: string; name: string; end_date: Date }[]
    >`WITH latest AS (
        SELECT DISTINCT ON (c.asset_id) c.id, c.asset_id, c.end_date
        FROM asset_amc_contracts c
        ORDER BY c.asset_id, c.end_date DESC, c.created_at DESC
      )
      SELECT latest.id, latest.asset_id, a.asset_tag, a.name, latest.end_date
      FROM latest JOIN assets a ON a.id = latest.asset_id
      WHERE a.status <> 'retired'
        AND latest.end_date >= ${from}::date AND latest.end_date <= ${to}::date
      ORDER BY a.asset_tag ASC`;
    return rows.map((row) => ({
      contractId: row.id,
      assetId: row.asset_id,
      assetTag: row.asset_tag,
      name: row.name,
      endDate: row.end_date,
    }));
  }
}
