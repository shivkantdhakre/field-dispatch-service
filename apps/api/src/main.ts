import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import type { AppEnvConfig } from './common/config/env.config';
import { configureExpressProxyTrust } from './common/config/proxy-trust';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const configService = app.get<ConfigService<AppEnvConfig, true>>(ConfigService);
  const logger = new Logger('Bootstrap');

  const port = configService.get('API_PORT', { infer: true });

  // Browser access goes exclusively through the same-origin Next.js BFF;
  // do not expose permissive cross-origin CORS headers from NestJS.
  // Configure explicit reverse-proxy trust (disabled by default: TRUST_PROXY_HOPS=0).
  configureExpressProxyTrust(app, configService);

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
