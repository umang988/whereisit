import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import type { Env } from '../config/env';

export const API_PREFIX = 'api';

/** HTTP-level setup shared by main.ts and the HTTP tests, so tests exercise the real configuration. */
export function configureApp(app: INestApplication, env: Env): void {
  app.use(helmet());
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true });
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
}
