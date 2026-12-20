import type { ServiceDef } from '../../shared/types.js';
import { escapeHtml } from '../dom.js';
import { clientState } from '../state.js';

const SERVICE_ICONS: Record<string, string> = {
  urgences: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/><rect x="3" y="3" width="18" height="18" rx="3"/></svg>',
  reanimation: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
  etage1: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4"/></svg>',
  etage2: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4"/></svg>',
  usi: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 21s-7-4.35-9.5-8.7C.5 8.8 2.8 4.5 7 4.5c2.2 0 3.9 1.2 5 2.7 1.1-1.5 2.8-2.7 5-2.7 4.2 0 6.5 4.3 4.5 7.8C19 16.65 12 21 12 21z"/></svg>',
  maternite: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/></svg>'
};

function serviceIcon(serviceId: string): string {
  return SERVICE_ICONS[serviceId] ?? SERVICE_ICONS.etage1 ?? '';
}

function isServiceSelected(serviceId: string): boolean {
  const { view, selectedServiceId } = clientState.nav;
  return (view === 'service' || view === 'patient') && selectedServiceId === serviceId;
}

function renderCollapsedServiceIcon(srv: ServiceDef): string {
  const active = isServiceSelected(srv.id);
  const empty = srv.patients.length === 0;
  return `
    <button
      type="button"
      data-action="open-service"
      data-service-id="${escapeHtml(srv.id)}"
      title="${escapeHtml(srv.name)} (${srv.patients.length}/${srv.rooms.length})"
      class="relative w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer border transition-colors hover:bg-white/10 shrink-0 ${empty ? 'opacity-60' : ''}"
      style="background-color: ${active ? 'var(--sidebar-surface)' : 'transparent'}; border-color: ${active ? 'var(--sidebar-border)' : 'transparent'};"
    >
      ${serviceIcon(srv.id)}
      <span class="absolute -top-1 -right-1 tabular-nums rounded-full px-1 text-[9px] font-bold leading-4" style="background-color: var(--badge-bg); color: var(--badge-text);">${srv.patients.length}/${srv.rooms.length}</span>
    </button>
  `;
}

function renderCollapsedSidebar(): string {
  const { workspace, nav } = clientState;
  return `
    <aside class="w-full md:w-16 shrink-0 flex flex-row md:flex-col items-center justify-between md:justify-start py-2.5 md:py-4 px-2 gap-2.5 border-b md:border-b-0 md:border-r" style="background-color: var(--sidebar-bg); color: var(--sidebar-text); border-color: var(--sidebar-border);">
      <button
        type="button"
        data-action="toggle-sidebar"
        title="Déplier la barre latérale"
        class="w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer transition-opacity hover:opacity-90 shrink-0"
        style="background-color: var(--sidebar-surface); border-color: var(--sidebar-border); color: var(--sidebar-text);"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <path d="M9 3v18"/>
          <path d="m14 9 3 3-3 3"/>
        </svg>
      </button>

      <button
        type="button"
        data-action="go-home"
        title="Accueil"
        class="w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer transition-colors hover:bg-white/10 shrink-0"
        style="background-color: ${nav.view === 'home' ? 'var(--sidebar-surface)' : 'transparent'};"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
          <path d="M3 10.5 12 3l9 7.5"/>
          <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-5.5h3V21H18a1 1 0 0 0 1-1V9.5"/>
        </svg>
      </button>

      <div class="flex flex-row md:flex-col items-center gap-1.5 overflow-x-auto md:overflow-visible flex-1">
        ${workspace.services.map(renderCollapsedServiceIcon).join('')}
      </div>

      <button
        type="button"
        data-action="open-archives"
        title="Archives (${workspace.archivedPatients.length})"
        class="w-10 h-10 rounded-xl border flex items-center justify-center cursor-pointer hover:opacity-90 shrink-0"
        style="background-color: ${nav.view === 'archives' ? 'var(--sidebar-surface)' : 'transparent'}; border-color: var(--sidebar-border);"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
          <rect x="2" y="4" width="20" height="5" rx="1"/>
          <path d="M4 9v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/>
          <path d="M10 13h4"/>
        </svg>
      </button>
    </aside>
  `;
}

function renderServiceNavItem(srv: ServiceDef): string {
  const active = isServiceSelected(srv.id);
  const empty = srv.patients.length === 0;
  return `
    <button
      type="button"
      data-action="open-service"
      data-service-id="${escapeHtml(srv.id)}"
      class="w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${empty ? 'opacity-65' : ''}"
      style="background-color: ${active ? 'var(--sidebar-surface)' : 'transparent'}; border: 1px solid ${active ? 'var(--sidebar-border)' : 'transparent'};"
    >
      <span class="flex items-center gap-2 min-w-0">
        <span class="opacity-85 shrink-0">${serviceIcon(srv.id)}</span>
        <span class="min-w-0">
          <span class="block text-[13px] font-semibold leading-tight truncate">${escapeHtml(srv.name)}</span>
          ${srv.showSubtitle ? `<span class="block text-[11px] leading-tight opacity-75 truncate">${escapeHtml(srv.subtitle)}</span>` : ''}
        </span>
      </span>
      <span class="tabular-nums rounded-full px-1.5 py-0.5 text-[11px] font-semibold shrink-0" style="background-color: var(--badge-bg); color: var(--badge-text);">${srv.patients.length}/${srv.rooms.length}</span>
    </button>
  `;
}

function renderSidebarViewFooter(): string {
  const user = clientState.auth.currentUser;
  const theme = clientState.ui.theme;
  const isDark = theme === 'dark';
  return `
    <div class="px-3 py-2 border-t space-y-1.5 text-xs" style="border-color: var(--sidebar-border);">
      <div class="min-w-0">
        <div class="font-semibold truncate">${escapeHtml(user?.name || 'Dr MOUDENE Anas')}</div>
        <div class="opacity-75 truncate">${escapeHtml(user?.role || 'Anesthésiste-Réanimateur')}</div>
      </div>
      <div class="grid grid-cols-2 gap-1.5">
        <button type="button" data-action="toggle-theme" title="${isDark ? 'Passer en mode jour' : 'Passer en mode nuit'}" class="rounded-md px-2 py-1.5 text-xs font-medium border cursor-pointer hover:opacity-90 inline-flex items-center justify-center gap-1.5" style="background-color: var(--sidebar-surface); border-color: var(--sidebar-border); color: var(--sidebar-text);">
          <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">${isDark ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8 6 18M18 6l1.8-1.8"/>' : '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 1 0 9.8 9.8Z"/>'}</svg>
          <span>${isDark ? 'Mode jour' : 'Mode nuit'}</span>
        </button>
        <button type="button" data-action="logout" title="Se déconnecter (identifiant et mot de passe requis au prochain accès)" class="rounded-md px-2 py-1.5 text-xs font-medium border cursor-pointer hover:opacity-90" style="background-color: rgba(127, 29, 29, 0.35); border-color: rgba(254, 202, 202, 0.35); color: #FEE2E2;">
          Déconnexion
        </button>
      </div>
    </div>
  `;
}

export function renderSidebarView(): string {
  const { workspace, nav } = clientState;
  if (nav.sidebarCollapsed) {
    return renderCollapsedSidebar();
  }

  return `
    <aside class="w-full md:w-72 shrink-0 flex flex-col border-b md:border-b-0 md:border-r" style="background-color: var(--sidebar-bg); color: var(--sidebar-text); border-color: var(--sidebar-border);">
      <div class="group relative px-4 pt-3 pb-2.5 border-b flex flex-col items-center cursor-pointer" style="border-color: var(--sidebar-border);" data-action="go-home" title="Revenir à l’accueil">
        <button
          type="button"
          data-action="toggle-sidebar"
          title="Plier la barre latérale"
          class="absolute top-2.5 right-2.5 w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-opacity hover:opacity-90 z-10"
          style="background-color: var(--sidebar-surface); border-color: var(--sidebar-border); color: var(--sidebar-text);"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
            <path d="M9 3v18"/>
            <path d="m16 15-3-3 3-3"/>
          </svg>
        </button>
        <img src="/assets/logo-venus-beige.png" alt="VENUS" class="w-16 group-hover:w-40 h-auto select-none transition-all duration-300 ease-in-out" />
        <div class="mt-1 text-[10px] group-hover:text-[11px] font-medium tracking-wide opacity-85 transition-all duration-300">By Dr MOUDENE Anas</div>
      </div>

      <div class="px-3 pt-2.5 pb-1.5">
        <div class="relative">
          <svg class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 opacity-70" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"></circle><path d="m21 21-4.3-4.3"></path></svg>
          <input id="search-input" type="text" value="${escapeHtml(nav.searchQuery)}" placeholder="Rechercher un malade…" class="w-full rounded-lg pl-8 pr-12 py-1.5 text-xs outline-none border" style="background-color: var(--sidebar-surface); border-color: var(--sidebar-border); color: var(--sidebar-text);" />
          <span class="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-0.5 text-[10px] font-semibold opacity-70 border" style="border-color: var(--sidebar-border); color: var(--sidebar-text);">Ctrl K</span>
        </div>
      </div>

      <div class="px-3.5 pt-1 pb-0.5 flex items-center justify-between text-[11px] font-semibold tracking-wide uppercase opacity-75">
        <span>Services</span>
        <button type="button" data-action="go-home" class="text-[11px] font-medium normal-case underline-offset-2 hover:underline cursor-pointer">Accueil</button>
      </div>

      <nav class="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
        ${workspace.services.map(renderServiceNavItem).join('')}
      </nav>

      <div class="px-2.5 pb-1.5">
        <button
          type="button"
          data-action="open-archives"
          class="w-full rounded-lg px-2.5 py-1.5 flex items-center justify-between text-xs font-semibold border cursor-pointer transition-colors hover:opacity-90"
          style="background-color: ${nav.view === 'archives' ? 'var(--sidebar-surface)' : 'transparent'}; border-color: var(--sidebar-border); color: var(--sidebar-text);"
        >
          <span>Archives</span>
          <span class="tabular-nums rounded-full px-2 py-0.5 text-xs font-semibold" style="background-color: var(--badge-bg); color: var(--badge-text);">${workspace.archivedPatients.length}</span>
        </button>
      </div>

      ${renderSidebarViewFooter()}
    </aside>
  `;
}
