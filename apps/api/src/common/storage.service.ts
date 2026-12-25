import {
  DeleteObjectsCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { Readable } from 'node:stream';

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
    contentLength?: number,
  ): Promise<string> {
    const { client, bucket } = this.requireCfg();
    return getSignedUrl(
      client,
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        ContentType: contentType,
        ...(contentLength === undefined
          ? {}
          : { ContentLength: contentLength }),
      }),
      { expiresIn: expiresInSeconds },
    );
  }

  async getObjectMetadata(key: string): Promise<{
    contentType: string | undefined;
    contentLength: number | undefined;
  }> {
    const { client, bucket } = this.requireCfg();
    const result = await client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key }),
    );
    return {
      contentType: result.ContentType,
      contentLength: result.ContentLength,
    };
  }

  async getObjectPrefix(key: string): Promise<Uint8Array> {
    const { client, bucket } = this.requireCfg();
    const result = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        Range: 'bytes=0-11',
      }),
    );
    if (!result.Body) {
      throw new ServiceUnavailableException(
        'Object storage returned no file content',
      );
    }
    return result.Body.transformToByteArray();
  }

  async getObjectStream(
    key: string,
    range?: string,
  ): Promise<{
    body: Readable;
    contentType: string | undefined;
    contentLength: number | undefined;
    contentRange: string | undefined;
  }> {
    const { client, bucket } = this.requireCfg();
    const result = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(range ? { Range: range } : {}),
      }),
    );
    if (!(result.Body instanceof Readable)) {
      throw new ServiceUnavailableException(
        'Object storage returned unreadable media content',
      );
    }
    return {
      body: result.Body,
      contentType: result.ContentType,
      contentLength: result.ContentLength,
      contentRange: result.ContentRange,
    };
  }

  async createPresignedDownloadUrl(
    key: string,
    expiresInSeconds = 300,
    responseContentDisposition?: 'inline' | 'attachment',
  ): Promise<string> {
    const { client, bucket } = this.requireCfg();
    return getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: bucket,
        Key: key,
        ...(responseContentDisposition
          ? { ResponseContentDisposition: responseContentDisposition }
          : {}),
      }),
      { expiresIn: expiresInSeconds },
    );
  }

  async deleteObject(key: string): Promise<void> {
    const { client, bucket } = this.requireCfg();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  async deleteObjectsWithPrefix(prefix: string): Promise<void> {
    const { client, bucket } = this.requireCfg();
    let continuationToken: string | undefined;

    do {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      const keys = (page.Contents ?? [])
        .map((object) => object.Key)
        .filter((key): key is string => Boolean(key));

      if (keys.length > 0) {
        const result = await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
          }),
        );
        if (result.Errors?.length) {
          throw new ServiceUnavailableException(
            `Object storage failed to delete ${result.Errors.length} object(s)`,
          );
        }
      }

      if (page.IsTruncated && !page.NextContinuationToken) {
        throw new ServiceUnavailableException(
          'Object storage returned an incomplete object listing',
        );
      }
      continuationToken = page.NextContinuationToken;
    } while (continuationToken);
  }

  async putTextObject(
    key: string,
    text: string,
    contentType = 'application/json',
  ): Promise<void> {
    const { client, bucket } = this.requireCfg();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: text,
        ContentType: contentType,
      }),
    );
  }

  async getTextObject(key: string): Promise<string> {
    const { client, bucket } = this.requireCfg();
    const result = await client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key }),
    );
    if (!result.Body) {
      throw new ServiceUnavailableException(
        'Object storage returned no content',
      );
    }
    if ('transformToString' in result.Body) {
      return result.Body.transformToString();
    }
    throw new ServiceUnavailableException(
      'Object storage returned unreadable content',
    );
  }
}
