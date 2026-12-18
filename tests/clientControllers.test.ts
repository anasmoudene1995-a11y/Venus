import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, api, setUnauthorizedHandler } from '../src/client/api';
import { authActions } from '../src/client/controllers/authController';
import {
  handleJournalComposerSubmit,
  handleNewLabSubmit,
  handleSearchInput,
  patientActions
} from '../src/client/controllers/patientController';
import { clearToastTimer, renderApp, renderModalRoot } from '../src/client/controllers/renderController';
import { sendStaffMessage, staffActions } from '../src/client/controllers/staffController';
import { whatsappActions } from '../src/client/controllers/whatsappController';
import { mountHtml, sanitizeRichHtml } from '../src/client/dom';
import { ACTION_HANDLERS } from '../src/client/main';
import { saveEditorSelection } from '../src/client/richEditor';
import { clientState, getDisplayQueueItem, parseModalKind, resetClientState } from '../src/client/state';
import type { WhatsAppQueueItem } from '../src/shared/types';
import { createInitialDatabase } from '../src/server/seed';

test('client controllers wire all action handlers cleanly and update state on navigation events', async () => {
  resetClientState();
  assert.equal(typeof renderApp, 'function');
  assert.equal(typeof renderModalRoot, 'function');
  assert.equal(typeof saveEditorSelection, 'function');
  assert.equal(typeof ACTION_HANDLERS['quick-login'], 'function');
  assert.equal(typeof ACTION_HANDLERS['wa-validate'], 'function');
  assert.equal(typeof ACTION_HANDLERS['open-staff'], 'function');
  assert.equal(parseModalKind('new_patient'), 'new_patient');
  assert.equal(parseModalKind('invalid_modal'), null);

  const fakeEl = { dataset: {} } as unknown as HTMLElement;
  const origDoc = (globalThis as { document?: unknown }).document;
  (globalThis as { document?: unknown }).document = { getElementById: () => null };

  try {
    await authActions['forgot-pwd']!(fakeEl);
    assert.equal(clientState.auth.loginNotice.includes('venus2026'), true);

    await patientActions['toggle-sidebar']!(fakeEl);
    assert.equal(clientState.nav.sidebarCollapsed, true);

    await patientActions['open-service']!({ dataset: { serviceId: 'urgences' } } as unknown as HTMLElement);
    assert.equal(clientState.nav.view, 'service');
    assert.equal(clientState.nav.selectedServiceId, 'urgences');

    await whatsappActions['open-whatsapp']!(fakeEl);
    assert.equal(clientState.nav.view, 'whatsapp');

    await staffActions['setup-provider']!({ dataset: { provider: 'gemini' } } as unknown as HTMLElement);
    assert.equal(clientState.staff.setupProvider, 'gemini');
  } finally {
    (globalThis as { document?: unknown }).document = origDoc;
  }
});

test('WhatsApp draft overlay keeps canonical queue data immutable', () => {
  resetClientState();
  const item: WhatsAppQueueItem = {
    id: 'wa-test',
    fileType: 'PDF',
    filename: 'bilan.pdf',
    sender: 'test',
    caption: '',
    receivedAt: 'À l’instant',
    sampledLabel: 'test',
    detectedName: 'TEST',
    matchedServiceId: null,
    matchedPatientId: '',
    createNewMode: false,
    newLastName: 'CANON',
    newFirstName: 'Patient',
    newSex: 'H',
    newAge: '40',
    newServiceId: 'reanimation',
    newBed: 'Box 1',
    newDx: '',
    rawExcerpt: '',
    values: []
  };
  clientState.whatsapp.data.queue.push(item);
  clientState.whatsapp.selectedQueueId = item.id;
  clientState.whatsapp.drafts[item.id] = { createNewMode: true, newLastName: 'DRAFT' };

  const display = getDisplayQueueItem();
  assert.equal(display?.createNewMode, true);
  assert.equal(display?.newLastName, 'DRAFT');
  assert.equal(item.createNewMode, false);
  assert.equal(item.newLastName, 'CANON');
});

test('client api enforces JSON parsing on 200 OK, triggers 401 unauthorized handler, and preserves 502 messages', async () => {
  const origFetch = globalThis.fetch;
  let unauthorizedCalled = false;
  setUnauthorizedHandler(() => {
    unauthorizedCalled = true;
  });

  try {
    globalThis.fetch = (async () => new Response('not-json', { status: 200 })) as typeof fetch;
    await assert.rejects(() => api.getAuthState(), (err) => err instanceof ApiError && err.status === 200);

    globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'Authentification requise.' }), { status: 401 })) as typeof fetch;
    await assert.rejects(() => api.getWorkspace(), (err) => err instanceof ApiError && err.status === 401);
    assert.equal(unauthorizedCalled, true);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: 'Echec IA', messages: [{ id: '1', role: 'user', time: 't', text: 'q' }] }), { status: 502 })) as typeof fetch;
    await assert.rejects(
      () => api.sendStaffChat('r1', 'q', []),
      (err) => err instanceof ApiError && err.status === 502 && err.messages?.length === 1
    );
  } finally {
    setUnauthorizedHandler(null);
    globalThis.fetch = origFetch;
  }
});

test('client controllers preserve multi-word search, submit journal/labs, sync WhatsApp alerts, and sanitize DOM fragments', async () => {
  resetClientState();
  const db = createInitialDatabase('Prompt EBM');
  clientState.workspace.services = db.services;
  clientState.nav.selectedServiceId = 'reanimation';
  clientState.nav.selectedPatientId = 'r1';

  const origDoc = (globalThis as { document?: unknown }).document;
  const origHtmlInp = (globalThis as { HTMLInputElement?: unknown }).HTMLInputElement;
  const origFetch = globalThis.fetch;
  const origDomParser = (globalThis as { DOMParser?: unknown }).DOMParser;

  class MockInput {
    value: string;
    constructor(v: string) { this.value = v; }
    focus() {}
    setSelectionRange() {}
  }

  const elements: Record<string, unknown> = {
    'new-update-editor': { innerText: 'Constantes stables', innerHTML: '<b>Constantes stables</b>', focus() {} },
    'note-author-select': { value: 'Dr MOUDENE Anas', focus() {} },
    'mlab-label': { value: 'Bilan soir' },
    'mlab-hb': { value: '11,4' },
    'mlab-k': { value: '4,1' },
    'staff-chat-input': { value: 'Analyser iono' }
  };

  const removedAttrs: string[] = [];
  let mountedCount = 0;
  (globalThis as { HTMLInputElement?: unknown }).HTMLInputElement = MockInput;
  (globalThis as { DOMParser?: unknown }).DOMParser = class {
    parseFromString(html: string) {
      return {
        body: {
          innerHTML: html.replace(/<script[\s\S]*?<\/script>/gi, ''),
          childNodes: [{ id: 'n1' }],
          querySelectorAll: (sel: string) => {
            if (sel.includes('script')) return [{ remove() {} }];
            return [{
              attributes: [{ name: 'onclick', value: 'x()' }, { name: 'href', value: 'javascript:alert(1)' }],
              removeAttribute(name: string) { removedAttrs.push(name); }
            }];
          }
        }
      };
    }
  };
  (globalThis as { document?: unknown }).document = {
    getElementById: (id: string) => elements[id] ?? null
  };

  let fetchedUrls: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    fetchedUrls.push(u);
    if (u.includes('/api/staff/chat/')) {
      return new Response(JSON.stringify({ error: 'IA indisponible', messages: [{ id: 'm1', role: 'user', time: 't', text: 'q' }] }), { status: 502 });
    }
    if (u.includes('/api/workspace')) {
      return new Response(JSON.stringify({
        currentUser: db.users[0],
        doctors: db.users,
        services: db.services,
        archivedPatients: [],
        alerts: [],
        dismissedCount: 0,
        whatsapp: { ...db.whatsapp, queue: [] },
        staffConfig: { configured: true, provider: 'deepseek', model: 'deepseek-reasoner', customModel: '', hasApiKey: true, apiKeyMasked: 'de••mo', baseUrl: '', anonymize: true, systemPrompt: 'EBM' }
      }), { status: 200 });
    }
    if (u.includes('/api/whatsapp/queue/')) {
      return new Response(JSON.stringify({ whatsapp: { ...db.whatsapp, queue: [] } }), { status: 200 });
    }
    if (u.endsWith('/labs')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as { values: Record<string, number> };
      assert.equal(body.values.hb, 11.4);
      return new Response(JSON.stringify({ lab: { id: 'l1', label: 'Bilan soir', source: 'Manuel', values: body.values } }), { status: 201 });
    }
    return new Response(JSON.stringify({ entry: { id: 'cu1', time: 'now', author: 'Dr MOUDENE Anas', note: 'Constantes stables', attachments: [] } }), { status: 201 });
  }) as typeof fetch;

  try {
    handleSearchInput(new MockInput('choc septique ') as unknown as HTMLInputElement);
    assert.equal(clientState.nav.searchQuery, 'choc septique ');
    assert.equal(clientState.nav.view, 'search');

    await handleJournalComposerSubmit();
    assert.equal(fetchedUrls.some((u) => u.includes('/updates')), true);

    await handleNewLabSubmit();
    assert.equal(fetchedUrls.some((u) => u.includes('/labs')), true);

    clientState.staff.patientId = 'r1';
    await sendStaffMessage();
    assert.equal((elements['staff-chat-input'] as { value: string }).value, 'Analyser iono');

    clientState.whatsapp.data = db.whatsapp;
    await whatsappActions['wa-reject']!({ dataset: { queueId: 'wa-1' } } as unknown as HTMLElement);
    assert.equal(fetchedUrls.filter((u) => u.includes('/api/workspace')).length >= 3, true);

    removedAttrs.length = 0;
    const sanitized = sanitizeRichHtml('<b>OK</b><script>bad()</script>');
    assert.equal(sanitized.includes('<script'), false);
    assert.deepEqual(removedAttrs, ['onclick', 'href']);

    mountHtml({
      ownerDocument: { importNode: (n: unknown) => n },
      replaceChildren: (...nodes: unknown[]) => { mountedCount = nodes.length; }
    } as unknown as Element, '<p>OK</p>');
    assert.equal(mountedCount, 1);
  } finally {
    clearToastTimer();
    globalThis.fetch = origFetch;
    (globalThis as { DOMParser?: unknown }).DOMParser = origDomParser;
    (globalThis as { HTMLInputElement?: unknown }).HTMLInputElement = origHtmlInp;
    (globalThis as { document?: unknown }).document = origDoc;
  }
});
