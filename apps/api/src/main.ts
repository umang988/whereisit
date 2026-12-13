import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app/app.module';
import { API_PREFIX, configureApp } from './app/configure-app';
import { validateEnv } from './config/env';
import { loadEnvFile } from './config/load-env-file';

async function bootstrap() {
  loadEnvFile();
  const env = validateEnv(process.env);
  const app = await NestFactory.create(AppModule.forRoot(env));
  configureApp(app, env);
  await app.listen(env.API_PORT);
  // Set when Nx waits for this server to be ready
  if (process.env.NX_READY_SIGNAL_SOCKET) {
    try {
      // Function keeps TypeScript and bundlers from rewriting or bundling the import
      const load = new Function('s', 'return import(s)') as (
        s: string,
      ) => Promise<{ emitReadySignal(server: unknown): boolean }>;
      (await load('@nx/js/ready-signal')).emitReadySignal(app.getHttpServer());
    } catch {
      // @nx/js isn't installed
    }
  }
  Logger.log(`API listening on http://localhost:${env.API_PORT}/${API_PREFIX}`, 'Bootstrap');
}

bootstrap();
