import 'reflect-metadata';
import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from './app-setup';
import { AppModule } from './app.module';
import { APP_CONFIG } from './config/app-config';
import type { AppConfig } from './config/app-config';

async function bootstrap(): Promise<void> {
  // Set before the app is created so startup messages are structured JSON too.
  Logger.overrideLogger(new ConsoleLogger({ json: true }));
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<AppConfig>(APP_CONFIG);
  configureApp(app, config);
  await app.listen(config.port);
}

bootstrap().catch((error: unknown) => {
  // Startup failure: report the message and exit non-zero so the process manager sees it.
  console.error('API failed to start:', error instanceof Error ? error.message : 'unknown error');
  process.exit(1);
});
