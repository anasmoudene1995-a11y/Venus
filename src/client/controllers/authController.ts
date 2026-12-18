import { api } from '../api.js';
import { clientState } from '../state.js';
import { refreshWorkspace, renderApp, showToast } from './renderController.js';

export type ActionHandler = (target: HTMLElement) => Promise<void> | void;

async function handleLockOrLogout(isLock: boolean): Promise<void> {
  if (isLock) await api.lockSession();
  else await api.logoutSession();
  const authRes = await api.getAuthState();
  clientState.auth.authenticated = false;
  clientState.auth.currentUser = null;
  clientState.auth.rememberedAccount = authRes.rememberedAccount;
  clientState.auth.authMode = authRes.rememberedAccount ? 'quick' : 'login';
  clientState.staff.chats = {};
  clientState.ui.modal = null;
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
    const mode = target.dataset.mode as 'quick' | 'login' | 'register';
    clientState.auth.authMode = mode;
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
  logout: () => handleLockOrLogout(false)
};

export async function handleLoginSubmit(): Promise<void> {
  const identifier = (document.getElementById('login-user') as HTMLInputElement).value.trim();
  const password = (document.getElementById('login-pwd') as HTMLInputElement).value;
  const remember = (document.getElementById('login-remember') as HTMLInputElement).checked;
  await api.login(identifier, password, remember);
  await refreshWorkspace();
  clientState.auth.loginNotice = '';
  clientState.nav.view = 'home';
  renderApp();
}

export async function handleRegisterSubmit(): Promise<void> {
  const name = (document.getElementById('reg-name') as HTMLInputElement).value.trim();
  const role = (document.getElementById('reg-role') as HTMLInputElement).value.trim();
  const username = (document.getElementById('reg-user') as HTMLInputElement).value.trim();
  const pwd = (document.getElementById('reg-pwd') as HTMLInputElement).value;
  const confirmPwd = (document.getElementById('reg-pwd-confirm') as HTMLInputElement).value;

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
