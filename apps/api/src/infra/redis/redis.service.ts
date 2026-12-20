import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { ConnectionOptions } from 'bullmq';
import { Redis } from 'ioredis';

const SESSION_PREFIX = 'sess:';
const RATE_LIMIT_PREFIX = 'rl:';
const ACTIVE_TIME_SESSION_PREFIX = 'tsess:';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private lastErrorLoggedAt = 0;

  private get redisUrl(): string | undefined {
    if (process.env.NODE_ENV === 'test') return undefined;
    const url = process.env.REDIS_URL?.trim();
    return url ? url : undefined;
  }

  onModuleInit(): void {
    const url = this.redisUrl;
    if (!url) return;

    this.client = new Redis(url, {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => Math.min(times * 500, 5_000),
    });

    this.client.on('error', (err) => {
      const now = Date.now();
      if (now - this.lastErrorLoggedAt > 30_000) {
        this.lastErrorLoggedAt = now;
        this.logger.warn(`Redis unavailable: ${err.message}`);
      }
    });

    this.client.on('connect', () => {
      this.logger.log('Connected to shared Redis');
    });

    void this.client.connect().catch(() => {
      // Initial connection errors are handled by the 'error' listener above.
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit().catch(() => {
        this.client?.disconnect();
      });
      this.client = null;
    }
  }

  private get readyClient(): Redis | null {
    if (!this.client || this.client.status !== 'ready') return null;
    return this.client;
  }

  getBullConnectionOptions(): ConnectionOptions | null {
    const url = this.redisUrl;
    if (!url) return null;
    try {
      const parsed = new URL(url);
      const dbStr = parsed.pathname.replace('/', '');
      return {
        host: parsed.hostname || 'localhost',
        port: parsed.port ? Number(parsed.port) : 6379,
        username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
        password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
        db: dbStr ? Number(dbStr) : 0,
        tls: parsed.protocol === 'rediss:' ? {} : undefined,
        maxRetriesPerRequest: null,
      };
    } catch {
      return null;
    }
  }

  async ping(): Promise<'up' | 'down' | 'disabled'> {
    if (!this.redisUrl) return 'disabled';
    const client = this.readyClient;
    if (!client) return 'down';
    try {
      const res = await client.ping();
      return res === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  async getSession<T>(tokenHash: string): Promise<T | null> {
    const client = this.readyClient;
    if (!client) return null;
    try {
      const raw = await client.get(`${SESSION_PREFIX}${tokenHash}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setSession(
    tokenHash: string,
    value: unknown,
    ttlSeconds: number,
  ): Promise<void> {
    const client = this.readyClient;
    if (!client || ttlSeconds <= 0) return;
    try {
      await client.set(
        `${SESSION_PREFIX}${tokenHash}`,
        JSON.stringify(value),
        'EX',
        Math.floor(ttlSeconds),
      );
    } catch {
      // Cache writes are best-effort; PostgreSQL remains authoritative.
    }
  }

  async deleteSession(tokenHash: string): Promise<void> {
    const client = this.readyClient;
    if (!client) return;
    try {
      await client.del(`${SESSION_PREFIX}${tokenHash}`);
    } catch {
      // Best-effort cache invalidation.
    }
  }

  async getActiveTimeSession<T>(userId: string): Promise<T | null> {
    const client = this.readyClient;
    if (!client) return null;
    try {
      const raw = await client.get(`${ACTIVE_TIME_SESSION_PREFIX}${userId}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }

  async setActiveTimeSession(
    userId: string,
    value: unknown,
    ttlSeconds = 300,
  ): Promise<void> {
    const client = this.readyClient;
    if (!client || ttlSeconds <= 0) return;
    try {
      await client.set(
        `${ACTIVE_TIME_SESSION_PREFIX}${userId}`,
        JSON.stringify(value),
        'EX',
        Math.floor(ttlSeconds),
      );
    } catch {
      // Best-effort cache write; PostgreSQL remains authoritative.
    }
  }

  async deleteActiveTimeSession(userId: string): Promise<void> {
    const client = this.readyClient;
    if (!client) return;
    try {
      await client.del(`${ACTIVE_TIME_SESSION_PREFIX}${userId}`);
    } catch {
      // Best-effort cache invalidation.
    }
  }

  async consumeRateLimit(
    key: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    const client = this.readyClient;
    if (!client) {
      return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
    }
    const fullKey = `${RATE_LIMIT_PREFIX}${key}`;
    try {
      const count = await client.incr(fullKey);
      if (count === 1) {
        await client.expire(fullKey, windowSeconds);
      }
      const ttl = await client.ttl(fullKey);
      const retryAfterSeconds = ttl > 0 ? ttl : windowSeconds;
      const remaining = Math.max(0, limit - count);
      return {
        allowed: count <= limit,
        remaining,
        retryAfterSeconds: count <= limit ? 0 : retryAfterSeconds,
      };
    } catch {
      return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
    }
  }
}
