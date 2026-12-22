import { Module } from '@nestjs/common';
import { APP_CONFIG } from '../../config/app-config';
import type { AppConfig } from '../../config/app-config';
import { DOCUMENT_STORE, createDocumentStore } from './document-store';

/**
 * One DocumentStore for the whole API, chosen by DOCUMENT_STORAGE_DRIVER: asset documents and
 * maintenance reports write through it, and the readiness check asks it for health. Prepared
 * before the app starts, so a bad UPLOAD_DIR stops the API early.
 */
@Module({
  providers: [
    {
      provide: DOCUMENT_STORE,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => createDocumentStore(config),
    },
  ],
  exports: [DOCUMENT_STORE],
})
export class DocumentStoreModule {}
