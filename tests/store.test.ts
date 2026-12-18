import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { hashPassword } from '../src/server/crypto';
import { startServer } from '../src/server/index';
import { SESSION_MAX_AGE_MS, VenusStore } from '../src/server/store';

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

    store.registerUser({
      id: 'doc-new',
      name: 'Dr TEST',
      shortGreeting: 'Dr TEST',
      role: 'Réanimation',
      username: 'dr.test',
      passwordHash: hashPassword('pass')
    });
    assert.equal(store.findUserById('doc-new')?.name, 'Dr TEST');

    const activeSess = store.createSession('doc-anas');
    assert.equal(store.resolveActiveSessionUser(activeSess.id)?.id, 'doc-anas');

    const dbFile = path.join(tmpDir, 'venus-db.json');
    const dbRaw = JSON.parse(fs.readFileSync(dbFile, 'utf8')) as {
      sessions: Array<{ id: string; userId: string; createdAt: string }>;
      staffAiByUser: unknown;
      staffChatsByUser: unknown;
    };
    dbRaw.sessions.push({
      id: 'expired-sid',
      userId: 'doc-anas',
      createdAt: new Date(Date.now() - SESSION_MAX_AGE_MS - 5_000).toISOString()
    });
    dbRaw.staffAiByUser = [];
    dbRaw.staffChatsByUser = [];
    fs.writeFileSync(dbFile, JSON.stringify(dbRaw), 'utf8');

    const reloaded = new VenusStore(tmpDir);
    assert.equal(reloaded.findUserById('doc-new')?.name, 'Dr TEST');
    assert.deepEqual(reloaded.getUserStaffChats('doc-new'), {});
    assert.equal(reloaded.resolveActiveSessionUser('expired-sid'), null);
    assert.equal(reloaded.resolveActiveSessionUser(activeSess.id)?.id, 'doc-anas');

    const corruptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-corrupt-db-'));
    try {
      fs.writeFileSync(path.join(corruptDir, 'venus-db.json'), '{not-valid-json', 'utf8');
      const recovered = new VenusStore(corruptDir);
      assert.equal(recovered.getServices().length, 6);
      assert.equal(fs.readdirSync(corruptDir).some((f) => f.includes('.corrupt.')), true);
    } finally {
      fs.rmSync(corruptDir, { recursive: true, force: true });
    }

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
