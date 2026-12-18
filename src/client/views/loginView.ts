import { escapeHtml } from '../dom.js';
import { clientState } from '../state.js';

function doctorLogoSvg(): string {
  return `
    <svg class="w-14 h-14" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="32" cy="20" r="9.5" stroke="#F4EFE6" stroke-width="2.6" />
      <path d="M14 51c0-9.4 8.1-16.5 18-16.5S50 41.6 50 51" stroke="#F4EFE6" stroke-width="2.6" stroke-linecap="round" />
      <path d="M23.5 36.5v6.2a8.5 8.5 0 0 0 17 0v-4.2" stroke="#F4EFE6" stroke-width="2.4" stroke-linecap="round" />
      <circle cx="40.5" cy="37" r="2.6" fill="#F4EFE6" />
      <path d="M32 10.5v5M29.5 13h5" stroke="#F4EFE6" stroke-width="2.2" stroke-linecap="round" />
    </svg>
  `;
}

export function renderLoginScreen(): string {
  const hasRemembered = Boolean(clientState.rememberedAccount);
  const mode = clientState.authMode === 'register'
    ? 'register'
    : (clientState.authMode === 'quick' && hasRemembered ? 'quick' : 'login');

  let rightCardHtml = '';

  if (mode === 'quick' && clientState.rememberedAccount) {
    const doc = clientState.rememberedAccount;
    rightCardHtml = `
      <div class="w-full max-w-md rounded-3xl border shadow-xl p-7 md:p-8 space-y-6" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="space-y-1">
          <h2 class="text-lg font-bold tracking-tight" style="color: #3C5C37;">Accès rapide</h2>
        </div>

        <button
          type="button"
          data-action="quick-login"
          class="group w-full rounded-2xl border p-6 flex flex-col items-center text-center gap-3.5 cursor-pointer transition-all hover:shadow-lg hover:border-[#3C5C37]"
          style="background-color: var(--canvas-bg); border-color: var(--card-border);"
        >
          <div class="w-24 h-24 rounded-full flex items-center justify-center shadow-md ring-4 ring-[#3C5C37]/15 transition-transform duration-200 group-hover:scale-105 group-hover:ring-[#3C5C37]/30" style="background-color: #3C5C37;">
            ${doctorLogoSvg()}
          </div>
          <div class="space-y-0.5">
            <div class="text-lg font-bold tracking-tight" style="color: var(--ink);">${escapeHtml(doc.name)}</div>
            <div class="text-xs font-medium" style="color: var(--ink-muted);">${escapeHtml(doc.role || 'Anesthésiste-Réanimateur')}</div>
          </div>
          <span class="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-opacity group-hover:opacity-90" style="background-color: var(--accent); color: #FCF9F3;">
            Ouvrir
          </span>
        </button>

        <div class="flex items-center justify-between text-xs pt-1">
          <button type="button" data-action="logout" class="font-semibold hover:underline cursor-pointer text-red-700">
            Se déconnecter
          </button>
          <button type="button" data-action="auth-mode" data-mode="login" class="font-semibold hover:underline cursor-pointer" style="color: #3C5C37;">
            Autre compte
          </button>
        </div>

        <div class="pt-4 border-t text-xs" style="border-color: var(--card-border);">
          <button type="button" data-action="auth-mode" data-mode="register" class="w-full rounded-lg border px-3 py-2 font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink);">
            Créer un compte
          </button>
        </div>
      </div>
    `;
  } else if (mode === 'register') {
    rightCardHtml = `
      <form id="register-form" class="w-full max-w-md rounded-3xl border shadow-xl p-7 md:p-8 space-y-5" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="space-y-1">
          <h2 class="text-lg font-bold tracking-tight" style="color: #3C5C37;">Créer un compte</h2>
        </div>

        <div class="space-y-3 text-xs">
          <div>
            <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Nom complet</label>
            <input id="reg-name" type="text" placeholder="Ex. Dr BENJELLOUN Salma" required class="w-full rounded-xl border px-3.5 py-2.5 text-sm font-medium outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
          </div>
          <div>
            <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Spécialité / Fonction</label>
            <input id="reg-role" type="text" value="Anesthésiste-Réanimateur" class="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
          </div>
          <div>
            <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Identifiant</label>
            <input id="reg-user" type="text" placeholder="Ex. dr.benjelloun" required class="w-full rounded-xl border px-3.5 py-2.5 text-sm font-medium outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
          </div>
          <div>
            <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Mot de passe</label>
            <div class="relative">
              <input id="reg-pwd" type="${clientState.regShowPwd ? 'text' : 'password'}" placeholder="Choisir un mot de passe" required class="w-full rounded-xl border pl-3.5 pr-20 py-2.5 text-sm outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
              <button type="button" data-action="toggle-reg-pwd" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold px-2 py-1 rounded cursor-pointer" style="color: var(--ink-muted);">
                ${clientState.regShowPwd ? 'Masquer' : 'Afficher'}
              </button>
            </div>
          </div>
          <div>
            <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Confirmer le mot de passe</label>
            <input id="reg-pwd-confirm" type="${clientState.regShowPwd ? 'text' : 'password'}" placeholder="Confirmer le mot de passe" required class="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
          </div>
        </div>

        ${clientState.loginNotice ? `<div class="rounded-xl border px-3 py-2 text-xs text-red-800" style="background-color: #FEF2F2; border-color: #FECACA;">${escapeHtml(clientState.loginNotice)}</div>` : ''}

        <button type="submit" class="w-full rounded-xl px-4 py-3 text-sm font-semibold cursor-pointer transition-opacity hover:opacity-90" style="background-color: var(--accent); color: #FCF9F3;">
          Créer le compte
        </button>

        <div class="pt-4 border-t text-xs" style="border-color: var(--card-border);">
          <button type="button" data-action="auth-mode" data-mode="login" class="w-full rounded-lg border px-3 py-2 font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border); color: #3C5C37;">
            Se connecter
          </button>
        </div>
      </form>
    `;
  } else {
    rightCardHtml = `
      <form id="login-form" class="w-full max-w-md rounded-3xl border shadow-xl p-7 md:p-8 space-y-5" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="space-y-1">
          <h2 class="text-lg font-bold tracking-tight" style="color: #3C5C37;">Connexion</h2>
        </div>

        <div class="space-y-3.5 text-xs">
          <div>
            <label class="block mb-1.5 font-semibold" style="color: var(--ink-muted);">Identifiant</label>
            <input id="login-user" type="text" value="Dr MOUDENE Anas" required class="w-full rounded-xl border px-3.5 py-2.5 text-sm font-medium outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
          </div>
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <label class="font-semibold" style="color: var(--ink-muted);">Mot de passe / Code PIN</label>
              <button type="button" data-action="forgot-pwd" class="text-[11px] font-semibold hover:underline cursor-pointer" style="color: #3C5C37;">
                Mot de passe oublié ?
              </button>
            </div>
            <div class="relative">
              <input id="login-pwd" type="${clientState.loginShowPwd ? 'text' : 'password'}" value="venus2026" required class="w-full rounded-xl border pl-3.5 pr-20 py-2.5 text-sm outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
              <button type="button" data-action="toggle-login-pwd" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold px-2 py-1 rounded cursor-pointer" style="color: var(--ink-muted);">
                ${clientState.loginShowPwd ? 'Masquer' : 'Afficher'}
              </button>
            </div>
          </div>

          <label class="flex items-center gap-2 text-xs cursor-pointer select-none">
            <input id="login-remember" type="checkbox" ${clientState.loginRemember ? 'checked' : ''} class="rounded accent-[#3C5C37] cursor-pointer" />
            <span class="font-medium">Rester connecté</span>
          </label>
        </div>

        ${clientState.loginNotice ? `<div class="rounded-xl border px-3 py-2 text-xs" style="background-color: var(--card-subtle); border-color: var(--card-border);">${escapeHtml(clientState.loginNotice)}</div>` : ''}

        <button type="submit" class="w-full rounded-xl px-4 py-3 text-sm font-semibold cursor-pointer transition-opacity hover:opacity-90" style="background-color: var(--accent); color: #FCF9F3;">
          Se connecter
        </button>

        ${
          hasRemembered
            ? `<div class="text-center text-xs">
                 <button type="button" data-action="auth-mode" data-mode="quick" class="font-semibold hover:underline cursor-pointer" style="color: #3C5C37;">
                   ← Accès rapide
                 </button>
               </div>`
            : ''
        }

        <div class="pt-4 border-t text-xs" style="border-color: var(--card-border);">
          <button type="button" data-action="auth-mode" data-mode="register" class="w-full rounded-lg border px-3 py-2 font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink);">
            Créer un compte
          </button>
        </div>
      </form>
    `;
  }

  return `
    <div class="min-h-screen flex flex-col lg:flex-row">
      <div class="lg:w-[44%] px-8 py-12 flex flex-col items-center justify-center text-center border-b lg:border-b-0 lg:border-r" style="background-color: var(--sidebar-bg); color: var(--sidebar-text); border-color: var(--sidebar-border);">
        <div class="rounded-3xl border shadow-xl px-10 py-8 mb-5 flex items-center justify-center" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          <img src="/assets/logo-venus-dark.png" alt="VENUS" class="w-44 md:w-52 h-auto select-none block" />
        </div>
        <div class="text-2xl font-bold tracking-wide">Venus 0.0.1</div>
      </div>

      <div class="flex-1 flex items-center justify-center p-6 md:p-12 pb-24">
        ${rightCardHtml}
      </div>
    </div>
  `;
}
