import type { PatientStatus, SexCode, WhatsAppQueueItem } from '../../shared/types.js';
import { getValueFlagForUnit } from '../../shared/labParams.js';
import { isExcludedDoctorOrHeader } from '../../shared/patientName.js';
import { api } from '../api.js';
import { escapeHtml } from '../dom.js';
import { clientState, getDisplayQueueItem, type ActionHandler } from '../state.js';
import { refreshWorkspace, renderApp, showToast } from './renderController.js';

function getCurrentQueueItem(): WhatsAppQueueItem | undefined {
  return getDisplayQueueItem() ?? undefined;
}

const WHATSAPP_NEW_TEXT_FIELDS = [
  ['wa-new-last', 'newLastName'],
  ['wa-new-first', 'newFirstName'],
  ['wa-new-age', 'newAge'],
  ['wa-new-srv', 'newServiceId'],
  ['wa-new-bed', 'newBed'],
  ['wa-new-dx', 'newDx']
] as const;

function readElementValue(id: string): string | undefined {
  const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
  return el ? el.value : undefined;
}

/** Reads form inputs into a draft patch; the canonical queue item is never mutated here. */
function readDraftPatch(item: WhatsAppQueueItem): Partial<WhatsAppQueueItem> {
  const patch: Partial<WhatsAppQueueItem> = {};
  if (typeof document === 'undefined') return patch;
  patch.values = item.values.map((v, idx) => {
    const nameInp = document.querySelector<HTMLInputElement>(`input[data-wa-name-idx="${idx}"]`);
    const valInp = document.querySelector<HTMLInputElement>(`input[data-wa-val-idx="${idx}"]`);
    const unitInp = document.querySelector<HTMLInputElement>(`input[data-wa-unit-idx="${idx}"]`);
    const name = nameInp ? nameInp.value : v.name;
    const value = valInp ? valInp.value : v.value;
    const unit = unitInp ? unitInp.value : v.unit;
    const flag = getValueFlagForUnit(v.code, value, unit);
    return { ...v, name, value, unit, flag };
  });
  if (item.createNewMode) {
    const fields: Record<string, unknown> = {};
    for (const [id, key] of WHATSAPP_NEW_TEXT_FIELDS) {
      const val = readElementValue(id);
      if (val === undefined) continue;
      if (key === 'newAge' && val.trim() !== '') {
        const parsedAge = Number(val);
        fields[key] = Number.isFinite(parsedAge) && parsedAge < 0 ? '0' : val;
      } else {
        fields[key] = val;
      }
    }
    const sex = readElementValue('wa-new-sex');
    if (sex === 'H' || sex === 'F') fields.newSex = sex;
    const status = readElementValue('wa-new-status');
    if (status === 'stable' || status === 'vigilance' || status === 'critique') fields.newStatus = status;
    Object.assign(patch, fields);
  }
  return patch;
}

function syncDraftWhatsAppInputs(item: WhatsAppQueueItem | undefined): void {
  if (!item) return;
  clientState.whatsapp.drafts[item.id] = {
    ...(clientState.whatsapp.drafts[item.id] ?? {}),
    ...readDraftPatch(item)
  };
}

let waPollTimer: ReturnType<typeof setInterval> | null = null;

function stopWhatsAppPolling(): void {
  if (waPollTimer) {
    clearInterval(waPollTimer);
    waPollTimer = null;
  }
}

function startWhatsAppPolling(): void {
  stopWhatsAppPolling();
  waPollTimer = setInterval(() => {
    if (clientState.nav.view !== 'whatsapp' || !clientState.auth.authenticated) {
      stopWhatsAppPolling();
      return;
    }
    void api.getWhatsAppState().then((wa) => {
      const prevStep = clientState.whatsapp.data.waStep;
      const prevQr = clientState.whatsapp.data.qrDataUrl;
      const prevStatus = clientState.whatsapp.data.bridgeStatus;
      clientState.whatsapp.data = wa;
      if (wa.bridgeStatus === 'connected' || wa.bridgeStatus === 'disconnected' || wa.bridgeStatus === 'error') {
        stopWhatsAppPolling();
      }
      if (wa.waStep !== prevStep || wa.qrDataUrl !== prevQr || wa.bridgeStatus !== prevStatus) {
        renderApp();
      }
    }).catch(() => {
      stopWhatsAppPolling();
    });
  }, 2500);
}

async function loadWhatsAppHistory(): Promise<void> {
  try {
    const res = await api.getWhatsAppHistory();
    clientState.whatsapp.history = res.messages;
  } catch {
    // Keep existing history visible if fetch fails.
  }
}

function parsePatientNameFromFile(filename: string, fallbackText: string): { lastName: string; firstName: string } {
  const source = (filename || fallbackText || '').replace(/\.[^.]+$/, '');
  const cleaned = source
    .replace(/\[.*?\]/g, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/\s+\d+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const parts = cleaned.split(' ').filter(Boolean);
  return {
    lastName: (parts[0] ?? '').toUpperCase(),
    firstName: parts.slice(1).join(' ')
  };
}

async function openWhatsAppMediaPreview(msgId: string, filename: string, fileType: 'PDF' | 'Image'): Promise<void> {
  if (fileType === 'PDF') {
    // Pass the base64 JSON endpoint directly to pdfjs-dist (fetch JSON -> atob -> Uint8Array -> canvas).
    // Never exposes application/pdf or Content-Disposition, so IDM cannot intercept it.
    clientState.clinical.previewAttachment = {
      id: msgId,
      name: filename || 'Document PDF',
      kind: 'PDF',
      mime: 'application/pdf',
      dataUrl: `/api/whatsapp/media/${encodeURIComponent(msgId)}?format=json`
    };
    clientState.ui.modal = 'preview_attachment';
    renderApp();
    return;
  }

  const mediaHref = `/api/whatsapp/media/${encodeURIComponent(msgId)}?raw=1`;
  try {
    const res = await fetch(mediaHref, { credentials: 'same-origin' });
    if (!res.ok) throw new Error('media_fetch_failed');
    const rawBlob = await res.blob();
    const mime = rawBlob.type && rawBlob.type !== 'application/octet-stream'
      ? rawBlob.type
      : 'image/jpeg';
    const blob = new Blob([rawBlob], { type: mime });
    const dataUrl = URL.createObjectURL(blob);
    clientState.clinical.previewAttachment = {
      id: msgId,
      name: filename || 'Image',
      kind: 'IMG',
      mime,
      dataUrl
    };
    clientState.ui.modal = 'preview_attachment';
    renderApp();
  } catch {
    showToast('Impossible d’ouvrir le document dans Venus.');
  }
}

function findQueueSourceMsgId(item: WhatsAppQueueItem): string | null {
  if (item.sourceMsgId) return item.sourceMsgId;
  const byPrefix = clientState.whatsapp.history.find((m) =>
    item.id.startsWith('wa-ext-') && m.id.startsWith(item.id.slice('wa-ext-'.length))
  );
  if (byPrefix) return byPrefix.id;
  const byFilename = clientState.whatsapp.history.find((m) => m.filename && m.filename === item.filename);
  return byFilename?.id ?? null;
}

function resolveDisplayNamesForItem(item: WhatsAppQueueItem): { lastName: string; firstName: string } {
  if (isExcludedDoctorOrHeader(item.newLastName) || isExcludedDoctorOrHeader(item.newFirstName)) {
    return parsePatientNameFromFile(item.filename, '');
  }
  return { lastName: item.newLastName, firstName: item.newFirstName };
}

export function handleWhatsAppHistorySearch(input: HTMLInputElement): void {
  clientState.whatsapp.historySearchQuery = input.value;
  renderApp();
  const el = document.getElementById('wa-history-search');
  if (el instanceof HTMLInputElement) {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }
}

export const whatsappActions: Record<string, ActionHandler> = {
  'open-whatsapp': async () => {
    clientState.nav.view = 'whatsapp';
    renderApp();
    try {
      const wa = await api.getWhatsAppState();
      clientState.whatsapp.data = wa;
      if (wa.waStep === 'ready') {
        await loadWhatsAppHistory();
      }
      renderApp();
      if (wa.waStep === 'qr' && (wa.bridgeStatus === 'connecting' || wa.bridgeStatus === 'qr')) {
        startWhatsAppPolling();
      }
    } catch {
      // Keep cached state visible if polling fails.
    }
  },
  'open-whatsapp-item': async (target) => {
    const queueId = target.dataset.queueId ?? null;
    clientState.nav.view = 'whatsapp';
    clientState.whatsapp.selectedQueueId = queueId;
    renderApp();
    try {
      const wa = await api.getWhatsAppState();
      clientState.whatsapp.data = wa;
      if (queueId && wa.queue.some((q) => q.id === queueId)) {
        clientState.whatsapp.selectedQueueId = queueId;
      }
      if (wa.waStep === 'ready') {
        await loadWhatsAppHistory();
      }
      renderApp();
      if (wa.waStep === 'qr' && (wa.bridgeStatus === 'connecting' || wa.bridgeStatus === 'qr')) {
        startWhatsAppPolling();
      }
    } catch {
      // Keep cached state visible if polling fails.
    }
  },
  'wa-preview-media': async (target) => {
    const msgId = target.dataset.msgId;
    const msg = clientState.whatsapp.history.find((m) => m.id === msgId);
    if (!msg) return;
    await openWhatsAppMediaPreview(msg.id, msg.filename, msg.fileType === 'PDF' ? 'PDF' : 'Image');
  },
  'wa-preview-queue-media': async (target) => {
    const qId = target.dataset.queueId;
    const item = getDisplayQueueItem(qId);
    if (!item) return;
    const msgId = findQueueSourceMsgId(item);
    if (!msgId) {
      showToast('Aperçu indisponible : aucun fichier WhatsApp source associé à ce bilan.');
      return;
    }
    await openWhatsAppMediaPreview(msgId, item.filename, item.fileType);
  },
  'wa-set-new-status': (target) => {
    const item = getCurrentQueueItem();
    const raw = target.dataset.status;
    if (!item || (raw !== 'stable' && raw !== 'vigilance' && raw !== 'critique')) return;
    syncDraftWhatsAppInputs(item);
    clientState.whatsapp.drafts[item.id] = {
      ...(clientState.whatsapp.drafts[item.id] ?? {}),
      newStatus: raw as PatientStatus
    };
    renderApp();
  },
  'wa-extract-msg': async (target) => {
    const msgId = target.dataset.msgId;
    if (!msgId) return;
    showToast('Extraction automatique du bilan en cours…');
    const res = await api.extractWhatsAppMessage(msgId);
    clientState.whatsapp.data = res.whatsapp;
    clientState.whatsapp.selectedQueueId = res.item.id;
    clientState.whatsapp.leftTab = 'queue';
    await loadWhatsAppHistory();
    await refreshWorkspace();
    const via = res.method === 'ai' ? 'OCR IA' : 'PDF';
    showToast(`${res.valueCount} paramètre(s) extrait(s) automatiquement (${via}) — prêt à valider !`);
  },
  'wa-create-patient-from-msg': (target) => {
    const msgId = target.dataset.msgId;
    const msg = clientState.whatsapp.history.find((m) => m.id === msgId);
    const { lastName, firstName } = parsePatientNameFromFile(msg?.filename ?? '', msg?.text ?? '');
    clientState.nav.newPatientPrefill = {
      lastName,
      firstName,
      dx: msg?.filename ? `Document reçu via WhatsApp (${msg.filename})` : '',
      sourceMsgId: msg?.id
    };
    clientState.ui.modal = 'new_patient';
    renderApp();
  },
  'wa-sync-history': async () => {
    clientState.whatsapp.data = await api.syncWhatsAppHistory();
    await loadWhatsAppHistory();
    await refreshWorkspace();
    showToast(`Historique synchronisé · ${clientState.whatsapp.history.length} message(s) récupéré(s).`);
  },
  'wa-connect': async () => {
    const wa = await api.connectWhatsApp();
    clientState.whatsapp.data = wa;
    renderApp();
    if (wa.bridgeStatus === 'connecting' || wa.bridgeStatus === 'qr') {
      startWhatsAppPolling();
    }
  },
  'wa-refresh-chats': async () => {
    clientState.whatsapp.data = await api.refreshWhatsAppChats();
    showToast('Liste des discussions WhatsApp actualisée.');
  },
  'wa-pair': async () => {
    stopWhatsAppPolling();
    clientState.whatsapp.data = await api.pairWhatsApp();
    renderApp();
  },
  'wa-confirm': async () => {
    const selectedIds = clientState.whatsapp.data.discussions.filter((d) => d.checked).map((d) => d.id);
    clientState.whatsapp.data = await api.confirmWhatsApp(selectedIds);
    await loadWhatsAppHistory();
    renderApp();
    showToast(`WhatsApp connecté · ${clientState.whatsapp.history.length} message(s) importé(s).`);
  },
  'wa-reopen-chats': async () => {
    clientState.whatsapp.data = await api.reopenWhatsAppChatSelection();
    renderApp();
  },
  'wa-disconnect': async () => {
    stopWhatsAppPolling();
    clientState.whatsapp.data = await api.disconnectWhatsApp();
    showToast('Session WhatsApp déconnectée.');
  },
  'wa-simulate': async () => {
    const res = await api.simulateWhatsApp();
    clientState.whatsapp.data = res.whatsapp;
    clientState.whatsapp.selectedQueueId = res.item.id;
    await refreshWorkspace();
    showToast('Nouveau bilan reçu depuis WhatsApp.');
  },
  'wa-select-queue': (target) => {
    clientState.whatsapp.selectedQueueId = target.dataset.queueId ?? null;
    clientState.whatsapp.showRawText = false;
    clientState.whatsapp.leftTab = 'queue';
    renderApp();
  },
  'wa-set-left-tab': (target) => {
    const tab = target.dataset.tab;
    if (tab !== 'queue' && tab !== 'history') return;
    clientState.whatsapp.leftTab = tab;
    renderApp();
  },
  'wa-add-param': () => {
    const item = getCurrentQueueItem();
    if (!item) return;
    syncDraftWhatsAppInputs(item);
    const updated = getCurrentQueueItem();
    if (!updated) return;
    clientState.whatsapp.drafts[item.id] = {
      ...(clientState.whatsapp.drafts[item.id] ?? {}),
      values: [
        ...updated.values,
        {
          code: `custom_${Date.now()}`,
          name: '',
          value: '',
          unit: '',
          flag: 'check',
          converted: false
        }
      ]
    };
    renderApp();
  },
  'wa-remove-param': (target) => {
    const item = getCurrentQueueItem();
    const idx = Number(target.dataset.paramIdx);
    if (!item || !Number.isInteger(idx) || idx < 0) return;
    syncDraftWhatsAppInputs(item);
    const updated = getCurrentQueueItem();
    if (!updated) return;
    clientState.whatsapp.drafts[item.id] = {
      ...(clientState.whatsapp.drafts[item.id] ?? {}),
      values: updated.values.filter((_, i) => i !== idx)
    };
    renderApp();
  },
  'wa-toggle-raw': () => {
    syncDraftWhatsAppInputs(getCurrentQueueItem());
    clientState.whatsapp.showRawText = !clientState.whatsapp.showRawText;
    renderApp();
  },
  'wa-reject': async (target) => {
    const qId = target.dataset.queueId;
    if (!qId) return;
    const res = await api.rejectWhatsAppItem(qId);
    clientState.whatsapp.data = res.whatsapp;
    clientState.whatsapp.selectedQueueId = res.whatsapp.queue[0]?.id ?? null;
    await refreshWorkspace();
    showToast('Message retiré de la file.');
  },
  'wa-validate': async (target) => {
    const qId = target.dataset.queueId;
    if (!qId || !clientState.whatsapp.data.queue.some((q) => q.id === qId)) return;

    syncDraftWhatsAppInputs(getDisplayQueueItem(qId) ?? undefined);
    const item = getDisplayQueueItem(qId);
    if (!item) return;
    const safeNames = resolveDisplayNamesForItem(item);
    const rawAgeNum = Number(item.newAge);
    const safeAge = item.newAge.trim() !== '' && Number.isFinite(rawAgeNum) && rawAgeNum < 0 ? '0' : item.newAge;
    const res = await api.validateWhatsAppItem(qId, {
      createNewMode: item.createNewMode,
      matchedPatientId: item.matchedPatientId,
      newLastName: safeNames.lastName,
      newFirstName: safeNames.firstName,
      newSex: (item.newSex === 'F' ? 'F' : 'H') as SexCode,
      newAge: safeAge,
      ...(item.newStatus ? { newStatus: item.newStatus } : {}),
      newServiceId: item.newServiceId,
      newBed: item.newBed,
      newDx: item.newDx,
      values: item.values.map((v) => ({ code: v.code, value: v.value }))
    });

    delete clientState.whatsapp.drafts[qId];
    await refreshWorkspace();
    const actionLink = `<button type="button" data-action="select-patient" data-service-id="${escapeHtml(res.serviceId)}" data-patient-id="${escapeHtml(res.patient.id)}" data-tab="labs" class="ml-2 underline font-bold cursor-pointer">Ouvrir sa fiche →</button>`;
    showToast(`Bilan enregistré dans le dossier de ${res.patient.name}.`, actionLink);
  }
};

export async function handleWhatsAppDiscussionToggle(target: HTMLElement): Promise<void> {
  const dId = target.dataset.discussionId;
  const checked = (target as HTMLInputElement).checked;
  const disc = clientState.whatsapp.data.discussions.find((d) => d.id === dId);
  const previousChecked = disc?.checked;
  if (disc) disc.checked = checked;
  const selectedIds = clientState.whatsapp.data.discussions.filter((d) => d.checked).map((d) => d.id);
  try {
    clientState.whatsapp.data = await api.saveWhatsAppDiscussions(selectedIds);
    renderApp();
  } catch (err) {
    if (disc && previousChecked !== undefined) disc.checked = previousChecked;
    renderApp();
    throw err;
  }
}

export const whatsappChangeHandlers: Record<string, (target: HTMLElement) => Promise<void> | void> = {
  'wa-patient-match': (el) => handleWhatsAppMatchChange(el as HTMLSelectElement),
  'wa-new-srv': (el) => handleWhatsAppServiceChange(el as HTMLSelectElement)
};

export function handleWhatsAppMatchChange(select: HTMLSelectElement): void {
  const item = getCurrentQueueItem();
  if (!item) return;
  syncDraftWhatsAppInputs(item);
  const val = select.value;
  clientState.whatsapp.drafts[item.id] = {
    ...(clientState.whatsapp.drafts[item.id] ?? {}),
    createNewMode: val === '__new__',
    matchedPatientId: val === '__new__' ? '' : val
  };
  renderApp();
}

export function handleWhatsAppServiceChange(select: HTMLSelectElement): void {
  const item = getCurrentQueueItem();
  if (!item) return;
  syncDraftWhatsAppInputs(item);
  const srv = clientState.workspace.services.find((s) => s.id === select.value);
  const occupied = new Set((srv?.patients ?? []).map((p) => p.bed));
  const firstFree = srv?.rooms.find((r) => !occupied.has(r)) ?? srv?.rooms[0];
  clientState.whatsapp.drafts[item.id] = {
    ...(clientState.whatsapp.drafts[item.id] ?? {}),
    newServiceId: select.value,
    ...(firstFree ? { newBed: firstFree } : {})
  };
  renderApp();
}
