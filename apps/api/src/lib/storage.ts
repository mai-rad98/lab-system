import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env';

/**
 * File storage with AES-256-GCM encryption at rest. Each file is written as
 * [12-byte IV][16-byte auth tag][ciphertext]. Local disk today; the interface is small so
 * an S3-compatible implementation can replace it in production.
 */
export interface FileStorage {
  put(data: Buffer): Promise<string>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const key = () => Buffer.from(env.FILE_ENCRYPTION_KEY, 'hex');

export function encrypt(plain: Buffer): Buffer {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function decrypt(stored: Buffer): Buffer {
  const iv = stored.subarray(0, 12);
  const tag = stored.subarray(12, 28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(stored.subarray(28)), decipher.final()]);
}

class LocalEncryptedStorage implements FileStorage {
  constructor(private readonly root: string) {}

  private pathFor(storageKey: string) {
    if (!/^[a-f0-9]{2}\/[a-f0-9]{32}$/.test(storageKey)) throw new Error('Invalid storage key');
    return path.join(this.root, storageKey);
  }

  async put(data: Buffer): Promise<string> {
    const id = crypto.randomBytes(16).toString('hex');
    const storageKey = `${id.slice(0, 2)}/${id}`;
    const file = this.pathFor(storageKey);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, encrypt(data), { flag: 'wx' });
    return storageKey;
  }

  async get(storageKey: string): Promise<Buffer> {
    return decrypt(await fs.readFile(this.pathFor(storageKey)));
  }

  async remove(storageKey: string): Promise<void> {
    await fs.rm(this.pathFor(storageKey), { force: true });
  }
}

export const storage: FileStorage = new LocalEncryptedStorage(path.resolve(env.UPLOADS_DIR));

/** Detects the real file type from its first bytes (never trust the browser's mimetype). */
export function sniffMime(buf: Buffer): 'application/pdf' | 'image/png' | 'image/jpeg' | null {
  if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}
