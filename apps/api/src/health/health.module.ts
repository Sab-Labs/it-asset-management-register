import { Module } from '@nestjs/common';
import { APP_CONFIG } from '../config/app-config';
import type { AppConfig } from '../config/app-config';
import { HealthController } from './health.controller';
import { HealthRepository } from './health.repository';
import {
  CheckReadinessUseCase,
  READINESS_PROBES,
  checkWritableFolder,
} from './use-cases/check-readiness.use-case';
import type { ReadinessProbes } from './use-cases/check-readiness.use-case';

@Module({
  controllers: [HealthController],
  providers: [
    HealthRepository,
    CheckReadinessUseCase,
    {
      provide: READINESS_PROBES,
      inject: [HealthRepository, APP_CONFIG],
      useFactory: (repository: HealthRepository, config: AppConfig): ReadinessProbes => ({
        pingDatabase: () => repository.ping(),
        checkUploads: () => checkWritableFolder(config.uploadDir),
      }),
    },
  ],
})
export class HealthModule {}
