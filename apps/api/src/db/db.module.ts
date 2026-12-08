import {
  Global,
  Inject,
  Module,
  type OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { Database } from './index.js';
import * as schema from './schema.js';

export const DRIZZLE_DB = Symbol('DRIZZLE_DB');
export const DB_POOL = Symbol('DB_POOL');

@Global()
@Module({
  providers: [
    {
      provide: DB_POOL,
      useFactory: (): Pool | null => {
        const url = process.env.DATABASE_URL;
        return url ? new Pool({ connectionString: url }) : null;
      },
    },
    {
      provide: DRIZZLE_DB,
      inject: [DB_POOL],
      useFactory: (pool: Pool | null): Database | null =>
        pool ? drizzle(pool, { schema }) : null,
    },
  ],
  exports: [DRIZZLE_DB, DB_POOL],
})
export class DbModule implements OnModuleDestroy {
  constructor(@Optional() @Inject(DB_POOL) private readonly pool: Pool | null) {}

  async onModuleDestroy() {
    await this.pool?.end();
  }
}
