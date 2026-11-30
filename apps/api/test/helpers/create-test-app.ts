import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import type { AppEnvConfig } from '../../src/common/config/env.config';
import { configureExpressProxyTrust } from '../../src/common/config/proxy-trust';

export async function createTestApp(options?: {
  trustProxyHops?: number;
  trustProxyCidrs?: string[];
}): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleRef.createNestApplication();
  const configService = app.get<ConfigService<AppEnvConfig, true>>(ConfigService);
  configureExpressProxyTrust(app, configService, options);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  await app.init();
  return app;
}
