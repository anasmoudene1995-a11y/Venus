import type { PatientStatus, WhatsAppQueueItem, WhatsAppState } from '../../shared/types.js';
import { cleanNameFromFilename, isExcludedDoctorOrHeader, resolveQueueItemDisplayName } from '../../shared/patientName.js';
import { escapeHtml, flagBadgeHtml, renderBackHomeButton } from '../dom.js';
import { allPatientsFlat, clientState, getDisplayQueueItem } from '../state.js';

function isFinderCellDark(r: number, c: number): boolean {
  const lr = r >= 14 ? r - 14 : r;
  const lc = c >= 14 ? c - 14 : c;
  const onBorder = lr === 0 || lr === 6 || lc === 0 || lc === 6;
  const inCenter = lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4;
  return onBorder || inCenter;
}

function isQrCellDark(r: number, c: number): boolean {
  const inFinder = (r < 7 && c < 7) || (r < 7 && c >= 14) || (r >= 14 && c < 7);
  if (inFinder) return isFinderCellDark(r, c);
  return ((r * 7 + c * 11 + r * c) % 3) === 0;
}

function buildFakeQrSvg(): string {
  const cells: string[] = [];
  for (let r = 0; r < 21; r += 1) {
    for (let c = 0; c < 21; c += 1) {
      if (isQrCellDark(r, c)) {
        cells.push(`<rect x="${c * 8}" y="${r * 8}" width="8" height="8" fill="#1E2421"/>`);
      }
    }
  }
  return `<svg viewBox="0 0 168 168" class="w-44 h-44 mx-auto bg-white p-2.5 rounded-xl border" style="border-color: var(--card-border);">${cells.join('')}</svg>`;
}

function renderStepBar(_wa: WhatsAppState): string {
  return `
    <div class="flex items-center justify-start">
      ${renderBackHomeButton()}
    </div>
  `;
}

function renderQrStep(stepBar: string, wa: WhatsAppState): string {
  const status = wa.bridgeStatus ?? 'disconnected';
  const qrBox = wa.qrDataUrl
    ? `<img src="${escapeHtml(wa.qrDataUrl)}" alt="QR code WhatsApp" class="w-56 h-56 mx-auto bg-white p-2 rounded-xl border shadow-sm" style="border-color: var(--card-border);" />`
    : buildFakeQrSvg();

  const statusNote = status === 'connecting'
    ? '<div class="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold bg-amber-500/15 text-amber-900">Connexion à WhatsApp en cours… génération du QR code réel</div>'
    : status === 'qr'
      ? '<div class="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold bg-emerald-600/15 text-emerald-900">QR code réel prêt — scannez-le avec votre téléphone</div>'
      : status === 'error'
        ? `<div class="rounded-xl border px-3 py-2 text-xs font-medium text-red-800" style="background-color: #FEF2F2; border-color: #FECACA;">${escapeHtml(wa.bridgeError || 'Erreur de connexion WhatsApp.')}</div>`
        : '<div class="text-[11px] font-medium" style="color: var(--ink-muted);">Cliquez ci-dessous pour générer votre QR code WhatsApp réel (connexion permanente).</div>';

  return `
    <div class="space-y-4">
      ${stepBar}
      <div class="rounded-2xl border p-6 md:p-8 max-w-xl mx-auto text-center space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="space-y-1.5">
          <h2 class="text-lg font-bold">Connecter votre WhatsApp personnel</h2>
          <p class="text-xs" style="color: var(--ink-muted);">
            Ouvrez WhatsApp sur votre téléphone → <strong>Appareils connectés</strong> → <strong>Connecter un appareil</strong> puis scannez ce QR code.
          </p>
        </div>
        ${statusNote}
        <div class="${status === 'disconnected' && !wa.qrDataUrl ? 'opacity-35' : ''}">
          ${qrBox}
        </div>
        <div class="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
          <button type="button" data-action="wa-connect" class="rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
            ${status === 'qr' ? 'Actualiser le QR code réel' : status === 'connecting' ? 'Vérifier la connexion…' : 'Générer le QR code réel →'}
          </button>
          <button type="button" data-action="wa-pair" class="rounded-xl border px-4 py-2 text-xs font-medium cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink-muted);">
            Mode démo (simuler le scan)
          </button>
        </div>
        <p class="text-[11px]" style="color: var(--ink-muted);">
          Connexion unique : une fois appairé, votre WhatsApp reste connecté automatiquement à chaque ouverture de VENUS.
        </p>
      </div>
    </div>
  `;
}

function renderSelectChatsStep(stepBar: string, wa: WhatsAppState): string {
  const selectedCount = wa.discussions.filter((d) => d.checked).length;
  const connectedLabel = escapeHtml(wa.connectedName || wa.connectedPhone || clientState.auth.currentUser?.shortGreeting || 'Dr ANAS');

  return `
    <div class="space-y-4">
      ${stepBar}
      <div class="rounded-2xl border p-6 space-y-5 max-w-5xl mx-auto" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-600/15 text-emerald-900 mb-2">
              WhatsApp connecté (${connectedLabel})
            </span>
            <h2 class="text-lg font-bold">Choisir les discussions fournisseurs de bilans</h2>
            <p class="text-xs mt-1" style="color: var(--ink-muted);">
              Cochez uniquement les discussions et groupes autorisés à transmettre des bilans vers VENUS (discussion dédiée « VENUS » recommandée).
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${wa.bridgeStatus === 'connected' ? `<button type="button" data-action="wa-refresh-chats" class="rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border);">Actualiser mes groupes</button>` : ''}
            <button type="button" data-action="wa-disconnect" class="rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer text-red-700 hover:bg-red-50" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
              Déconnecter WhatsApp
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          ${wa.discussions.map((d) => `
            <label class="rounded-xl border p-3.5 flex items-start gap-3 cursor-pointer transition-colors" style="background-color: ${d.checked ? 'var(--card-subtle)' : 'var(--canvas-bg)'}; border-color: ${d.checked ? 'var(--accent)' : 'var(--card-border)'};">
              <input type="checkbox" class="wa-discussion-chk mt-0.5 rounded accent-[#3C5C37] cursor-pointer" data-discussion-id="${escapeHtml(d.id)}" ${d.checked ? 'checked' : ''} />
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-2">
                  <span class="font-bold text-xs truncate">${escapeHtml(d.name)}</span>
                  <span class="rounded px-2 py-0.5 text-[11px] font-semibold" style="background-color: var(--card-bg); color: var(--ink-muted);">${escapeHtml(d.type.split('·')[0])}</span>
                </div>
                <div class="text-[11px] mt-0.5 truncate" style="color: var(--ink-muted);">${escapeHtml(d.subtitle)}</div>
              </div>
            </label>
          `).join('')}
        </div>

        <div class="pt-3 border-t flex items-center justify-end" style="border-color: var(--card-border);">
          <button type="button" data-action="wa-confirm" class="rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
            Activer la surveillance (${selectedCount} sélectionnée${selectedCount > 1 ? 's' : ''}) →
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderWaStatusPills(currentStatus: PatientStatus): string {
  const options: ReadonlyArray<{ value: PatientStatus; label: string; bg: string; color: string; border: string; dot: string }> = [
    { value: 'stable', label: 'Stable', bg: 'rgba(111,143,99,0.16)', color: '#3C5C37', border: '#6F8F63', dot: '#6F8F63' },
    { value: 'vigilance', label: 'À surveiller', bg: 'rgba(212,162,76,0.2)', color: '#92400E', border: '#D4A24C', dot: '#D4A24C' },
    { value: 'critique', label: 'Critique', bg: 'rgba(201,59,59,0.14)', color: '#A12F2F', border: '#C93B3B', dot: '#C93B3B' }
  ];
  return `
    <div class="flex flex-wrap items-center gap-1.5">
      <input id="wa-new-status" type="hidden" value="${currentStatus}" />
      ${options.map((opt) => {
        const active = opt.value === currentStatus;
        return `
          <button type="button" data-action="wa-set-new-status" data-status="${opt.value}" class="wa-new-status-pill inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap" style="background-color: ${active ? opt.bg : 'var(--card-bg)'}; border-color: ${active ? opt.border : 'var(--card-border)'}; color: ${active ? opt.color : 'var(--ink-muted)'};">
            <span class="w-1.5 h-1.5 rounded-full" style="background-color: ${opt.dot};"></span>
            ${opt.label}
          </button>`;
      }).join('')}
    </div>
  `;
}

function renderPatientAssignmentBox(item: WhatsAppQueueItem): string {
  const patientsFlat = allPatientsFlat();
  const services = clientState.workspace.services;
  const newSrv = services.find((s) => s.id === item.newServiceId) ?? services[0];
  const occupiedBeds = new Set((newSrv?.patients ?? []).map((p) => p.bed));
  const selectedStatus: PatientStatus = item.newStatus ?? 'stable';
  const hasInvalidDoctorName = isExcludedDoctorOrHeader(item.newLastName) || isExcludedDoctorOrHeader(item.newFirstName);
  const safeLast = hasInvalidDoctorName ? cleanNameFromFilename(item.filename).split(/\s+/)[0]?.toUpperCase() ?? '' : item.newLastName;
  const safeFirst = hasInvalidDoctorName ? cleanNameFromFilename(item.filename).split(/\s+/).slice(1).join(' ') : item.newFirstName;

  const firstFreeRoom = newSrv?.rooms.find((r) => !occupiedBeds.has(r)) ?? newSrv?.rooms[0] ?? '';
  const selectedBed = occupiedBeds.has(item.newBed) ? firstFreeRoom : item.newBed;

  const newPatientFields = item.createNewMode && newSrv
    ? `<div class="space-y-2 pt-0.5 text-xs">
         <!-- Ligne 1 : Identité & démographie -->
         <div class="grid grid-cols-2 sm:grid-cols-12 gap-2">
           <div class="sm:col-span-3">
             <label class="block mb-0.5 text-[10px] font-bold uppercase tracking-wide" style="color: var(--ink-muted);">Nom</label>
             <input id="wa-new-last" type="text" value="${escapeHtml(safeLast)}" class="w-full rounded-lg border px-2 py-1 uppercase font-semibold" style="background-color: var(--card-bg); border-color: var(--card-border);" />
           </div>
           <div class="sm:col-span-3">
             <label class="block mb-0.5 text-[10px] font-bold uppercase tracking-wide" style="color: var(--ink-muted);">Prénom</label>
             <input id="wa-new-first" type="text" value="${escapeHtml(safeFirst)}" class="w-full rounded-lg border px-2 py-1" style="background-color: var(--card-bg); border-color: var(--card-border);" />
           </div>
           <div class="sm:col-span-2">
             <label class="block mb-0.5 text-[10px] font-bold uppercase tracking-wide" style="color: var(--ink-muted);">Sexe</label>
             <select id="wa-new-sex" class="w-full rounded-lg border px-1.5 py-1" style="background-color: var(--card-bg); border-color: var(--card-border);">
               <option value="H" ${item.newSex === 'H' ? 'selected' : ''}>Homme</option>
               <option value="F" ${item.newSex === 'F' ? 'selected' : ''}>Femme</option>
             </select>
           </div>
           <div class="sm:col-span-1">
             <label class="block mb-0.5 text-[10px] font-bold uppercase tracking-wide" style="color: var(--ink-muted);">Âge</label>
             <input id="wa-new-age" type="number" min="0" max="130" step="1" value="${escapeHtml(item.newAge)}" class="w-full rounded-lg border px-2 py-1 tabular-nums" style="background-color: var(--card-bg); border-color: var(--card-border);" />
           </div>
           <div class="sm:col-span-3">
             <label class="block mb-0.5 text-[10px] font-bold uppercase tracking-wide" style="color: var(--ink-muted);">Diagnostic</label>
             <input id="wa-new-dx" type="text" value="${escapeHtml(item.newDx)}" placeholder="Ex. Choc septique…" class="w-full rounded-lg border px-2 py-1" style="background-color: var(--card-bg); border-color: var(--card-border);" />
           </div>
         </div>
         <!-- Ligne 2 : Service, lit/chambre, statut -->
         <div class="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
           <div class="sm:col-span-4">
             <label class="block mb-0.5 text-[10px] font-bold uppercase tracking-wide" style="color: var(--ink-muted);">Service</label>
             <select id="wa-new-srv" class="w-full rounded-lg border px-2 py-1" style="background-color: var(--card-bg); border-color: var(--card-border);">
               ${services.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === item.newServiceId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
             </select>
           </div>
           <div class="sm:col-span-3">
             <label class="block mb-0.5 text-[10px] font-bold uppercase tracking-wide" style="color: var(--ink-muted);">Salle / Box / Ch.</label>
             <select id="wa-new-bed" class="w-full rounded-lg border px-2 py-1" style="background-color: var(--card-bg); border-color: var(--card-border);">
               ${newSrv.rooms.map((rm) => {
                 const isOcc = occupiedBeds.has(rm);
                 return `<option value="${escapeHtml(rm)}" ${rm === selectedBed ? 'selected' : ''} ${isOcc ? 'disabled' : ''}>${escapeHtml(rm)}${isOcc ? ' (Occupé)' : ''}</option>`;
               }).join('')}
             </select>
           </div>
           <div class="col-span-2 sm:col-span-5">
             <label class="block mb-0.5 text-[10px] font-bold uppercase tracking-wide" style="color: var(--ink-muted);">Statut</label>
             ${renderWaStatusPills(selectedStatus)}
           </div>
         </div>
       </div>`
    : '';

  return `
    <div class="rounded-xl border p-3 space-y-2.5" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-[11px] font-bold uppercase tracking-wider shrink-0" style="color: var(--ink-muted);">Affecter au dossier :</span>
        <select id="wa-patient-match" class="flex-1 min-w-[200px] rounded-lg border px-2.5 py-1.5 text-xs font-semibold outline-none" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <option value="__new__" ${item.createNewMode ? 'selected' : ''}>+ Créer un nouveau malade…</option>
          ${patientsFlat.map(({ service, patient }) => `<option value="${escapeHtml(patient.id)}" ${!item.createNewMode && item.matchedPatientId === patient.id ? 'selected' : ''}>${escapeHtml(patient.name)} — ${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}</option>`).join('')}
        </select>
      </div>
      ${newPatientFields}
    </div>
  `;
}

function renderQueueDetail(item: WhatsAppQueueItem): string {
  return `
    <section class="rounded-2xl border p-4 space-y-3 min-w-0" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <!-- Barre d'infos fichier + actions -->
      <div class="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5" style="border-color: var(--card-border);">
        <div class="min-w-0 flex-1">
          <div class="text-[11px] font-semibold truncate" style="color: var(--ink-muted);">${escapeHtml(item.sender)} · ${escapeHtml(item.receivedAt)}</div>
          <h2 class="text-sm font-bold truncate mt-0.5">${escapeHtml(item.filename)}</h2>
          ${item.caption ? `<p class="text-[11px] truncate" style="color: var(--ink-muted);">Message : « ${escapeHtml(item.caption)} »</p>` : ''}
        </div>
        <div class="flex flex-wrap items-center gap-1.5 shrink-0">
          <button type="button" data-action="wa-preview-queue-media" data-queue-id="${escapeHtml(item.id)}" class="rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer hover:opacity-85 inline-flex items-center gap-1.5" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink);">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
            Aperçu PDF
          </button>
        </div>
      </div>

      <!-- Formulaire compact affectation patient -->
      ${renderPatientAssignmentBox(item)}

      <!-- Tableau éditable complet des résultats -->
      <div class="rounded-xl border overflow-hidden" style="border-color: var(--card-border);">
        <div class="overflow-x-auto max-h-[calc(100vh-370px)] min-h-[200px] overflow-y-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead class="sticky top-0 z-10">
              <tr class="border-b" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                <th class="px-3 py-2 font-bold">Paramètre</th>
                <th class="px-2 py-2 font-bold w-28">Valeur</th>
                <th class="px-2 py-2 font-bold w-28">Unité</th>
                <th class="px-2 py-2 font-bold w-28">Statut</th>
                <th class="px-2 py-2 w-9 text-center" aria-label="Supprimer"></th>
              </tr>
            </thead>
            <tbody class="divide-y" style="border-color: var(--card-border);">
              ${item.values.length === 0
                ? `<tr><td colspan="5" class="px-3 py-5 text-center text-xs" style="color: var(--ink-muted);">Aucun paramètre extrait. Cliquez sur « + Ajouter un paramètre » ci-dessous pour saisir une valeur manuellement.</td></tr>`
                : item.values.map((v, idx) => `
                  <tr class="hover:bg-black/[0.02]">
                    <td class="px-2.5 py-1.5">
                      <input type="text" data-wa-name-idx="${idx}" value="${escapeHtml(v.name)}" placeholder="Ex. Créatinine" class="wa-name-input w-full rounded-md border px-2 py-1 text-xs font-semibold outline-none focus:border-[#3C5C37]" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
                    </td>
                    <td class="px-2 py-1.5">
                      <input type="text" data-wa-val-idx="${idx}" value="${escapeHtml(v.value)}" placeholder="0,0" class="wa-val-input w-full rounded-md border px-2 py-1 tabular-nums font-bold text-center outline-none focus:border-[#3C5C37]" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
                    </td>
                    <td class="px-2 py-1.5">
                      <input type="text" data-wa-unit-idx="${idx}" value="${escapeHtml(v.unit)}" placeholder="Ex. mg/L" class="wa-unit-input w-full rounded-md border px-2 py-1 text-xs outline-none focus:border-[#3C5C37]" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
                    </td>
                    <td class="px-2 py-1.5">${flagBadgeHtml(v.flag)}</td>
                    <td class="px-1.5 py-1.5 text-center">
                      <button type="button" data-action="wa-remove-param" data-param-idx="${idx}" title="Supprimer cette ligne" aria-label="Supprimer ce paramètre" class="inline-flex items-center justify-center w-6 h-6 rounded-md text-sm font-bold text-red-700 hover:bg-red-50 cursor-pointer">×</button>
                    </td>
                  </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div class="px-3 py-2 border-t flex items-center justify-between gap-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          <button type="button" data-action="wa-add-param" class="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-bg); border-color: var(--card-border); color: #3C5C37;">
            + Ajouter un paramètre
          </button>
          <span class="text-[11px]" style="color: var(--ink-muted);">${item.values.length} paramètre${item.values.length > 1 ? 's' : ''}</span>
        </div>
      </div>

      <!-- Barre de validation -->
      <div class="flex flex-wrap items-center justify-end gap-2 pt-0.5">
        <button type="button" data-action="wa-reject" data-queue-id="${escapeHtml(item.id)}" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">
          Ignorer ce message
        </button>
        <button type="button" data-action="wa-validate" data-queue-id="${escapeHtml(item.id)}" class="rounded-xl px-4 py-2 text-xs font-bold cursor-pointer" style="background-color: #3C5C37; color: #F4EFE6;">
          Valider et ajouter au dossier →
        </button>
      </div>
    </section>
  `;
}

function renderLeftQueueList(wa: WhatsAppState, selectedId: string | null): string {
  if (wa.queue.length === 0) {
    return `<div class="p-6 text-center text-xs" style="color: var(--ink-muted);">Aucun bilan en attente. Les prochains PDF et photos reçus apparaîtront ici.</div>`;
  }
  return `
    <div class="divide-y overflow-y-auto flex-1 min-h-0" style="border-color: var(--card-border);">
      ${wa.queue.map((q) => {
        const displayTitle = resolveQueueItemDisplayName(q.detectedName, q.filename);
        const isActive = q.id === selectedId;
        return `
        <div class="flex items-start gap-1.5 p-2.5 transition-colors" style="background-color: ${isActive ? 'var(--card-subtle)' : 'transparent'};">
          <button type="button" data-action="wa-select-queue" data-queue-id="${escapeHtml(q.id)}" class="flex-1 min-w-0 text-left cursor-pointer space-y-1 p-1">
            <div class="flex items-center justify-between gap-2 text-[11px]">
              <span class="rounded px-1.5 py-0.5 font-bold" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(q.fileType)}</span>
              <span class="tabular-nums" style="color: var(--ink-muted);">${escapeHtml(q.receivedAt)}</span>
            </div>
            <div class="text-xs font-bold truncate">${escapeHtml(displayTitle)}</div>
            <div class="text-[11px] truncate" style="color: var(--ink-muted);">${escapeHtml(q.filename)}</div>
          </button>
          <button type="button" data-action="wa-reject" data-queue-id="${escapeHtml(q.id)}" title="Ignorer / Supprimer ce bilan" aria-label="Ignorer ou supprimer ${escapeHtml(displayTitle)}" class="shrink-0 mt-1 p-1.5 rounded-lg border cursor-pointer text-red-700 hover:bg-red-50 transition-colors" style="border-color: var(--card-border); background-color: var(--card-bg);">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          </button>
        </div>`;
      }).join('')}
    </div>
  `;
}

function renderLeftHistoryTab(): string {
  const history = clientState.whatsapp.history;
  const wa = clientState.whatsapp.data;
  const rawQuery = clientState.whatsapp.historySearchQuery;
  const q = rawQuery.trim().toLowerCase();
  const filtered = (q
    ? history.filter((m) =>
        `${m.sender} ${m.chatName} ${m.filename} ${m.text} ${m.timeLabel}`.toLowerCase().includes(q)
      )
    : history
  ).slice().sort((a, b) => b.timestamp - a.timestamp);
  const totalCount = Math.max(wa.historyCount ?? 0, history.length);
  const chatName = history[0]?.chatName || wa.discussions.find((d) => d.checked)?.name || 'Discussion WhatsApp';

  return `
    <div class="flex flex-col flex-1 min-h-0">
      <div class="p-2.5 border-b space-y-2" style="border-color: var(--card-border); background-color: var(--canvas-bg);">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-bold truncate" style="color: var(--ink);">${escapeHtml(chatName)}</div>
            <div class="text-[10px]" style="color: var(--ink-muted);">${q ? `${filtered.length} / ` : ''}${totalCount} msg</div>
          </div>
          <button type="button" data-action="wa-sync-history" class="rounded-lg border px-2 py-1 text-[10px] font-semibold cursor-pointer hover:opacity-85 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">
            ${wa.historySyncing ? 'Synchro…' : 'Synchroniser'}
          </button>
        </div>
        <div class="relative">
          <svg class="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style="color: var(--ink-muted);" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input id="wa-history-search" type="search" value="${escapeHtml(rawQuery)}" placeholder="Rechercher un patient…" class="w-full rounded-lg border pl-8 pr-2.5 py-1 text-xs outline-none" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);" />
        </div>
      </div>
      ${
        filtered.length === 0
          ? `<div class="p-5 text-center text-xs flex-1" style="color: var(--ink-muted);">${q ? `Aucun message pour « ${escapeHtml(rawQuery)} ».` : 'Aucun message synchronisé.'}</div>`
          : `<div class="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2" style="background-color: var(--canvas-bg);">
              ${filtered.map((m) => {
                const isMedia = m.fileType === 'PDF' || m.fileType === 'Image';
                return `
                <div class="flex ${m.fromMe ? 'justify-end' : 'justify-start'}">
                  <div class="max-w-[92%] rounded-xl border px-2.5 py-2 text-[11px] space-y-1" style="background-color: ${m.fromMe ? '#3C5C37' : 'var(--card-bg)'}; border-color: ${m.fromMe ? '#3C5C37' : 'var(--card-border)'}; color: ${m.fromMe ? '#F4EFE6' : 'var(--ink)'};">
                    <div class="flex items-center justify-between gap-2 text-[10px] opacity-80">
                      <span class="font-bold truncate">${escapeHtml(m.sender)}</span>
                      <span class="tabular-nums shrink-0">${escapeHtml(m.timeLabel)}</span>
                    </div>
                    ${isMedia
                      ? `<div class="flex flex-wrap items-center gap-1 pt-0.5">
                          <button type="button" data-action="wa-preview-media" data-msg-id="${escapeHtml(m.id)}" class="rounded px-1.5 py-0.5 text-[10px] font-bold underline cursor-pointer truncate max-w-full" style="background-color: ${m.fromMe ? 'rgba(255,255,255,0.2)' : 'var(--card-subtle)'}; color: inherit;">
                            ${escapeHtml(m.fileType)}${m.filename ? ` · ${escapeHtml(m.filename)}` : ''}
                          </button>
                          <button type="button" data-action="wa-extract-msg" data-msg-id="${escapeHtml(m.id)}" class="rounded px-1.5 py-0.5 text-[10px] font-bold cursor-pointer border" style="background-color: ${m.fromMe ? '#FDE047' : '#FEF3C7'}; color: #1E2421; border-color: #D97706;">
                            ⚡ Extraire
                          </button>
                          <button type="button" data-action="wa-create-patient-from-msg" data-msg-id="${escapeHtml(m.id)}" class="rounded px-1.5 py-0.5 text-[10px] font-bold cursor-pointer" style="background-color: ${m.fromMe ? '#F4EFE6' : '#3C5C37'}; color: ${m.fromMe ? '#1E2421' : '#F4EFE6'};">
                            ＋ Dossier
                          </button>
                        </div>`
                      : ''}
                    <div class="whitespace-pre-line leading-snug break-words">${escapeHtml(m.text)}</div>
                  </div>
                </div>`;
              }).join('')}
            </div>`
      }
    </div>
  `;
}

function renderLeftPanel(wa: WhatsAppState, selectedId: string | null): string {
  const activeTab = clientState.whatsapp.leftTab;
  const tabClass = (isActive: boolean): string =>
    `flex-1 px-2.5 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer truncate ${
      isActive ? '' : 'border-transparent opacity-70 hover:opacity-100'
    }`;

  return `
    <aside class="rounded-2xl border overflow-hidden flex flex-col lg:h-[calc(100vh-140px)] lg:min-h-[540px] max-h-[680px] lg:max-h-none" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex border-b shrink-0" style="border-color: var(--card-border); background-color: var(--card-subtle);">
        <button type="button" data-action="wa-set-left-tab" data-tab="queue" class="${tabClass(activeTab === 'queue')}" style="${activeTab === 'queue' ? 'border-color: #3C5C37; color: #3C5C37; background-color: var(--card-bg);' : 'color: var(--ink-muted);'}">
          À valider (${wa.queue.length})
        </button>
        <button type="button" data-action="wa-set-left-tab" data-tab="history" class="${tabClass(activeTab === 'history')}" style="${activeTab === 'history' ? 'border-color: #3C5C37; color: #3C5C37; background-color: var(--card-bg);' : 'color: var(--ink-muted);'}">
          Discussion WhatsApp
        </button>
      </div>
      ${activeTab === 'queue' ? renderLeftQueueList(wa, selectedId) : renderLeftHistoryTab()}
    </aside>
  `;
}

export function renderWhatsAppView(): string {
  const wa = clientState.whatsapp.data;
  const stepBar = renderStepBar(wa);

  if (wa.waStep === 'qr') return renderQrStep(stepBar, wa);
  if (wa.waStep === 'select_chats') return renderSelectChatsStep(stepBar, wa);

  const item = getDisplayQueueItem();

  const topControls = `
    <div class="flex flex-wrap items-center justify-between gap-2.5">
      ${stepBar}
      <div class="rounded-2xl border px-3 py-2 flex flex-wrap items-center gap-2 text-xs" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <span class="rounded-full px-2.5 py-0.5 font-bold bg-emerald-600/15 text-emerald-900 inline-flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
          WhatsApp connecté en permanence
        </span>
        <button type="button" data-action="wa-reopen-chats" class="rounded-lg border px-2.5 py-1 font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          Changer les discussions
        </button>
        <button type="button" data-action="wa-sync-history" class="rounded-lg border px-2.5 py-1 font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          Synchroniser l’historique
        </button>
        <button type="button" data-action="wa-disconnect" class="rounded-lg border px-2.5 py-1 font-medium cursor-pointer text-red-700 hover:bg-red-50" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          Déconnecter WhatsApp
        </button>
      </div>
    </div>
  `;

  const rightPanel = item
    ? renderQueueDetail(item)
    : `
      <section class="rounded-2xl border border-dashed p-10 text-center space-y-2 flex flex-col items-center justify-center min-h-[320px]" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="text-base font-bold">Tous les bilans WhatsApp ont été traités</div>
        <p class="text-xs max-w-md" style="color: var(--ink-muted);">
          Les prochains PDF et photos reçus dans la discussion dédiée apparaîtront automatiquement dans l’onglet « À valider ».
        </p>
        <button type="button" data-action="wa-set-left-tab" data-tab="history" class="mt-2 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          Parcourir la discussion WhatsApp →
        </button>
      </section>
    `;

  return `
    <div class="w-full space-y-3">
      ${topControls}
      <div class="grid grid-cols-1 lg:grid-cols-[minmax(300px,30%)_1fr] gap-4 items-start">
        ${renderLeftPanel(wa, item?.id ?? null)}
        ${rightPanel}
      </div>
    </div>
  `;
}
