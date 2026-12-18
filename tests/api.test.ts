import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../src/server/app';

interface TestClient {
  baseUrl: string;
  cookie: string;
  req: <T>(method: string, route: string, body?: unknown) => Promise<{ status: number; data: T }>;
}

async function createTestClient(baseUrl: string): Promise<TestClient> {
  const client: TestClient = {
    baseUrl,
    cookie: '',
    async req<T>(method: string, route: string, body?: unknown) {
      const res = await fetch(`${baseUrl}${route}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(client.cookie ? { Cookie: client.cookie } : {})
        },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const setCookie = res.headers.get('set-cookie');
      if (setCookie) {
        const pair = setCookie.split(';')[0] ?? '';
        if (pair.includes('venus_sid=')) {
          client.cookie = pair.endsWith('venus_sid=') ? '' : pair;
        }
      }
      const data = (await res.json().catch(() => ({}))) as T;
      return { status: res.status, data };
    }
  };
  return client;
}

test('VENUS API: transfer/discharge invariants and WhatsApp create-new admission', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-test-mutations-'));
  const rootDir = process.cwd();
  const { app } = createApp({
    dataDir: tmpDir,
    publicDir: path.join(rootDir, 'public'),
    assetsDir: path.join(rootDir, 'assets'),
    promptPath: path.join(rootDir, 'prompts', 'staff-medical-system-prompt.md')
  });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const port = (server.address() as AddressInfo).port;
    const c = await createTestClient(`http://127.0.0.1:${port}`);
    await c.req('POST', '/api/auth/quick-login', {});

    const transfer = await c.req<{ serviceId: string; patient: { bed: string; clinicalUpdates: unknown[] } }>(
      'POST',
      '/api/patients/r1/transfer',
      { targetServiceId: 'urgences', targetRoom: 'Salle 3' }
    );
    assert.equal(transfer.status, 200);
    assert.equal(transfer.data.serviceId, 'urgences');
    assert.equal(transfer.data.patient.bed, 'Salle 3');
    assert.equal(transfer.data.patient.clinicalUpdates.length > 0, true);

    const missingTransfer = await c.req<{ error: string }>('POST', '/api/patients/r1/transfer', {
      targetServiceId: 'inconnu'
    });
    assert.equal(missingTransfer.status, 400);

    const discharge = await c.req<{ archived: { patient: { id: string } }; serviceId: string }>(
      'POST',
      '/api/patients/r1/discharge',
      { reason: 'Transfert externe', note: 'Sortie validée' }
    );
    assert.equal(discharge.status, 200);
    assert.equal(discharge.data.archived.patient.id, 'r1');
    assert.equal(discharge.data.serviceId, 'urgences');

    const workspace = await c.req<{ services: Array<{ id: string; patients: Array<{ id: string }> }>; archivedPatients: unknown[] }>('GET', '/api/workspace');
    assert.equal(workspace.data.services.some((s) => s.patients.some((p) => p.id === 'r1')), false);
    assert.equal(workspace.data.archivedPatients.length > 0, true);

    const sim = await c.req<{ item: { id: string } }>('POST', '/api/whatsapp/simulate', {});
    const created = await c.req<{
      serviceId: string;
      patient: { name: string; status: string; labs: unknown[] };
      whatsapp: { queue: Array<{ id: string }> };
    }>(
      'POST',
      `/api/whatsapp/queue/${sim.data.item.id}/validate`,
      {
        createNewMode: true,
        newLastName: 'NOUVEAU',
        newFirstName: 'Patient',
        newAge: '55',
        newServiceId: 'reanimation',
        newBed: 'Box 2',
        values: [{ code: 'hb', value: '12.4' }]
      }
    );
    assert.equal(created.status, 200);
    assert.equal(created.data.patient.name, 'NOUVEAU Patient');
    assert.equal(created.data.patient.labs.length, 1);
    assert.equal(created.data.whatsapp.queue.some((q) => q.id === sim.data.item.id), false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('VENUS API: staff chat GET stays read-only and imaging author is session-bound', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-test-contracts-'));
  const rootDir = process.cwd();
  const { app } = createApp({
    dataDir: tmpDir,
    publicDir: path.join(rootDir, 'public'),
    assetsDir: path.join(rootDir, 'assets'),
    promptPath: path.join(rootDir, 'prompts', 'staff-medical-system-prompt.md')
  });
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  try {
    const port = (server.address() as AddressInfo).port;
    const c = await createTestClient(`http://127.0.0.1:${port}`);
    await c.req('POST', '/api/auth/quick-login', {});
    await c.req('PUT', '/api/staff/config', {
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      apiKey: 'demo',
      anonymize: true
    });

    const chat = await c.req<{ messages: unknown[] }>('GET', '/api/staff/chat/r1');
    assert.equal(chat.status, 200);
    assert.deepEqual(chat.data.messages, []);

    const imaging = await c.req<{ report: { author: string } }>('POST', '/api/patients/r1/imaging', {
      modality: 'TDM / Scanner',
      title: 'TDM de contrôle',
      conclusion: 'Pas d’anomalie',
      author: 'Dr USURPATEUR'
    });
    assert.equal(imaging.status, 201);
    assert.equal(imaging.data.report.author, 'Dr MOUDENE Anas');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('VENUS API: auth, per-user encrypted AI key, doctor note ownership, and persistent WhatsApp', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-test-'));
  const rootDir = process.cwd();
  const { app } = createApp({
    dataDir: tmpDir,
    publicDir: path.join(rootDir, 'public'),
    assetsDir: path.join(rootDir, 'assets'),
    promptPath: path.join(rootDir, 'prompts', 'staff-medical-system-prompt.md')
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const c = await createTestClient(baseUrl);

    // 1. Auth required initially, then quick login as Dr MOUDENE Anas
    const unauth = await c.req<{ error: string }>('GET', '/api/workspace');
    assert.equal(unauth.status, 401);

    const authInit = await c.req<{ authenticated: boolean; rememberedAccount: { name: string } }>('GET', '/api/auth/state');
    assert.equal(authInit.data.authenticated, false);
    assert.equal(authInit.data.rememberedAccount.name, 'Dr MOUDENE Anas');

    const ql = await c.req<{ user: { name: string } }>('POST', '/api/auth/quick-login', {});
    assert.equal(ql.status, 200);
    assert.equal(ql.data.user.name, 'Dr MOUDENE Anas');

    // 2. Staff AI requires API key first; saving encrypts & remembers per user
    const blockedChat = await c.req<{ error: string }>('GET', '/api/staff/chat/r1');
    assert.equal(blockedChat.status, 403);

    const saveAi = await c.req<{ config: { configured: boolean; provider: string; model: string; hasApiKey: boolean } }>(
      'PUT',
      '/api/staff/config',
      { provider: 'gemini', model: 'gemini-2.5-pro', apiKey: 'demo', anonymize: true }
    );
    assert.equal(saveAi.status, 200);
    assert.equal(saveAi.data.config.configured, true);
    assert.equal(saveAi.data.config.provider, 'gemini');
    assert.equal(saveAi.data.config.model, 'gemini-2.5-pro');

    // Raw API key must not appear in venus-db.json
    const dbRaw = fs.readFileSync(path.join(tmpDir, 'venus-db.json'), 'utf8');
    assert.equal(dbRaw.includes('"apiKey": "demo"'), false);

    // 3. WhatsApp pairing & confirmation persists across logout and login
    await c.req('POST', '/api/whatsapp/pair', {});
    const waConfirm = await c.req<{ connected: boolean; waStep: string }>(
      'POST',
      '/api/whatsapp/confirm',
      { selectedIds: ['chat-venus'] }
    );
    assert.equal(waConfirm.status, 200);
    assert.equal(waConfirm.data.connected, true);
    assert.equal(waConfirm.data.waStep, 'ready');

    // 4. Clinical update enforces mandatory doctor selection and per-author edit/delete
    const noAuthor = await c.req<{ error: string }>('POST', '/api/patients/r1/updates', {
      author: '',
      note: 'Avis sans identité'
    });
    assert.equal(noAuthor.status, 400);

    const editColleague = await c.req<{ error: string }>('PATCH', '/api/patients/r1/updates/r1-c3', {
      author: 'Dr MOUDENE Anas',
      note: 'Tentative sur avis confrère'
    });
    assert.equal(editColleague.status, 403);

    const createdUpdate = await c.req<{ entry: { id: string; author: string } }>('POST', '/api/patients/r1/updates', {
      author: 'Dr MOUDENE Anas',
      note: 'Avis validé par Dr Anas'
    });
    assert.equal(createdUpdate.status, 201);

    const delOwn = await c.req<{ ok: boolean }>('DELETE', `/api/patients/r1/updates/${createdUpdate.data.entry.id}`);
    assert.equal(delOwn.status, 200);

    // 5. Register another doctor -> has independent unconfigured Staff AI, while WhatsApp stays connected!
    await c.req('POST', '/api/auth/logout', {});
    const reg = await c.req<{ user: { name: string } }>('POST', '/api/auth/register', {
      name: 'Dr TEST Confrere',
      role: 'Anesthésiste-Réanimateur',
      username: 'dr.test',
      password: 'secret'
    });
    assert.equal(reg.status, 201);

    const wsOther = await c.req<{ staffConfig: { configured: boolean }; whatsapp: { connected: boolean; waStep: string } }>(
      'GET',
      '/api/workspace'
    );
    assert.equal(wsOther.data.staffConfig.configured, false);
    assert.equal(wsOther.data.whatsapp.connected, true);
    assert.equal(wsOther.data.whatsapp.waStep, 'ready');

    // 6. Log back in as Dr MOUDENE Anas -> recovers Gemini setup automatically
    await c.req('POST', '/api/auth/logout', {});
    await c.req('POST', '/api/auth/login', {
      identifier: 'Dr MOUDENE Anas',
      password: 'venus2026',
      remember: true
    });
    const wsAnas = await c.req<{ staffConfig: { configured: boolean; provider: string; model: string } }>(
      'GET',
      '/api/workspace'
    );
    assert.equal(wsAnas.data.staffConfig.configured, true);
    assert.equal(wsAnas.data.staffConfig.provider, 'gemini');
    assert.equal(wsAnas.data.staffConfig.model, 'gemini-2.5-pro');

    // 7. Malformed JSON returns structured 400, login 401/remember=false, lock, status, impersonation guard, update sync, alert 404, WhatsApp guards, and AI 502
    const malformedRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"bad-json":'
    });
    assert.equal(malformedRes.status, 400);

    const badLogin = await c.req<{ error: string }>('POST', '/api/auth/login', {
      identifier: 'Dr MOUDENE Anas',
      password: 'wrong',
      remember: false
    });
    assert.equal(badLogin.status, 401);

    await c.req('POST', '/api/auth/login', {
      identifier: 'Dr MOUDENE Anas',
      password: 'venus2026',
      remember: false
    });
    const unrememberedState = await c.req<{ rememberedAccount: unknown }>('GET', '/api/auth/state');
    assert.equal(unrememberedState.data.rememberedAccount, null);

    await c.req('POST', '/api/auth/lock', {});
    const afterLock = await c.req('GET', '/api/workspace');
    assert.equal(afterLock.status, 401);

    await c.req('POST', '/api/auth/login', {
      identifier: 'Dr MOUDENE Anas',
      password: 'venus2026',
      remember: true
    });
    const statusRes = await c.req<{ patient: { status: string } }>('PATCH', '/api/patients/r1/status', { status: 'vigilance' });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.patient.status, 'vigilance');

    const impersonateRes = await c.req<{ error: string }>('POST', '/api/patients/r1/updates', {
      author: 'Dr TEST Confrere',
      note: 'Usurpation'
    });
    assert.equal(impersonateRes.status, 403);

    const u1 = await c.req<{ entry: { id: string } }>('POST', '/api/patients/r1/updates', {
      author: 'Dr MOUDENE Anas',
      note: 'Note initiale'
    });
    assert.equal(u1.status, 201);
    const editRes = await c.req<{ entry: { id: string; note: string; author: string } }>(
      'PATCH',
      `/api/patients/r1/updates/${u1.data.entry.id}`,
      { note: 'Note modifiée' }
    );
    assert.equal(editRes.status, 200);
    assert.equal(editRes.data.entry.author, 'Dr MOUDENE Anas');
    const delSynced = await c.req<{ ok: boolean }>('DELETE', `/api/patients/r1/updates/${u1.data.entry.id}`);
    assert.equal(delSynced.status, 200);

    const missingPatientAlert = await c.req('POST', '/api/alerts', {
      patientId: 'does-not-exist',
      severity: 'critique',
      message: 'Alerte orpheline'
    });
    assert.equal(missingPatientAlert.status, 404);

    const sim = await c.req<{ item: { id: string } }>('POST', '/api/whatsapp/simulate', {});
    const emptyWa = await c.req('POST', `/api/whatsapp/queue/${sim.data.item.id}/validate`, { values: [] });
    assert.equal(emptyWa.status, 400);
    const critExistingWa = await c.req<{ patient: { status: string; alert: string | null } }>(
      'POST',
      `/api/whatsapp/queue/${sim.data.item.id}/validate`,
      { matchedPatientId: 'r1', values: [{ code: 'k', value: '6.8' }] }
    );
    assert.equal(critExistingWa.status, 200);
    assert.equal(critExistingWa.data.patient.status, 'critique');
    assert.equal(Boolean(critExistingWa.data.patient.alert?.includes('6,8')), true);

    await c.req('PUT', '/api/staff/config', {
      provider: 'custom',
      model: 'test-model',
      baseUrl: 'http://127.0.0.1:9/v1',
      apiKey: 'real-key',
      anonymize: true
    });
    const chatFail = await c.req<{ error: string; messages: unknown[] }>('POST', '/api/staff/chat/r1', {
      message: 'Question test'
    });
    assert.equal(chatFail.status, 502);
    assert.equal(Array.isArray(chatFail.data.messages), true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
