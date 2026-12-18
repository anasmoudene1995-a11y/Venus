import { PARAM_DEFS } from '../../shared/labParams.js';
import type { AlertSeverity, ImagingModality, PatientStatus, SexCode } from '../../shared/types.js';
import { api } from '../api.js';
import { escapeHtml, readFileAsDataUrl, sanitizeRichHtml, setSelectOptions } from '../dom.js';
import {
  clientState,
  getCurrentPatientContext,
  getCurrentUserName,
  parseModalKind,
  type ActionHandler,
  type PatientTab
} from '../state.js';
import { refreshWorkspace, renderApp, renderModalRoot, showToast } from './renderController.js';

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
    renderApp();
  },
  'open-modal': (target) => {
    clientState.nav.newPatientDefaultServiceId = null;
    clientState.ui.modal = parseModalKind(target.dataset.modal);
    renderModalRoot();
  },
  'open-new-patient-service': (target) => {
    clientState.nav.newPatientDefaultServiceId = target.dataset.serviceId ?? null;
    clientState.ui.modal = 'new_patient';
    renderModalRoot();
  },
  'close-modal': () => {
    clientState.ui.modal = null;
    renderModalRoot();
  },
  'open-alert': (target) => {
    const tType = target.dataset.targetType;
    if (tType === 'patient') {
      clientState.nav.view = 'patient';
      clientState.nav.selectedServiceId = target.dataset.serviceId ?? 'reanimation';
      clientState.nav.selectedPatientId = target.dataset.patientId ?? 'r1';
      clientState.nav.activeTab = 'labs';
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
    if (!upd || upd.author.trim().toLowerCase() !== getCurrentUserName().toLowerCase()) return;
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
  setSelectOptions(roomEl, srv.rooms.map((r) => ({ value: r, label: r })));
}

export async function handleUpdateFilesSelected(input: HTMLInputElement): Promise<void> {
  const files = Array.from(input.files ?? []);
  for (const file of files) {
    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const dataUrl = await readFileAsDataUrl(file);
    clientState.clinical.draftAttachments.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      kind: lower.includes('ecg') ? 'ECG' : isPdf ? 'Document PDF' : 'Image clinique',
      mime: file.type || (isPdf ? 'application/pdf' : 'image/*'),
      dataUrl
    });
  }
  renderApp();
}

export async function handleJournalComposerSubmit(): Promise<void> {
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  const editor = document.getElementById('new-update-editor');
  const note = editor ? editor.innerText.trim() : '';
  const rawHtml = editor ? editor.innerHTML : '';
  const author = (document.getElementById('note-author-select') as HTMLSelectElement | null)?.value ?? '';

  if (!author) {
    clientState.clinical.draftNoteHtml = rawHtml;
    clientState.clinical.selectedNoteAuthor = '';
    clientState.clinical.noteAuthorError = 'Veuillez sélectionner votre identité dans la liste des médecins avant d’enregistrer votre avis.';
    renderApp();
    document.getElementById('note-author-select')?.focus();
    return;
  }

  const payload = {
    author,
    note,
    noteHtml: note ? sanitizeRichHtml(rawHtml) : '',
    attachments: clientState.clinical.draftAttachments
  };

  const wasEditing = Boolean(clientState.clinical.editingUpdateId);
  if (clientState.clinical.editingUpdateId) {
    await api.editClinicalUpdate(ctx.patient.id, clientState.clinical.editingUpdateId, payload);
    clientState.clinical.editingUpdateId = null;
  } else {
    await api.createClinicalUpdate(ctx.patient.id, payload);
  }

  clientState.clinical.draftNoteHtml = '';
  clientState.clinical.draftAttachments = [];
  clientState.clinical.selectedNoteAuthor = '';
  clientState.clinical.noteAuthorError = '';
  await refreshWorkspace();
  showToast(wasEditing ? 'Avis modifié dans le journal clinique.' : 'Avis enregistré dans le journal clinique.');
}

export async function handleNewPatientSubmit(): Promise<void> {
  const res = await api.createPatient({
    lastName: (document.getElementById('np-last') as HTMLInputElement).value,
    firstName: (document.getElementById('np-first') as HTMLInputElement).value,
    sex: ((document.getElementById('np-sex') as HTMLSelectElement).value === 'F' ? 'F' : 'H') as SexCode,
    age: Number((document.getElementById('np-age') as HTMLInputElement).value),
    status: (document.getElementById('np-status') as HTMLSelectElement).value as PatientStatus,
    serviceId: (document.getElementById('np-service') as HTMLSelectElement).value,
    bed: (document.getElementById('np-room') as HTMLSelectElement).value,
    dx: (document.getElementById('np-dx') as HTMLInputElement).value
  });
  clientState.ui.modal = null;
  await refreshWorkspace();
  clientState.nav.view = 'patient';
  clientState.nav.selectedServiceId = res.serviceId;
  clientState.nav.selectedPatientId = res.patient.id;
  clientState.nav.activeTab = 'updates';
  showToast(`Dossier créé : ${res.patient.name}`);
}

export async function handleNewAlertSubmit(): Promise<void> {
  await api.createAlert({
    patientId: (document.getElementById('ma-patient') as HTMLSelectElement).value,
    severity: (document.getElementById('ma-severity') as HTMLSelectElement).value as AlertSeverity,
    message: (document.getElementById('ma-message') as HTMLTextAreaElement).value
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
    const inp = document.getElementById(`mlab-${def.code}`) as HTMLInputElement | null;
    const raw = inp?.value.trim().replace(',', '.') ?? '';
    if (raw !== '' && !Number.isNaN(Number(raw))) values[def.code] = Number(raw);
  }
  await api.createLab(ctx.patient.id, (document.getElementById('mlab-label') as HTMLInputElement).value, values);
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
    (document.getElementById('tr-service') as HTMLSelectElement).value,
    (document.getElementById('tr-room') as HTMLSelectElement).value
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
    (document.getElementById('dis-reason') as HTMLSelectElement).value,
    (document.getElementById('dis-note') as HTMLTextAreaElement).value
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
    modality: (document.getElementById('mimg-mod') as HTMLSelectElement).value as ImagingModality,
    date: (document.getElementById('mimg-date') as HTMLInputElement).value,
    author: (document.getElementById('mimg-author') as HTMLInputElement).value,
    title: (document.getElementById('mimg-title') as HTMLInputElement).value,
    indication: (document.getElementById('mimg-indication') as HTMLInputElement).value,
    conclusion: (document.getElementById('mimg-conclusion') as HTMLTextAreaElement).value,
    findings: (document.getElementById('mimg-findings') as HTMLTextAreaElement).value
  });
  clientState.ui.modal = null;
  await refreshWorkspace();
  clientState.nav.activeTab = 'imaging';
  clientState.clinical.imagingModalityFilter = 'Toutes';
  clientState.clinical.selectedImagingId = res.report.id;
  showToast('Compte rendu d’imagerie ajouté.');
}
