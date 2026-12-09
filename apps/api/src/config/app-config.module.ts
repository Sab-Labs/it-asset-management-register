import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, readAppConfig } from './app-config';
import type { AppConfig } from './app-config';
import { loadLocalEnvFile } from './load-local-env-file';

@Global()
@Module({
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: (): AppConfig => {
        loadLocalEnvFile();
        return readAppConfig(process.env);
      },
    },
  ],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}
