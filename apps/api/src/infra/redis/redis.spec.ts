import { HttpException, HttpStatus, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { describe, expect, it, vi } from 'vitest';
import { QueuesService } from './queues.service.js';
import { RATE_LIMIT_KEY, RateLimitGuard } from './rate-limit.guard.js';
import { RedisService } from './redis.service.js';

describe('RedisService & RateLimitGuard', () => {
  it('fails open gracefully when Redis is disabled/offline', async () => {
    const service = new RedisService();
    expect(await service.ping()).toBe('disabled');
    expect(await service.getSession('abc')).toBeNull();
    expect(await service.consumeRateLimit('auth:login:1.2.3.4', 5, 60)).toEqual({
      allowed: true,
      remaining: 5,
      retryAfterSeconds: 0,
    });
  });

  it('RateLimitGuard blocks with 429 and Retry-After when limit is exceeded', async () => {
    const reflector = {
      getAllAndOverride: vi.fn().mockReturnValue({
        keyPrefix: 'auth:login',
        limit: 10,
        windowSeconds: 60,
      }),
    } as unknown as Reflector;

    const consumeRateLimit = vi.fn().mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 42,
    });

    const guard = new RateLimitGuard(reflector, {
      consumeRateLimit,
    } as unknown as RedisService);

    const setHeader = vi.fn();
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' },
          ip: '127.0.0.1',
        }),
        getResponse: () => ({ setHeader }),
      }),
    } as unknown as ExecutionContext;

    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      status: HttpStatus.TOO_MANY_REQUESTS,
    } satisfies Partial<HttpException>);

    expect(consumeRateLimit).toHaveBeenCalledWith(
      'auth:login:203.0.113.5',
      10,
      60,
    );
    expect(setHeader).toHaveBeenCalledWith('X-RateLimit-Remaining', '0');
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '42');
    expect(RATE_LIMIT_KEY).toBe('rateLimit');
  });

  it('QueuesService is a safe no-op when Redis is not configured', async () => {
    const queues = new QueuesService(new RedisService());
    queues.onModuleInit();
    await expect(queues.scheduleExamExpiry('att-1', 60_000)).resolves.toBeUndefined();
    await expect(queues.cancelExamExpiry('att-1')).resolves.toBeUndefined();
    await expect(queues.onModuleDestroy()).resolves.toBeUndefined();
  });
});
