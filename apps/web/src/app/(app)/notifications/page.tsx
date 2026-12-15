import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  Field,
  FilterBar,
  PageHeader,
  Pagination,
  Select,
  Stack,
  Text,
  TextLink,
} from '@/design-system';
import { MarkAllReadButton, MarkReadButton } from '@/features/notifications/notification-actions';
import {
  NOTIFICATION_TYPE_LABELS,
  READ_FILTER_LABELS,
  notificationHref,
} from '@/features/notifications/notification-format';
import { AccessDenied } from '@/features/shared/access-denied';
import type { Notification, Page } from '@/lib/api-types';
import { pageData } from '@/lib/page-data';
import { formatDateTime, readPage, readParam, toQuery } from '@/lib/query';
import type { SearchParams } from '@/lib/query';
import { serverGet } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Notifications · IT Asset Management Register' };

function Subject({ notification }: { readonly notification: Notification }): ReactNode {
  const href = notificationHref(notification);
  return (
    <Stack>
      {href === null ? (
        <Text>{notification.title}</Text>
      ) : (
        <TextLink href={href}>{notification.title}</TextLink>
      )}
      <Text muted>{notification.message}</Text>
    </Stack>
  );
}

/** Your own notifications, newest first (REQ Module 13, US-60). */
export default async function NotificationsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParams>;
}): Promise<ReactNode> {
  const params = await searchParams;
  const filters = { status: readParam(params, 'status') };
  const page = readPage(params);
  const data = pageData(
    await serverGet<Page<Notification>>(
      `/notifications${toQuery({ ...filters, page, pageSize: 20 })}`,
    ),
  );
  if (data === null) return <AccessDenied />;
  const hasUnread = data.items.some((item) => item.readAt === null);

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Updates about assets that concern you, newest first."
        actions={hasUnread ? <MarkAllReadButton /> : undefined}
      />
      <FilterBar method="get" aria-label="Filter notifications">
        <Field label="Show">
          {(control) => (
            <Select {...control} name="status" defaultValue={filters.status ?? ''}>
              <option value="">All</option>
              {Object.entries(READ_FILTER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </FilterBar>
      {data.items.length === 0 ? (
        <EmptyState title="No notifications" description="You are all caught up." />
      ) : (
        <DataTable
          caption="Notifications"
          rows={data.items}
          rowKey={(notification) => notification.id}
          columns={[
            {
              header: 'Notification',
              cell: (notification) => <Subject notification={notification} />,
            },
            {
              header: 'About',
              cell: (notification) => NOTIFICATION_TYPE_LABELS[notification.type],
            },
            {
              header: 'Received',
              cell: (notification) => formatDateTime(notification.createdAt),
              muted: true,
            },
            {
              header: 'Status',
              cell: (notification) =>
                notification.readAt === null ? (
                  <Stack>
                    <Badge tone="info">Unread</Badge>
                    <MarkReadButton notificationId={notification.id} />
                  </Stack>
                ) : (
                  <Badge>Read</Badge>
                ),
            },
          ]}
        />
      )}
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        totalItems={data.totalItems}
        hrefFor={(target) => `/notifications${toQuery({ ...filters, page: target })}`}
      />
    </>
  );
}
