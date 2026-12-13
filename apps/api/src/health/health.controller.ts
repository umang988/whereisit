import { Controller, Get, Inject, ServiceUnavailableException } from '@nestjs/common';
import type { HealthDto } from '@whereisit/shared-models';
import { sql } from 'drizzle-orm';
import { Public } from '../auth/auth.guard';
import { DB, type Database } from '../db/database';

@Public()
@Controller('health')
export class HealthController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get()
  async check(): Promise<HealthDto> {
    try {
      await this.db.execute(sql`select 1`);
      return { status: 'ok', database: 'up' };
    } catch {
      const body: HealthDto = { status: 'error', database: 'down' };
      throw new ServiceUnavailableException(body);
    }
  }
}
