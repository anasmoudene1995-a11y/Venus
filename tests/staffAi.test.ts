import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialDatabase } from '../src/server/seed';
import { runStaffAiTurn } from '../src/server/staffAi';
import { AI_PROVIDER_LIST, AI_PROVIDERS, defaultStaffAiConfig, getActiveModelLabel } from '../src/shared/providers';
import { SERVICE_TEMPLATES } from '../src/shared/services';

test('shared providers and service templates expose expected defaults and French hospital layout', () => {
  assert.equal(SERVICE_TEMPLATES.length, 6);
  assert.deepEqual(
    SERVICE_TEMPLATES.map((s) => s.id),
    ['urgences', 'reanimation', 'etage1', 'etage2', 'usi', 'maternite']
  );
  assert.equal(AI_PROVIDER_LIST.length, 5);
  assert.equal(AI_PROVIDERS.deepseek.baseUrl.startsWith('https://'), true);
  const cfg = defaultStaffAiConfig();
  assert.equal(getActiveModelLabel(cfg), 'DeepSeek · deepseek-reasoner');
});

test('runStaffAiTurn generates structured EBM responses in demo mode for patient and global views', async () => {
  const db = createInitialDatabase('System prompt EBM');
  const rea = db.services.find((s) => s.id === 'reanimation')!;
  const patient = rea.patients.find((p) => p.id === 'r1')!;
  const cfg = { ...defaultStaffAiConfig(), configured: true, apiKey: 'demo' };

  const r1Reply = await runStaffAiTurn({
    cfg,
    systemPrompt: 'EBM',
    history: [],
    question: 'Conduite à tenir hyperkaliémie',
    attachments: [{ id: 'a1', name: 'ecg.png', kind: 'ECG', mime: 'image/png', dataUrl: '' }],
    service: rea,
    patient,
    allServices: db.services
  });
  assert.equal(r1Reply.role, 'ai');
  assert.equal(r1Reply.text.includes('Hyperkaliémie menaçante'), true);
  assert.equal(r1Reply.text.includes('ecg.png'), true);

  const releveReply = await runStaffAiTurn({
    cfg,
    systemPrompt: 'EBM',
    history: [],
    question: 'Préparer la relève',
    attachments: [],
    service: rea,
    patient,
    allServices: db.services
  });
  assert.equal(releveReply.text.includes('Synthèse de relève'), true);

  const globalReply = await runStaffAiTurn({
    cfg,
    systemPrompt: 'EBM',
    history: [],
    question: 'Tour de garde',
    attachments: [],
    service: null,
    patient: null,
    allServices: db.services
  });
  assert.equal(globalReply.text.includes('Tour de garde global'), true);
});
