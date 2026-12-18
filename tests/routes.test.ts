import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { createAuthRouter } from '../src/server/routes/authRoutes';
import { createPatientRouter } from '../src/server/routes/patientRoutes';
import { createStaffRouter } from '../src/server/routes/staffRoutes';
import { createWhatsAppRouter } from '../src/server/routes/whatsappRoutes';
import { VenusStore } from '../src/server/store';

test('VENUS routers handle CRUD, negative validation/auth branches, neonatal age 0, and WhatsApp creation', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-routes-'));
  const store = new VenusStore(tmpDir);
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(store));
  app.use('/api', createPatientRouter(store));
  app.use('/api/whatsapp', createWhatsAppRouter(store));
  app.use('/api/staff', createStaffRouter(store));

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    const ql = await fetch(`${base}/api/auth/quick-login`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } });
    assert.equal(ql.status, 200);
    const cookie = (ql.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    const callJson = async <T>(method: string, route: string, payload?: unknown) => {
      const res = await fetch(`${base}${route}`, {
        method,
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: payload !== undefined ? JSON.stringify(payload) : undefined
      });
      return { status: res.status, data: (await res.json()) as T };
    };

    // Duplicate registration must reject with 409 Conflict instead of overwriting Dr MOUDENE Anas
    const dupReg = await callJson<{ error: string }>('POST', '/api/auth/register', {
      name: 'Autre Nom',
      role: 'Médecin',
      username: 'Dr MOUDENE Anas',
      password: 'hacked'
    });
    assert.equal(dupReg.status, 409);

    // Neonatal patient with age 0 preserves 0 instead of defaulting to 50
    const created = await callJson<{ serviceId: string; patient: { id: string; age: number } }>('POST', '/api/patients', {
      lastName: 'ZIANI',
      firstName: 'Yassine',
      sex: 'H',
      age: 0,
      status: 'vigilance',
      serviceId: 'maternite',
      bed: 'Chambre 1',
      dx: 'Surveillance néonatale'
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.patient.age, 0);
    const pid = created.data.patient.id;

    // Invalid lab payload -> 400; valid lab -> 201
    const badLab = await callJson('POST', `/api/patients/${pid}/labs`, { values: { hb: 'abc' } });
    assert.equal(badLab.status, 400);
    const labRes = await callJson<{ lab: { id: string } }>('POST', `/api/patients/${pid}/labs`, {
      label: '17/12 18h00',
      values: { hb: 13.1, k: 4.2 }
    });
    assert.equal(labRes.status, 201);

    // Invalid imaging modality -> 400; valid -> 201
    const badImg = await callJson('POST', `/api/patients/${pid}/imaging`, { modality: 'Inconnue', title: 'Test', conclusion: 'OK' });
    assert.equal(badImg.status, 400);
    const imgRes = await callJson<{ report: { id: string } }>('POST', `/api/patients/${pid}/imaging`, {
      modality: 'TDM / Scanner',
      title: 'TDM cérébrale',
      conclusion: 'Pas de lésion hémorragique aiguë.'
    });
    assert.equal(imgRes.status, 201);

    const alertRes = await callJson<{ alert: { id: string } }>('POST', '/api/alerts', {
      patientId: pid,
      severity: 'vigilance',
      message: 'Surveillance neurologique H4'
    });
    assert.equal(alertRes.status, 201);

    const trRes = await callJson<{ serviceId: string }>('POST', `/api/patients/${pid}/transfer`, {
      targetServiceId: 'etage1',
      targetRoom: 'Chambre 11'
    });
    assert.equal(trRes.status, 200);
    assert.equal(trRes.data.serviceId, 'etage1');

    const disRes = await callJson<{ serviceId: string }>('POST', `/api/patients/${pid}/discharge`, {
      reason: 'Retour à domicile',
      note: 'Sortie autorisée'
    });
    assert.equal(disRes.status, 200);

    // WhatsApp createNewMode allows changing sex 'F' -> 'H' and computes alert from edited values
    const valNewWa = await callJson<{ serviceId: string; patient: { sex: string; status: string; alert: string | null } }>(
      'POST',
      '/api/whatsapp/queue/wa-2/validate',
      {
        createNewMode: true,
        newSex: 'H',
        newLastName: 'TEST',
        newFirstName: 'Patient',
        values: [{ code: 'k', value: '6.4' }]
      }
    );
    assert.equal(valNewWa.status, 200);
    assert.equal(valNewWa.data.patient.sex, 'H');
    assert.equal(valNewWa.data.patient.status, 'critique');
    assert.equal(valNewWa.data.patient.alert?.includes('6,4'), true);

    const delMissingWa = await callJson('DELETE', '/api/whatsapp/queue/nonexistent');
    assert.equal(delMissingWa.status, 404);

    const simWa = await callJson<{ item: { id: string } }>('POST', '/api/whatsapp/simulate', {});
    assert.equal(simWa.status, 201);
    const valWa = await callJson<{ serviceId: string }>('POST', `/api/whatsapp/queue/${simWa.data.item.id}/validate`, {});
    assert.equal(valWa.status, 200);

    // Unknown patient in Staff AI returns 404 JSON; empty system prompt returns 400
    await callJson('PUT', '/api/staff/config', { provider: 'deepseek', model: 'deepseek-reasoner', apiKey: 'demo', anonymize: true });
    const badPrompt = await callJson('PUT', '/api/staff/config', { systemPrompt: '   ' });
    assert.equal(badPrompt.status, 400);
    const missingChat = await callJson('GET', '/api/staff/chat/unknown-patient');
    assert.equal(missingChat.status, 404);

    const chatRes = await callJson<{ messages: Array<{ id: string; role: string }> }>('POST', '/api/staff/chat/r1', {
      message: 'Quel est le point prioritaire ?'
    });
    assert.equal(chatRes.status, 200);
    const aiMsg = chatRes.data.messages.find((m) => m.role === 'ai')!;
    const copyRes = await callJson<{ patientId: string }>('POST', '/api/staff/chat/r1/copy-to-journal', {
      messageId: aiMsg.id
    });
    assert.equal(copyRes.status, 200);
    assert.equal(copyRes.data.patientId, 'r1');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('VENUS routers map staff chat errors/contracts (403/400/404/502) and keep GET read-only', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-routes-staff-'));
  const store = new VenusStore(tmpDir);
  const app = express();
  app.use(express.json());
  app.use('/api/auth', createAuthRouter(store));
  app.use('/api/staff', createStaffRouter(store));

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;
    const ql = await fetch(`${base}/api/auth/quick-login`, { method: 'POST', body: '{}', headers: { 'Content-Type': 'application/json' } });
    const cookie = (ql.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    const callJson = async <T>(method: string, route: string, payload?: unknown) => {
      const res = await fetch(`${base}${route}`, {
        method,
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: payload !== undefined ? JSON.stringify(payload) : undefined
      });
      return { status: res.status, data: (await res.json()) as T };
    };

    // Not configured -> GET/POST both blocked with 403 (no thread side effect)
    const getBeforeCfg = await callJson<{ error: string }>('GET', '/api/staff/chat/r1');
    assert.equal(getBeforeCfg.status, 403);
    const postBeforeCfg = await callJson<{ error: string }>('POST', '/api/staff/chat/r1', { message: 'test' });
    assert.equal(postBeforeCfg.status, 403);

    await callJson('PUT', '/api/staff/config', { provider: 'deepseek', model: 'deepseek-reasoner', apiKey: 'demo', anonymize: true });

    // Read-only GET returns empty thread for a valid patient; unknown patient is 404
    const empty = await callJson<{ messages: unknown[] }>('GET', '/api/staff/chat/r1');
    assert.equal(empty.status, 200);
    assert.deepEqual(empty.data.messages, []);
    const missing = await callJson<{ error: string }>('GET', '/api/staff/chat/nope');
    assert.equal(missing.status, 404);

    // Bad request shapes
    const missingMsg = await callJson<{ error: string }>('POST', '/api/staff/chat/r1', { message: '   ' });
    assert.equal(missingMsg.status, 400);
    const badAttachment = await callJson<{ error: string }>('POST', '/api/staff/chat/r1', {
      message: 'ok',
      attachments: [{ nope: true }]
    });
    assert.equal(badAttachment.status, 400);

    // Provider failure is mapped to 502 with a public error and preserved messages array
    await callJson('PUT', '/api/staff/config', {
      provider: 'custom',
      model: 'test-model',
      baseUrl: 'http://127.0.0.1:9/v1',
      apiKey: 'real-key',
      anonymize: true
    });
    const failed = await callJson<{ error: string; messages: unknown[] }>('POST', '/api/staff/chat/r1', { message: 'Question test' });
    assert.equal(failed.status, 502);
    assert.equal(typeof failed.data.error, 'string');
    assert.equal(failed.data.error.includes('ECONNREFUSED'), false);
    assert.equal(Array.isArray(failed.data.messages), true);

    // GET remains read-only after a failed POST (no ghost thread persisted)
    const stillEmpty = await callJson<{ messages: unknown[] }>('GET', '/api/staff/chat/r1');
    assert.equal(stillEmpty.status, 200);
    assert.deepEqual(stillEmpty.data.messages, []);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
