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

test('VENUS routers handle patient admission, labs, imaging, transfer, discharge, alerts, WhatsApp, and Staff AI', async () => {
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

    const created = await callJson<{ serviceId: string; patient: { id: string; name: string } }>('POST', '/api/patients', {
      lastName: 'ZIANI',
      firstName: 'Yassine',
      sex: 'H',
      age: 44,
      status: 'vigilance',
      serviceId: 'urgences',
      bed: 'Salle 1',
      dx: 'Trauma crânien léger'
    });
    assert.equal(created.status, 201);
    const pid = created.data.patient.id;

    const labRes = await callJson<{ lab: { id: string } }>('POST', `/api/patients/${pid}/labs`, {
      label: '17/12 18h00',
      values: { hb: 13.1, k: 4.2 }
    });
    assert.equal(labRes.status, 201);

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

    const simWa = await callJson<{ item: { id: string } }>('POST', '/api/whatsapp/simulate', {});
    assert.equal(simWa.status, 201);
    const valWa = await callJson<{ serviceId: string }>('POST', `/api/whatsapp/queue/${simWa.data.item.id}/validate`, {});
    assert.equal(valWa.status, 200);

    await callJson('PUT', '/api/staff/config', { provider: 'deepseek', model: 'deepseek-reasoner', apiKey: 'demo', anonymize: true });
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
