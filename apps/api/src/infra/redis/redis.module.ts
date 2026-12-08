import { Global, Module } from '@nestjs/common';
import { QueuesService } from './queues.service.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { RedisService } from './redis.service.js';

@Global()
@Module({
  providers: [RedisService, QueuesService, RateLimitGuard],
  exports: [RedisService, QueuesService, RateLimitGuard],
})
export class RedisModule {}
