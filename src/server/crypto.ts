import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
  timingSafeEqual
} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const KEY_FILE_NAME = '.venus.key';

/** Hashes a password with a per-user random salt using scrypt. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/** Verifies a plaintext password against a stored salt:hash string in constant time. */
export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const expected = Buffer.from(expectedHex, 'hex');
  const actual = scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/** Loads or creates the local 32-byte AES-256-GCM master key in dataDir, backing up corrupt files first. */
export function ensureMasterKey(dataDir: string): Buffer {
  fs.mkdirSync(dataDir, { recursive: true });
  const keyPath = path.join(dataDir, KEY_FILE_NAME);
  if (fs.existsSync(keyPath)) {
    const raw = fs.readFileSync(keyPath, 'utf8').trim();
    const buf = Buffer.from(raw, 'hex');
    if (buf.length === 32) return buf;
    const backupPath = `${keyPath}.corrupt.${Date.now()}`;
    fs.renameSync(keyPath, backupPath);
  }
  const created = randomBytes(32);
  fs.writeFileSync(keyPath, created.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  return created;
}

/** Encrypts a sensitive string (such as an API key) with AES-256-GCM. */
export function encryptSecret(plaintext: string, masterKey: Buffer): string {
  if (!plaintext) return '';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/** Decrypts a previously encrypted AES-256-GCM secret payload. */
export function decryptSecret(payload: string, masterKey: Buffer): string {
  if (!payload) return '';
  const parts = payload.split(':');
  if (parts.length !== 3) return '';
  const [ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || !dataB64) return '';

  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      masterKey,
      Buffer.from(ivB64, 'base64')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final()
    ]);
    return decrypted.toString('utf8');
  } catch {
    console.warn('VENUS: impossible de déchiffrer un secret enregistré (clé maître modifiée ou donnée corrompue).');
    return '';
  }
}

/** Masks an API key for safe display without exposing secrets to the client. */
export function maskApiKey(apiKey: string): string {
  const trimmed = apiKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}
