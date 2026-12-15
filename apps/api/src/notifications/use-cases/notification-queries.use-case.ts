import { Injectable } from '@nestjs/common';
import { notFound } from '../../common/app-error';
import type { AuthContext } from '../../common/app-request';
import type { PageRequest, PageResult } from '../../common/pagination';
import { NotificationRepository } from '../notification.repository';
import type { NotificationRecord, ReadFilter } from '../notification.repository';

/** A user only ever sees and marks their own notifications (BR-40, T127). */
@Injectable()
export class NotificationQueriesUseCase {
  constructor(private readonly notifications: NotificationRepository) {}

  list(
    auth: AuthContext,
    filter: ReadFilter,
    page: PageRequest,
  ): Promise<PageResult<NotificationRecord>> {
    return this.notifications.list(auth.userId, filter, page);
  }

  unreadCount(auth: AuthContext): Promise<number> {
    return this.notifications.countUnread(auth.userId);
  }

  async markRead(auth: AuthContext, id: string): Promise<NotificationRecord> {
    const notification = await this.notifications.markRead(id, auth.userId);
    if (notification === null) {
      throw notFound('Notification not found');
    }
    return notification;
  }

  markAllRead(auth: AuthContext): Promise<number> {
    return this.notifications.markAllRead(auth.userId);
  }
}
