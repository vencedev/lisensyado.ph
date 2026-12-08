import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { StorageService } from './storage.service.js';

describe('StorageService', () => {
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
