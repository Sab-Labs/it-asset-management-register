import {
  Controller,
  Get,
  Global,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import type { AuthContext } from '../common/app-request';
import { ErrorResponseDto } from '../common/error-response.dto';
import {
  CountResponseDto,
  ListNotificationsQueryDto,
  NotificationListResponseDto,
  NotificationResponseDto,
} from './dto/notification.dto';
import { NotificationScheduler } from './notification-scheduler';
import { NotificationRepository } from './notification.repository';
import { NotificationService } from './notification.service';
import { ExpiryNotificationsUseCase } from './use-cases/expiry-notifications.use-case';
import { NotificationQueriesUseCase } from './use-cases/notification-queries.use-case';

const ID = new ParseUUIDPipe();

@ApiTags('Notifications')
@ApiCookieAuth()
@ApiUnauthorizedResponse({ type: ErrorResponseDto })
@ApiForbiddenResponse({ type: ErrorResponseDto })
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationQueriesUseCase) {}

  @Get()
  @RequirePermissions('notifications.read')
  @ApiOperation({ summary: 'Your own notifications, newest first.' })
  @ApiOkResponse({ type: NotificationListResponseDto })
  async list(
    @CurrentUser() auth: AuthContext,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<NotificationListResponseDto> {
    return new NotificationListResponseDto(
      query,
      await this.notifications.list(auth, query.status, query),
    );
  }

  @Get('unread-count')
  @RequirePermissions('notifications.read')
  @ApiOperation({ summary: 'How many of your notifications are unread.' })
  @ApiOkResponse({ type: CountResponseDto })
  async unreadCount(@CurrentUser() auth: AuthContext): Promise<CountResponseDto> {
    return new CountResponseDto(await this.notifications.unreadCount(auth));
  }

  @Patch('read-all')
  @RequirePermissions('notifications.read')
  @ApiOperation({ summary: 'Mark all your notifications read; answers how many changed.' })
  @ApiOkResponse({ type: CountResponseDto })
  async markAllRead(@CurrentUser() auth: AuthContext): Promise<CountResponseDto> {
    return new CountResponseDto(await this.notifications.markAllRead(auth));
  }

  @Patch(':notificationId/read')
  @RequirePermissions('notifications.read')
  @ApiOperation({ summary: 'Mark one of your notifications read. Another user’s answers 404.' })
  @ApiOkResponse({ type: NotificationResponseDto })
  @ApiNotFoundResponse({ type: ErrorResponseDto })
  async markRead(
    @CurrentUser() auth: AuthContext,
    @Param('notificationId', ID) id: string,
  ): Promise<NotificationResponseDto> {
    return new NotificationResponseDto(await this.notifications.markRead(auth, id));
  }
}

/** Global so every workflow can write its notifications in its own transaction (NOT-2). */
@Global()
@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationRepository,
    NotificationService,
    NotificationQueriesUseCase,
    ExpiryNotificationsUseCase,
    NotificationScheduler,
  ],
  exports: [NotificationService],
})
export class NotificationsModule {}
