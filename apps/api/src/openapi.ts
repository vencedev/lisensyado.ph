import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';

export function buildOpenApiDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Lisensyado API')
    .setVersion('1.0')
    .addCookieAuth('session')
    .addCookieAuth(
      'auth_challenge',
      { type: 'apiKey', in: 'cookie', name: 'auth_challenge' },
      'auth_challenge',
    )
    .addCookieAuth(
      'pending_session',
      { type: 'apiKey', in: 'cookie', name: 'pending_session' },
      'pending_session',
    )
    .build();
  return SwaggerModule.createDocument(app, config);
}

// Only run CLI export when executed directly (not when imported in tests).
const isMain = process.argv[1]?.endsWith('openapi.js');
if (isMain) {
  const app = await NestFactory.create(AppModule, { logger: false });
  const document = buildOpenApiDocument(app);
  const outPath = resolve(
    import.meta.dirname,
    '../../../packages/api-contract/openapi.json',
  );
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(document, null, 2) + '\n', 'utf8');
  await app.close();
}
