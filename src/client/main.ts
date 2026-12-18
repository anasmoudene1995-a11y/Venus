import { api, setUnauthorizedHandler } from './api.js';
import { authActions, handleLoginSubmit, handleRegisterSubmit } from './controllers/authController.js';
import {
  handleDischargeSubmit,
  handleJournalComposerSubmit,
  handleNewAlertSubmit,
  handleNewImagingSubmit,
  handleNewLabSubmit,
  handleNewPatientSubmit,
  handleRoomServiceSelectChange,
  handleTransferSubmit,
  handleUpdateFilesSelected,
  patientActions
} from './controllers/patientController.js';
import {
  handleUnauthorizedSession,
  refreshWorkspace,
  renderApp,
  renderModalRoot,
  showToast
} from './controllers/renderController.js';
import {
  handleModalProviderChange,
  handleModalStaffPromptSubmit,
  handleStaffFilesSelected,
  handleStaffSetupSubmit,
  openStaffView,
  sendStaffMessage,
  staffActions
} from './controllers/staffController.js';
import {
  handleWhatsAppDiscussionToggle,
  handleWhatsAppMatchChange,
  handleWhatsAppServiceChange,
  whatsappActions
} from './controllers/whatsappController.js';
import { execRichCommand, handleRichToolbarMouseDown, saveEditorSelection } from './richEditor.js';
import { clientState, type ActionHandler } from './state.js';

export const ACTION_HANDLERS: Record<string, ActionHandler> = {
  ...authActions,
  ...patientActions,
  ...whatsappActions,
  ...staffActions
};

const FORM_HANDLERS: Record<string, () => Promise<void>> = {
  'login-form': handleLoginSubmit,
  'register-form': handleRegisterSubmit,
  'journal-composer-form': handleJournalComposerSubmit,
  'staff-setup-form': handleStaffSetupSubmit,
  'staff-chat-form': () => sendStaffMessage(),
  'modal-staff-prompt-form': handleModalStaffPromptSubmit,
  'modal-new-patient-form': handleNewPatientSubmit,
  'modal-new-alert-form': handleNewAlertSubmit,
  'modal-new-lab-form': handleNewLabSubmit,
  'modal-transfer-form': handleTransferSubmit,
  'modal-discharge-form': handleDischargeSubmit,
  'modal-new-imaging-form': handleNewImagingSubmit
};

const CHANGE_HANDLERS: Record<string, (target: HTMLElement) => Promise<void> | void> = {
  'rich-font-select': (el) => {
    const val = (el as HTMLSelectElement).value;
    if (val) execRichCommand('fontName', val);
  },
  'rich-size-select': (el) => execRichCommand('fontSize', (el as HTMLSelectElement).value),
  'rich-color-picker': (el) => execRichCommand('foreColor', (el as HTMLInputElement).value),
  'note-author-select': (el) => {
    clientState.clinical.selectedNoteAuthor = (el as HTMLSelectElement).value;
    clientState.clinical.noteAuthorError = '';
  },
  'only-abnormal-chk': (el) => {
    clientState.clinical.onlyAbnormal = (el as HTMLInputElement).checked;
    renderApp();
  },
  'login-remember': (el) => {
    clientState.auth.loginRemember = (el as HTMLInputElement).checked;
  },
  'setup-model-select': (el) => {
    document.getElementById('setup-custom-wrap')?.classList.toggle('hidden', (el as HTMLSelectElement).value !== '__other__');
  },
  'modal-provider-select': (el) => handleModalProviderChange(el as HTMLSelectElement),
  'modal-model-select': (el) => {
    document.getElementById('modal-custom-model-wrap')?.classList.toggle('hidden', (el as HTMLSelectElement).value !== '__other__');
  },
  'staff-patient-select': (el) => openStaffView((el as HTMLSelectElement).value),
  'wa-patient-match': (el) => handleWhatsAppMatchChange(el as HTMLSelectElement),
  'wa-new-srv': (el) => handleWhatsAppServiceChange(el as HTMLSelectElement),
  'upd-file-input': (el) => handleUpdateFilesSelected(el as HTMLInputElement),
  'staff-file-input': (el) => handleStaffFilesSelected(el as HTMLInputElement)
};

export async function bootstrap(): Promise<void> {
  setUnauthorizedHandler(handleUnauthorizedSession);
  try {
    const auth = await api.getAuthState();
    clientState.auth.authenticated = auth.authenticated;
    clientState.auth.currentUser = auth.currentUser;
    clientState.auth.rememberedAccount = auth.rememberedAccount;
    clientState.auth.authMode = auth.rememberedAccount ? 'quick' : 'login';
    if (auth.authenticated) {
      await refreshWorkspace();
    }
  } catch (err) {
    clientState.auth.loginNotice = err instanceof Error ? err.message : 'Erreur de connexion au serveur VENUS.';
  }
  renderApp();
}

function handleMouseDown(event: Event): void {
  const richBtn = (event.target as HTMLElement).closest<HTMLElement>('[data-rich-cmd]');
  if (!richBtn) return;
  event.preventDefault();
  handleRichToolbarMouseDown(richBtn);
}

function handleClick(event: Event): void {
  const target = event.target as HTMLElement;
  if (target.dataset.action === 'backdrop-close') {
    clientState.ui.modal = null;
    renderModalRoot();
    return;
  }
  const actionEl = target.closest<HTMLElement>('[data-action]');
  const action = actionEl?.dataset.action;
  if (!actionEl || !action || action === 'backdrop-close') return;

  const handler = ACTION_HANDLERS[action];
  if (!handler) return;
  Promise.resolve(handler(actionEl)).catch((err) => {
    showToast(err instanceof Error ? err.message : 'Action impossible.');
  });
}

function handleInput(event: Event): void {
  const target = event.target as HTMLElement;
  if (target.id === 'search-input') {
    const q = (target as HTMLInputElement).value.trim().toLowerCase();
    clientState.nav.searchQuery = q;
    clientState.nav.view = q ? 'search' : 'home';
    renderApp();
    const el = document.getElementById('search-input') as HTMLInputElement | null;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  } else if (target.id === 'new-update-editor') {
    clientState.clinical.draftNoteHtml = target.innerHTML;
    saveEditorSelection();
  }
}

function handleChange(event: Event): void {
  const target = event.target as HTMLElement;
  if (target.classList.contains('room-srv-select')) {
    handleRoomServiceSelectChange(target as HTMLSelectElement);
    return;
  }
  if (target.classList.contains('wa-discussion-chk')) {
    void handleWhatsAppDiscussionToggle(target);
    return;
  }
  const handler = CHANGE_HANDLERS[target.id];
  if (!handler) return;
  Promise.resolve(handler(target)).catch((err) => {
    showToast(err instanceof Error ? err.message : 'Erreur de mise à jour.');
  });
}

function handleSubmit(event: Event): void {
  const form = event.target as HTMLFormElement;
  event.preventDefault();
  const handler = FORM_HANDLERS[form.id];
  if (!handler) return;
  handler().catch((err) => {
    const msg = err instanceof Error ? err.message : 'Erreur lors de la validation.';
    if (!clientState.auth.authenticated) {
      clientState.auth.loginNotice = msg;
      renderApp();
    } else {
      showToast(msg);
    }
  });
}

function handleSelectionEvent(event: Event): void {
  if ((event.target as HTMLElement).id === 'new-update-editor') saveEditorSelection();
}

export function registerDomListeners(doc: Document): void {
  doc.addEventListener('mousedown', handleMouseDown);
  doc.addEventListener('click', handleClick);
  doc.addEventListener('input', handleInput);
  doc.addEventListener('keyup', handleSelectionEvent);
  doc.addEventListener('mouseup', handleSelectionEvent);
  doc.addEventListener('change', handleChange);
  doc.addEventListener('submit', handleSubmit);
}

if (typeof document !== 'undefined') {
  registerDomListeners(document);
  void bootstrap();
}
