import type { PatientRecord, ServiceDef } from '../../shared/types.js';
import { escapeHtml, renderBackHomeButton, statusDotHtml, statusLabel, statusPillClasses } from '../dom.js';
import { allPatientsFlat, clientState } from '../state.js';

function renderPatientListRow(service: ServiceDef, patient: PatientRecord, showServicePill: boolean): string {
  const locationLabel = showServicePill
    ? `${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}`
    : escapeHtml(patient.bed);

  return `
    <button
      type="button"
      data-action="select-patient"
      data-service-id="${escapeHtml(service.id)}"
      data-patient-id="${escapeHtml(patient.id)}"
      data-tab="updates"
      class="w-full px-5 py-4 text-left cursor-pointer transition-colors hover:bg-[#F3ECE0] space-y-1.5"
    >
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-2 min-w-0">
          <span class="rounded-md px-2.5 py-0.5 text-xs font-semibold shrink-0" style="background-color: var(--accent-soft); color: var(--accent-ink);">${locationLabel}</span>
          ${statusDotHtml(patient.status)}
          <span class="font-bold text-sm truncate">${escapeHtml(patient.name)}</span>
          <span class="text-xs tabular-nums" style="color: var(--ink-muted);">${patient.sex === 'H' ? 'Homme' : 'Femme'}, ${patient.age} ans · ${escapeHtml(patient.stayDay)}</span>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          ${
            patient.alert
              ? `<span class="rounded-md px-2 py-0.5 text-xs font-bold tabular-nums ${patient.status === 'critique' ? 'bg-red-600/12 text-red-700' : 'bg-amber-500/15 text-amber-800'}">${escapeHtml(patient.alert)}</span>`
              : ''
          }
          <span class="text-xs tabular-nums" style="color: var(--ink-muted);">${escapeHtml(patient.time)}</span>
          <span class="rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusPillClasses(patient.status)}">${statusLabel(patient.status)}</span>
        </div>
      </div>
      <div class="text-xs truncate" style="color: var(--ink-muted);">${escapeHtml(patient.dx)}</div>
      ${patient.updateNote ? `<div class="text-xs font-medium">${escapeHtml(patient.updateNote)}</div>` : ''}
    </button>
  `;
}

export function renderServiceView(service: ServiceDef): string {
  const count = service.patients.length;
  return `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-2">
          ${renderBackHomeButton()}
          <div class="flex flex-wrap items-center gap-2.5">
            <h1 class="text-xl md:text-2xl font-bold tracking-tight">${escapeHtml(service.name)}</h1>
            <span class="tabular-nums rounded-full px-2.5 py-0.5 text-xs font-semibold" style="background-color: var(--card-subtle); color: var(--ink-muted);">
              ${count} malade${count > 1 ? 's' : ''}
            </span>
          </div>
        </div>

        <button
          type="button"
          data-action="open-new-patient-service"
          data-service-id="${escapeHtml(service.id)}"
          class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
          style="background-color: var(--accent); color: #FBF8F2;"
        >
          + Nouveau malade
        </button>
      </div>

      <section class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
        ${
          count === 0
            ? '<div class="p-8 text-center text-xs" style="color: var(--ink-muted);">Aucun malade hospitalisé dans ce service pour le moment.</div>'
            : `<div class="divide-y" style="border-color: var(--card-border);">${service.patients.map((p) => renderPatientListRow(service, p, false)).join('')}</div>`
        }
      </section>
    </div>
  `;
}

export function renderSearchResultsView(): string {
  const q = clientState.nav.searchQuery.trim().toLowerCase();
  const matches = allPatientsFlat().filter(({ service, patient }) =>
    `${patient.name} ${patient.bed} ${patient.dx} ${service.name}`.toLowerCase().includes(q)
  );

  return `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-2">
          ${renderBackHomeButton()}
          <div class="flex flex-wrap items-center gap-2.5">
            <h1 class="text-xl md:text-2xl font-bold tracking-tight">Recherche : « ${escapeHtml(q)} »</h1>
            <span class="tabular-nums rounded-full px-2.5 py-0.5 text-xs font-semibold" style="background-color: var(--card-subtle); color: var(--ink-muted);">
              ${matches.length} résultat${matches.length > 1 ? 's' : ''}
            </span>
          </div>
        </div>

        <button type="button" data-action="go-home" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);">
          Effacer la recherche
        </button>
      </div>

      <section class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
        ${
          matches.length === 0
            ? '<div class="p-8 text-center text-xs" style="color: var(--ink-muted);">Aucun malade ne correspond à cette recherche.</div>'
            : `<div class="divide-y" style="border-color: var(--card-border);">${matches.map(({ service, patient }) => renderPatientListRow(service, patient, true)).join('')}</div>`
        }
      </section>
    </div>
  `;
}

export function renderArchivesView(): string {
  const archived = clientState.workspace.archivedPatients;
  return `
    <section class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="px-5 py-3.5 border-b flex items-center justify-between gap-2" style="border-color: var(--card-border);">
        <div>
          <h2 class="text-base font-bold">Malades sortis (Archives)</h2>
          <p class="text-xs" style="color: var(--ink-muted);">Séjours clôturés depuis VENUS</p>
        </div>
        ${renderBackHomeButton()}
      </div>
      <div class="divide-y" style="border-color: var(--card-border);">
        ${
          archived.length === 0
            ? '<div class="p-8 text-center text-xs" style="color: var(--ink-muted);">Aucun séjour clôturé pour le moment. Ouvrez une fiche malade puis cliquez sur « Sortie » pour tester l’archivage.</div>'
            : archived.map((a) => `
                <div class="px-5 py-4 space-y-1">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="rounded-md px-2 py-0.5 font-semibold" style="background-color: var(--card-subtle);">${escapeHtml(a.serviceName)} · ${escapeHtml(a.patient.bed)}</span>
                      <span class="font-bold text-sm truncate">${escapeHtml(a.patient.name)}</span>
                    </div>
                    <div class="flex items-center gap-2">
                      <span class="rounded-full px-2.5 py-0.5 font-semibold bg-stone-200 text-stone-700">${escapeHtml(a.reason)}</span>
                      <button type="button" data-action="delete-archive" data-archive-id="${escapeHtml(a.id)}" class="rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">
                        Supprimer
                      </button>
                    </div>
                  </div>
                  <div class="text-xs" style="color: var(--ink-muted);">${escapeHtml(a.patient.dx)}</div>
                </div>
              `).join('')
        }
      </div>
    </section>
  `;
}
