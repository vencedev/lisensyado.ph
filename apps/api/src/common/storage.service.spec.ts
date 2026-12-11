import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { StorageService } from './storage.service.js';

describe('StorageService', () => {
  it('sets inline disposition on presigned material views', async () => {
    const previousEnv = {
      S3_ENDPOINT: process.env.S3_ENDPOINT,
      S3_BUCKET: process.env.S3_BUCKET,
      S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID,
      S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY,
      S3_REGION: process.env.S3_REGION,
    };
    process.env.S3_ENDPOINT = 'https://storage.example.test';
    process.env.S3_BUCKET = 'review-materials';
    process.env.S3_ACCESS_KEY_ID = 'test-access-key';
    process.env.S3_SECRET_ACCESS_KEY = 'test-secret-key';
    process.env.S3_REGION = 'auto';

    try {
      const service = new StorageService();
      const signedUrl = await service.createPresignedDownloadUrl(
        'lesson-materials/lesson.pdf',
        3600,
        'inline',
      );

      expect(
        new URL(signedUrl).searchParams.get('response-content-disposition'),
      ).toBe('inline');
    } finally {
      for (const [key, value] of Object.entries(previousEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  it('throws ServiceUnavailableException when S3 env vars are missing', async () => {
    const prev = process.env.S3_BUCKET;
    delete process.env.S3_BUCKET;
    try {
      const service = new StorageService();
      await expect(
        service.createPresignedUploadUrl('test.png', 'image/png'),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    } finally {
      if (prev !== undefined) process.env.S3_BUCKET = prev;
    }
  });
});
