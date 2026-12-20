import { api, setUnauthorizedHandler } from './api.js';
import { authActions, authChangeHandlers, handleLoginSubmit, handleRegisterSubmit } from './controllers/authController.js';
import {
  handleDischargeSubmit,
  handleEditorInput,
  handleHomeTodoSubmit,
  handleJournalComposerSubmit,
  handleNewAlertSubmit,
  handleNewImagingSubmit,
  handleNewLabSubmit,
  handleNewPatientSubmit,
  handleRoomServiceSelectChange,
  handleSearchInput,
  handleTransferSubmit,
  patientActions,
  patientChangeHandlers
} from './controllers/patientController.js';
import {
  handleUnauthorizedSession,
  refreshWorkspace,
  renderApp,
  renderModalRoot,
  showToast
} from './controllers/renderController.js';
import {
  handleModalStaffPromptSubmit,
  handleStaffSetupSubmit,
  sendStaffMessage,
  staffActions,
  staffChangeHandlers
} from './controllers/staffController.js';
import {
  handleWhatsAppDiscussionToggle,
  handleWhatsAppHistorySearch,
  whatsappActions,
  whatsappChangeHandlers
} from './controllers/whatsappController.js';
import { handleRichToolbarMouseDown, saveEditorSelection } from './richEditor.js';
import { applyTheme, clientState, type ActionHandler } from './state.js';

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
  'modal-new-imaging-form': handleNewImagingSubmit,
  'home-todo-form': handleHomeTodoSubmit
};

const CHANGE_HANDLERS: Record<string, (target: HTMLElement) => Promise<void> | void> = {
  ...authChangeHandlers,
  ...patientChangeHandlers,
  ...staffChangeHandlers,
  ...whatsappChangeHandlers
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
    const msg = err instanceof Error ? err.message : 'Erreur de connexion au serveur VENUS.';
    if (clientState.auth.authenticated) {
      showToast(msg);
      return;
    }
    clientState.auth.loginNotice = msg;
  }
  renderApp();
}

function handleMouseDown(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const richBtn = target.closest<HTMLElement>('[data-rich-cmd]');
  if (!richBtn) return;
  event.preventDefault();
  handleRichToolbarMouseDown(richBtn);
}

function handleClick(event: Event): void {
  const target = event.target;
  if (!(target instanceof Element)) return;
  if (target instanceof HTMLElement && target.dataset.action === 'backdrop-close') {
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
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.id === 'search-input' && target instanceof HTMLInputElement) {
    handleSearchInput(target);
  } else if (target.id === 'wa-history-search' && target instanceof HTMLInputElement) {
    handleWhatsAppHistorySearch(target);
  } else if (target.id === 'new-update-editor') {
    handleEditorInput(target);
  }
}

function handleChange(event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.classList.contains('room-srv-select') && target instanceof HTMLSelectElement) {
    handleRoomServiceSelectChange(target);
    return;
  }
  if (target.classList.contains('wa-discussion-chk')) {
    handleWhatsAppDiscussionToggle(target).catch((err) => {
      showToast(err instanceof Error ? err.message : 'Impossible de mettre à jour la discussion WhatsApp.');
    });
    return;
  }
  const handler = CHANGE_HANDLERS[target.id];
  if (!handler) return;
  Promise.resolve(handler(target)).catch((err) => {
    showToast(err instanceof Error ? err.message : 'Erreur de mise à jour.');
  });
}

function handleSubmit(event: Event): void {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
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
  if (event.target instanceof HTMLElement && event.target.id === 'new-update-editor') {
    saveEditorSelection();
  }
}

function handleKeydown(event: KeyboardEvent): void {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (clientState.nav.sidebarCollapsed) {
      clientState.nav.sidebarCollapsed = false;
      renderApp();
    }
    const input = document.getElementById('search-input');
    if (input instanceof HTMLInputElement) {
      input.focus();
      input.select();
    }
  }
}

export function registerDomListeners(doc: Document): void {
  doc.addEventListener('mousedown', handleMouseDown);
  doc.addEventListener('click', handleClick);
  doc.addEventListener('input', handleInput);
  doc.addEventListener('keyup', handleSelectionEvent);
  doc.addEventListener('mouseup', handleSelectionEvent);
  doc.addEventListener('change', handleChange);
  doc.addEventListener('submit', handleSubmit);
  doc.addEventListener('keydown', handleKeydown as EventListener);
}

/** Called explicitly by the browser entrypoint in index.html — no side effects on import. */
export function initClientApp(): void {
  applyTheme();
  registerDomListeners(document);
  void bootstrap();
}
