import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { AppModule } from './app.module.js';
import { buildOpenApiDocument } from './openapi.js';

describe('OpenAPI document generation', () => {
  it('builds a valid OpenAPI 3 document with app routes', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();

    const doc = buildOpenApiDocument(app);
    expect(doc.openapi).toMatch(/^3\./);
    expect(doc.info.title).toBe('Lisensyado API');
    expect(doc.paths['/']).toBeDefined();

    await app.close();
  });
});
