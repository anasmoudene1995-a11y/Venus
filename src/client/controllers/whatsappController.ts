import type { SexCode, WhatsAppQueueItem } from '../../shared/types.js';
import { api } from '../api.js';
import { escapeHtml } from '../dom.js';
import { clientState, type ActionHandler } from '../state.js';
import { refreshWorkspace, renderApp, showToast } from './renderController.js';

function getCurrentQueueItem(): WhatsAppQueueItem | undefined {
  const { data, selectedQueueId } = clientState.whatsapp;
  return data.queue.find((q) => q.id === selectedQueueId) ?? data.queue[0];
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

function syncDraftNewPatientFields(item: WhatsAppQueueItem): void {
  for (const [id, key] of WHATSAPP_NEW_TEXT_FIELDS) {
    const val = readElementValue(id);
    if (val !== undefined) item[key] = val;
  }
  const sex = readElementValue('wa-new-sex');
  if (sex === 'H' || sex === 'F') item.newSex = sex;
}

function syncDraftWhatsAppInputs(item: WhatsAppQueueItem | undefined): void {
  if (!item || typeof document === 'undefined') return;
  item.values.forEach((v, idx) => {
    const inp = document.querySelector<HTMLInputElement>(`input[data-wa-val-idx="${idx}"]`);
    if (inp) v.value = inp.value;
  });
  if (item.createNewMode) syncDraftNewPatientFields(item);
}

export const whatsappActions: Record<string, ActionHandler> = {
  'open-whatsapp': () => {
    clientState.nav.view = 'whatsapp';
    renderApp();
  },
  'wa-pair': async () => {
    clientState.whatsapp.data = await api.pairWhatsApp();
    renderApp();
  },
  'wa-confirm': async () => {
    const selectedIds = clientState.whatsapp.data.discussions.filter((d) => d.checked).map((d) => d.id);
    clientState.whatsapp.data = await api.confirmWhatsApp(selectedIds);
    showToast(`WhatsApp connecté en permanence · ${selectedIds.length} discussion(s) surveillée(s).`);
  },
  'wa-edit-chats': async () => {
    clientState.whatsapp.data = await api.editWhatsAppChats();
    renderApp();
  },
  'wa-disconnect': async () => {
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
    const item = clientState.whatsapp.data.queue.find((q) => q.id === qId);
    if (!qId || !item) return;

    syncDraftWhatsAppInputs(item);
    const res = await api.validateWhatsAppItem(qId, {
      createNewMode: item.createNewMode,
      matchedPatientId: item.matchedPatientId,
      newLastName: item.newLastName,
      newFirstName: item.newFirstName,
      newSex: (item.newSex === 'F' ? 'F' : 'H') as SexCode,
      newAge: item.newAge,
      newServiceId: item.newServiceId,
      newBed: item.newBed,
      newDx: item.newDx,
      values: item.values.map((v) => ({ code: v.code, value: v.value }))
    });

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
  item.createNewMode = val === '__new__';
  item.matchedPatientId = val === '__new__' ? '' : val;
  renderApp();
}

export function handleWhatsAppServiceChange(select: HTMLSelectElement): void {
  const item = getCurrentQueueItem();
  if (!item) return;
  syncDraftWhatsAppInputs(item);
  item.newServiceId = select.value;
  const srv = clientState.workspace.services.find((s) => s.id === item.newServiceId);
  if (srv && srv.rooms[0]) item.newBed = srv.rooms[0];
  renderApp();
}
