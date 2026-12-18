import { api } from '../api.js';
import { escapeHtml } from '../dom.js';
import { clientState } from '../state.js';
import type { ActionHandler } from './authController.js';
import { refreshWorkspace, renderApp, showToast } from './renderController.js';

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
    await api.simulateWhatsApp();
    await refreshWorkspace();
    showToast('Nouveau bilan reçu depuis WhatsApp.');
  },
  'wa-select-queue': (target) => {
    clientState.whatsapp.selectedQueueId = target.dataset.queueId ?? null;
    clientState.whatsapp.showRawText = false;
    renderApp();
  },
  'wa-toggle-raw': () => {
    clientState.whatsapp.showRawText = !clientState.whatsapp.showRawText;
    renderApp();
  },
  'wa-reject': async (target) => {
    const qId = target.dataset.queueId;
    if (!qId) return;
    await api.rejectWhatsAppItem(qId);
    await refreshWorkspace();
    showToast('Message retiré de la file.');
  },
  'wa-validate': async (target) => {
    const qId = target.dataset.queueId;
    const item = clientState.whatsapp.data.queue.find((q) => q.id === qId);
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
  }
};

export async function handleWhatsAppDiscussionToggle(target: HTMLElement): Promise<void> {
  const dId = target.dataset.discussionId;
  const checked = (target as HTMLInputElement).checked;
  const disc = clientState.whatsapp.data.discussions.find((d) => d.id === dId);
  if (disc) disc.checked = checked;
  const selectedIds = clientState.whatsapp.data.discussions.filter((d) => d.checked).map((d) => d.id);
  clientState.whatsapp.data = await api.saveWhatsAppDiscussions(selectedIds);
  renderApp();
}

export function handleWhatsAppMatchChange(select: HTMLSelectElement): void {
  const { whatsapp } = clientState;
  const item = whatsapp.data.queue.find((q) => q.id === whatsapp.selectedQueueId) ?? whatsapp.data.queue[0];
  if (!item) return;
  const val = select.value;
  item.createNewMode = val === '__new__';
  item.matchedPatientId = val === '__new__' ? '' : val;
  renderApp();
}

export function handleWhatsAppServiceChange(select: HTMLSelectElement): void {
  const { whatsapp, workspace } = clientState;
  const item = whatsapp.data.queue.find((q) => q.id === whatsapp.selectedQueueId) ?? whatsapp.data.queue[0];
  if (!item) return;
  item.newServiceId = select.value;
  const srv = workspace.services.find((s) => s.id === item.newServiceId);
  if (srv && srv.rooms[0]) item.newBed = srv.rooms[0];
  renderApp();
}
