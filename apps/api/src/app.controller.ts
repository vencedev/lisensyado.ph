import { Controller, Get, Inject, Optional } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { AppService } from './app.service.js';
import { DRIZZLE_DB } from './db/db.module.js';
import type { Database } from './db/index.js';
import { RedisService } from './infra/redis/redis.service.js';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    @Optional() @Inject(DRIZZLE_DB) private readonly db: Database | null = null,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  // route: GET /health -> check Drizzle DB + Redis -> { status, db, redis }
  @Get('health')
  async getHealth(): Promise<{
    status: string;
    db: 'connected' | 'unconfigured';
    redis: 'up' | 'down' | 'disabled';
  }> {
    const redis = (await this.redisService?.ping()) ?? 'disabled';
    if (!this.db) {
      return { status: 'ok', db: 'unconfigured', redis };
    }
    await this.db.execute(sql`SELECT 1`);
    return { status: 'ok', db: 'connected', redis };
  }
}
