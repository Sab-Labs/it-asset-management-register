import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { parsePort } from './config/parse-port';

const DEFAULT_API_PORT = 3001;

async function bootstrap(): Promise<void> {
  const port = parsePort(process.env['API_PORT'], DEFAULT_API_PORT);
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  await app.listen(port);
}

bootstrap().catch((error: unknown) => {
  // Startup failure: report and exit non-zero so the process manager sees it.
  console.error('API failed to start', error);
  process.exit(1);
});
