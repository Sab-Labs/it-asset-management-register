import { Module } from '@nestjs/common';
import { DOCUMENT_STORE } from '../assets/documents/document-store';
import type { DocumentStore } from '../assets/documents/document-store';
import { DocumentStoreModule } from '../assets/documents/document-store.module';
import { HealthController } from './health.controller';
import { HealthRepository } from './health.repository';
import { CheckReadinessUseCase, READINESS_PROBES } from './use-cases/check-readiness.use-case';
import type { ReadinessProbes } from './use-cases/check-readiness.use-case';

@Module({
  imports: [DocumentStoreModule],
  controllers: [HealthController],
  providers: [
    HealthRepository,
    CheckReadinessUseCase,
    {
      provide: READINESS_PROBES,
      inject: [HealthRepository, DOCUMENT_STORE],
      useFactory: (repository: HealthRepository, store: DocumentStore): ReadinessProbes => ({
        pingDatabase: () => repository.ping(),
        // Whichever store holds the bytes; for the filesystem, the upload folder is writable.
        checkUploads: () => store.checkReady(),
      }),
    },
  ],
})
export class HealthModule {}
