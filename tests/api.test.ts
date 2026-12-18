import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../src/server/app.js';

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
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
