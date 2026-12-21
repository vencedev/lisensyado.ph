import { ServiceUnavailableException } from '@nestjs/common';
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { describe, expect, it, vi } from 'vitest';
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

  it('deletes every object under a prefix across paginated listings', async () => {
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
    const send = vi.spyOn(S3Client.prototype, 'send');
    send
      .mockResolvedValueOnce({
        Contents: [{ Key: 'profile-images/u1/one.png' }],
        IsTruncated: true,
        NextContinuationToken: 'next-page',
      } as never)
      .mockResolvedValueOnce({} as never)
      .mockResolvedValueOnce({
        Contents: [{ Key: 'profile-images/u1/two.png' }],
        IsTruncated: false,
      } as never)
      .mockResolvedValueOnce({} as never);

    try {
      const service = new StorageService();
      await service.deleteObjectsWithPrefix('profile-images/u1/');

      expect(send).toHaveBeenCalledTimes(4);
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(ListObjectsV2Command);
      expect(send.mock.calls[1]?.[0]).toBeInstanceOf(DeleteObjectsCommand);
      expect(send.mock.calls[2]?.[0]).toMatchObject({
        input: { ContinuationToken: 'next-page' },
      });
    } finally {
      send.mockRestore();
      for (const [key, value] of Object.entries(previousEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
