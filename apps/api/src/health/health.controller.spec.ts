import { ServiceUnavailableException } from '@nestjs/common';
import type { Database } from '../db/database';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports the database as up when a query succeeds', async () => {
    const db = { execute: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as Database;
    await expect(new HealthController(db).check()).resolves.toEqual({
      status: 'ok',
      database: 'up',
    });
  });

  it('answers 503 when the database is unreachable', async () => {
    const db = {
      execute: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as unknown as Database;
    await expect(new HealthController(db).check()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
