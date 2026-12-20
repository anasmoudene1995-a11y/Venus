import type { WhatsAppQueueItem, WhatsAppState } from '../../shared/types.js';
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
    ? '<div class="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold bg-amber-500/15 text-amber-900">Connexion Ã  WhatsApp en coursâ€¦ gÃ©nÃ©ration du QR code rÃ©el</div>'
    : status === 'qr'
      ? '<div class="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold bg-emerald-600/15 text-emerald-900">QR code rÃ©el prÃªt â€” scannez-le avec votre tÃ©lÃ©phone</div>'
      : status === 'error'
        ? `<div class="rounded-xl border px-3 py-2 text-xs font-medium text-red-800" style="background-color: #FEF2F2; border-color: #FECACA;">${escapeHtml(wa.bridgeError || 'Erreur de connexion WhatsApp.')}</div>`
        : '<div class="text-[11px] font-medium" style="color: var(--ink-muted);">Cliquez ci-dessous pour gÃ©nÃ©rer votre QR code WhatsApp rÃ©el (connexion permanente).</div>';

  return `
    <div class="space-y-4">
      ${stepBar}
      <div class="rounded-2xl border p-6 md:p-8 max-w-xl mx-auto text-center space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="space-y-1.5">
          <h2 class="text-lg font-bold">Connecter votre WhatsApp personnel</h2>
          <p class="text-xs" style="color: var(--ink-muted);">
            Ouvrez WhatsApp sur votre tÃ©lÃ©phone â†’ <strong>Appareils connectÃ©s</strong> â†’ <strong>Connecter un appareil</strong> puis scannez ce QR code.
          </p>
        </div>
        ${statusNote}
        <div class="${status === 'disconnected' && !wa.qrDataUrl ? 'opacity-35' : ''}">
          ${qrBox}
        </div>
        <div class="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
          <button type="button" data-action="wa-connect" class="rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
            ${status === 'qr' ? 'Actualiser le QR code rÃ©el' : status === 'connecting' ? 'VÃ©rifier la connexionâ€¦' : 'GÃ©nÃ©rer le QR code rÃ©el â†’'}
          </button>
          <button type="button" data-action="wa-pair" class="rounded-xl border px-4 py-2 text-xs font-medium cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink-muted);">
            Mode dÃ©mo (simuler le scan)
          </button>
        </div>
        <p class="text-[11px]" style="color: var(--ink-muted);">
          Connexion unique : une fois appairÃ©, votre WhatsApp reste connectÃ© automatiquement Ã  chaque ouverture de VENUS.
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
      <div class="rounded-2xl border p-6 space-y-5" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-600/15 text-emerald-900 mb-2">
              WhatsApp connectÃ© (${connectedLabel})
            </span>
            <h2 class="text-lg font-bold">Choisir les discussions fournisseurs de bilans</h2>
            <p class="text-xs mt-1" style="color: var(--ink-muted);">
              Cochez uniquement les discussions et groupes autorisÃ©s Ã  transmettre des bilans vers VENUS (discussion dÃ©diÃ©e Â« VENUS Â» recommandÃ©e).
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            ${wa.bridgeStatus === 'connected' ? `<button type="button" data-action="wa-refresh-chats" class="rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border);">Actualiser mes groupes</button>` : ''}
            <button type="button" data-action="wa-disconnect" class="rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer text-red-700 hover:bg-red-50" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
              DÃ©connecter WhatsApp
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
                  <span class="rounded px-2 py-0.5 text-[11px] font-semibold" style="background-color: var(--card-bg); color: var(--ink-muted);">${escapeHtml(d.type.split('Â·')[0])}</span>
                </div>
                <div class="text-[11px] mt-0.5 truncate" style="color: var(--ink-muted);">${escapeHtml(d.subtitle)}</div>
              </div>
            </label>
          `).join('')}
        </div>

        <div class="pt-3 border-t flex items-center justify-end" style="border-color: var(--card-border);">
          <button type="button" data-action="wa-confirm" class="rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
            Activer la surveillance (${selectedCount} sÃ©lectionnÃ©e${selectedCount > 1 ? 's' : ''}) â†’
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderPatientAssignmentBox(item: WhatsAppQueueItem): string {
  const patientsFlat = allPatientsFlat();
  const services = clientState.workspace.services;
  const newSrv = services.find((s) => s.id === item.newServiceId) ?? services[0];

  const newPatientFields = item.createNewMode && newSrv
    ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
         <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Nom</label><input id="wa-new-last" type="text" value="${escapeHtml(item.newLastName)}" class="w-full rounded-lg border px-2.5 py-1.5 uppercase" style="background-color: var(--card-bg); border-color: var(--card-border);" /></div>
         <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">PrÃ©nom</label><input id="wa-new-first" type="text" value="${escapeHtml(item.newFirstName)}" class="w-full rounded-lg border px-2.5 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);" /></div>
         <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Sexe</label><select id="wa-new-sex" class="w-full rounded-lg border px-2 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);"><option value="H" ${item.newSex === 'H' ? 'selected' : ''}>Homme</option><option value="F" ${item.newSex === 'F' ? 'selected' : ''}>Femme</option></select></div>
         <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Ã‚ge</label><input id="wa-new-age" type="number" value="${escapeHtml(item.newAge)}" class="w-full rounded-lg border px-2.5 py-1.5 tabular-nums" style="background-color: var(--card-bg); border-color: var(--card-border);" /></div>
         <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Service</label><select id="wa-new-srv" class="w-full rounded-lg border px-2 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);">${services.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === item.newServiceId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
         <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Salle / Box / Ch.</label><select id="wa-new-bed" class="w-full rounded-lg border px-2 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);">${newSrv.rooms.map((rm) => `<option value="${escapeHtml(rm)}" ${rm === item.newBed ? 'selected' : ''}>${escapeHtml(rm)}</option>`).join('')}</select></div>
         <div class="col-span-2 sm:col-span-4"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Diagnostic</label><input id="wa-new-dx" type="text" value="${escapeHtml(item.newDx)}" class="w-full rounded-lg border px-2.5 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);" /></div>
       </div>`
    : '';

  return `
    <div class="rounded-xl border p-4 space-y-3" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
      <div class="text-xs font-bold uppercase tracking-wider" style="color: var(--ink-muted);">Affecter au dossier malade</div>
      <select id="wa-patient-match" class="w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <option value="__new__" ${item.createNewMode ? 'selected' : ''}>+ CrÃ©er un nouveau maladeâ€¦</option>
        ${patientsFlat.map(({ service, patient }) => `<option value="${escapeHtml(patient.id)}" ${!item.createNewMode && item.matchedPatientId === patient.id ? 'selected' : ''}>${escapeHtml(patient.name)} â€” ${escapeHtml(service.name)} Â· ${escapeHtml(patient.bed)}</option>`).join('')}
      </select>
      ${newPatientFields}
    </div>
  `;
}

function renderQueueDetail(item: WhatsAppQueueItem): string {
  const showRaw = clientState.whatsapp.showRawText;
  return `
    <section class="lg:col-span-8 rounded-2xl border p-5 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex flex-wrap items-start justify-between gap-3 border-b pb-3" style="border-color: var(--card-border);">
        <div>
          <div class="text-xs font-semibold" style="color: var(--ink-muted);">${escapeHtml(item.sender)} Â· ${escapeHtml(item.receivedAt)}</div>
          <h2 class="text-base font-bold mt-0.5">${escapeHtml(item.filename)}</h2>
          <p class="text-xs mt-0.5" style="color: var(--ink-muted);">Message : Â« ${escapeHtml(item.caption)} Â»</p>
        </div>
        <button type="button" data-action="wa-toggle-raw" class="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          ${showRaw ? 'Masquer texte source' : 'Voir texte source'}
        </button>
      </div>

      ${showRaw ? `<pre class="rounded-xl border p-3.5 text-xs font-mono whitespace-pre-wrap" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${escapeHtml(item.rawExcerpt)}</pre>` : ''}

      ${renderPatientAssignmentBox(item)}

      <div class="rounded-xl border overflow-hidden" style="border-color: var(--card-border);">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="border-b" style="background-color: var(--card-subtle); border-color: var(--card-border);">
              <th class="px-3.5 py-2 font-bold">ParamÃ¨tre</th>
              <th class="px-3.5 py-2 font-bold">Valeur extraite</th>
              <th class="px-3.5 py-2 font-bold">UnitÃ©</th>
              <th class="px-3.5 py-2 font-bold">Statut</th>
            </tr>
          </thead>
          <tbody class="divide-y" style="border-color: var(--card-border);">
            ${item.values.map((v, idx) => `
              <tr>
                <td class="px-3.5 py-2 font-semibold">${escapeHtml(v.name)}</td>
                <td class="px-3.5 py-2">
                  <input type="text" data-wa-val-idx="${idx}" value="${escapeHtml(v.value)}" class="wa-val-input w-24 rounded-lg border px-2 py-1 tabular-nums font-bold text-center outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
                  ${v.converted ? '<span class="ml-1 text-[11px]" style="color: #3C5C37;">(converti)</span>' : ''}
                </td>
                <td class="px-3.5 py-2" style="color: var(--ink-muted);">${escapeHtml(v.unit)}</td>
                <td class="px-3.5 py-2">${flagBadgeHtml(v.flag)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>

      <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button type="button" data-action="wa-reject" data-queue-id="${escapeHtml(item.id)}" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">
          Ignorer ce message
        </button>
        <button type="button" data-action="wa-validate" data-queue-id="${escapeHtml(item.id)}" class="rounded-xl px-4 py-2 text-xs font-bold cursor-pointer" style="background-color: #3C5C37; color: #F4EFE6;">
          Valider et ajouter au dossier â†’
        </button>
      </div>
    </section>
  `;
}

function renderGroupHistoryPanel(): string {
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
  const chatPicture = (history[0] as { pictureUrl?: string } | undefined)?.pictureUrl || (wa.discussions.find((d) => d.checked) as { pictureUrl?: string } | undefined)?.pictureUrl || '';
  const chatInitial = (chatName.trim().charAt(0) || 'W').toUpperCase();

  return `
    <section class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="px-4 py-3 border-b space-y-2.5" style="border-color: var(--card-border); background-color: var(--card-subtle);">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2.5 min-w-0">
            ${chatPicture
              ? `<img src="${escapeHtml(chatPicture)}" alt="" class="w-9 h-9 rounded-full object-cover border" style="border-color: var(--card-border);" />`
              : `<div class="w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(chatInitial)}</div>`}
            <div class="min-w-0">
              <h3 class="text-sm font-bold truncate" style="color: var(--ink);">${escapeHtml(chatName)}</h3>
              <p class="text-[11px]" style="color: var(--ink-muted);">${q ? `${filtered.length} / ` : ''}${totalCount} message${totalCount > 1 ? 's' : ''}</p>
            </div>
          </div>
          <button type="button" data-action="wa-sync-history" class="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-bg); border-color: var(--card-border);">
            ${wa.historySyncing ? 'Synchronisationâ€¦' : 'Synchroniser tout lâ€™historique'}
          </button>
        </div>
        <div class="flex items-center gap-2">
          <div class="relative flex-1">
            <svg class="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style="color: var(--ink-muted);" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
            <input id="wa-history-search" type="search" value="${escapeHtml(rawQuery)}" placeholder="Rechercher un patient dans cette discussionâ€¦" class="w-full rounded-xl border pl-8 pr-3 py-1.5 text-xs outline-none" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);" />
          </div>
        </div>
      </div>
      ${
        filtered.length === 0
          ? `<div class="p-6 text-center text-xs" style="color: var(--ink-muted);">${q ? `Aucun message trouvÃ© pour Â« ${escapeHtml(rawQuery)} Â».` : 'Aucun message synchronisÃ© pour lâ€™instant. Cliquez sur Â« Synchroniser tout lâ€™historique Â» aprÃ¨s la connexion de votre tÃ©lÃ©phone.'}</div>`
          : `<div class="max-h-[460px] overflow-y-auto p-4 space-y-2.5" style="background-color: var(--canvas-bg);">
              ${filtered.map((m) => {
                const isMedia = m.fileType === 'PDF' || m.fileType === 'Image';
                const mediaHref = `/api/whatsapp/media/${encodeURIComponent(m.id)}`;
                return `
                <div class="flex ${m.fromMe ? 'justify-end' : 'justify-start'}">
                  <div class="max-w-[85%] rounded-xl border px-3.5 py-2.5 text-xs space-y-1.5" style="background-color: ${m.fromMe ? '#3C5C37' : 'var(--card-bg)'}; border-color: ${m.fromMe ? '#3C5C37' : 'var(--card-border)'}; color: ${m.fromMe ? '#F4EFE6' : 'var(--ink)'};">
                    <div class="flex flex-wrap items-center justify-between gap-2 text-[10px] opacity-80">
                      <span class="font-bold">${escapeHtml(m.sender)} Â· ${escapeHtml(m.chatName)}</span>
                      <span class="tabular-nums">${escapeHtml(m.timeLabel)}</span>
                    </div>
                    ${isMedia
                      ? `<div class="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <button type="button" data-action="wa-preview-media" data-msg-id="${escapeHtml(m.id)}" class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold underline cursor-pointer" style="background-color: ${m.fromMe ? 'rgba(255,255,255,0.2)' : 'var(--card-subtle)'}; color: inherit;">
                            ${escapeHtml(m.fileType)}${m.filename ? ` Â· ${escapeHtml(m.filename)}` : ''}
                          </button>
                          <button type="button" data-action="wa-extract-msg" data-msg-id="${escapeHtml(m.id)}" class="rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer border" style="background-color: ${m.fromMe ? '#FDE047' : '#FEF3C7'}; color: #1E2421; border-color: #D97706;">
                            âš¡ Extraire bilan
                          </button>
                          <button type="button" data-action="wa-create-patient-from-msg" data-msg-id="${escapeHtml(m.id)}" class="rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer border" style="background-color: ${m.fromMe ? '#F4EFE6' : '#3C5C37'}; color: ${m.fromMe ? '#1E2421' : '#F4EFE6'}; border-color: transparent;">
                            ï¼‹ CrÃ©er dossier
                          </button>
                          ${m.hasLabValues ? `<span class="rounded px-1.5 py-0.5 text-[10px] font-bold bg-amber-500/25 text-amber-950">Bilan dÃ©tectÃ©</span>` : ''}
                        </div>`
                      : m.hasLabValues
                        ? `<div class="pt-0.5"><span class="rounded px-1.5 py-0.5 text-[10px] font-bold bg-amber-500/25 text-amber-950">Bilan dÃ©tectÃ©</span></div>`
                        : ''}
                    <div class="whitespace-pre-line leading-relaxed">${escapeHtml(m.text)}</div>
                  </div>
                </div>`;
              }).join('')}
            </div>`
      }
    </section>
  `;
}

export function renderWhatsAppView(): string {
  const wa = clientState.whatsapp.data;
  const stepBar = renderStepBar(wa);

  if (wa.waStep === 'qr') return renderQrStep(stepBar, wa);
  if (wa.waStep === 'select_chats') return renderSelectChatsStep(stepBar, wa);

  const item = getDisplayQueueItem();

  const topControls = `
    ${stepBar}
    <div class="rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex flex-wrap items-center gap-2">
        <span class="rounded-full px-2.5 py-1 font-bold bg-emerald-600/15 text-emerald-900 inline-flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
          WhatsApp connectÃ© en permanence
        </span>
        <button type="button" data-action="wa-reopen-chats" class="rounded-xl border px-3 py-1.5 font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          Changer les discussions
        </button>
        <button type="button" data-action="wa-sync-history" class="rounded-xl border px-3 py-1.5 font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          Synchroniser lâ€™historique
        </button>
        <button type="button" data-action="wa-disconnect" class="rounded-xl border px-3 py-1.5 font-medium cursor-pointer text-red-700 hover:bg-red-50" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          DÃ©connecter WhatsApp
        </button>
      </div>
    </div>
  `;

  if (!item) {
    return `
      <div class="space-y-4">
        ${topControls}
        <div class="rounded-2xl border border-dashed p-10 text-center space-y-2" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="text-base font-bold">Tous les bilans WhatsApp ont Ã©tÃ© traitÃ©s</div>
          <p class="text-xs" style="color: var(--ink-muted);">Les prochains PDF et photos reÃ§us dans la discussion dÃ©diÃ©e apparaÃ®tront automatiquement ici.</p>
        </div>
        ${renderGroupHistoryPanel()}
      </div>
    `;
  }

  return `
    <div class="space-y-4">
      ${topControls}
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section class="lg:col-span-4 rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="px-4 py-3 border-b text-xs font-bold uppercase tracking-wider" style="border-color: var(--card-border); color: var(--ink-muted);">
            Bilans reÃ§us (${wa.queue.length})
          </div>
          <div class="divide-y" style="border-color: var(--card-border);">
            ${wa.queue.map((q) => `
              <button type="button" data-action="wa-select-queue" data-queue-id="${escapeHtml(q.id)}" class="w-full p-4 text-left cursor-pointer transition-colors space-y-1.5" style="background-color: ${q.id === item.id ? 'var(--card-subtle)' : 'transparent'};">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="rounded-md px-2 py-0.5 font-bold" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(q.fileType)}</span>
                  <span class="tabular-nums" style="color: var(--ink-muted);">${escapeHtml(q.receivedAt)}</span>
                </div>
                <div class="text-sm font-bold truncate">${escapeHtml(q.detectedName)}</div>
                <div class="text-xs truncate" style="color: var(--ink-muted);">${escapeHtml(q.filename)}</div>
              </button>`).join('')}
          </div>
        </section>
        ${renderQueueDetail(item)}
      </div>
      ${renderGroupHistoryPanel()}
    </div>
  `;
}

