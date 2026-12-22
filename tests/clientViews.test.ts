import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialDatabase } from '../src/server/seed';
import { api } from '../src/client/api';
import {
  escapeHtml,
  flagBadgeHtml,
  formatStaffRichMessage,
  renderBackHomeButton,
  sanitizeRichHtml,
  statusDotHtml,
  statusLabel,
  statusPillClasses
} from '../src/client/dom';
import { clientState, getCurrentPatientContext, resetClientState } from '../src/client/state';
import { renderHomeView } from '../src/client/views/homeView';
import { renderLoginView } from '../src/client/views/loginView';
import { renderModalsView } from '../src/client/views/modalsView';
import { renderPatientView } from '../src/client/views/patientView';
import { renderArchivesView, renderSearchResultsView, renderServiceView } from '../src/client/views/serviceView';
import { renderSidebarView } from '../src/client/views/sidebarView';
import { renderStaffView } from '../src/client/views/staffView';
import { renderWhatsAppView } from '../src/client/views/whatsappView';

function seedClientStateFixture() {
  resetClientState();
  const db = createInitialDatabase('Prompt EBM');
  clientState.auth.authenticated = true;
  clientState.auth.currentUser = {
    id: db.users[0]!.id,
    name: db.users[0]!.name,
    shortGreeting: db.users[0]!.shortGreeting,
    role: db.users[0]!.role,
    username: db.users[0]!.username
  };
  clientState.auth.rememberedAccount = clientState.auth.currentUser;
  clientState.auth.doctors = [clientState.auth.currentUser];
  clientState.workspace.services = db.services;
  clientState.whatsapp.data = db.whatsapp;
}

test('client DOM helpers format badges, escape HTML, and sanitize fragments safely', () => {
  assert.equal(escapeHtml('<script>"ok"&'), '&lt;script&gt;&quot;ok&quot;&amp;');
  assert.equal(formatStaffRichMessage('**Urgent** <tag>'), '<strong class="font-bold">Urgent</strong> &lt;tag&gt;');
  assert.equal(statusLabel('critique'), 'Critique');
  assert.equal(statusDotHtml('stable').includes('bg-emerald-500'), true);
  assert.equal(statusPillClasses('vigilance').includes('amber'), true);
  assert.equal(flagBadgeHtml('critical_high').includes('CRITIQUE'), true);
  assert.equal(renderBackHomeButton().includes('Retour à l’accueil'), true);
  assert.equal(sanitizeRichHtml('<b onclick="x()">Texte</b><script>1</script>').includes('script'), false);
  assert.equal(typeof api.getAuthState, 'function');
});

test('client views render login, home, sidebar, service, patient, whatsapp, staff, and modals cleanly', () => {
  seedClientStateFixture();

  const loginHtml = renderLoginView();
  assert.equal(loginHtml.includes('Venus 0.0.1'), true);
  assert.equal(loginHtml.includes('Accès rapide'), true);

  clientState.auth.authMode = 'register';
  assert.equal(renderLoginView().includes('Créer un compte'), true);

  const sidebarExpanded = renderSidebarView();
  assert.equal(sidebarExpanded.includes('By Dr MOUDENE Anas'), true);
  clientState.nav.sidebarCollapsed = true;
  assert.equal(renderSidebarView().includes('Déplier la barre latérale'), true);

  const homeHtml = renderHomeView();
  assert.equal(homeHtml.includes('Bonjour Dr ANAS'), true);
  assert.equal(homeHtml.includes('Nouveau malade'), true);
  assert.equal(homeHtml.includes('Synchro WhatsApp'), true);
  assert.equal(homeHtml.includes('Staff Médical'), true);

  const ctx = getCurrentPatientContext()!;
  assert.equal(renderServiceView(ctx.service).includes(ctx.patient.name), true);
  clientState.nav.searchQuery = 'benali';
  assert.equal(renderSearchResultsView().includes('BENALI Karim'), true);
  assert.equal(renderArchivesView().includes('Archives'), true);

  for (const tab of ['updates', 'labs', 'imaging'] as const) {
    clientState.nav.activeTab = tab;
    const pHtml = renderPatientView(ctx.service, ctx.patient);
    assert.equal(pHtml.includes('Journal clinique'), true);
    assert.equal(pHtml.includes('Journal biologique'), true);
    assert.equal(pHtml.includes('Imagerie'), true);
  }

  assert.equal(renderWhatsAppView().includes('QR'), true);
  clientState.whatsapp.data.waStep = 'select_chats';
  assert.equal(renderWhatsAppView().includes('VENUS — Discussion dédiée'), true);
  clientState.whatsapp.data.waStep = 'ready';
  assert.equal(renderWhatsAppView().includes('Valider et ajouter au dossier'), true);

  assert.equal(renderStaffView().includes('staff-setup-form'), true);
  assert.equal(renderStaffView().includes('Clé API'), true);
  clientState.staff.config.configured = true;
  clientState.staff.config.hasApiKey = true;
  assert.equal(renderStaffView().includes('Modifier l’agent'), true);

  for (const modal of ['new_patient', 'new_alert', 'staff_prompt', 'new_lab', 'transfer', 'discharge', 'new_imaging'] as const) {
    clientState.ui.modal = modal;
    assert.equal(renderModalsView().length > 0, true);
  }
});
