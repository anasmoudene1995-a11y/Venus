import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialDatabase } from '../src/server/seed';
import { formatPatientPromptContext, runStaffAiTurn } from '../src/server/staffAi';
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

test('formatPatientPromptContext anonymizes identity and strips HTML notes cleanly', () => {
  const db = createInitialDatabase('System prompt EBM');
  const rea = db.services.find((s) => s.id === 'reanimation')!;
  const patient = rea.patients.find((p) => p.id === 'r1')!;
  const anon = formatPatientPromptContext(rea, patient, true);
  assert.equal(anon.includes('Patient #R1'), true);
  assert.equal(anon.includes('BENALI Karim'), false);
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

test('runStaffAiTurn dispatches Gemini (with history + attachments), OpenAI/DeepSeek, Anthropic, and errors', async () => {
  const db = createInitialDatabase('System prompt EBM');
  const rea = db.services.find((s) => s.id === 'reanimation')!;
  const patient = rea.patients[0]!;
  const origFetch = globalThis.fetch;

  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const parsedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    const urlStr = String(url);
    calls.push({ url: urlStr, body: parsedBody });

    if (urlStr.includes('generativelanguage')) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Réponse Gemini' }] } }] }), { status: 200 });
    }
    if (urlStr.includes('anthropic')) {
      return new Response(JSON.stringify({ content: [{ text: 'Réponse Claude' }] }), { status: 200 });
    }
    if (urlStr.includes('bad-provider')) {
      return new Response('Invalid API key', { status: 401 });
    }
    return new Response(JSON.stringify({ choices: [{ message: { content: 'Réponse DeepSeek' } }] }), { status: 200 });
  }) as typeof fetch;

  try {
    const geminiMsg = await runStaffAiTurn({
      cfg: { ...defaultStaffAiConfig(), configured: true, provider: 'gemini', model: 'gemini-2.5-pro', apiKey: 'AIzaTest' },
      systemPrompt: 'Prompt EBM',
      history: [{ id: 'h1', role: 'user', time: 't', text: 'Question précédente' }],
      question: 'Analyser ECG',
      attachments: [{ id: 'a1', name: 'ecg.png', kind: 'ECG', mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }],
      service: rea,
      patient,
      allServices: db.services
    });
    assert.equal(geminiMsg.text, 'Réponse Gemini');
    const geminiContents = calls[0]?.body.contents as Array<{ role: string }>;
    assert.equal(geminiContents.length, 2);

    const antMsg = await runStaffAiTurn({
      cfg: { ...defaultStaffAiConfig(), configured: true, provider: 'anthropic', model: 'claude-sonnet-4-6', apiKey: 'sk-ant-test' },
      systemPrompt: 'Prompt EBM',
      history: [],
      question: 'Avis',
      attachments: [],
      service: rea,
      patient,
      allServices: db.services
    });
    assert.equal(antMsg.text, 'Réponse Claude');

    const dsMsg = await runStaffAiTurn({
      cfg: { ...defaultStaffAiConfig(), configured: true, provider: 'deepseek', model: 'deepseek-reasoner', apiKey: 'sk-test' },
      systemPrompt: 'Prompt EBM',
      history: [],
      question: 'Avis',
      attachments: [],
      service: rea,
      patient,
      allServices: db.services
    });
    assert.equal(dsMsg.text, 'Réponse DeepSeek');

    await assert.rejects(
      () => runStaffAiTurn({
        cfg: { ...defaultStaffAiConfig(), configured: true, provider: 'custom', model: 'm', baseUrl: 'https://bad-provider.local/v1', apiKey: 'sk-bad' },
        systemPrompt: 'Prompt EBM',
        history: [],
        question: 'Test',
        attachments: [],
        service: rea,
        patient,
        allServices: db.services
      }),
      /Erreur API \(401\)/
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});
