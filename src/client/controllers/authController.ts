import { api } from '../api.js';
import { readFieldChecked, readFieldValue } from '../dom.js';
import { applyTheme, clientState, resetClientState, saveTheme, type ActionHandler } from '../state.js';
import { refreshWorkspace, renderApp, showToast } from './renderController.js';

async function handleLockOrLogout(isLock: boolean): Promise<void> {
  if (isLock) await api.lockSession();
  else await api.logoutSession();
  const authRes = await api.getAuthState();
  resetClientState();
  clientState.auth.rememberedAccount = authRes.rememberedAccount;
  clientState.auth.authMode = authRes.rememberedAccount ? 'quick' : 'login';
  renderApp();
}

export const authActions: Record<string, ActionHandler> = {
  'quick-login': async () => {
    await api.quickLogin();
    await refreshWorkspace();
    clientState.nav.view = 'home';
    renderApp();
  },
  'auth-mode': (target) => {
    const mode = target.dataset.mode;
    clientState.auth.authMode = mode === 'quick' || mode === 'register' ? mode : 'login';
    clientState.auth.loginNotice = '';
    renderApp();
  },
  'toggle-login-pwd': () => {
    clientState.auth.loginShowPwd = !clientState.auth.loginShowPwd;
    renderApp();
  },
  'toggle-reg-pwd': () => {
    clientState.auth.regShowPwd = !clientState.auth.regShowPwd;
    renderApp();
  },
  'forgot-pwd': () => {
    clientState.auth.loginNotice = 'Compte local Windows : mot de passe initial de démonstration « venus2026 ».';
    renderApp();
  },
  'lock-session': () => handleLockOrLogout(true),
  logout: () => handleLockOrLogout(false),
  'toggle-theme': () => {
    clientState.ui.theme = clientState.ui.theme === 'dark' ? 'light' : 'dark';
    saveTheme();
    applyTheme();
    renderApp();
  }
};

export const authChangeHandlers: Record<string, (target: HTMLElement) => Promise<void> | void> = {
  'login-remember': (el) => {
    if ('checked' in el && typeof el.checked === 'boolean') {
      clientState.auth.loginRemember = el.checked;
    }
  }
};

export async function handleLoginSubmit(): Promise<void> {
  const identifier = readFieldValue('login-user').trim();
  const password = readFieldValue('login-pwd');
  const remember = readFieldChecked('login-remember', clientState.auth.loginRemember);
  await api.login(identifier, password, remember);
  await refreshWorkspace();
  clientState.auth.loginNotice = '';
  clientState.nav.view = 'home';
  renderApp();
}

export async function handleRegisterSubmit(): Promise<void> {
  const name = readFieldValue('reg-name').trim();
  const role = readFieldValue('reg-role').trim();
  const username = readFieldValue('reg-user').trim();
  const pwd = readFieldValue('reg-pwd');
  const confirmPwd = readFieldValue('reg-pwd-confirm');

  if (pwd !== confirmPwd) {
    clientState.auth.loginNotice = 'Les deux mots de passe ne correspondent pas.';
    renderApp();
    return;
  }

  await api.register(name, role, username, pwd);
  await refreshWorkspace();
  clientState.auth.loginNotice = '';
  clientState.nav.view = 'home';
  showToast(`Compte créé et connecté : ${name}`);
}
