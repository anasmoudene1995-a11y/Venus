import { escapeHtml } from '../dom.js';
import { clientState } from '../state.js';

function renderAlertsPanel(): string {
  const alerts = clientState.alerts;
  const critCount = alerts.filter((a) => a.severity === 'critique').length;
  const dismissedCount = clientState.dismissedCount;

  return `
    <section class="rounded-2xl border shadow-sm overflow-hidden border-t-4 border-t-red-600" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="px-4 py-3 border-b flex items-center justify-between gap-2" style="border-color: var(--card-border);">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${critCount > 0 ? 'bg-red-600/12 text-red-700' : 'bg-amber-500/15 text-amber-800'}">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/>
            </svg>
          </span>
          <h2 class="text-sm font-bold tracking-tight truncate">Alertes</h2>
          <span class="tabular-nums rounded-full px-2 py-0.5 text-xs font-bold ${critCount > 0 ? 'bg-red-600 text-white' : 'bg-stone-200 text-stone-700'}">
            ${alerts.length}
          </span>
        </div>
        <button
          type="button"
          data-action="open-modal"
          data-modal="new_alert"
          title="Ajouter une alerte"
          class="w-7 h-7 rounded-lg border flex items-center justify-center text-sm font-bold cursor-pointer hover:opacity-80 shrink-0"
          style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink);"
        >
          +
        </button>
      </div>

      <div class="max-h-[460px] overflow-y-auto divide-y" style="border-color: var(--card-border);">
        ${
          alerts.length === 0
            ? `<div class="p-6 text-center text-xs" style="color: var(--ink-muted);">Aucune alerte active pour le moment.</div>`
            : alerts.map((a) => {
                const isCrit = a.severity === 'critique';
                const clickable = Boolean(a.targetType);
                return `
                  <div
                    ${clickable ? `data-action="open-alert" data-target-type="${escapeHtml(a.targetType)}" data-service-id="${escapeHtml(a.serviceId)}" data-patient-id="${escapeHtml(a.patientId)}" data-queue-id="${escapeHtml(a.queueId)}"` : ''}
                    class="px-4 py-3 flex items-start gap-2.5 transition-colors ${clickable ? 'cursor-pointer hover:bg-[#F3ECE0]' : ''}"
                  >
                    <span class="mt-1.5 w-2 h-2 rounded-full shrink-0 ${isCrit ? 'bg-red-600' : 'bg-amber-500'}"></span>
                    <div class="min-w-0 flex-1 space-y-0.5">
                      <div class="flex items-center justify-between gap-2">
                        <span class="text-xs font-bold truncate" style="color: var(--ink);">${escapeHtml(a.title)}</span>
                        <span class="text-[11px] tabular-nums shrink-0" style="color: var(--ink-muted);">${escapeHtml(a.time)}</span>
                      </div>
                      <div class="text-[11px] truncate" style="color: var(--ink-muted);">${escapeHtml(a.location)}</div>
                      <div class="text-xs font-bold tabular-nums ${isCrit ? 'text-red-700' : 'text-amber-800'}">
                        ${escapeHtml(a.message)}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-action="dismiss-alert"
                      data-alert-id="${escapeHtml(a.id)}"
                      title="Marquer comme vu"
                      class="w-6 h-6 rounded-md border flex items-center justify-center text-xs font-bold cursor-pointer hover:bg-emerald-50 hover:text-emerald-800 shrink-0"
                      style="border-color: var(--card-border); color: var(--ink-muted);"
                    >
                      ✓
                    </button>
                  </div>
                `;
              }).join('')
        }
      </div>

      ${
        dismissedCount > 0
          ? `<div class="px-4 py-2 border-t text-right" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
               <button type="button" data-action="restore-alerts" class="text-[11px] font-semibold underline cursor-pointer" style="color: var(--ink-muted);">
                 Réafficher (${dismissedCount} masquée${dismissedCount > 1 ? 's' : ''})
               </button>
             </div>`
          : ''
      }
    </section>
  `;
}

export function renderHomeView(): string {
  const queueCount = clientState.whatsapp.queue.length;
  const connected = clientState.whatsapp.connected;
  const greetingName = escapeHtml(clientState.currentUser?.shortGreeting || clientState.currentUser?.name || 'Dr ANAS');

  return `
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div class="xl:col-span-8 space-y-6">
        <header>
          <h1 class="text-2xl md:text-3xl font-bold tracking-tight" style="color: var(--ink);">
            Bonjour ${greetingName}
          </h1>
        </header>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            data-action="open-modal"
            data-modal="new_patient"
            class="group rounded-2xl border p-6 flex flex-col items-center justify-center text-center gap-3.5 cursor-pointer transition-all hover:shadow-md hover:border-[#3C5C37]"
            style="background-color: var(--card-bg); border-color: var(--card-border);"
          >
            <div class="w-16 h-16 rounded-2xl flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105" style="background-color: #3C5C37; color: #F4EFE6;">
              <svg class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M19 8v6M16 11h6"/>
              </svg>
            </div>
            <div class="space-y-0.5">
              <div class="text-sm font-bold tracking-tight" style="color: var(--ink);">Nouveau malade</div>
              <div class="text-xs" style="color: var(--ink-muted);">Créer un dossier</div>
            </div>
          </button>

          <button
            type="button"
            data-action="open-whatsapp"
            class="group rounded-2xl border p-6 flex flex-col items-center justify-center text-center gap-3.5 cursor-pointer transition-all hover:shadow-md hover:border-[#25D366]"
            style="background-color: var(--card-bg); border-color: var(--card-border);"
          >
            <div class="w-16 h-16 rounded-2xl flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105" style="background-color: #25D366; color: #FFFFFF;">
              <svg class="w-9 h-9" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
                <path d="M16 3C8.82 3 3 8.82 3 16c0 2.49.7 4.82 1.92 6.8L3.6 28.4l5.76-1.51A12.92 12.92 0 0 0 16 29c7.18 0 13-5.82 13-13S23.18 3 16 3Zm0 23.62a10.6 10.6 0 0 1-5.4-1.48l-.39-.23-3.42.9.91-3.33-.25-.4A10.62 10.62 0 1 1 26.62 16c0 5.86-4.76 10.62-10.62 10.62Zm5.83-7.95c-.32-.16-1.89-.93-2.18-1.04-.29-.11-.51-.16-.72.16-.21.32-.82 1.04-1.01 1.25-.19.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.9-1.78-2.22-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.74-.99-2.38-.26-.62-.53-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66 0 1.57 1.15 3.09 1.31 3.3.16.21 2.26 3.45 5.47 4.84.76.33 1.36.53 1.82.67.77.24 1.46.21 2.01.13.61-.09 1.89-.77 2.15-1.52.27-.75.27-1.39.19-1.52-.08-.13-.29-.21-.61-.37Z"/>
              </svg>
            </div>
            <div class="space-y-1">
              <div class="text-sm font-bold tracking-tight" style="color: var(--ink);">Synchro WhatsApp</div>
              <div class="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-semibold">
                <span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style="background-color: var(--card-subtle); color: var(--ink-muted);">
                  <span class="w-1.5 h-1.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-400'}"></span>
                  ${connected ? 'Connecté (permanent)' : 'QR à scanner'}
                </span>
                ${
                  queueCount > 0
                    ? `<span class="tabular-nums rounded-full px-2 py-0.5 bg-emerald-600/15 text-emerald-800 font-bold">${queueCount} en attente</span>`
                    : ''
                }
              </div>
            </div>
          </button>

          <button
            type="button"
            data-action="open-staff"
            class="group rounded-2xl border p-6 flex flex-col items-center justify-center text-center gap-3.5 cursor-pointer transition-all hover:shadow-md hover:border-[#24211D]"
            style="background-color: var(--card-bg); border-color: var(--card-border);"
          >
            <div class="w-16 h-16 rounded-2xl flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105" style="background-color: #24211D; color: #FCF9F3;">
              <svg class="w-8 h-8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/>
                <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/>
                <circle cx="20" cy="10" r="2"/>
                <path d="M18 3l.7 1.7L20.4 5.4l-1.7.7L18 7.8l-.7-1.7-1.7-.7 1.7-.7Z" fill="currentColor" stroke="none"/>
              </svg>
            </div>
            <div class="space-y-0.5">
              <div class="text-sm font-bold tracking-tight" style="color: var(--ink);">Staff Médical</div>
              <div class="text-xs" style="color: var(--ink-muted);">Agent IA · Discussion dossiers</div>
            </div>
          </button>
        </div>
      </div>

      <div class="xl:col-span-4">
        ${renderAlertsPanel()}
      </div>
    </div>
  `;
}
