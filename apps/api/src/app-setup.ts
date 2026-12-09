import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { ACCESS_COOKIE_NAME } from './auth/auth-cookies';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import type { AppConfig } from './config/app-config';

export const API_PREFIX = 'api/v1';
const DOCS_PATH = 'api/docs';
const MAX_BODY_SIZE = '100kb';

// The API serves JSON only, so its responses may load nothing at all.
const apiSecurityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
  },
});

// Swagger UI needs its own scripts and styles, including inline ones.
const docsSecurityHeaders = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      frameAncestors: ["'none'"],
    },
  },
});

function setUpSwagger(app: NestExpressApplication): void {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('IT Asset Management Register API')
      .setDescription(
        'Sign in with POST /auth/login. The session is carried in HttpOnly cookies. ' +
          'Every error has the shape { code, message, traceId }.',
      )
      .setVersion('1')
      .addCookieAuth(ACCESS_COOKIE_NAME)
      .build(),
  );
  SwaggerModule.setup(DOCS_PATH, app, document);
}

/** Everything applied to the HTTP application, shared by the real server and the tests. */
export function configureApp(app: NestExpressApplication, config: AppConfig): void {
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.setGlobalPrefix(API_PREFIX);

  app.use((request: Request, response: Response, next: NextFunction) => {
    const isDocs = config.isSwaggerEnabled && request.path.startsWith(`/${DOCS_PATH}`);
    (isDocs ? docsSecurityHeaders : apiSecurityHeaders)(request, response, next);
  });
  app.enableCors({
    origin: config.webOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  app.useBodyParser('json', { limit: MAX_BODY_SIZE });
  app.use(cookieParser());

  app.useGlobalPipes(
    new ValidationPipe({
      // Unknown fields are an error, not silently dropped: no mass assignment.
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  if (config.isSwaggerEnabled) {
    setUpSwagger(app);
  }
  app.enableShutdownHooks();
}
