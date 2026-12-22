import { Module } from '@nestjs/common';
import type { ExecutionContext, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from './audit/audit.module';
import { STRICT_RATE_LIMIT_KEY } from './auth/auth.decorators';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { PermissionsGuard } from './auth/permissions.guard';
import { OriginCheckMiddleware } from './common/origin-check.middleware';
import { RequestContextMiddleware } from './common/request-context.middleware';
import { APP_CONFIG } from './config/app-config';
import type { AppConfig } from './config/app-config';
import { AppConfigModule } from './config/app-config.module';
import { PrismaModule } from './database/prisma.module';
import { AssetCategoriesModule } from './asset-categories/asset-categories.controller';
import { AssetsModule } from './assets/assets.controller';
import { AssignmentsModule } from './assignments/assignments.controller';
import { ReturnsModule } from './returns/returns.controller';
import { TransfersModule } from './transfers/transfers.controller';
import { DepartmentsModule } from './departments/departments.controller';
import { EmployeesModule } from './employees/employees.controller';
import { LocationsModule } from './locations/locations.controller';
import { MaintenanceRequestsModule } from './maintenance-requests/maintenance-requests.controller';
import { RetirementsModule } from './retirements/retirements.controller';
import { DepreciationModule } from './depreciation/depreciation.controller';
import { NotificationsModule } from './notifications/notifications.controller';
import { DashboardModule } from './dashboard/dashboard.controller';
import { ReportsModule } from './reports/reports.controller';
import { AuditLogsModule } from './audit-logs/audit-logs.controller';
import { HealthModule } from './health/health.module';
import { RolesModule } from './roles/roles.controller';
import { SettingsModule } from './settings/settings.controller';
import { UsersModule } from './users/users.module';
import { SoftwareLicensesModule } from './software-licenses/software-licenses.controller';
import { WarrantyModule } from './warranty/warranty.controller';

const ONE_MINUTE_MS = 60_000;

function isStrictlyRateLimited(context: ExecutionContext): boolean {
  const flag: unknown = Reflect.getMetadata(STRICT_RATE_LIMIT_KEY, context.getHandler());
  return flag === true;
}

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    AuditModule,
    ThrottlerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => [
        { name: 'default', ttl: ONE_MINUTE_MS, limit: config.rateLimitPerMinute },
        {
          // Counted only on endpoints marked @StrictRateLimit(), such as login.
          name: 'strict',
          ttl: ONE_MINUTE_MS,
          limit: config.strictRateLimitPerMinute,
          skipIf: (context: ExecutionContext) => !isStrictlyRateLimited(context),
        },
      ],
    }),
    AuthModule,
    HealthModule,
    RolesModule,
    UsersModule,
    DepartmentsModule,
    LocationsModule,
    AssetCategoriesModule,
    EmployeesModule,
    SettingsModule,
    AssetsModule,
    AssignmentsModule,
    ReturnsModule,
    TransfersModule,
    WarrantyModule,
    SoftwareLicensesModule,
    MaintenanceRequestsModule,
    RetirementsModule,
    DepreciationModule,
    NotificationsModule,
    DashboardModule,
    ReportsModule,
    AuditLogsModule,
  ],
  providers: [
    // Order matters: rate limit first, then who the caller is, then what they may do.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware, OriginCheckMiddleware).forRoutes('*path');
  }
}
