import { escapeHtml, flagBadgeHtml, renderBackHomeButton } from '../dom.js';
import { allPatientsFlat, clientState } from '../state.js';

function buildFakeQrSvg(): string {
  const cells: string[] = [];
  for (let r = 0; r < 21; r += 1) {
    for (let c = 0; c < 21; c += 1) {
      const inTL = r < 7 && c < 7;
      const inTR = r < 7 && c >= 14;
      const inBL = r >= 14 && c < 7;
      let dark = false;
      if (inTL || inTR || inBL) {
        const lr = r >= 14 ? r - 14 : r;
        const lc = c >= 14 ? c - 14 : c;
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        dark = ((r * 7 + c * 11 + r * c) % 3) === 0;
      }
      if (dark) cells.push(`<rect x="${c * 8}" y="${r * 8}" width="8" height="8" fill="#1C1A17"/>`);
    }
  }
  return `<svg viewBox="0 0 168 168" class="w-44 h-44 mx-auto bg-white p-2.5 rounded-xl border" style="border-color: var(--card-border);">${cells.join('')}</svg>`;
}

export function renderWhatsAppView(): string {
  const wa = clientState.whatsapp;
  const stepBar = `
    <div class="rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex flex-wrap items-center gap-2">
        <span class="rounded-full px-2.5 py-1 font-semibold" style="background-color: ${wa.waStep === 'qr' ? 'var(--accent)' : 'var(--card-subtle)'}; color: ${wa.waStep === 'qr' ? '#FBF8F2' : 'var(--ink)'};">
          1. Connexion WhatsApp (QR)
        </span>
        <span style="color: var(--ink-muted);">→</span>
        <span class="rounded-full px-2.5 py-1 font-semibold" style="background-color: ${wa.waStep === 'select_chats' ? 'var(--accent)' : 'var(--card-subtle)'}; color: ${wa.waStep === 'select_chats' ? '#FBF8F2' : 'var(--ink)'};">
          2. Choix des discussions
        </span>
        <span style="color: var(--ink-muted);">→</span>
        <span class="rounded-full px-2.5 py-1 font-semibold" style="background-color: ${wa.waStep === 'ready' ? 'var(--accent)' : 'var(--card-subtle)'}; color: ${wa.waStep === 'ready' ? '#FBF8F2' : 'var(--ink)'};">
          3. File à valider (${wa.queue.length})
        </span>
      </div>
      ${renderBackHomeButton()}
    </div>
  `;

  if (wa.waStep === 'qr') {
    return `
      <div class="space-y-4">
        ${stepBar}
        <div class="rounded-2xl border p-6 md:p-8 max-w-xl mx-auto text-center space-y-5" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="space-y-1.5">
            <h2 class="text-lg font-bold">Connecter votre WhatsApp personnel</h2>
            <p class="text-xs" style="color: var(--ink-muted);">
              Ouvrez WhatsApp sur votre téléphone → <strong>Appareils connectés</strong> → <strong>Connecter un appareil</strong> puis scannez ce QR code.
            </p>
          </div>
          ${buildFakeQrSvg()}
          <button type="button" data-action="wa-pair" class="rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
            Simuler le scan du QR code →
          </button>
          <p class="text-[11px]" style="color: var(--ink-muted);">
            Connexion unique : une fois appairé, votre WhatsApp reste connecté automatiquement à chaque ouverture de VENUS.
          </p>
        </div>
      </div>
    `;
  }

  if (wa.waStep === 'select_chats') {
    const selectedCount = wa.discussions.filter((d) => d.checked).length;
    return `
      <div class="space-y-4">
        ${stepBar}
        <div class="rounded-2xl border p-6 space-y-5" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-600/15 text-emerald-900 mb-2">
                WhatsApp connecté (${escapeHtml(clientState.currentUser?.shortGreeting || 'Dr ANAS')})
              </span>
              <h2 class="text-lg font-bold">Choisir les discussions fournisseurs de bilans</h2>
              <p class="text-xs mt-1" style="color: var(--ink-muted);">
                Cochez uniquement les discussions et groupes autorisés à transmettre des bilans vers VENUS (discussion dédiée « VENUS » recommandée).
              </p>
            </div>
            <button type="button" data-action="wa-disconnect" class="rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer text-red-700 hover:bg-red-50" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
              Déconnecter WhatsApp
            </button>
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

  const item = wa.queue.find((q) => q.id === clientState.selectedQueueId) ?? wa.queue[0] ?? null;
  const activeNames = wa.discussions.filter((d) => d.checked).map((d) => d.name);
  const patientsFlat = allPatientsFlat();

  const topControls = `
    ${stepBar}
    <div class="rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex flex-wrap items-center gap-2">
        <span class="rounded-full px-2.5 py-1 font-bold bg-emerald-600/15 text-emerald-900 inline-flex items-center gap-1.5">
          <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
          WhatsApp connecté en permanence
        </span>
        <span class="rounded-full px-2.5 py-1 font-semibold" style="background-color: var(--card-subtle); color: var(--ink);">
          ${activeNames.length} discussion(s) surveillée(s)
        </span>
        <button type="button" data-action="wa-edit-chats" class="rounded-xl border px-3 py-1.5 font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          Changer les discussions
        </button>
        <button type="button" data-action="wa-disconnect" class="rounded-xl border px-3 py-1.5 font-medium cursor-pointer text-red-700 hover:bg-red-50" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          Déconnecter WhatsApp
        </button>
      </div>
      <button type="button" data-action="wa-simulate" class="rounded-xl border px-3 py-1.5 font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
        + Simuler réception d’un bilan
      </button>
    </div>
  `;

  if (!item) {
    return `
      <div class="space-y-4">
        ${topControls}
        <div class="rounded-2xl border border-dashed p-10 text-center space-y-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="text-base font-bold">Tous les bilans WhatsApp ont été traités</div>
          <p class="text-xs" style="color: var(--ink-muted);">Les prochains PDF et photos reçus dans la discussion dédiée apparaîtront automatiquement ici.</p>
          <button type="button" data-action="wa-simulate" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
            + Simuler un nouvel envoi WhatsApp
          </button>
        </div>
      </div>
    `;
  }

  const newSrv = clientState.services.find((s) => s.id === item.newServiceId) ?? clientState.services[0];

  return `
    <div class="space-y-4">
      ${topControls}
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section class="lg:col-span-4 rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="px-4 py-3 border-b text-xs font-bold uppercase tracking-wider" style="border-color: var(--card-border); color: var(--ink-muted);">
            Bilans reçus (${wa.queue.length})
          </div>
          <div class="divide-y" style="border-color: var(--card-border);">
            ${wa.queue.map((q) => {
              const selected = q.id === item.id;
              return `
                <button type="button" data-action="wa-select-queue" data-queue-id="${escapeHtml(q.id)}" class="w-full p-4 text-left cursor-pointer transition-colors space-y-1.5" style="background-color: ${selected ? 'var(--card-subtle)' : 'transparent'};">
                  <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="rounded-md px-2 py-0.5 font-bold" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(q.fileType)}</span>
                    <span class="tabular-nums" style="color: var(--ink-muted);">${escapeHtml(q.receivedAt)}</span>
                  </div>
                  <div class="text-sm font-bold truncate">${escapeHtml(q.detectedName)}</div>
                  <div class="text-xs truncate" style="color: var(--ink-muted);">${escapeHtml(q.filename)}</div>
                </button>
              `;
            }).join('')}
          </div>
        </section>

        <section class="lg:col-span-8 rounded-2xl border p-5 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="flex flex-wrap items-start justify-between gap-3 border-b pb-3" style="border-color: var(--card-border);">
            <div>
              <div class="text-xs font-semibold" style="color: var(--ink-muted);">${escapeHtml(item.sender)} · ${escapeHtml(item.receivedAt)}</div>
              <h2 class="text-base font-bold mt-0.5">${escapeHtml(item.filename)}</h2>
              <p class="text-xs mt-0.5" style="color: var(--ink-muted);">Message : « ${escapeHtml(item.caption)} »</p>
            </div>
            <button type="button" data-action="wa-toggle-raw" class="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
              ${clientState.showRawText ? 'Masquer texte source' : 'Voir texte source'}
            </button>
          </div>

          ${clientState.showRawText ? `<pre class="rounded-xl border p-3.5 text-xs font-mono whitespace-pre-wrap" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${escapeHtml(item.rawExcerpt)}</pre>` : ''}

          <div class="rounded-xl border p-4 space-y-3" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
            <div class="text-xs font-bold uppercase tracking-wider" style="color: var(--ink-muted);">Affecter au dossier malade</div>
            <select id="wa-patient-match" class="w-full rounded-xl border px-3 py-2 text-xs font-semibold outline-none" style="background-color: var(--card-bg); border-color: var(--card-border);">
              <option value="__new__" ${item.createNewMode ? 'selected' : ''}>+ Créer un nouveau malade…</option>
              ${patientsFlat.map(({ service, patient }) => `<option value="${escapeHtml(patient.id)}" ${!item.createNewMode && item.matchedPatientId === patient.id ? 'selected' : ''}>${escapeHtml(patient.name)} — ${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}</option>`).join('')}
            </select>

            ${
              item.createNewMode && newSrv
                ? `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
                     <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Nom</label><input id="wa-new-last" type="text" value="${escapeHtml(item.newLastName)}" class="w-full rounded-lg border px-2.5 py-1.5 uppercase" style="background-color: var(--card-bg); border-color: var(--card-border);" /></div>
                     <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Prénom</label><input id="wa-new-first" type="text" value="${escapeHtml(item.newFirstName)}" class="w-full rounded-lg border px-2.5 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);" /></div>
                     <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Sexe</label><select id="wa-new-sex" class="w-full rounded-lg border px-2 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);"><option value="H" ${item.newSex === 'H' ? 'selected' : ''}>Homme</option><option value="F" ${item.newSex === 'F' ? 'selected' : ''}>Femme</option></select></div>
                     <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Âge</label><input id="wa-new-age" type="number" value="${escapeHtml(item.newAge)}" class="w-full rounded-lg border px-2.5 py-1.5 tabular-nums" style="background-color: var(--card-bg); border-color: var(--card-border);" /></div>
                     <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Service</label><select id="wa-new-srv" class="w-full rounded-lg border px-2 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);">${clientState.services.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === item.newServiceId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
                     <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Salle / Box / Ch.</label><select id="wa-new-bed" class="w-full rounded-lg border px-2 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);">${newSrv.rooms.map((rm) => `<option value="${escapeHtml(rm)}" ${rm === item.newBed ? 'selected' : ''}>${escapeHtml(rm)}</option>`).join('')}</select></div>
                     <div class="col-span-2 sm:col-span-4"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Diagnostic</label><input id="wa-new-dx" type="text" value="${escapeHtml(item.newDx)}" class="w-full rounded-lg border px-2.5 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);" /></div>
                   </div>`
                : ''
            }
          </div>

          <div class="rounded-xl border overflow-hidden" style="border-color: var(--card-border);">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="border-b" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                  <th class="px-3.5 py-2 font-bold">Paramètre</th>
                  <th class="px-3.5 py-2 font-bold">Valeur extraite</th>
                  <th class="px-3.5 py-2 font-bold">Unité</th>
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
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button type="button" data-action="wa-reject" data-queue-id="${escapeHtml(item.id)}" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">
              Ignorer ce message
            </button>
            <button type="button" data-action="wa-validate" data-queue-id="${escapeHtml(item.id)}" class="rounded-xl px-4 py-2 text-xs font-bold cursor-pointer" style="background-color: #3C5C37; color: #F4EFE6;">
              Valider et ajouter au dossier →
            </button>
          </div>
        </section>
      </div>
    </div>
  `;
}
