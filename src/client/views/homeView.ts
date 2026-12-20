import type { AlertItem } from '../../shared/types.js';
import { escapeHtml, statusLabel, statusPillClasses } from '../dom.js';
import { allPatientsFlat, clientState } from '../state.js';

function renderAlertRow(a: AlertItem): string {
  const isCrit = a.severity === 'critique';
  const clickable = Boolean(a.targetType);
  return `
    <div
      ${clickable ? `data-action="open-alert" data-target-type="${escapeHtml(a.targetType)}" data-service-id="${escapeHtml(a.serviceId)}" data-patient-id="${escapeHtml(a.patientId)}" data-queue-id="${escapeHtml(a.queueId)}"` : ''}
      class="px-4 py-3 flex items-start gap-2.5 transition-colors ${clickable ? 'cursor-pointer hover:bg-[#F3ECE0]' : ''}"
    >
      <span class="mt-1.5 w-2 h-2 rounded-full shrink-0 ${isCrit ? 'bg-[#C93B3B]' : 'bg-amber-500'}"></span>
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-bold truncate" style="color: var(--ink);">${escapeHtml(a.title)}</span>
          <span class="text-[11px] tabular-nums shrink-0" style="color: var(--ink-muted);">${escapeHtml(a.time)}</span>
        </div>
        <div class="text-[11px] truncate" style="color: var(--ink-muted);">${escapeHtml(a.location)}</div>
        <div class="text-xs font-bold tabular-nums ${isCrit ? 'text-[#A12F2F]' : 'text-amber-800'}">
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
}

function renderAlertsPanel(): string {
  const { alerts, dismissedCount } = clientState.workspace;
  const critCount = alerts.filter((a) => a.severity === 'critique').length;

  return `
    <section class="space-y-0">
      <div class="px-1 py-2 flex items-center justify-between gap-2 border-b-2 border-[#C93B3B]/70">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-6 h-6 flex items-center justify-center shrink-0 ${critCount > 0 ? 'text-[#A12F2F]' : 'text-amber-700'}">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path d="M12 9v4m0 4h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/>
            </svg>
          </span>
          <h2 class="text-sm font-bold tracking-tight truncate">Alertes</h2>
          <span class="tabular-nums rounded-full px-2 py-0.5 text-xs font-bold ${critCount > 0 ? 'text-white' : 'bg-stone-200 text-stone-700'}" style="${critCount > 0 ? 'background-color:#C93B3B;' : ''}">
            ${alerts.length}
          </span>
        </div>
        <button
          type="button"
          data-action="open-modal"
          data-modal="new_alert"
          title="Ajouter une alerte"
          class="w-7 h-7 rounded-md border flex items-center justify-center text-sm font-bold cursor-pointer hover:opacity-80 shrink-0"
          style="background-color: transparent; border-color: var(--card-border); color: var(--ink);"
        >
          +
        </button>
      </div>

      <div class="max-h-[320px] overflow-y-auto divide-y" style="border-color: var(--card-border);">
        ${
          alerts.length === 0
            ? `<div class="py-6 px-1 text-center text-xs space-y-2" style="color: var(--ink-muted);"><svg class="w-6 h-6 mx-auto opacity-35" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="8"/></svg><div>Aucune alerte active pour le moment.</div></div>`
            : alerts.map(renderAlertRow).join('')
        }
      </div>

      ${
        dismissedCount > 0
          ? `<div class="px-1 py-2 text-right">
               <button type="button" data-action="restore-alerts" class="text-[11px] font-semibold underline cursor-pointer" style="color: var(--ink-muted);">
                 Réafficher (${dismissedCount} masquée${dismissedCount > 1 ? 's' : ''})
               </button>
             </div>`
          : ''
      }
    </section>
  `;
}

function renderRecentItemsPanel(): string {
  const queue = clientState.whatsapp.data.queue.slice(0, 3);
  const recentIds = clientState.home.recentPatientIds;
  const all = allPatientsFlat();
  const byId = new Map(all.map((x) => [x.patient.id, x]));
  const recentPatients = recentIds.map((id) => byId.get(id)).filter((x): x is (typeof all)[number] => Boolean(x)).slice(0, 5);
  const fallbackPatients = recentPatients.length < 5
    ? all.filter((x) => !recentIds.includes(x.patient.id)).slice(0, 5 - recentPatients.length)
    : [];
  const patientsToShow = [...recentPatients, ...fallbackPatients].slice(0, 5);

  const queueRows = queue.map((item) => {
    const mainLabel = item.detectedName || (item.fileType === 'PDF' ? 'Bilan PDF' : item.fileType === 'Image' ? 'Image / examen' : item.filename) || 'Bilan reçu';
    const provenance = item.sender || 'WhatsApp';
    const date = item.sampledLabel || item.receivedAt || '';
    return `
    <button type="button" data-action="open-whatsapp-item" data-queue-id="${escapeHtml(item.id)}" class="w-full px-3 py-2.5 flex items-center gap-3 text-left hover:bg-[#F3ECE0] transition-colors">
      <span class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-[10px] font-bold" style="background-color: #FEF3C7; color: #92400E;">${escapeHtml(item.fileType)}</span>
      <div class="min-w-0 flex-1">
        <div class="text-xs font-bold truncate" style="color: var(--ink);">${escapeHtml(mainLabel)}</div>
        <div class="text-[11px] truncate" style="color: var(--ink-muted);">${escapeHtml(provenance)}${date ? ` · ${escapeHtml(date)}` : ''}</div>
      </div>
      <span class="rounded-full px-2 py-0.5 text-[10px] font-bold bg-amber-500/15 text-amber-800 shrink-0">À valider</span>
    </button>
  `;
  }).join('');

  const patientRows = patientsToShow.map(({ service, patient }) => `
    <button type="button" data-action="select-patient" data-service-id="${escapeHtml(service.id)}" data-patient-id="${escapeHtml(patient.id)}" data-tab="updates" class="w-full px-3 py-2.5 flex items-center gap-3 text-left hover:bg-[#F3ECE0] transition-colors">
      <span class="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-[10px] font-bold" style="background-color: var(--card-subtle); color: var(--ink-muted);">${escapeHtml(service.name.slice(0, 3).toUpperCase())}</span>
      <div class="min-w-0 flex-1">
        <div class="text-xs font-semibold truncate" style="color: var(--ink);">${escapeHtml(patient.name)}</div>
        <div class="text-[11px] truncate" style="color: var(--ink-muted);">${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}</div>
      </div>
      <span class="rounded-full px-2 py-0.5 text-[10px] font-bold bg-[#6F8F63]/15 text-[#4F6A45] shrink-0">Dossier</span>
    </button>
  `).join('');

  const empty = queue.length === 0 && patientsToShow.length === 0
    ? `<div class="p-5 text-center text-xs" style="color: var(--ink-muted);">Aucun dossier récent pour le moment.</div>`
    : '';

  return `
    <section class="rounded-2xl border shadow-sm overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="px-4 py-3 border-b flex items-center justify-between gap-2" style="border-color: var(--card-border);">
        <div>
          <h2 class="text-sm font-bold tracking-tight">Derniers dossiers & bilans reçus</h2>
          <p class="text-[11px]" style="color: var(--ink-muted);">Accès rapide aux derniers dossiers et bilans WhatsApp.</p>
        </div>
      </div>
      <div class="divide-y" style="border-color: var(--card-border);">
        ${queueRows}
        ${patientRows}
        ${empty}
      </div>
    </section>
  `;
}

function renderPriorityPatientsPanel(): string {
  const priority = allPatientsFlat()
    .filter((x) => x.patient.status === 'critique' || x.patient.status === 'vigilance')
    .sort((a, b) => (a.patient.status === b.patient.status ? 0 : a.patient.status === 'critique' ? -1 : 1))
    .slice(0, 8);

  return `
    <section class="rounded-2xl border shadow-sm overflow-hidden md:col-span-2 xl:col-span-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="px-4 py-3 border-b flex items-center justify-between gap-2" style="border-color: var(--card-border);">
        <div>
          <h2 class="text-sm font-bold tracking-tight">Patients prioritaires / instables</h2>
          <p class="text-[11px]" style="color: var(--ink-muted);">Critiques et patients à surveiller, tous services confondus.</p>
        </div>
        <span class="tabular-nums rounded-full px-2 py-0.5 text-xs font-bold ${priority.some((x) => x.patient.status === 'critique') ? 'text-white' : 'bg-amber-500/20 text-amber-900'}" style="${priority.some((x) => x.patient.status === 'critique') ? 'background-color:#C93B3B;' : ''}">${priority.length}</span>
      </div>
      <div class="divide-y max-h-[320px] overflow-y-auto" style="border-color: var(--card-border);">
        ${priority.length === 0
          ? `<div class="p-6 text-center text-xs space-y-2" style="color: var(--ink-muted);"><svg class="w-6 h-6 mx-auto opacity-35" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M12 8v5l3 2"/><circle cx="12" cy="12" r="8"/></svg><div>Aucun patient critique ou à surveiller.</div></div>`
          : priority.map(({ service, patient }) => {
              const point = patient.alert || patient.updateNote || '—';
              return `
                <button type="button" data-action="select-patient" data-service-id="${escapeHtml(service.id)}" data-patient-id="${escapeHtml(patient.id)}" data-tab="updates" class="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-[#F3ECE0] transition-colors">
                  <span class="w-2 h-2 rounded-full shrink-0 ${patient.status === 'critique' ? 'bg-[#C93B3B]' : 'bg-amber-500'}"></span>
                  <div class="min-w-0 flex-1 grid grid-cols-1 md:grid-cols-12 gap-1 md:gap-3 items-center">
                    <div class="md:col-span-3 min-w-0 flex items-center gap-2">
                      <span class="text-xs font-bold truncate" style="color: var(--ink);">${escapeHtml(patient.name)}</span>
                      <span class="rounded-full border px-1.5 py-0.5 text-[10px] font-semibold shrink-0 ${statusPillClasses(patient.status)}">${statusLabel(patient.status)}</span>
                    </div>
                    <div class="md:col-span-2 min-w-0">
                      <span class="inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold truncate" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}</span>
                    </div>
                    <div class="md:col-span-3 min-w-0 text-[11px] truncate" style="color: var(--ink-muted);">${escapeHtml(patient.dx)}</div>
                    <div class="md:col-span-4 min-w-0 text-[11px] truncate ${patient.status === 'critique' ? 'text-[#A12F2F]' : 'text-amber-800'}">${escapeHtml(point)}</div>
                  </div>
                </button>
              `;
            }).join('')}
      </div>
    </section>
  `;
}

function renderTodoPanel(): string {
  const todos = clientState.home.todos;
  const remaining = todos.filter((t) => !t.done).length;
  const patients = allPatientsFlat();
  return `
    <section class="rounded-2xl border shadow-sm overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="px-4 py-3 border-b flex items-center justify-between gap-2" style="border-color: var(--card-border);">
        <div>
          <h2 class="text-sm font-bold tracking-tight">To-Do de visite</h2>
          <p class="text-[11px]" style="color: var(--ink-muted);">Tâches en attente.</p>
        </div>
        <span class="tabular-nums rounded-full px-2 py-0.5 text-xs font-bold bg-stone-200 text-stone-700">${remaining}</span>
      </div>
      <div class="p-3 border-b" style="border-color: var(--card-border); background-color: var(--canvas-bg);">
        <form id="home-todo-form" class="flex flex-wrap items-center gap-2">
          <input id="home-todo-input" type="text" placeholder="Ex. Récupérer GDS, avis cardio, revoir iono…" class="flex-1 min-w-[180px] rounded-xl border px-3 py-2 text-xs outline-none" style="background-color: var(--card-bg); border-color: var(--card-border);" />
          <select id="home-todo-patient" class="rounded-xl border px-2.5 py-2 text-xs outline-none max-w-[220px]" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);">
            <option value="">Patient / lit (optionnel)</option>
            ${patients.map(({ service, patient }) => `<option value="${escapeHtml(patient.id)}" data-service-id="${escapeHtml(service.id)}" data-label="${escapeHtml(`${patient.bed}`)}">${escapeHtml(`${patient.bed} — ${patient.name}`)}</option>`).join('')}
          </select>
          <button type="submit" class="rounded-xl px-3 py-2 text-xs font-bold cursor-pointer shrink-0 transition-opacity hover:opacity-90" style="background-color: #3C5C37; color: #F4EFE6;">Ajouter</button>
        </form>
      </div>
      <div class="divide-y min-h-[420px] max-h-[760px] overflow-y-auto" style="border-color: var(--card-border);">
        ${todos.length === 0
          ? `<div class="p-8 text-center text-xs space-y-2" style="color: var(--ink-muted);"><svg class="w-6 h-6 mx-auto opacity-35" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg><div>Aucune tâche pour le moment.</div></div>`
          : todos.map((t) => {
              const linked = Boolean(t.patientId && t.serviceId);
              const tag = linked
                ? `<button type="button" data-action="select-patient" data-service-id="${escapeHtml(t.serviceId ?? '')}" data-patient-id="${escapeHtml(t.patientId ?? '')}" data-tab="updates" class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold cursor-pointer hover:opacity-85" style="background-color: #E8F0E5; color: #3C5C37;">${escapeHtml(t.patientLabel || 'Patient')}</button>`
                : '';
              return `
              <div class="px-3 py-2.5 flex items-start gap-2.5">
                <button type="button" data-action="todo-toggle" data-todo-id="${escapeHtml(t.id)}" class="mt-0.5 w-5 h-5 rounded border flex items-center justify-center text-[11px] font-bold cursor-pointer shrink-0 ${t.done ? 'bg-emerald-600 border-emerald-600 text-white' : ''}" style="${t.done ? '' : 'border-color: var(--card-border); color: transparent;'}" aria-label="Basculer tâche">${t.done ? '✓' : '·'}</button>
                <div class="min-w-0 flex-1">
                  ${linked
                    ? `<button type="button" data-action="select-patient" data-service-id="${escapeHtml(t.serviceId ?? '')}" data-patient-id="${escapeHtml(t.patientId ?? '')}" data-tab="updates" class="text-left text-xs ${t.done ? 'line-through opacity-60' : ''} hover:underline cursor-pointer" style="color: var(--ink);">${escapeHtml(t.text)}</button>`
                    : `<div class="text-xs ${t.done ? 'line-through opacity-60' : ''}" style="color: var(--ink);">${escapeHtml(t.text)}</div>`}
                </div>
                ${tag}
                <button type="button" data-action="todo-delete" data-todo-id="${escapeHtml(t.id)}" class="text-[11px] font-bold px-1 cursor-pointer shrink-0" style="color: var(--ink-muted);" title="Supprimer">×</button>
              </div>`;
            }).join('')}
      </div>
    </section>
  `;
}

export function renderHomeView(): string {
  const queueCount = clientState.whatsapp.data.queue.length;
  const connected = clientState.whatsapp.data.connected;
  const user = clientState.auth.currentUser;
  const greetingName = escapeHtml(user?.shortGreeting || user?.name || 'Dr ANAS');
  const now = new Date();
  const dateLabelRaw = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }).format(now);
  const dateLabel = dateLabelRaw.charAt(0).toUpperCase() + dateLabelRaw.slice(1);
  const activePatients = allPatientsFlat().length;

  return `
    <div class="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div class="xl:col-span-8 space-y-5">
        <header class="space-y-1">
          <h1 class="text-2xl md:text-3xl font-bold tracking-tight" style="color: var(--ink);">
            Bonjour ${greetingName}
          </h1>
          <p class="text-xs md:text-[13px]" style="color: var(--ink-muted);">${escapeHtml(dateLabel)} · ${activePatients} patient${activePatients > 1 ? 's' : ''} actif${activePatients > 1 ? 's' : ''} · ${queueCount} bilan${queueCount > 1 ? 's' : ''} à valider</p>
        </header>

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
          <button
            type="button"
            data-action="open-modal"
            data-modal="new_patient"
            class="group rounded-2xl border px-4 py-3 flex items-center gap-3 text-left cursor-pointer transition-all hover:shadow-sm hover:border-[#3C5C37]"
            style="background-color: var(--card-bg); border-color: var(--card-border);"
          >
            <div class="w-10 h-10 rounded-xl flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105 shrink-0" style="background-color: #3C5C37; color: #F4EFE6;">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M19 8v6M16 11h6"/>
              </svg>
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold tracking-tight" style="color: var(--ink);">Nouveau malade</div>
              <div class="text-[11px]" style="color: var(--ink-muted);">Créer un dossier</div>
            </div>
          </button>

          <button
            type="button"
            data-action="open-whatsapp"
            class="group rounded-2xl border px-4 py-3 flex items-center gap-3 text-left cursor-pointer transition-all hover:shadow-sm hover:border-[#25D366]"
            style="background-color: var(--card-bg); border-color: var(--card-border);"
          >
            <div class="w-10 h-10 rounded-xl flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105 shrink-0" style="background-color: #25D366; color: #FFFFFF;">
              <svg class="w-5 h-5" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">
                <path d="M16 3C8.82 3 3 8.82 3 16c0 2.49.7 4.82 1.92 6.8L3.6 28.4l5.76-1.51A12.92 12.92 0 0 0 16 29c7.18 0 13-5.82 13-13S23.18 3 16 3Zm0 23.62a10.6 10.6 0 0 1-5.4-1.48l-.39-.23-3.42.9.91-3.33-.25-.4A10.62 10.62 0 1 1 26.62 16c0 5.86-4.76 10.62-10.62 10.62Zm5.83-7.95c-.32-.16-1.89-.93-2.18-1.04-.29-.11-.51-.16-.72.16-.21.32-.82 1.04-1.01 1.25-.19.21-.37.24-.69.08-.32-.16-1.35-.5-2.57-1.59-.95-.85-1.59-1.9-1.78-2.22-.19-.32-.02-.49.14-.65.14-.14.32-.37.48-.56.16-.19.21-.32.32-.53.11-.21.05-.4-.03-.56-.08-.16-.72-1.74-.99-2.38-.26-.62-.53-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.09-1.12 2.66 0 1.57 1.15 3.09 1.31 3.3.16.21 2.26 3.45 5.47 4.84.76.33 1.36.53 1.82.67.77.24 1.46.21 2.01.13.61-.09 1.89-.77 2.15-1.52.27-.75.27-1.39.19-1.52-.08-.13-.29-.21-.61-.37Z"/>
              </svg>
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold tracking-tight" style="color: var(--ink);">Synchro WhatsApp</div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold mt-0.5">
                <span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style="background-color: var(--card-subtle); color: var(--ink-muted);">
                  <span class="w-1.5 h-1.5 rounded-full ${connected ? 'bg-[#7FA074]' : 'bg-amber-400'}"></span>
                  ${connected ? 'Connecté' : 'QR à scanner'}
                </span>
                ${queueCount > 0 ? `<span class="tabular-nums rounded-full px-2 py-0.5 bg-amber-500/15 text-amber-800 font-bold">${queueCount} à valider</span>` : ''}
              </div>
            </div>
          </button>

          <button
            type="button"
            data-action="open-staff"
            class="group rounded-2xl border px-4 py-3 flex items-center gap-3 text-left cursor-pointer transition-all hover:shadow-sm hover:border-[#1E2421]"
            style="background-color: var(--card-bg); border-color: var(--card-border);"
          >
            <div class="w-10 h-10 rounded-xl flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105 shrink-0" style="background-color: #1E2421; color: #FCF9F3;">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
                <path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/>
                <path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/>
                <circle cx="20" cy="10" r="2"/>
                <path d="M18 3l.7 1.7L20.4 5.4l-1.7.7L18 7.8l-.7-1.7-1.7-.7 1.7-.7Z" fill="currentColor" stroke="none"/>
              </svg>
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold tracking-tight" style="color: var(--ink);">Staff Médical</div>
              <div class="text-[11px]" style="color: var(--ink-muted);">Agent IA · Discussion dossiers</div>
            </div>
          </button>
        </div>

        <div class="grid grid-cols-1 gap-4">
          ${renderPriorityPatientsPanel()}
          ${renderRecentItemsPanel()}
        </div>
      </div>

      <div class="xl:col-span-4 space-y-4">
        ${renderAlertsPanel()}
        ${renderTodoPanel()}
      </div>
    </div>
  `;
}

