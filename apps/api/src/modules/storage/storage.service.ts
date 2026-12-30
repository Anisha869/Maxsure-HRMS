import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface StoredFileResult {
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  driver: 's3' | 'local';
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 's3' | 'local';
  private readonly bucket: string;
  private readonly localDir: string;
  private s3Client: S3Client | null = null;

  constructor(private readonly config: ConfigService) {
    const rawDriver = (this.config.get<string>('STORAGE_DRIVER') || 'local').toLowerCase();
    this.driver = rawDriver === 's3' ? 's3' : 'local';
    this.bucket = this.config.get<string>('S3_BUCKET') || 'nexushrms-documents';
    this.localDir = path.resolve(this.config.get<string>('LOCAL_UPLOAD_DIR') || './uploads');

    if (this.driver === 's3') {
      this.s3Client = new S3Client({
        endpoint: this.config.get<string>('S3_ENDPOINT') || undefined,
        region: this.config.get<string>('S3_REGION') || 'ap-south-1',
        forcePathStyle: this.config.get<string>('S3_FORCE_PATH_STYLE') === 'true',
        credentials: {
          accessKeyId: this.config.get<string>('S3_ACCESS_KEY') || '',
          secretAccessKey: this.config.get<string>('S3_SECRET_KEY') || '',
        },
      });
      this.logger.log(`Storage configured with S3 bucket: ${this.bucket}`);
    } else {
      fs.mkdirSync(this.localDir, { recursive: true });
      this.logger.log(`Storage configured with local directory: ${this.localDir}`);
    }
  }

  async uploadFile(
    companyId: string,
    folder: string,
    file: { originalname: string; buffer: Buffer; mimetype: string; size: number },
  ): Promise<StoredFileResult> {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `${companyId}/${folder}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}-${safeName}`;

    if (this.driver === 's3' && this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        }),
      );
      return { key, fileName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size, driver: 's3' };
    }

    const fullPath = path.join(this.localDir, key);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, file.buffer);
    return { key, fileName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size, driver: 'local' };
  }

  async getSignedDownloadUrl(key: string): Promise<string> {
    if (this.driver === 's3' && this.s3Client) {
      return getSignedUrl(
        this.s3Client,
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
        { expiresIn: 900 },
      );
    }
    return `/api/v1/storage/local?key=${encodeURIComponent(key)}`;
  }

  readLocalFile(key: string): Buffer | null {
    const normalized = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
    const fullPath = path.resolve(this.localDir, normalized);
    if (!fullPath.startsWith(this.localDir) || !fs.existsSync(fullPath)) return null;
    return fs.readFileSync(fullPath);
  }
}
