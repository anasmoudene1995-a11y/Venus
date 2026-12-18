import { api } from '../api.js';
import { escapeHtml, mountHtml } from '../dom.js';
import { clientState, getCurrentPatientContext, resetClientState } from '../state.js';
import { renderHomeView } from '../views/homeView.js';
import { renderLoginScreen } from '../views/loginView.js';
import { renderModals } from '../views/modalsView.js';
import { renderPatientView } from '../views/patientView.js';
import { renderArchivesView, renderSearchResultsView, renderServiceView } from '../views/serviceView.js';
import { renderSidebar } from '../views/sidebarView.js';
import { renderStaffMedicalView } from '../views/staffView.js';
import { renderWhatsAppView } from '../views/whatsappView.js';

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function renderModalRoot(): void {
  if (typeof document === 'undefined') return;
  const root = document.getElementById('modal-root');
  if (!root) return;
  mountHtml(root, renderModals());
}

function renderMainContent(): string {
  const { ui, nav, workspace } = clientState;
  const toastHtml = ui.toastMessage
    ? `<div class="rounded-xl border px-4 py-2.5 text-xs font-semibold bg-emerald-600/12 border-emerald-600/30 text-emerald-900 flex flex-wrap items-center justify-between gap-2"><span>${escapeHtml(ui.toastMessage)}</span>${ui.toastActionHtml}</div>`
    : '';

  if (nav.view === 'whatsapp') return `<div class="space-y-4">${toastHtml}${renderWhatsAppView()}</div>`;
  if (nav.view === 'staff') return `<div class="space-y-4">${toastHtml}${renderStaffMedicalView()}</div>`;
  if (nav.view === 'archives') return `<div class="space-y-5">${toastHtml}${renderArchivesView()}</div>`;

  if (nav.view === 'patient') {
    const ctx = getCurrentPatientContext();
    if (ctx) return `<div class="space-y-4">${toastHtml}${renderPatientView(ctx.service, ctx.patient)}</div>`;
  }
  if (nav.view === 'service') {
    const srv = workspace.services.find((s) => s.id === nav.selectedServiceId) ?? workspace.services[0];
    if (srv) return `<div class="space-y-4">${toastHtml}${renderServiceView(srv)}</div>`;
  }
  if (nav.view === 'search' && nav.searchQuery) {
    return `<div class="space-y-4">${toastHtml}${renderSearchResultsView()}</div>`;
  }
  return `<div class="space-y-5">${toastHtml}${renderHomeView()}</div>`;
}

export function clearToastTimer(): void {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = undefined;
  }
}

export function renderApp(): void {
  if (typeof document === 'undefined') return;
  const app = document.getElementById('app');
  if (!app) return;

  if (!clientState.auth.authenticated) {
    mountHtml(app, renderLoginScreen());
    renderModalRoot();
    return;
  }

  mountHtml(app, `
    <div class="min-h-screen flex flex-col md:flex-row">
      ${renderSidebar()}
      <div class="flex-1 min-w-0 flex flex-col">
        <main class="flex-1 p-5 md:p-7 max-w-7xl w-full mx-auto pb-24">${renderMainContent()}</main>
      </div>
    </div>
  `);
  renderModalRoot();
}

export function handleUnauthorizedSession(): void {
  if (!clientState.auth.authenticated) return;
  clearToastTimer();
  const remembered = clientState.auth.rememberedAccount;
  resetClientState();
  clientState.auth.rememberedAccount = remembered;
  clientState.auth.authMode = remembered ? 'quick' : 'login';
  clientState.auth.loginNotice = 'Session expirée : veuillez vous reconnecter.';
  renderApp();
}

export function showToast(msg: string, actionHtml = ''): void {
  clientState.ui.toastMessage = msg;
  clientState.ui.toastActionHtml = actionHtml;
  renderApp();
  clearToastTimer();
  toastTimer = setTimeout(() => {
    clientState.ui.toastMessage = '';
    clientState.ui.toastActionHtml = '';
    renderApp();
  }, 4500);
}

export async function refreshWorkspace(): Promise<void> {
  const snap = await api.getWorkspace();
  const { auth, workspace, whatsapp, staff } = clientState;
  auth.authenticated = true;
  auth.currentUser = snap.currentUser;
  auth.doctors = snap.doctors;
  workspace.services = snap.services;
  workspace.archivedPatients = snap.archivedPatients;
  workspace.alerts = snap.alerts;
  workspace.dismissedCount = snap.dismissedCount;
  whatsapp.data = snap.whatsapp;
  staff.config = snap.staffConfig;
  staff.setupProvider = snap.staffConfig.provider;

  if (!whatsapp.selectedQueueId || !snap.whatsapp.queue.some((q) => q.id === whatsapp.selectedQueueId)) {
    whatsapp.selectedQueueId = snap.whatsapp.queue[0]?.id ?? null;
  }
}
