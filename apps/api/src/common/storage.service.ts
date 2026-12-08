import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export function createS3ClientFromEnv(): {
  client: S3Client;
  bucket: string;
} | null {
  const endpoint = process.env.S3_ENDPOINT;
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  const client = new S3Client({
    region: process.env.S3_REGION ?? 'auto',
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
  });
  return { client, bucket };
}

@Injectable()
export class StorageService {
  private readonly cfg = createS3ClientFromEnv();

  private requireCfg() {
    if (!this.cfg) {
      throw new ServiceUnavailableException('Object storage is not configured');
    }
    return this.cfg;
  }

  async createPresignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds = 300,
  ): Promise<string> {
    const { client, bucket } = this.requireCfg();
    return getSignedUrl(
      client,
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: contentType,
      }),
      { expiresIn: expiresInSeconds },
    );
  }

  async createPresignedDownloadUrl(
    key: string,
    expiresInSeconds = 300,
  ): Promise<string> {
    const { client, bucket } = this.requireCfg();
    return getSignedUrl(
      client,
      new GetObjectCommand({ Bucket: bucket, Key: key }),
      { expiresIn: expiresInSeconds },
    );
  }

  async deleteObject(key: string): Promise<void> {
    const { client, bucket } = this.requireCfg();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }
}
