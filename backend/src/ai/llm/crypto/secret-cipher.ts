import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const PAYLOAD_PREFIX = 'v1';

/**
 * Encrypts/decrypts short secrets (tenant provider API keys) for storage at
 * rest. AES-256-GCM with a per-value random IV; the 32-byte key is derived from
 * APP_ENCRYPTION_KEY via SHA-256 so any-length secret works.
 *
 * Stored format: `v1:<iv>:<authTag>:<ciphertext>` (each part base64). The prefix
 * lets us rotate the scheme later without ambiguity.
 */
@Injectable()
export class SecretCipher {
  private readonly key: Buffer;

  constructor(config: ConfigService) {
    const secret = config.get<string>('APP_ENCRYPTION_KEY') ?? '';
    this.key = createHash('sha256').update(secret).digest();
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv(ALGORITHM, this.key, iv);
    const ciphertext = Buffer.concat([
      cipher.update(plaintext, 'utf8'),
      cipher.final(),
    ]);
    const authTag = cipher.getAuthTag();
    return [
      PAYLOAD_PREFIX,
      iv.toString('base64'),
      authTag.toString('base64'),
      ciphertext.toString('base64'),
    ].join(':');
  }

  decrypt(payload: string): string {
    const [prefix, ivB64, tagB64, dataB64] = payload.split(':');
    if (prefix !== PAYLOAD_PREFIX || !ivB64 || !tagB64 || !dataB64) {
      throw new Error('Malformed encrypted secret');
    }
    const decipher = createDecipheriv(
      ALGORITHM,
      this.key,
      Buffer.from(ivB64, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }
}
