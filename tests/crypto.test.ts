import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  decryptSecret,
  encryptSecret,
  ensureMasterKey,
  hashPassword,
  maskApiKey,
  verifyPassword
} from '../src/server/crypto';

test('hashPassword and verifyPassword validate matching and mismatched passwords', () => {
  const hash = hashPassword('venus-secret-2026');
  assert.equal(hash.includes(':'), true);
  assert.equal(verifyPassword('venus-secret-2026', hash), true);
  assert.equal(verifyPassword('wrong-password', hash), false);
  assert.equal(verifyPassword('anything', 'malformed'), false);
});

test('encryptSecret and decryptSecret roundtrip AES-256-GCM payloads cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-crypto-'));
  try {
    const key = ensureMasterKey(tmpDir);
    assert.equal(key.length, 32);
    assert.equal(ensureMasterKey(tmpDir).equals(key), true);

    const encrypted = encryptSecret('sk-deepseek-test-123456', key);
    assert.notEqual(encrypted, 'sk-deepseek-test-123456');
    assert.equal(decryptSecret(encrypted, key), 'sk-deepseek-test-123456');
    assert.equal(decryptSecret('', key), '');
    assert.equal(decryptSecret('invalid:payload:data', key), '');

    // Corrupt .venus.key is backed up and replaced by a valid 32-byte key
    fs.writeFileSync(path.join(tmpDir, '.venus.key'), 'corrupt-short-key', 'utf8');
    const regenerated = ensureMasterKey(tmpDir);
    assert.equal(regenerated.length, 32);
    assert.equal(fs.readdirSync(tmpDir).some((f) => f.startsWith('.venus.key.corrupt.')), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('maskApiKey protects secrets while preserving short hints', () => {
  assert.equal(maskApiKey(''), '');
  assert.equal(maskApiKey('demo'), '••••••••');
  assert.equal(maskApiKey('sk-1234567890abcd'), 'sk-1••••abcd');
});
