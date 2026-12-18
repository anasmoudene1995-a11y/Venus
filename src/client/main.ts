import { PARAM_DEFS } from '../shared/labParams.js';
import { AI_PROVIDERS } from '../shared/providers.js';
import type { AttachmentItem, StaffProviderId } from '../shared/types.js';
import { api } from './api.js';
import { escapeHtml, readFileAsDataUrl, sanitizeRichHtml } from './dom.js';
import { clientState, getCurrentPatientContext, getCurrentUserName, type ModalKind, type PatientTab } from './state.js';
import { renderHomeView } from './views/homeView.js';
import { renderLoginScreen } from './views/loginView.js';
import { renderModals } from './views/modalsView.js';
import { renderPatientView } from './views/patientView.js';
import { renderArchivesView, renderSearchResultsView, renderServiceView } from './views/serviceView.js';
import { renderSidebar } from './views/sidebarView.js';
import { renderStaffMedicalView } from './views/staffView.js';
import { renderWhatsAppView } from './views/whatsappView.js';

let savedEditorRange: Range | null = null;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function showToast(msg: string, actionHtml = ''): void {
  clientState.toastMessage = msg;
  clientState.toastActionHtml = actionHtml;
  renderApp();
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    clientState.toastMessage = '';
    clientState.toastActionHtml = '';
    renderApp();
  }, 4500);
}

function renderMainContent(): string {
  const toastHtml = clientState.toastMessage
    ? `<div class="rounded-xl border px-4 py-2.5 text-xs font-semibold bg-emerald-600/12 border-emerald-600/30 text-emerald-900 flex flex-wrap items-center justify-between gap-2"><span>${escapeHtml(clientState.toastMessage)}</span>${clientState.toastActionHtml}</div>`
    : '';

  if (clientState.view === 'whatsapp') {
    return `<div class="space-y-4">${toastHtml}${renderWhatsAppView()}</div>`;
  }
  if (clientState.view === 'staff') {
    return `<div class="space-y-4">${toastHtml}${renderStaffMedicalView()}</div>`;
  }
  if (clientState.view === 'archives') {
    return `<div class="space-y-5">${toastHtml}${renderArchivesView()}</div>`;
  }
  if (clientState.view === 'patient') {
    const ctx = getCurrentPatientContext();
    if (ctx) {
      return `<div class="space-y-4">${toastHtml}${renderPatientView(ctx.service, ctx.patient)}</div>`;
    }
  }
  if (clientState.view === 'service') {
    const srv = clientState.services.find((s) => s.id === clientState.selectedServiceId) ?? clientState.services[0];
    if (srv) {
      return `<div class="space-y-4">${toastHtml}${renderServiceView(srv)}</div>`;
    }
  }
  if (clientState.view === 'search' && clientState.searchQuery) {
    return `<div class="space-y-4">${toastHtml}${renderSearchResultsView()}</div>`;
  }
  return `<div class="space-y-5">${toastHtml}${renderHomeView()}</div>`;
}

function renderModalRoot(): void {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = renderModals();
}

function renderApp(): void {
  const app = document.getElementById('app');
  if (!app) return;

  if (!clientState.authenticated) {
    app.innerHTML = renderLoginScreen();
    renderModalRoot();
    return;
  }

  app.innerHTML = `
    <div class="min-h-screen flex flex-col md:flex-row">
      ${renderSidebar()}
      <div class="flex-1 min-w-0 flex flex-col">
        <main class="flex-1 p-5 md:p-7 max-w-7xl w-full mx-auto pb-24">${renderMainContent()}</main>
      </div>
    </div>
  `;
  renderModalRoot();
}

async function refreshWorkspace(): Promise<void> {
  const snap = await api.getWorkspace();
  clientState.authenticated = true;
  clientState.currentUser = snap.currentUser;
  clientState.doctors = snap.doctors;
  clientState.services = snap.services;
  clientState.archivedPatients = snap.archivedPatients;
  clientState.alerts = snap.alerts;
  clientState.dismissedCount = snap.dismissedCount;
  clientState.whatsapp = snap.whatsapp;
  clientState.staffConfig = snap.staffConfig;
  if (!clientState.staffSetupProvider) {
    clientState.staffSetupProvider = snap.staffConfig.provider;
  }
  if (!clientState.selectedQueueId || !snap.whatsapp.queue.some((q) => q.id === clientState.selectedQueueId)) {
    clientState.selectedQueueId = snap.whatsapp.queue[0]?.id ?? null;
  }
}

async function bootstrap(): Promise<void> {
  try {
    const auth = await api.getAuthState();
    clientState.authenticated = auth.authenticated;
    clientState.currentUser = auth.currentUser;
    clientState.rememberedAccount = auth.rememberedAccount;
    clientState.authMode = auth.rememberedAccount ? 'quick' : 'login';
    if (auth.authenticated) {
      await refreshWorkspace();
    }
  } catch (err) {
    clientState.loginNotice = err instanceof Error ? err.message : 'Erreur de connexion au serveur VENUS.';
  }
  renderApp();
}

function saveEditorSelection(): void {
  const ed = document.getElementById('new-update-editor');
  const sel = window.getSelection();
  if (!ed || !sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (ed.contains(range.commonAncestorContainer)) {
    savedEditorRange = range.cloneRange();
  }
}

function execRichCommand(cmd: string, value: string | null = null): void {
  const ed = document.getElementById('new-update-editor');
  if (!ed) return;
  ed.focus();
  if (savedEditorRange) {
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(savedEditorRange);
  }
  try {
    document.execCommand('styleWithCSS', false, 'true');
  } catch {
    // Ignore unsupported styleWithCSS command in older browsers.
  }
  document.execCommand(cmd, false, value ?? undefined);
  clientState.draftNoteHtml = ed.innerHTML;
  saveEditorSelection();
}

async function openStaffView(patientId?: string): Promise<void> {
  if (patientId) clientState.staffPatientId = patientId;
  clientState.view = 'staff';
  clientState.staffSetupProvider = clientState.staffConfig.provider;
  renderApp();

  if (clientState.staffConfig.configured && clientState.staffConfig.hasApiKey) {
    try {
      const data = await api.getStaffChat(clientState.staffPatientId || 'r1');
      clientState.staffChats[clientState.staffPatientId || 'r1'] = data.messages;
      renderApp();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de charger Staff Médical.');
    }
  }
}

async function handleAction(action: string, target: HTMLElement): Promise<void> {
  if (action === 'quick-login') {
    await api.quickLogin();
    await refreshWorkspace();
    clientState.view = 'home';
    renderApp();
    return;
  }

  if (action === 'auth-mode') {
    const mode = target.dataset.mode as 'quick' | 'login' | 'register';
    clientState.authMode = mode;
    clientState.loginNotice = '';
    renderApp();
    return;
  }

  if (action === 'toggle-login-pwd') {
    clientState.loginShowPwd = !clientState.loginShowPwd;
    renderApp();
    return;
  }

  if (action === 'toggle-reg-pwd') {
    clientState.regShowPwd = !clientState.regShowPwd;
    renderApp();
    return;
  }

  if (action === 'forgot-pwd') {
    clientState.loginNotice = 'Compte local Windows : mot de passe initial de démonstration « venus2026 ».';
    renderApp();
    return;
  }

  if (action === 'lock-session' || action === 'logout') {
    if (action === 'lock-session') await api.lockSession();
    else await api.logoutSession();
    const auth = await api.getAuthState();
    clientState.authenticated = false;
    clientState.currentUser = null;
    clientState.rememberedAccount = auth.rememberedAccount;
    clientState.authMode = auth.rememberedAccount ? 'quick' : 'login';
    clientState.staffChats = {};
    clientState.modal = null;
    renderApp();
    return;
  }

  if (action === 'toggle-sidebar') {
    clientState.sidebarCollapsed = !clientState.sidebarCollapsed;
    renderApp();
    return;
  }

  if (action === 'go-home') {
    clientState.view = 'home';
    clientState.searchQuery = '';
    renderApp();
    return;
  }

  if (action === 'open-service') {
    clientState.view = 'service';
    clientState.selectedServiceId = target.dataset.serviceId ?? 'reanimation';
    clientState.searchQuery = '';
    renderApp();
    return;
  }

  if (action === 'open-archives') {
    clientState.view = 'archives';
    renderApp();
    return;
  }

  if (action === 'open-whatsapp') {
    clientState.view = 'whatsapp';
    renderApp();
    return;
  }

  if (action === 'open-staff') {
    await openStaffView();
    return;
  }

  if (action === 'select-patient') {
    clientState.view = 'patient';
    clientState.selectedServiceId = target.dataset.serviceId ?? 'reanimation';
    clientState.selectedPatientId = target.dataset.patientId ?? 'r1';
    clientState.activeTab = (target.dataset.tab as PatientTab) || 'updates';
    clientState.selectedImagingId = null;
    clientState.draftNoteHtml = '';
    clientState.draftAttachments = [];
    clientState.editingUpdateId = null;
    clientState.selectedNoteAuthor = '';
    clientState.noteAuthorError = '';
    renderApp();
    return;
  }

  if (action === 'open-modal') {
    clientState.newPatientDefaultServiceId = null;
    clientState.modal = (target.dataset.modal as ModalKind) ?? null;
    renderModalRoot();
    return;
  }

  if (action === 'open-new-patient-service') {
    clientState.newPatientDefaultServiceId = target.dataset.serviceId ?? null;
    clientState.modal = 'new_patient';
    renderModalRoot();
    return;
  }

  if (action === 'close-modal') {
    clientState.modal = null;
    renderModalRoot();
    return;
  }

  if (action === 'open-alert') {
    const tType = target.dataset.targetType;
    if (tType === 'patient') {
      clientState.view = 'patient';
      clientState.selectedServiceId = target.dataset.serviceId ?? 'reanimation';
      clientState.selectedPatientId = target.dataset.patientId ?? 'r1';
      clientState.activeTab = 'labs';
      renderApp();
    } else if (tType === 'whatsapp') {
      clientState.view = 'whatsapp';
      clientState.selectedQueueId = target.dataset.queueId ?? null;
      renderApp();
    }
    return;
  }

  if (action === 'dismiss-alert') {
    const alertId = target.dataset.alertId;
    if (!alertId) return;
    await api.dismissAlert(alertId);
    await refreshWorkspace();
    renderApp();
    return;
  }

  if (action === 'restore-alerts') {
    await api.restoreAlerts();
    await refreshWorkspace();
    renderApp();
    return;
  }

  if (action === 'set-status') {
    const ctx = getCurrentPatientContext();
    const status = target.dataset.status;
    if (!ctx || !status) return;
    await api.setPatientStatus(ctx.patient.id, status);
    await refreshWorkspace();
    showToast(`Statut clinique mis à jour : ${status}`);
    return;
  }

  if (action === 'set-tab') {
    clientState.activeTab = (target.dataset.tab as PatientTab) || 'updates';
    renderApp();
    return;
  }

  if (action === 'focus-composer') {
    clientState.activeTab = 'updates';
    renderApp();
    setTimeout(() => {
      document.getElementById('journal-composer-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.getElementById('new-update-editor')?.focus();
    }, 40);
    return;
  }

  if (action === 'lab-group') {
    clientState.labGroupFilter = target.dataset.group ?? 'Tous';
    renderApp();
    return;
  }

  if (action === 'img-modality') {
    clientState.imagingModalityFilter = target.dataset.modality ?? 'Toutes';
    clientState.selectedImagingId = null;
    renderApp();
    return;
  }

  if (action === 'select-imaging') {
    clientState.selectedImagingId = target.dataset.imgId ?? null;
    renderApp();
    return;
  }

  if (action === 'pick-upd-file') {
    document.getElementById('upd-file-input')?.click();
    return;
  }

  if (action === 'remove-draft-att') {
    const attId = target.dataset.attId;
    clientState.draftAttachments = clientState.draftAttachments.filter((a) => a.id !== attId);
    renderApp();
    return;
  }

  if (action === 'preview-update-att') {
    const ctx = getCurrentPatientContext();
    const upd = ctx?.patient.clinicalUpdates.find((u) => u.id === target.dataset.updateId);
    const att = upd?.attachments.find((a) => a.id === target.dataset.attId);
    if (!att) return;
    clientState.previewAttachment = att;
    clientState.modal = 'preview_attachment';
    renderModalRoot();
    return;
  }

  if (action === 'edit-update') {
    const ctx = getCurrentPatientContext();
    const upd = ctx?.patient.clinicalUpdates.find((u) => u.id === target.dataset.updateId);
    if (!upd) return;
    if (upd.author.trim().toLowerCase() !== getCurrentUserName().toLowerCase()) return;
    clientState.editingUpdateId = upd.id;
    clientState.draftNoteHtml = upd.noteHtml || escapeHtml(upd.note).replace(/\n/g, '<br>');
    clientState.draftAttachments = upd.attachments.map((a) => ({ ...a }));
    clientState.selectedNoteAuthor = upd.author;
    clientState.noteAuthorError = '';
    renderApp();
    setTimeout(() => {
      document.getElementById('journal-composer-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      document.getElementById('new-update-editor')?.focus();
    }, 40);
    return;
  }

  if (action === 'cancel-edit-update') {
    clientState.editingUpdateId = null;
    clientState.draftNoteHtml = '';
    clientState.draftAttachments = [];
    clientState.selectedNoteAuthor = '';
    clientState.noteAuthorError = '';
    renderApp();
    return;
  }

  if (action === 'delete-update') {
    const ctx = getCurrentPatientContext();
    const updateId = target.dataset.updateId;
    if (!ctx || !updateId) return;
    if (!confirm('Supprimer cet avis du journal clinique ?')) return;
    await api.deleteClinicalUpdate(ctx.patient.id, updateId);
    if (clientState.editingUpdateId === updateId) {
      clientState.editingUpdateId = null;
      clientState.draftNoteHtml = '';
      clientState.draftAttachments = [];
    }
    await refreshWorkspace();
    showToast('Avis supprimé du journal clinique.');
    return;
  }

  if (action === 'wa-pair') {
    clientState.whatsapp = await api.pairWhatsApp();
    renderApp();
    return;
  }

  if (action === 'wa-confirm') {
    const selectedIds = clientState.whatsapp.discussions.filter((d) => d.checked).map((d) => d.id);
    clientState.whatsapp = await api.confirmWhatsApp(selectedIds);
    showToast(`WhatsApp connecté en permanence · ${selectedIds.length} discussion(s) surveillée(s).`);
    return;
  }

  if (action === 'wa-edit-chats') {
    clientState.whatsapp = await api.editWhatsAppChats();
    renderApp();
    return;
  }

  if (action === 'wa-disconnect') {
    clientState.whatsapp = await api.disconnectWhatsApp();
    showToast('Session WhatsApp déconnectée.');
    return;
  }

  if (action === 'wa-simulate') {
    await api.simulateWhatsApp();
    await refreshWorkspace();
    showToast('Nouveau bilan reçu depuis WhatsApp.');
    return;
  }

  if (action === 'wa-select-queue') {
    clientState.selectedQueueId = target.dataset.queueId ?? null;
    clientState.showRawText = false;
    renderApp();
    return;
  }

  if (action === 'wa-toggle-raw') {
    clientState.showRawText = !clientState.showRawText;
    renderApp();
    return;
  }

  if (action === 'wa-reject') {
    const qId = target.dataset.queueId;
    if (!qId) return;
    await api.rejectWhatsAppItem(qId);
    await refreshWorkspace();
    showToast('Message retiré de la file.');
    return;
  }

  if (action === 'wa-validate') {
    const qId = target.dataset.queueId;
    const item = clientState.whatsapp.queue.find((q) => q.id === qId);
    if (!qId || !item) return;
    const values = item.values.map((v, idx) => {
      const inp = document.querySelector<HTMLInputElement>(`input[data-wa-val-idx="${idx}"]`);
      return { code: v.code, value: inp ? inp.value : v.value };
    });
    const res = await api.validateWhatsAppItem(qId, {
      createNewMode: item.createNewMode,
      matchedPatientId: item.matchedPatientId,
      newLastName: (document.getElementById('wa-new-last') as HTMLInputElement | null)?.value ?? item.newLastName,
      newFirstName: (document.getElementById('wa-new-first') as HTMLInputElement | null)?.value ?? item.newFirstName,
      newSex: (document.getElementById('wa-new-sex') as HTMLSelectElement | null)?.value ?? item.newSex,
      newAge: (document.getElementById('wa-new-age') as HTMLInputElement | null)?.value ?? item.newAge,
      newServiceId: (document.getElementById('wa-new-srv') as HTMLSelectElement | null)?.value ?? item.newServiceId,
      newBed: (document.getElementById('wa-new-bed') as HTMLSelectElement | null)?.value ?? item.newBed,
      newDx: (document.getElementById('wa-new-dx') as HTMLInputElement | null)?.value ?? item.newDx,
      values
    });
    await refreshWorkspace();
    showToast(
      `Bilan enregistré dans le dossier de ${res.patient.name}.`,
      `<button type="button" data-action="select-patient" data-service-id="${escapeHtml(res.serviceId)}" data-patient-id="${escapeHtml(res.patient.id)}" data-tab="labs" class="ml-2 underline font-bold cursor-pointer">Ouvrir sa fiche →</button>`
    );
    return;
  }

  if (action === 'setup-provider') {
    clientState.staffSetupProvider = (target.dataset.provider as StaffProviderId) || 'deepseek';
    clientState.staffSetupError = '';
    renderApp();
    return;
  }

  if (action === 'toggle-setup-key') {
    clientState.staffSetupShowKey = !clientState.staffSetupShowKey;
    renderApp();
    return;
  }

  if (action === 'toggle-modal-key') {
    const inp = document.getElementById('modal-api-key') as HTMLInputElement | null;
    if (inp) {
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      target.textContent = show ? 'Masquer' : 'Afficher';
    }
    return;
  }

  if (action === 'reset-staff-prompt') {
    const res = await api.resetStaffPrompt();
    clientState.staffConfig = res.config;
    const ta = document.getElementById('staff-prompt-editor') as HTMLTextAreaElement | null;
    if (ta) ta.value = res.config.systemPrompt;
    showToast('Instructions Staff Médical réinitialisées par défaut.');
    return;
  }

  if (action === 'clear-staff-key') {
    const res = await api.clearStaffKey();
    clientState.staffConfig = res.config;
    clientState.modal = null;
    clientState.staffSetupProvider = res.config.provider;
    showToast('Clé API supprimée : veuillez reconfigurer l’agent IA avant utilisation.');
    return;
  }

  if (action === 'pick-staff-file') {
    document.getElementById('staff-file-input')?.click();
    return;
  }

  if (action === 'remove-staff-att') {
    clientState.staffDraftAttachments = clientState.staffDraftAttachments.filter((a) => a.id !== target.dataset.attId);
    renderApp();
    return;
  }

  if (action === 'preview-staff-att') {
    const msgId = target.dataset.msgId;
    const attId = target.dataset.attId;
    const list = !msgId
      ? clientState.staffDraftAttachments
      : (clientState.staffChats[clientState.staffPatientId]?.find((m) => m.id === msgId)?.attachments ?? []);
    const att = list.find((a) => a.id === attId);
    if (!att) return;
    clientState.previewAttachment = att;
    clientState.modal = 'preview_attachment';
    renderModalRoot();
    return;
  }

  if (action === 'staff-quick-prompt') {
    const prompt = target.dataset.prompt ?? '';
    await sendStaffMessage(prompt);
    return;
  }

  if (action === 'copy-staff-journal') {
    const msgId = target.dataset.msgId;
    const pid = clientState.staffPatientId;
    if (!msgId || !pid || pid === '__all__') return;
    const res = await api.copyStaffReplyToJournal(pid, msgId);
    await refreshWorkspace();
    showToast(
      'Synthèse copiée dans le Journal clinique.',
      `<button type="button" data-action="select-patient" data-service-id="${escapeHtml(res.serviceId)}" data-patient-id="${escapeHtml(res.patientId)}" data-tab="updates" class="ml-2 underline font-bold cursor-pointer">Ouvrir le journal →</button>`
    );
  }
}

async function sendStaffMessage(customPrompt?: string): Promise<void> {
  const pid = clientState.staffPatientId || 'r1';
  const input = document.getElementById('staff-chat-input') as HTMLInputElement | null;
  const raw = (customPrompt !== undefined ? customPrompt : input?.value ?? '').trim();
  const attachments = [...clientState.staffDraftAttachments];
  if (!raw && attachments.length === 0) return;

  clientState.staffBusy = true;
  if (input && customPrompt === undefined) input.value = '';
  renderApp();

  try {
    const res = await api.sendStaffChat(pid, raw, attachments);
    clientState.staffChats[pid] = res.messages;
    clientState.staffDraftAttachments = [];
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'Erreur IA.');
  } finally {
    clientState.staffBusy = false;
    renderApp();
    const feed = document.getElementById('staff-chat-feed');
    if (feed) feed.scrollTop = feed.scrollHeight;
  }
}

document.addEventListener('mousedown', (event) => {
  const richBtn = (event.target as HTMLElement).closest<HTMLElement>('[data-rich-cmd]');
  if (richBtn) {
    event.preventDefault();
    const cmd = richBtn.dataset.richCmd!;
    const val = richBtn.dataset.richVal ?? null;
    execRichCommand(cmd, val);
  }
});

document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;
  if (target.dataset.action === 'backdrop-close') {
    clientState.modal = null;
    renderModalRoot();
    return;
  }
  const actionEl = target.closest<HTMLElement>('[data-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.action!;
  if (action === 'backdrop-close') return;
  if (action === 'dismiss-alert') event.stopPropagation();
  void handleAction(action, actionEl).catch((err) => {
    showToast(err instanceof Error ? err.message : 'Action impossible.');
  });
});

document.addEventListener('input', (event) => {
  const target = event.target as HTMLElement;
  if (target.id === 'search-input') {
    const q = (target as HTMLInputElement).value.trim().toLowerCase();
    clientState.searchQuery = q;
    clientState.view = q ? 'search' : 'home';
    renderApp();
    const el = document.getElementById('search-input') as HTMLInputElement | null;
    if (el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  } else if (target.id === 'new-update-editor') {
    clientState.draftNoteHtml = target.innerHTML;
    saveEditorSelection();
  }
});

document.addEventListener('keyup', (event) => {
  if ((event.target as HTMLElement).id === 'new-update-editor') saveEditorSelection();
});
document.addEventListener('mouseup', (event) => {
  if ((event.target as HTMLElement).id === 'new-update-editor') saveEditorSelection();
});

document.addEventListener('change', async (event) => {
  const target = event.target as HTMLElement;

  if (target.id === 'rich-font-select') {
    const val = (target as HTMLSelectElement).value;
    if (val) execRichCommand('fontName', val);
  } else if (target.id === 'rich-size-select') {
    execRichCommand('fontSize', (target as HTMLSelectElement).value);
  } else if (target.id === 'rich-color-picker') {
    execRichCommand('foreColor', (target as HTMLInputElement).value);
  } else if (target.id === 'note-author-select') {
    clientState.selectedNoteAuthor = (target as HTMLSelectElement).value;
    clientState.noteAuthorError = '';
  } else if (target.id === 'only-abnormal-chk') {
    clientState.onlyAbnormal = (target as HTMLInputElement).checked;
    renderApp();
  } else if (target.id === 'login-remember') {
    clientState.loginRemember = (target as HTMLInputElement).checked;
  } else if (target.id === 'setup-model-select') {
    document.getElementById('setup-custom-wrap')?.classList.toggle('hidden', (target as HTMLSelectElement).value !== '__other__');
  } else if (target.id === 'modal-provider-select') {
    const prov = (target as HTMLSelectElement).value as StaffProviderId;
    const meta = AI_PROVIDERS[prov] || AI_PROVIDERS.custom;
    const sel = document.getElementById('modal-model-select') as HTMLSelectElement | null;
    const wrap = document.getElementById('modal-custom-model-wrap');
    const urlInp = document.getElementById('modal-base-url') as HTMLInputElement | null;
    const keyInp = document.getElementById('modal-api-key') as HTMLInputElement | null;
    if (sel) {
      if (meta.models.length > 0) {
        sel.classList.remove('hidden');
        sel.innerHTML = meta.models.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(m)}</option>`).join('') + '<option value="__other__">Autre modèle…</option>';
        sel.value = meta.defaultModel;
      } else {
        sel.classList.add('hidden');
        sel.innerHTML = '';
      }
    }
    wrap?.classList.toggle('hidden', meta.models.length > 0 && prov !== 'custom');
    if (urlInp) urlInp.value = meta.baseUrl;
    if (keyInp) keyInp.placeholder = meta.keyPlaceholder;
  } else if (target.id === 'modal-model-select') {
    document.getElementById('modal-custom-model-wrap')?.classList.toggle('hidden', (target as HTMLSelectElement).value !== '__other__');
  } else if (target.id === 'staff-patient-select') {
    await openStaffView((target as HTMLSelectElement).value);
  } else if (target.classList.contains('room-srv-select')) {
    const srvId = (target as HTMLSelectElement).value;
    const roomTargetId = target.dataset.roomTarget;
    const srv = clientState.services.find((s) => s.id === srvId);
    const roomEl = roomTargetId ? document.getElementById(roomTargetId) as HTMLSelectElement | null : null;
    if (srv && roomEl) {
      roomEl.innerHTML = srv.rooms.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
    }
  } else if (target.classList.contains('wa-discussion-chk')) {
    const dId = target.dataset.discussionId;
    const checked = (target as HTMLInputElement).checked;
    const disc = clientState.whatsapp.discussions.find((d) => d.id === dId);
    if (disc) disc.checked = checked;
    const selectedIds = clientState.whatsapp.discussions.filter((d) => d.checked).map((d) => d.id);
    clientState.whatsapp = await api.saveWhatsAppDiscussions(selectedIds);
    renderApp();
  } else if (target.id === 'wa-patient-match') {
    const item = clientState.whatsapp.queue.find((q) => q.id === clientState.selectedQueueId) ?? clientState.whatsapp.queue[0];
    if (!item) return;
    const val = (target as HTMLSelectElement).value;
    if (val === '__new__') {
      item.createNewMode = true;
      item.matchedPatientId = '';
    } else {
      item.createNewMode = false;
      item.matchedPatientId = val;
    }
    renderApp();
  } else if (target.id === 'wa-new-srv') {
    const item = clientState.whatsapp.queue.find((q) => q.id === clientState.selectedQueueId) ?? clientState.whatsapp.queue[0];
    if (!item) return;
    item.newServiceId = (target as HTMLSelectElement).value;
    const srv = clientState.services.find((s) => s.id === item.newServiceId);
    if (srv && srv.rooms[0]) item.newBed = srv.rooms[0];
    renderApp();
  } else if (target.id === 'upd-file-input') {
    const files = Array.from((target as HTMLInputElement).files ?? []);
    for (const file of files) {
      const lower = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
      const dataUrl = await readFileAsDataUrl(file);
      clientState.draftAttachments.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        kind: lower.includes('ecg') ? 'ECG' : isPdf ? 'Document PDF' : 'Image clinique',
        mime: file.type || (isPdf ? 'application/pdf' : 'image/*'),
        dataUrl
      });
    }
    renderApp();
  } else if (target.id === 'staff-file-input') {
    const files = Array.from((target as HTMLInputElement).files ?? []);
    for (const file of files) {
      const lower = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
      const isImage = file.type.startsWith('image/');
      if (!isPdf && !isImage) continue;
      const dataUrl = await readFileAsDataUrl(file);
      const att: AttachmentItem = {
        id: `staff-att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        kind: isPdf ? 'PDF' : 'Image',
        mime: file.type || (isPdf ? 'application/pdf' : 'image/png'),
        dataUrl
      };
      clientState.staffDraftAttachments.push(att);
    }
    renderApp();
  }
});

document.addEventListener('submit', async (event) => {
  const form = event.target as HTMLFormElement;
  event.preventDefault();

  try {
    if (form.id === 'login-form') {
      const identifier = (document.getElementById('login-user') as HTMLInputElement).value.trim();
      const password = (document.getElementById('login-pwd') as HTMLInputElement).value;
      const remember = (document.getElementById('login-remember') as HTMLInputElement).checked;
      await api.login(identifier, password, remember);
      await refreshWorkspace();
      clientState.loginNotice = '';
      clientState.view = 'home';
      renderApp();
      return;
    }

    if (form.id === 'register-form') {
      const name = (document.getElementById('reg-name') as HTMLInputElement).value.trim();
      const role = (document.getElementById('reg-role') as HTMLInputElement).value.trim();
      const username = (document.getElementById('reg-user') as HTMLInputElement).value.trim();
      const pwd = (document.getElementById('reg-pwd') as HTMLInputElement).value;
      const confirmPwd = (document.getElementById('reg-pwd-confirm') as HTMLInputElement).value;
      if (pwd !== confirmPwd) {
        clientState.loginNotice = 'Les deux mots de passe ne correspondent pas.';
        renderApp();
        return;
      }
      await api.register(name, role, username, pwd);
      await refreshWorkspace();
      clientState.loginNotice = '';
      clientState.view = 'home';
      showToast(`Compte créé et connecté : ${name}`);
      return;
    }

    if (form.id === 'journal-composer-form') {
      const ctx = getCurrentPatientContext();
      if (!ctx) return;
      const editor = document.getElementById('new-update-editor');
      const note = editor ? editor.innerText.trim() : '';
      const rawHtml = editor ? editor.innerHTML : '';
      const author = (document.getElementById('note-author-select') as HTMLSelectElement | null)?.value ?? '';
      if (!author) {
        clientState.draftNoteHtml = rawHtml;
        clientState.selectedNoteAuthor = '';
        clientState.noteAuthorError = 'Veuillez sélectionner votre identité dans la liste des médecins avant d’enregistrer votre avis.';
        renderApp();
        document.getElementById('note-author-select')?.focus();
        return;
      }
      const payload = {
        author,
        note,
        noteHtml: note ? sanitizeRichHtml(rawHtml) : '',
        attachments: clientState.draftAttachments
      };
      if (clientState.editingUpdateId) {
        await api.editClinicalUpdate(ctx.patient.id, clientState.editingUpdateId, payload);
        clientState.editingUpdateId = null;
        showToast('Avis modifié dans le journal clinique.');
      } else {
        await api.createClinicalUpdate(ctx.patient.id, payload);
        showToast('Avis enregistré dans le journal clinique.');
      }
      clientState.draftNoteHtml = '';
      clientState.draftAttachments = [];
      clientState.selectedNoteAuthor = '';
      clientState.noteAuthorError = '';
      await refreshWorkspace();
      renderApp();
      return;
    }

    if (form.id === 'staff-setup-form') {
      const prov = clientState.staffSetupProvider || 'deepseek';
      const meta = AI_PROVIDERS[prov];
      const presetSel = document.getElementById('setup-model-select') as HTMLSelectElement | null;
      const customInp = document.getElementById('setup-custom-model') as HTMLInputElement | null;
      const urlInp = document.getElementById('setup-base-url') as HTMLInputElement | null;
      const keyInp = document.getElementById('setup-api-key') as HTMLInputElement | null;
      const anonChk = document.getElementById('setup-anonymize-chk') as HTMLInputElement | null;

      const presetVal = presetSel?.value ?? '';
      const customVal = customInp?.value.trim() ?? '';
      const model = (prov === 'custom' || presetVal === '__other__') ? customVal : (customVal || presetVal || meta.defaultModel);
      const apiKey = keyInp?.value.trim() ?? '';
      if (!model || !apiKey) {
        clientState.staffSetupError = !model
          ? 'Veuillez préciser le nom exact du modèle à utiliser.'
          : 'Veuillez saisir votre clé API avant d’activer Staff Médical.';
        renderApp();
        return;
      }
      clientState.staffSetupError = '';
      const res = await api.saveStaffConfig({
        provider: prov,
        model,
        customModel: customVal,
        apiKey,
        baseUrl: urlInp?.value.trim() || meta.baseUrl,
        anonymize: anonChk ? anonChk.checked : true
      });
      clientState.staffConfig = res.config;
      await openStaffView(clientState.staffPatientId);
      showToast('Agent IA activé pour votre compte.');
      return;
    }

    if (form.id === 'staff-chat-form') {
      await sendStaffMessage();
      return;
    }

    if (form.id === 'modal-staff-prompt-form') {
      const prov = (document.getElementById('modal-provider-select') as HTMLSelectElement).value as StaffProviderId;
      const meta = AI_PROVIDERS[prov];
      const sel = document.getElementById('modal-model-select') as HTMLSelectElement | null;
      const customInp = document.getElementById('modal-custom-model') as HTMLInputElement | null;
      const keyInp = document.getElementById('modal-api-key') as HTMLInputElement | null;
      const urlInp = document.getElementById('modal-base-url') as HTMLInputElement | null;
      const anonChk = document.getElementById('staff-anonymize-chk') as HTMLInputElement | null;
      const promptTa = document.getElementById('staff-prompt-editor') as HTMLTextAreaElement | null;

      const presetVal = sel && !sel.classList.contains('hidden') ? sel.value : '';
      const customVal = customInp?.value.trim() ?? '';
      const model = (prov === 'custom' || presetVal === '__other__') ? customVal : (customVal || presetVal || meta.defaultModel);

      const res = await api.saveStaffConfig({
        provider: prov,
        model,
        customModel: customVal,
        apiKey: keyInp?.value.trim() ?? '',
        baseUrl: urlInp?.value.trim() || meta.baseUrl,
        anonymize: anonChk ? anonChk.checked : true,
        systemPrompt: promptTa?.value ?? ''
      });
      clientState.staffConfig = res.config;
      clientState.modal = null;
      renderApp();
      showToast('Configuration Staff Médical enregistrée.');
      return;
    }

    if (form.id === 'modal-new-patient-form') {
      const res = await api.createPatient({
        lastName: (document.getElementById('np-last') as HTMLInputElement).value,
        firstName: (document.getElementById('np-first') as HTMLInputElement).value,
        sex: (document.getElementById('np-sex') as HTMLSelectElement).value,
        age: Number((document.getElementById('np-age') as HTMLInputElement).value),
        status: (document.getElementById('np-status') as HTMLSelectElement).value,
        serviceId: (document.getElementById('np-service') as HTMLSelectElement).value,
        bed: (document.getElementById('np-room') as HTMLSelectElement).value,
        dx: (document.getElementById('np-dx') as HTMLInputElement).value
      });
      clientState.modal = null;
      await refreshWorkspace();
      clientState.view = 'patient';
      clientState.selectedServiceId = res.serviceId;
      clientState.selectedPatientId = res.patient.id;
      clientState.activeTab = 'updates';
      showToast(`Dossier créé : ${res.patient.name}`);
      return;
    }

    if (form.id === 'modal-new-alert-form') {
      await api.createAlert({
        patientId: (document.getElementById('ma-patient') as HTMLSelectElement).value,
        severity: (document.getElementById('ma-severity') as HTMLSelectElement).value,
        message: (document.getElementById('ma-message') as HTMLTextAreaElement).value
      });
      clientState.modal = null;
      await refreshWorkspace();
      showToast('Alerte ajoutée en haut à droite.');
      return;
    }

    if (form.id === 'modal-new-lab-form') {
      const ctx = getCurrentPatientContext();
      if (!ctx) return;
      const values: Record<string, number> = {};
      for (const def of PARAM_DEFS) {
        const inp = document.getElementById(`mlab-${def.code}`) as HTMLInputElement | null;
        const raw = inp?.value.trim().replace(',', '.') ?? '';
        if (raw !== '' && !Number.isNaN(Number(raw))) values[def.code] = Number(raw);
      }
      await api.createLab(ctx.patient.id, (document.getElementById('mlab-label') as HTMLInputElement).value, values);
      clientState.modal = null;
      await refreshWorkspace();
      clientState.activeTab = 'labs';
      showToast('Nouveau bilan ajouté.');
      return;
    }

    if (form.id === 'modal-transfer-form') {
      const ctx = getCurrentPatientContext();
      if (!ctx) return;
      const res = await api.transferPatient(
        ctx.patient.id,
        (document.getElementById('tr-service') as HTMLSelectElement).value,
        (document.getElementById('tr-room') as HTMLSelectElement).value
      );
      clientState.modal = null;
      await refreshWorkspace();
      clientState.selectedServiceId = res.serviceId;
      showToast('Malade transféré.');
      return;
    }

    if (form.id === 'modal-discharge-form') {
      const ctx = getCurrentPatientContext();
      if (!ctx) return;
      const res = await api.dischargePatient(
        ctx.patient.id,
        (document.getElementById('dis-reason') as HTMLSelectElement).value,
        (document.getElementById('dis-note') as HTMLTextAreaElement).value
      );
      clientState.modal = null;
      await refreshWorkspace();
      clientState.view = 'service';
      clientState.selectedServiceId = res.serviceId;
      showToast('Séjour clôturé et archivé.');
      return;
    }

    if (form.id === 'modal-new-imaging-form') {
      const ctx = getCurrentPatientContext();
      if (!ctx) return;
      const res = await api.createImaging(ctx.patient.id, {
        modality: (document.getElementById('mimg-mod') as HTMLSelectElement).value,
        date: (document.getElementById('mimg-date') as HTMLInputElement).value,
        author: (document.getElementById('mimg-author') as HTMLInputElement).value,
        title: (document.getElementById('mimg-title') as HTMLInputElement).value,
        indication: (document.getElementById('mimg-indication') as HTMLInputElement).value,
        conclusion: (document.getElementById('mimg-conclusion') as HTMLTextAreaElement).value,
        findings: (document.getElementById('mimg-findings') as HTMLTextAreaElement).value
      });
      clientState.modal = null;
      await refreshWorkspace();
      clientState.activeTab = 'imaging';
      clientState.imagingModalityFilter = 'Toutes';
      clientState.selectedImagingId = res.report.id;
      showToast('Compte rendu d’imagerie ajouté.');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur lors de la validation.';
    if (!clientState.authenticated) {
      clientState.loginNotice = msg;
      renderApp();
    } else {
      showToast(msg);
    }
  }
});

void bootstrap();
