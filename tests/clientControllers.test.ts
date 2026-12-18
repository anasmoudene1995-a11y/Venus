import assert from 'node:assert/strict';
import test from 'node:test';
import { authActions } from '../src/client/controllers/authController';
import { patientActions } from '../src/client/controllers/patientController';
import { renderApp, renderModalRoot } from '../src/client/controllers/renderController';
import { saveEditorSelection } from '../src/client/controllers/richEditor';
import { staffActions } from '../src/client/controllers/staffController';
import { whatsappActions } from '../src/client/controllers/whatsappController';
import { ACTION_HANDLERS } from '../src/client/main';
import { clientState, resetClientState } from '../src/client/state';

test('client controllers wire all action handlers cleanly and update state on navigation events', async () => {
  resetClientState();
  assert.equal(typeof renderApp, 'function');
  assert.equal(typeof renderModalRoot, 'function');
  assert.equal(typeof saveEditorSelection, 'function');
  assert.equal(typeof ACTION_HANDLERS['quick-login'], 'function');
  assert.equal(typeof ACTION_HANDLERS['wa-validate'], 'function');
  assert.equal(typeof ACTION_HANDLERS['open-staff'], 'function');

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
