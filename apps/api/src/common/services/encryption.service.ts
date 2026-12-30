import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

@Injectable()
export class EncryptionService {
  private readonly key: Buffer;
  private readonly algorithm = 'aes-256-gcm';

  constructor(private readonly config: ConfigService) {
    const rawKey =
      this.config.get<string>('FIELD_ENCRYPTION_KEY') ||
      crypto.createHash('sha256').update('nexushrms-dev-fallback-key').digest('hex');
    const normalized = rawKey.length === 64 ? Buffer.from(rawKey, 'hex') : crypto.createHash('sha256').update(rawKey).digest();
    this.key = normalized;
  }

  encrypt(plainText: string | null | undefined): string | null {
    if (!plainText) return null;
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv(this.algorithm, this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decrypt(cipherText: string | null | undefined): string | null {
    if (!cipherText) return null;
    const parts = cipherText.split(':');
    if (parts.length !== 3) return cipherText;
    try {
      const [ivHex, tagHex, dataHex] = parts;
      const decipher = crypto.createDecipheriv(this.algorithm, this.key, Buffer.from(ivHex, 'hex'));
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataHex, 'hex')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      return null;
    }
  }

  mask(value: string | null | undefined, visibleLast = 4): string | null {
    if (!value) return null;
    const plain = this.decrypt(value) ?? value;
    if (plain.length <= visibleLast) return '*'.repeat(plain.length);
    return `${'*'.repeat(Math.max(4, plain.length - visibleLast))}${plain.slice(-visibleLast)}`;
  }
}
