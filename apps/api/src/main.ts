import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { Express } from 'express';
import { AppModule } from './app.module';
import type { AppEnvConfig } from './common/config/env.config';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const configService = app.get<ConfigService<AppEnvConfig, true>>(ConfigService);
  const logger = new Logger('Bootstrap');

  const port = configService.get('API_PORT', { infer: true });

  // Browser access goes exclusively through the same-origin Next.js BFF;
  // do not expose permissive cross-origin CORS headers from NestJS.
  const httpAdapter = app.getHttpAdapter();
  const instance = httpAdapter.getInstance() as Partial<Express>;
  if (typeof instance.disable === 'function') {
    instance.disable('x-powered-by');
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(`API listening on http://localhost:${port}`);
}

void bootstrap();
