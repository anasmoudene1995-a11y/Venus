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
import { clearToastTimer, renderModalRoot } from '../src/client/controllers/renderController';
import { sendStaffMessage, staffActions } from '../src/client/controllers/staffController';
import { whatsappActions } from '../src/client/controllers/whatsappController';
import { mountHtml, sanitizeRichHtml } from '../src/client/dom';
import { ACTION_HANDLERS } from '../src/client/main';
import { saveEditorSelection } from '../src/client/richEditor';
import { clientState, getDisplayQueueItem, parseModalKind, resetClientState } from '../src/client/state';
import { createInitialDatabase } from '../src/server/seed';
import type { WhatsAppQueueItem } from '../src/shared/types';

type FakeElement = {
  id: string;
  value: string;
  innerHTML: string;
  innerText: string;
  textContent: string;
  dataset: Record<string, string>;
  style: Record<string, string>;
  classList: { toggle: () => void };
  checked?: boolean;
  files?: unknown[];
  selectionStart?: number;
  selectionEnd?: number;
  focus: () => void;
  setSelectionRange: (start: number, end: number) => void;
  getAttribute: (name: string) => string | null;
  setAttribute: (name: string, value: string) => void;
  querySelectorAll: () => [];
  closest: () => null;
  replaceChildren: (...nodes: unknown[]) => void;
  ownerDocument?: unknown;
};

function createFakeElement(id = ''): FakeElement {
  const attrs = new Map<string, string>();
  const el: FakeElement = {
    id,
    value: '',
    innerHTML: '',
    innerText: '',
    textContent: '',
    dataset: {},
    style: {},
    classList: { toggle: () => {} },
    focus: () => {},
    setSelectionRange(start: number, end: number) {
      this.selectionStart = start;
      this.selectionEnd = end;
    },
    getAttribute: (name: string) => attrs.get(name) ?? null,
    setAttribute: (name: string, value: string) => { attrs.set(name, value); },
    querySelectorAll: () => [],
    closest: () => null,
    replaceChildren: (..._nodes: unknown[]) => {}
  };
  const proto = (globalThis as { HTMLInputElement?: { prototype: object } }).HTMLInputElement?.prototype;
  if (proto) Object.setPrototypeOf(el, proto);
  return el;
}

function installClientHarness() {
  const origFetch = globalThis.fetch;
  const origWindow = (globalThis as { window?: unknown }).window;
  const origDocument = (globalThis as { document?: unknown }).document;
  const origLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const origFormData = (globalThis as { FormData?: unknown }).FormData;
  const origDomParser = (globalThis as { DOMParser?: unknown }).DOMParser;
  const g = globalThis as Record<string, unknown>;
  const origHTMLElement = g.HTMLElement;
  const origHTMLInputElement = g.HTMLInputElement;
  const origHTMLTextAreaElement = g.HTMLTextAreaElement;
  const origHTMLSelectElement = g.HTMLSelectElement;
  class FakeHTMLElement { }
  class FakeHTMLInputElement extends FakeHTMLElement { type = 'text'; }
  class FakeHTMLTextAreaElement extends FakeHTMLElement { }
  class FakeHTMLSelectElement extends FakeHTMLElement { }
  g.HTMLElement = FakeHTMLElement;
  g.HTMLInputElement = FakeHTMLInputElement;
  g.HTMLTextAreaElement = FakeHTMLTextAreaElement;
  g.HTMLSelectElement = FakeHTMLSelectElement;

  const storage = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); }
  };
  (globalThis as { FormData?: unknown }).FormData = class {};

  const elements = new Map<string, FakeElement>([
    ['app', createFakeElement('app')],
    ['modal-root', createFakeElement('modal-root')],
    ['journal-editor', createFakeElement('journal-editor')],
    ['note-author-select', createFakeElement('note-author-select')],
    ['new-lab-day', createFakeElement('new-lab-day')],
    ['new-lab-month', createFakeElement('new-lab-month')],
    ['new-lab-hour', createFakeElement('new-lab-hour')],
    ['staff-chat-input', createFakeElement('staff-chat-input')]
  ]);
  const removedAttrs: string[] = [];
  const documentMock = {
    getElementById(id: string) {
      if (!elements.has(id)) elements.set(id, createFakeElement(id));
      const el = elements.get(id)!;
      (el as FakeElement & { ownerDocument?: unknown }).ownerDocument = documentMock;
      return el;
    },
    querySelector(selector: string) {
      const m = selector.match(/^#(.+)$/);
      return m?.[1] ? this.getElementById(m[1]) : null;
    },
    querySelectorAll() { return []; },
    createElement() {
      return {
        innerHTML: '',
        content: { childNodes: [] },
        querySelectorAll: (sel: string) => {
          if (sel === 'script,style,iframe,object,embed,link,meta') return [{ remove() {} }];
          return [{ getAttributeNames: () => ['onclick', 'href', 'class'], removeAttribute: (n: string) => removedAttrs.push(n) }];
        }
      };
    },
    createTreeWalker() {
      return {
        currentNode: { nodeType: 3, textContent: 'ok' },
        nextNode() { return null; }
      };
    },
    importNode: (n: unknown) => n,
    execCommand: () => true,
    addEventListener: () => {},
    body: { appendChild: () => {}, removeChild: () => {} }
  };
  (globalThis as { document?: unknown }).document = documentMock;
  (globalThis as { window?: unknown }).window = {
    confirm: () => true,
    prompt: () => 'nouveau-mdp',
    location: { href: '', origin: 'http://localhost' },
    setTimeout: () => 1,
    clearTimeout: () => {},
    getSelection: () => ({ rangeCount: 0, removeAllRanges: () => {}, addRange: () => {} })
  };
  (globalThis as { DOMParser?: unknown }).DOMParser = class {
    parseFromString(html: string) {
      return {
        body: {
          innerHTML: html,
          childNodes: [{ nodeType: 1, __html: html }],
          querySelectorAll: (sel: string) => {
            if (sel === 'script, style, iframe, object, embed') return [];
            return [];
          }
        }
      };
    }
  } as unknown as typeof DOMParser;

  const fetchedUrls: string[] = [];
  return {
    elements,
    removedAttrs,
    fetchedUrls,
    setFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        fetchedUrls.push(url);
        return handler(url, init);
      }) as typeof fetch;
    },
    json(url: string, init: RequestInit | undefined, db: ReturnType<typeof createInitialDatabase>) {
      const method = (init?.method ?? 'GET').toUpperCase();
      const ok = (data: unknown, status = 200) =>
        new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
      if (url.endsWith('/api/auth/state')) return ok({ authenticated: true, user: db.users[0], users: db.users, rememberedAccount: null });
      if (url.endsWith('/api/workspace')) return ok({
        currentUser: db.users[0],
        doctors: db.users,
        services: db.services,
        archivedPatients: [],
        alerts: [],
        dismissedCount: 0,
        whatsapp: db.whatsapp,
        staffConfig: {
          configured: false,
          provider: 'deepseek',
          model: 'deepseek-reasoner',
          customModel: '',
          hasApiKey: false,
          apiKeyMasked: '',
          baseUrl: 'https://api.deepseek.com',
          anonymize: true,
          systemPrompt: ''
        }
      });
      if (url.includes('/api/patients') && method === 'POST' && url.endsWith('/updates')) return ok({ serviceId: 'reanimation', patient: db.services[0]!.patients[0] });
      if (url.includes('/api/patients') && method === 'POST' && url.endsWith('/labs')) return ok({ serviceId: 'reanimation', patient: db.services[0]!.patients[0] });
      if (url.includes('/api/staff/chat/') && method === 'POST') {
        return ok({ messages: [{ id: '1', role: 'user', time: 't', text: 'q' }, { id: '2', role: 'ai', time: 't', text: 'réponse' }] });
      }
      if (url.includes('/api/whatsapp/queue/')) return ok({ whatsapp: db.whatsapp });
      if (url.includes('/api/alerts/sync-critical-labs')) return ok({ whatsapp: db.whatsapp });
      return ok({});
    },
    restore() {
      clearToastTimer();
      globalThis.fetch = origFetch;
      (globalThis as { window?: unknown }).window = origWindow;
      (globalThis as { document?: unknown }).document = origDocument;
      (globalThis as { localStorage?: unknown }).localStorage = origLocalStorage;
      (globalThis as { FormData?: unknown }).FormData = origFormData;
      (globalThis as { DOMParser?: unknown }).DOMParser = origDomParser;
      const gg = globalThis as Record<string, unknown>;
      if (origHTMLElement === undefined) delete gg.HTMLElement; else gg.HTMLElement = origHTMLElement;
      if (origHTMLInputElement === undefined) delete gg.HTMLInputElement; else gg.HTMLInputElement = origHTMLInputElement;
      if (origHTMLTextAreaElement === undefined) delete gg.HTMLTextAreaElement; else gg.HTMLTextAreaElement = origHTMLTextAreaElement;
      if (origHTMLSelectElement === undefined) delete gg.HTMLSelectElement; else gg.HTMLSelectElement = origHTMLSelectElement;
    }
  };
}

test('client controllers wire action handlers and preserve navigation/search state', async () => {
  resetClientState();
  const db = createInitialDatabase('Prompt EBM');
  clientState.workspace.services = db.services;
  clientState.whatsapp.data = db.whatsapp;
  clientState.auth.currentUser = db.users[0]!;

  const h = installClientHarness();
  try {
    h.setFetch(async (url, init) => h.json(url, init, db));

    await ACTION_HANDLERS['open-service']!({ dataset: { serviceId: 'reanimation' } } as unknown as HTMLElement);
    assert.equal(clientState.nav.view, 'service');
    assert.equal(clientState.nav.selectedServiceId, 'reanimation');

    await ACTION_HANDLERS['go-home']!({} as HTMLElement);
    assert.equal(clientState.nav.view, 'home');

    handleSearchInput({ value: 'Mme  Bou' } as unknown as HTMLInputElement);
    assert.equal(clientState.nav.view, 'search');
    assert.equal(clientState.nav.searchQuery, 'Mme  Bou');

    assert.equal(typeof authActions['quick-login'], 'function');
    assert.equal(typeof patientActions['open-service'], 'function');
    assert.equal(typeof staffActions['open-staff'], 'function');
    assert.equal(typeof whatsappActions['wa-simulate'], 'function');
    assert.equal(parseModalKind('new_patient'), 'new_patient');
    assert.equal(parseModalKind('invalid_modal'), null);
  } finally {
    h.restore();
  }
});

test('patient controller submits journal and labs through focused DOM fields', async () => {
  resetClientState();
  const db = createInitialDatabase('Prompt EBM');
  const patient = db.services[0]!.patients[0]!;
  clientState.workspace.services = db.services;
  clientState.whatsapp.data = db.whatsapp;
  clientState.auth.currentUser = db.users[0]!;
  clientState.nav.view = 'patient';
  clientState.nav.selectedServiceId = 'reanimation';
  clientState.nav.selectedPatientId = patient.id;
  clientState.clinical.noteAuthorError = 'err';

  const h = installClientHarness();
  try {
    h.setFetch(async (url, init) => h.json(url, init, db));
    const editor = h.elements.get('journal-editor') as FakeElement;
    editor.innerText = 'Note clinique';
    editor.innerHTML = '<p>Note clinique</p>';
    editor.ownerDocument = (globalThis as { document?: unknown }).document;
    saveEditorSelection();
    (h.elements.get('note-author-select') as FakeElement).value = 'Dr TEST';

    await handleJournalComposerSubmit();
    assert.equal(clientState.clinical.noteAuthorError, '');
    assert.equal(h.fetchedUrls.some((u) => u.includes('/updates')), true);

    (h.elements.get('new-lab-day') as FakeElement).value = '18';
    (h.elements.get('new-lab-month') as FakeElement).value = '12';
    (h.elements.get('new-lab-hour') as FakeElement).value = '08';
    await handleNewLabSubmit();
    assert.equal(h.fetchedUrls.some((u) => u.includes('/labs')), true);
  } finally {
    h.restore();
  }
});

test('staff and whatsapp controllers use focused inputs and refresh workspace', async () => {
  resetClientState();
  const db = createInitialDatabase('Prompt EBM');
  clientState.workspace.services = db.services;
  clientState.whatsapp.data = db.whatsapp;
  clientState.auth.currentUser = db.users[0]!;
  clientState.staff.patientId = 'r1';

  const h = installClientHarness();
  try {
    h.setFetch(async (url, init) => h.json(url, init, db));
    (h.elements.get('staff-chat-input') as FakeElement).value = 'Analyser iono';

    await sendStaffMessage();
    assert.equal((h.elements.get('staff-chat-input') as FakeElement).value, '');
    assert.equal(h.fetchedUrls.some((u) => u.includes('/api/staff/chat/')), true);

    clientState.whatsapp.data = db.whatsapp;
    await whatsappActions['wa-reject']!({ dataset: { queueId: 'wa-1' } } as unknown as HTMLElement);
    assert.equal(h.fetchedUrls.some((u) => u.includes('/api/whatsapp/queue/wa-1')), true);
    assert.equal(h.fetchedUrls.filter((u) => u.includes('/api/workspace')).length >= 1, true);
  } finally {
    h.restore();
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
  resetClientState();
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

test('client DOM helpers sanitize rich HTML and mount imported nodes', () => {
  const h = installClientHarness();
  const origDomParser = (globalThis as { DOMParser?: unknown }).DOMParser;
  (globalThis as { DOMParser?: unknown }).DOMParser = class {
    parseFromString() {
      return {
        body: {
          innerHTML: '<b>OK</b>',
          childNodes: [{ nodeType: 1 }],
          querySelectorAll: (sel: string) => {
            if (sel === 'script, style, iframe, object, embed') return [{ remove() {} }];
            return [{
              attributes: [{ name: 'onclick', value: 'x' }, { name: 'href', value: 'javascript:alert(1)' }, { name: 'class', value: 'ok' }],
              removeAttribute: (name: string) => { h.removedAttrs.push(name); }
            }];
          }
        }
      };
    }
  } as unknown as typeof DOMParser;
  try {
    const sanitized = sanitizeRichHtml('<b>OK</b><script>bad()</script>');
    assert.equal(sanitized.includes('<script'), false);
    assert.deepEqual(h.removedAttrs, ['onclick', 'href']);

    let mountedCount = 0;
    mountHtml({
      ownerDocument: { importNode: (n: unknown) => n },
      replaceChildren: (...nodes: unknown[]) => { mountedCount = nodes.length; }
    } as unknown as Element, '<p>OK</p>');
    assert.equal(mountedCount, 1);
  } finally {
    (globalThis as { DOMParser?: unknown }).DOMParser = origDomParser;
    h.restore();
  }
});
