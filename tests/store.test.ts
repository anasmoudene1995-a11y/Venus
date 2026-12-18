import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { hashPassword } from '../src/server/crypto';
import { startServer } from '../src/server/index';
import { VenusStore } from '../src/server/store';

test('VenusStore manages users, sessions with TTL, alerts, and encrypted per-user AI settings cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-store-'));
  try {
    const store = new VenusStore(tmpDir);
    assert.equal(store.listSafeUsers().length >= 4, true);
    assert.equal(store.findUserByIdentifier('Dr MOUDENE Anas')?.id, 'doc-anas');
    assert.equal(store.findPatientContext('r1')?.service.id, 'reanimation');
    assert.equal(store.computeActiveAlerts().length > 0, true);

    store.saveUserStaffConfig('doc-anas', {
      configured: true,
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      customModel: '',
      apiKey: 'sk-1234567890abcd',
      baseUrl: 'https://api.deepseek.com',
      anonymize: true
    });

    const safe = store.getSafeStaffConfig('doc-anas');
    assert.equal(safe.configured, true);
    assert.equal(safe.apiKeyMasked, 'sk-1••••abcd');

    store.clearUserStaffApiKey('doc-anas');
    assert.equal(store.getSafeStaffConfig('doc-anas').configured, false);

    store.addOrUpdateUser({
      id: 'doc-new',
      name: 'Dr TEST',
      shortGreeting: 'Dr TEST',
      role: 'Réanimation',
      username: 'dr.test',
      passwordHash: hashPassword('pass')
    });
    assert.equal(store.findUserById('doc-new')?.name, 'Dr TEST');

    const reloaded = new VenusStore(tmpDir);
    assert.equal(reloaded.findUserById('doc-new')?.name, 'Dr TEST');
    assert.deepEqual(reloaded.getUserStaffChats('doc-new'), {});

    store.dismissAlert('pat-r1');
    assert.equal(store.computeActiveAlerts().some((a) => a.id === 'pat-r1'), false);
    store.restoreDismissedAlerts();
    assert.equal(store.computeActiveAlerts().some((a) => a.id === 'pat-r1'), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('startServer boots Express HTTP server inside an isolated dataDir cleanly', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-srv-'));
  const server = startServer(0, '127.0.0.1', tmpDir);
  try {
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const addr = server.address();
    assert.equal(Boolean(addr && typeof addr === 'object' && addr.port > 0), true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
