import { AI_PROVIDERS, isStaffProviderId } from '../../shared/providers.js';
import type { AttachmentItem, StaffProviderId } from '../../shared/types.js';
import { ApiError, api } from '../api.js';
import { escapeHtml, readFieldChecked, readFieldValue, readFileAsDataUrl, setSelectOptions } from '../dom.js';
import { clientState, type ActionHandler } from '../state.js';
import { refreshWorkspace, renderApp, renderModalRoot, showToast } from './renderController.js';

function parseProviderId(raw: string | undefined, fallback: StaffProviderId = 'deepseek'): StaffProviderId {
  return isStaffProviderId(raw) ? raw : fallback;
}

export async function openStaffView(patientId?: string): Promise<void> {
  const { nav, staff } = clientState;
  if (patientId) staff.patientId = patientId;
  const pid = staff.patientId || 'r1';
  nav.view = 'staff';
  staff.setupProvider = staff.config.provider;
  renderApp();

  if (staff.config.configured && staff.config.hasApiKey) {
    try {
      const data = await api.getStaffChat(pid);
      staff.chats[pid] = data.messages;
      if (clientState.nav.view === 'staff' && (clientState.staff.patientId || 'r1') === pid) {
        renderApp();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Impossible de charger Staff Médical.');
    }
  }
}

function resolveStaffPromptText(input: HTMLInputElement | null, customPrompt?: string): string {
  const source = customPrompt === undefined ? (input?.value ?? '') : customPrompt;
  return source.trim();
}

function handleStaffSendFailure(
  pid: string,
  input: HTMLInputElement | null,
  raw: string,
  customPrompt: string | undefined,
  err: unknown
): void {
  if (err instanceof ApiError && err.messages) {
    clientState.staff.chats[pid] = err.messages;
  }
  if (input && customPrompt === undefined) {
    input.value = raw;
  }
  showToast(err instanceof Error ? err.message : 'Erreur IA.');
}

export async function sendStaffMessage(customPrompt?: string): Promise<void> {
  const { staff } = clientState;
  const pid = staff.patientId || 'r1';
  const input = document.getElementById('staff-chat-input') as HTMLInputElement | null;
  const raw = resolveStaffPromptText(input, customPrompt);
  const attachments = [...staff.draftAttachments];
  if (!raw && attachments.length === 0) return;

  staff.busy = true;
  if (input && customPrompt === undefined) input.value = '';
  renderApp();

  try {
    const res = await api.sendStaffChat(pid, raw, attachments);
    staff.chats[pid] = res.messages;
    staff.draftAttachments = [];
  } catch (err) {
    handleStaffSendFailure(pid, input, raw, customPrompt, err);
  } finally {
    staff.busy = false;
    renderApp();
    const feed = document.getElementById('staff-chat-feed');
    if (feed) feed.scrollTop = feed.scrollHeight;
  }
}

export const staffActions: Record<string, ActionHandler> = {
  'open-staff': () => openStaffView(),
  'setup-provider': (target) => {
    clientState.staff.setupProvider = parseProviderId(target.dataset.provider);
    clientState.staff.setupError = '';
    renderApp();
  },
  'toggle-setup-key': () => {
    clientState.staff.setupShowKey = !clientState.staff.setupShowKey;
    renderApp();
  },
  'toggle-modal-key': (target) => {
    const inp = document.getElementById('modal-api-key') as HTMLInputElement | null;
    if (!inp) return;
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    target.textContent = show ? 'Masquer' : 'Afficher';
  },
  'reset-staff-prompt': async () => {
    const res = await api.resetStaffPrompt();
    clientState.staff.config = res.config;
    showToast('Instructions Staff Médical réinitialisées par défaut.');
  },
  'clear-staff-key': async () => {
    const res = await api.clearStaffKey();
    clientState.staff.config = res.config;
    clientState.ui.modal = null;
    clientState.staff.setupProvider = res.config.provider;
    showToast('Clé API supprimée : veuillez reconfigurer l’agent IA avant utilisation.');
  },
  'pick-staff-file': () => {
    document.getElementById('staff-file-input')?.click();
  },
  'remove-staff-att': (target) => {
    clientState.staff.draftAttachments = clientState.staff.draftAttachments.filter((a) => a.id !== target.dataset.attId);
    renderApp();
  },
  'preview-staff-att': (target) => {
    const { staff, clinical, ui } = clientState;
    const msgId = target.dataset.msgId;
    const attId = target.dataset.attId;
    const list = !msgId
      ? staff.draftAttachments
      : (staff.chats[staff.patientId]?.find((m) => m.id === msgId)?.attachments ?? []);
    const att = list.find((a) => a.id === attId);
    if (!att) return;
    clinical.previewAttachment = att;
    ui.modal = 'preview_attachment';
    renderModalRoot();
  },
  'staff-quick-prompt': (target) => sendStaffMessage(target.dataset.prompt ?? ''),
  'copy-staff-journal': async (target) => {
    const msgId = target.dataset.msgId;
    const pid = clientState.staff.patientId;
    if (!msgId || !pid || pid === '__all__') return;
    const res = await api.copyStaffReplyToJournal(pid, msgId);
    await refreshWorkspace();
    showToast(
      'Synthèse copiée dans le Journal clinique.',
      `<button type="button" data-action="select-patient" data-service-id="${escapeHtml(res.serviceId)}" data-patient-id="${escapeHtml(res.patientId)}" data-tab="updates" class="ml-2 underline font-bold cursor-pointer">Ouvrir le journal →</button>`
    );
  }
};

export function handleModalProviderChange(select: HTMLSelectElement): void {
  const prov = parseProviderId(select.value, 'custom');
  const meta = AI_PROVIDERS[prov];
  const modelSel = document.getElementById('modal-model-select') as HTMLSelectElement | null;
  const wrap = document.getElementById('modal-custom-model-wrap');
  const urlInp = document.getElementById('modal-base-url') as HTMLInputElement | null;
  const keyInp = document.getElementById('modal-api-key') as HTMLInputElement | null;

  if (modelSel) {
    if (meta.models.length > 0) {
      modelSel.classList.remove('hidden');
      const opts = [
        ...meta.models.map((m) => ({ value: m, label: m })),
        { value: '__other__', label: 'Autre modèle…' }
      ];
      setSelectOptions(modelSel, opts, meta.defaultModel);
    } else {
      modelSel.classList.add('hidden');
      setSelectOptions(modelSel, []);
    }
  }
  const showCustom = meta.models.length === 0 || prov === 'custom';
  wrap?.classList.toggle('hidden', !showCustom);
  if (!showCustom) {
    const customInp = document.getElementById('modal-custom-model');
    if (customInp && 'value' in customInp) (customInp as HTMLInputElement).value = '';
  }
  if (urlInp) urlInp.value = meta.baseUrl;
  if (keyInp) keyInp.placeholder = meta.keyPlaceholder;
}

export const staffChangeHandlers: Record<string, (target: HTMLElement) => Promise<void> | void> = {
  'setup-model-select': (el) => {
    const isOther = el instanceof HTMLSelectElement && el.value === '__other__';
    document.getElementById('setup-custom-wrap')?.classList.toggle('hidden', !isOther);
    if (!isOther) {
      const customInp = document.getElementById('setup-custom-model');
      if (customInp instanceof HTMLInputElement) customInp.value = '';
    }
  },
  'modal-provider-select': (el) => {
    if (el instanceof HTMLSelectElement) handleModalProviderChange(el);
  },
  'modal-model-select': (el) => {
    const isOther = el instanceof HTMLSelectElement && el.value === '__other__';
    document.getElementById('modal-custom-model-wrap')?.classList.toggle('hidden', !isOther);
    if (!isOther) {
      const customInp = document.getElementById('modal-custom-model');
      if (customInp instanceof HTMLInputElement) customInp.value = '';
    }
  },
  'staff-patient-select': (el) => {
    if (el instanceof HTMLSelectElement) return openStaffView(el.value);
  },
  'staff-file-input': (el) => {
    if (el instanceof HTMLInputElement) return handleStaffFilesSelected(el);
  }
};

export async function handleStaffFilesSelected(input: HTMLInputElement): Promise<void> {
  const files = Array.from(input.files ?? []);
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
    clientState.staff.draftAttachments.push(att);
  }
  renderApp();
}

function resolveModelSelection(
  prov: StaffProviderId,
  presetVal: string,
  customVal: string,
  defaultModel: string
): string {
  if (prov === 'custom' || presetVal === '__other__') return customVal;
  return presetVal || defaultModel;
}

export async function handleStaffSetupSubmit(): Promise<void> {
  const { staff } = clientState;
  const prov = parseProviderId(staff.setupProvider);
  const meta = AI_PROVIDERS[prov];
  const presetVal = readFieldValue('setup-model-select').trim();
  const rawCustomVal = readFieldValue('setup-custom-model').trim();
  const customVal = prov === 'custom' || presetVal === '__other__' ? rawCustomVal : '';
  const model = resolveModelSelection(prov, presetVal, customVal, meta.defaultModel);
  const apiKey = readFieldValue('setup-api-key').trim();

  if (!model || !apiKey) {
    staff.setupError = !model
      ? 'Veuillez préciser le nom exact du modèle à utiliser.'
      : 'Veuillez saisir votre clé API avant d’activer Staff Médical.';
    renderApp();
    return;
  }

  staff.setupError = '';
  const res = await api.saveStaffConfig({
    provider: prov,
    model,
    customModel: customVal,
    apiKey,
    baseUrl: readFieldValue('setup-base-url').trim() || meta.baseUrl,
    anonymize: readFieldChecked('setup-anonymize-chk', true)
  });
  staff.config = res.config;
  await openStaffView(staff.patientId);
  showToast('Agent IA activé pour votre compte.');
}

export async function handleModalStaffPromptSubmit(): Promise<void> {
  const prov = parseProviderId(readFieldValue('modal-provider-select').trim(), clientState.staff.config.provider);
  const meta = AI_PROVIDERS[prov];
  const sel = document.getElementById('modal-model-select');
  const presetVal = sel instanceof HTMLSelectElement && !sel.classList.contains('hidden') ? sel.value.trim() : '';
  const rawCustomVal = readFieldValue('modal-custom-model').trim();
  const customVal = prov === 'custom' || presetVal === '__other__' ? rawCustomVal : '';
  const model = resolveModelSelection(prov, presetVal, customVal, meta.defaultModel);

  const res = await api.saveStaffConfig({
    provider: prov,
    model,
    customModel: customVal,
    apiKey: readFieldValue('modal-api-key').trim(),
    baseUrl: readFieldValue('modal-base-url').trim() || meta.baseUrl,
    anonymize: readFieldChecked('staff-anonymize-chk', true),
    systemPrompt: readFieldValue('staff-prompt-editor')
  });
  clientState.staff.config = res.config;
  clientState.ui.modal = null;
  renderApp();
  showToast('Configuration Staff Médical enregistrée.');
}
