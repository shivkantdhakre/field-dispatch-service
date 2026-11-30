export interface AppEnvConfig {
  API_PORT: number;
  CORS_ORIGIN: string;
  DATABASE_URL?: string;
}

export function validateEnv(config: Record<string, unknown>): AppEnvConfig {
  const rawPort = config.API_PORT;
  const parsedPort =
    rawPort === undefined || rawPort === '' ? 3001 : Number(rawPort);

  if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
    throw new Error('API_PORT must be a valid TCP port between 1 and 65535');
  }

  const corsOrigin =
    typeof config.CORS_ORIGIN === 'string' && config.CORS_ORIGIN.trim() !== ''
      ? config.CORS_ORIGIN.trim()
      : 'http://localhost:3000';

  const databaseUrl =
    typeof config.DATABASE_URL === 'string' && config.DATABASE_URL.trim() !== ''
      ? config.DATABASE_URL.trim()
      : undefined;

  return {
    API_PORT: parsedPort,
    CORS_ORIGIN: corsOrigin,
    DATABASE_URL: databaseUrl,
  };
}
