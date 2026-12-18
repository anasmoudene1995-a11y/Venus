import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, api, setUnauthorizedHandler } from '../src/client/api';
import { authActions } from '../src/client/controllers/authController';
import { patientActions } from '../src/client/controllers/patientController';
import { renderApp, renderModalRoot } from '../src/client/controllers/renderController';
import { staffActions } from '../src/client/controllers/staffController';
import { whatsappActions } from '../src/client/controllers/whatsappController';
import { ACTION_HANDLERS } from '../src/client/main';
import { saveEditorSelection } from '../src/client/richEditor';
import { clientState, parseModalKind, resetClientState } from '../src/client/state';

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
