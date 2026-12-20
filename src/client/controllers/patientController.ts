import { IMAGING_MODALITIES, PARAM_DEFS } from '../../shared/labParams.js';
import type { AlertSeverity, ClinicalUpdate, ImagingModality, PatientStatus, SexCode } from '../../shared/types.js';
import { api } from '../api.js';
import { readAttachmentFiles } from '../attachments.js';
import { escapeHtml, readFieldValue, sanitizeRichHtml, setSelectOptions } from '../dom.js';
import { execRichCommand, saveEditorSelection } from '../richEditor.js';
import {
  clientState,
  getCurrentPatientContext,
  markPatientRecentlyConsulted,
  parseModalKind,
  saveHomeTodos,
  type ActionHandler,
  type PatientTab
} from '../state.js';
import { refreshWorkspace, renderApp, renderModalRoot, showToast } from './renderController.js';

function isOwnedUpdate(upd: ClinicalUpdate): boolean {
  const user = clientState.auth.currentUser;
  if (!user) return false;
  return upd.authorId
    ? upd.authorId === user.id
    : upd.author.trim().toLowerCase() === user.name.trim().toLowerCase();
}

function parsePatientStatus(raw: string): PatientStatus {
  if (raw === 'critique' || raw === 'vigilance') return raw;
  return 'stable';
}

function parseAlertSeverity(raw: string): AlertSeverity {
  return raw === 'vigilance' ? 'vigilance' : 'critique';
}

function parseImagingModality(raw: string): ImagingModality {
  const valid: readonly string[] = IMAGING_MODALITIES.filter((m) => m !== 'Toutes');
  return valid.includes(raw) ? (raw as ImagingModality) : 'TDM / Scanner';
}

function focusJournalComposer(): void {
  const schedule = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn: () => void) => fn();
  schedule(() => {
    document.getElementById('journal-composer-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    document.getElementById('new-update-editor')?.focus();
  });
}

function parsePatientTab(raw: string | undefined): PatientTab {
  if (raw === 'labs' || raw === 'imaging') return raw;
  return 'updates';
}

export const patientActions: Record<string, ActionHandler> = {
  'toggle-sidebar': () => {
    clientState.nav.sidebarCollapsed = !clientState.nav.sidebarCollapsed;
    renderApp();
  },
  'np-set-status': (target) => {
    const status = target.dataset.status;
    if (status !== 'stable' && status !== 'vigilance' && status !== 'critique') return;
    const input = document.getElementById('np-status') as HTMLInputElement | null;
    if (input) input.value = status;
    document.querySelectorAll<HTMLElement>('.np-status-pill').forEach((btn) => {
      const s = btn.dataset.status;
      const active = s === status;
      if (s === 'stable') {
        btn.style.backgroundColor = active ? '#6F8F63' : 'var(--canvas-bg)';
        btn.style.borderColor = '#6F8F63';
        btn.style.color = active ? '#FCF9F3' : '#4F6A45';
      } else if (s === 'vigilance') {
        btn.style.backgroundColor = active ? '#D97706' : 'var(--canvas-bg)';
        btn.style.borderColor = '#D4A24C';
        btn.style.color = active ? '#FFFFFF' : '#92400E';
      } else {
        btn.style.backgroundColor = active ? '#C93B3B' : 'var(--canvas-bg)';
        btn.style.borderColor = '#C93B3B';
        btn.style.color = active ? '#FFFFFF' : '#A12F2F';
      }
    });
  },
  'go-home': () => {
    clientState.nav.view = 'home';
    clientState.nav.searchQuery = '';
    renderApp();
  },
  'open-service': (target) => {
    clientState.nav.view = 'service';
    clientState.nav.selectedServiceId = target.dataset.serviceId ?? 'reanimation';
    clientState.nav.searchQuery = '';
    renderApp();
  },
  'open-archives': () => {
    clientState.nav.view = 'archives';
    renderApp();
  },
  'delete-archive': async (target) => {
    const archiveId = target.dataset.archiveId;
    if (!archiveId) return;
    await api.deleteArchive(archiveId);
    await refreshWorkspace();
    showToast('Dossier supprimé des archives.');
  },
  'select-patient': (target) => {
    clientState.nav.view = 'patient';
    clientState.nav.selectedServiceId = target.dataset.serviceId ?? 'reanimation';
    clientState.nav.selectedPatientId = target.dataset.patientId ?? 'r1';
    clientState.nav.activeTab = parsePatientTab(target.dataset.tab);
    clientState.clinical.selectedImagingId = null;
    clientState.clinical.draftNoteHtml = '';
    clientState.clinical.draftAttachments = [];
    clientState.clinical.editingUpdateId = null;
    clientState.clinical.selectedNoteAuthor = '';
    clientState.clinical.noteAuthorError = '';
    if (target.dataset.patientId) markPatientRecentlyConsulted(target.dataset.patientId);
    renderApp();
  },
  'open-modal': (target) => {
    clientState.nav.newPatientDefaultServiceId = null;
    clientState.nav.newPatientPrefill = null;
    clientState.ui.modal = parseModalKind(target.dataset.modal);
    renderModalRoot();
  },
  'open-new-patient-service': (target) => {
    clientState.nav.newPatientDefaultServiceId = target.dataset.serviceId ?? null;
    clientState.nav.newPatientPrefill = null;
    clientState.ui.modal = 'new_patient';
    renderModalRoot();
  },
  'close-modal': () => {
    const prev = clientState.clinical.previewAttachment;
    if (prev?.dataUrl?.startsWith('blob:')) URL.revokeObjectURL(prev.dataUrl);
    clientState.clinical.previewAttachment = null;
    clientState.ui.modal = null;
    clientState.nav.newPatientPrefill = null;
    renderModalRoot();
  },
  'open-alert': (target) => {
    const tType = target.dataset.targetType;
    if (tType === 'patient') {
      clientState.nav.view = 'patient';
      clientState.nav.selectedServiceId = target.dataset.serviceId ?? 'reanimation';
      clientState.nav.selectedPatientId = target.dataset.patientId ?? 'r1';
      clientState.nav.activeTab = 'labs';
      if (target.dataset.patientId) markPatientRecentlyConsulted(target.dataset.patientId);
      renderApp();
    } else if (tType === 'whatsapp') {
      clientState.nav.view = 'whatsapp';
      clientState.whatsapp.selectedQueueId = target.dataset.queueId ?? null;
      renderApp();
    }
  },
  'dismiss-alert': async (target) => {
    const alertId = target.dataset.alertId;
    if (!alertId) return;
    await api.dismissAlert(alertId);
    await refreshWorkspace();
    renderApp();
  },
  'restore-alerts': async () => {
    await api.restoreAlerts();
    await refreshWorkspace();
    renderApp();
  },
  'todo-toggle': (target) => {
    const id = target.dataset.todoId;
    if (!id) return;
    const todo = clientState.home.todos.find((t) => t.id === id);
    if (!todo) return;
    todo.done = !todo.done;
    saveHomeTodos();
    renderApp();
  },
  'todo-delete': (target) => {
    const id = target.dataset.todoId;
    if (!id) return;
    clientState.home.todos = clientState.home.todos.filter((t) => t.id !== id);
    saveHomeTodos();
    renderApp();
  },
  'set-status': async (target) => {
    const ctx = getCurrentPatientContext();
    const status = target.dataset.status;
    if (!ctx || (status !== 'critique' && status !== 'vigilance' && status !== 'stable')) return;
    await api.setPatientStatus(ctx.patient.id, status as PatientStatus);
    await refreshWorkspace();
    showToast(`Statut clinique mis à jour : ${status}`);
  },
  'set-tab': (target) => {
    clientState.nav.activeTab = parsePatientTab(target.dataset.tab);
    renderApp();
  },
  'focus-composer': () => {
    clientState.nav.activeTab = 'updates';
    renderApp();
    focusJournalComposer();
  },
  'lab-group': (target) => {
    clientState.clinical.labGroupFilter = target.dataset.group ?? 'Tous';
    renderApp();
  },
  'img-modality': (target) => {
    clientState.clinical.imagingModalityFilter = target.dataset.modality ?? 'Toutes';
    clientState.clinical.selectedImagingId = null;
    renderApp();
  },
  'select-imaging': (target) => {
    clientState.clinical.selectedImagingId = target.dataset.imgId ?? null;
    renderApp();
  },
  'pick-upd-file': () => {
    document.getElementById('upd-file-input')?.click();
  },
  'remove-draft-att': (target) => {
    const attId = target.dataset.attId;
    clientState.clinical.draftAttachments = clientState.clinical.draftAttachments.filter((a) => a.id !== attId);
    renderApp();
  },
  'preview-update-att': (target) => {
    const ctx = getCurrentPatientContext();
    const upd = ctx?.patient.clinicalUpdates.find((u) => u.id === target.dataset.updateId);
    const att = upd?.attachments.find((a) => a.id === target.dataset.attId);
    if (!att) return;
    clientState.clinical.previewAttachment = att;
    clientState.ui.modal = 'preview_attachment';
    renderModalRoot();
  },
  'edit-update': (target) => {
    const ctx = getCurrentPatientContext();
    const upd = ctx?.patient.clinicalUpdates.find((u) => u.id === target.dataset.updateId);
    if (!upd || !isOwnedUpdate(upd)) return;
    clientState.clinical.editingUpdateId = upd.id;
    clientState.clinical.draftNoteHtml = upd.noteHtml || escapeHtml(upd.note).replace(/\n/g, '<br>');
    clientState.clinical.draftAttachments = upd.attachments.map((a) => ({ ...a }));
    clientState.clinical.selectedNoteAuthor = upd.author;
    clientState.clinical.noteAuthorError = '';
    renderApp();
    focusJournalComposer();
  },
  'cancel-edit-update': () => {
    clientState.clinical.editingUpdateId = null;
    clientState.clinical.draftNoteHtml = '';
    clientState.clinical.draftAttachments = [];
    clientState.clinical.selectedNoteAuthor = '';
    clientState.clinical.noteAuthorError = '';
    renderApp();
  },
  'delete-update': async (target) => {
    const ctx = getCurrentPatientContext();
    const updateId = target.dataset.updateId;
    if (!ctx || !updateId || !confirm('Supprimer cet avis du journal clinique ?')) return;
    await api.deleteClinicalUpdate(ctx.patient.id, updateId);
    if (clientState.clinical.editingUpdateId === updateId) {
      clientState.clinical.editingUpdateId = null;
      clientState.clinical.draftNoteHtml = '';
      clientState.clinical.draftAttachments = [];
    }
    await refreshWorkspace();
    showToast('Avis supprimé du journal clinique.');
  }
};

export function handleRoomServiceSelectChange(select: HTMLSelectElement): void {
  const srv = clientState.workspace.services.find((s) => s.id === select.value);
  const roomTargetId = select.dataset.roomTarget;
  const roomEl = roomTargetId ? document.getElementById(roomTargetId) as HTMLSelectElement | null : null;
  if (!srv || !roomEl) return;
  const occupied = new Set(srv.patients.map((p) => p.bed));
  const options = srv.rooms.map((r) => ({
    value: r,
    label: occupied.has(r) ? `${r} (Occupé)` : r,
    disabled: occupied.has(r)
  }));
  setSelectOptions(roomEl, options);
  const firstFree = options.find((o) => !o.disabled);
  if (firstFree) roomEl.value = firstFree.value;
}

export async function handleUpdateFilesSelected(input: HTMLInputElement): Promise<void> {
  const files = await readAttachmentFiles(Array.from(input.files ?? []), {
    idPrefix: 'att',
    classify: (lower, isPdf) => (lower.includes('ecg') ? 'ECG' : isPdf ? 'Document PDF' : 'Image clinique')
  });
  clientState.clinical.draftAttachments.push(...files);
  renderApp();
}

export const patientChangeHandlers: Record<string, (target: HTMLElement) => Promise<void> | void> = {
  'rich-font-select': (el) => {
    if (el instanceof HTMLSelectElement && el.value) execRichCommand('fontName', el.value);
  },
  'rich-size-select': (el) => {
    if (el instanceof HTMLSelectElement) execRichCommand('fontSize', el.value);
  },
  'rich-color-picker': (el) => {
    if (el instanceof HTMLInputElement) execRichCommand('foreColor', el.value);
  },
  'note-author-select': (el) => {
    if (el instanceof HTMLSelectElement) {
      clientState.clinical.selectedNoteAuthor = el.value;
      clientState.clinical.noteAuthorError = '';
    }
  },
  'only-abnormal-chk': (el) => {
    if (el instanceof HTMLInputElement) {
      clientState.clinical.onlyAbnormal = el.checked;
      renderApp();
    }
  },
  'upd-file-input': (el) => {
    if (el instanceof HTMLInputElement) return handleUpdateFilesSelected(el);
  }
};

export function handleSearchInput(input: HTMLInputElement): void {
  const raw = input.value;
  clientState.nav.searchQuery = raw;
  clientState.nav.view = raw.trim().length > 0 ? 'search' : 'home';
  renderApp();
  const el = document.getElementById('search-input');
  if (el instanceof HTMLInputElement) {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }
}

export function handleEditorInput(target: HTMLElement): void {
  clientState.clinical.draftNoteHtml = target.innerHTML;
  saveEditorSelection();
}

export async function handleJournalComposerSubmit(): Promise<void> {
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  const editor = document.getElementById('new-update-editor');
  const note = editor ? editor.innerText.trim() : '';
  const rawHtml = editor ? editor.innerHTML : '';
  const noteHtml = note ? sanitizeRichHtml(rawHtml) : '';
  const attachments = clientState.clinical.draftAttachments;
  const wasEditing = Boolean(clientState.clinical.editingUpdateId);

  // Author selection is only required when creating a new note; edits keep the stored author.
  const author = wasEditing ? undefined : readFieldValue('note-author-select');
  if (!wasEditing && !author) {
    clientState.clinical.draftNoteHtml = rawHtml;
    clientState.clinical.selectedNoteAuthor = '';
    clientState.clinical.noteAuthorError = 'Veuillez sélectionner votre identité dans la liste des médecins avant d’enregistrer votre avis.';
    renderApp();
    document.getElementById('note-author-select')?.focus();
    return;
  }

  if (clientState.clinical.editingUpdateId) {
    await api.editClinicalUpdate(ctx.patient.id, clientState.clinical.editingUpdateId, {
      note,
      noteHtml,
      attachments
    });
    clientState.clinical.editingUpdateId = null;
  } else {
    await api.createClinicalUpdate(ctx.patient.id, {
      author: author ?? '',
      note,
      noteHtml,
      attachments
    });
  }

  clientState.clinical.draftNoteHtml = '';
  clientState.clinical.draftAttachments = [];
  clientState.clinical.selectedNoteAuthor = '';
  clientState.clinical.noteAuthorError = '';
  await refreshWorkspace();
  showToast(wasEditing ? 'Avis modifié dans le journal clinique.' : 'Avis enregistré dans le journal clinique.');
}

export async function handleNewPatientSubmit(): Promise<void> {
  const sourceMsgId = clientState.nav.newPatientPrefill?.sourceMsgId;
  const ageRaw = readFieldValue('np-age').trim();
  const age = ageRaw ? Number(ageRaw) : 50;
  const weightRaw = readFieldValue('np-weight').trim().replace(',', '.');
  const weightKg = weightRaw ? Number(weightRaw) : undefined;
  const allergies = readFieldValue('np-allergies').trim();
  const res = await api.createPatient({
    lastName: readFieldValue('np-last'),
    firstName: readFieldValue('np-first'),
    sex: (readFieldValue('np-sex') === 'F' ? 'F' : 'H') as SexCode,
    age: Number.isFinite(age) && age > 0 ? age : 50,
    ...(Number.isFinite(weightKg) && (weightKg as number) > 0 ? { weightKg: weightKg as number } : {}),
    ...(allergies ? { allergies } : {}),
    status: parsePatientStatus(readFieldValue('np-status')),
    serviceId: readFieldValue('np-service'),
    bed: readFieldValue('np-room'),
    dx: readFieldValue('np-dx'),
    ...(sourceMsgId ? { whatsappMsgId: sourceMsgId } : {})
  });
  clientState.ui.modal = null;
  clientState.nav.newPatientPrefill = null;
  await refreshWorkspace();
  clientState.nav.view = 'patient';
  clientState.nav.selectedServiceId = res.serviceId;
  clientState.nav.selectedPatientId = res.patient.id;
  clientState.nav.activeTab = res.patient.labs.length > 0 ? 'labs' : 'updates';
  markPatientRecentlyConsulted(res.patient.id);
  if (sourceMsgId && res.patient.labs.length > 0) {
    showToast(`Dossier créé : ${res.patient.name} · bilan biologique importé automatiquement !`);
  } else if (sourceMsgId) {
    showToast(`Dossier créé : ${res.patient.name} (bilan PDF scanné/illisible sans clé OCR IA dans Staff Médical).`);
  } else {
    showToast(`Dossier créé : ${res.patient.name}`);
  }
}

export async function handleHomeTodoSubmit(): Promise<void> {
  const text = readFieldValue('home-todo-input').trim();
  if (!text) return;
  const select = typeof document !== 'undefined' ? document.getElementById('home-todo-patient') as HTMLSelectElement | null : null;
  const patientId = select?.value?.trim() || '';
  const selectedOption = select?.selectedOptions?.[0];
  const serviceId = selectedOption?.dataset.serviceId || '';
  const patientLabel = selectedOption?.dataset.label || selectedOption?.textContent?.trim() || '';
  clientState.home.todos.unshift({
    id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text,
    done: false,
    createdAt: Date.now(),
    ...(patientId ? { patientId, serviceId, patientLabel } : {})
  });
  clientState.home.todos = clientState.home.todos.slice(0, 30);
  saveHomeTodos();
  renderApp();
}

export async function handleNewAlertSubmit(): Promise<void> {
  await api.createAlert({
    patientId: readFieldValue('ma-patient'),
    severity: parseAlertSeverity(readFieldValue('ma-severity')),
    message: readFieldValue('ma-message')
  });
  clientState.ui.modal = null;
  await refreshWorkspace();
  showToast('Alerte ajoutée en haut à droite.');
}

export async function handleNewLabSubmit(): Promise<void> {
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  const values: Record<string, number> = {};
  for (const def of PARAM_DEFS) {
    const raw = readFieldValue(`mlab-${def.code}`).trim().replace(',', '.');
    if (raw !== '' && !Number.isNaN(Number(raw))) values[def.code] = Number(raw);
  }
  await api.createLab(ctx.patient.id, readFieldValue('mlab-label'), values);
  clientState.ui.modal = null;
  await refreshWorkspace();
  clientState.nav.activeTab = 'labs';
  showToast('Nouveau bilan ajouté.');
}

export async function handleTransferSubmit(): Promise<void> {
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  const res = await api.transferPatient(
    ctx.patient.id,
    readFieldValue('tr-service'),
    readFieldValue('tr-room')
  );
  clientState.ui.modal = null;
  await refreshWorkspace();
  clientState.nav.selectedServiceId = res.serviceId;
  showToast('Malade transféré.');
}

export async function handleDischargeSubmit(): Promise<void> {
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  const res = await api.dischargePatient(
    ctx.patient.id,
    readFieldValue('dis-reason'),
    readFieldValue('dis-note')
  );
  clientState.ui.modal = null;
  await refreshWorkspace();
  clientState.nav.view = 'service';
  clientState.nav.selectedServiceId = res.serviceId;
  showToast('Séjour clôturé et archivé.');
}

export async function handleNewImagingSubmit(): Promise<void> {
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  const res = await api.createImaging(ctx.patient.id, {
    modality: parseImagingModality(readFieldValue('mimg-mod')),
    date: readFieldValue('mimg-date'),
    author: readFieldValue('mimg-author'),
    title: readFieldValue('mimg-title'),
    indication: readFieldValue('mimg-indication'),
    conclusion: readFieldValue('mimg-conclusion'),
    findings: readFieldValue('mimg-findings')
  });
  clientState.ui.modal = null;
  await refreshWorkspace();
  clientState.nav.activeTab = 'imaging';
  clientState.clinical.imagingModalityFilter = 'Toutes';
  clientState.clinical.selectedImagingId = res.report.id;
  showToast('Compte rendu d’imagerie ajouté.');
}
