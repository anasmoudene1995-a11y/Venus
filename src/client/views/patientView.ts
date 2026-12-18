import {
  formatLabValue,
  getValueFlag,
  IMAGING_MODALITIES,
  LAB_GROUPS,
  PARAM_DEFS,
  PARAM_MAP
} from '../../shared/labParams.js';
import type { LabEntry, PatientRecord, ServiceDef } from '../../shared/types.js';
import { escapeHtml, statusLabel } from '../dom.js';
import { clientState, getCurrentUserName } from '../state.js';

function isEntryOwnedByCurrentUser(author: string): boolean {
  return author.trim().toLowerCase() === getCurrentUserName().toLowerCase();
}

function renderRichToolbar(): string {
  const colors = [
    { color: '#1C1A17', label: 'Noir' },
    { color: '#3C5C37', label: 'Vert' },
    { color: '#B91C1C', label: 'Rouge' },
    { color: '#1D4ED8', label: 'Bleu' },
    { color: '#B45309', label: 'Ambre' }
  ];

  return `
    <div class="px-2 py-1 border-b flex items-center gap-1 text-[11px] overflow-x-auto whitespace-nowrap" style="background-color: var(--card-subtle); border-color: var(--card-border);">
      <select id="rich-font-select" title="Police" class="h-6 rounded border px-1.5 text-[11px] outline-none cursor-pointer max-w-[132px] shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);">
        <optgroup label="Sans-serif">
          <option value="Segoe UI" selected>Segoe UI</option>
          <option value="Calibri">Calibri</option>
          <option value="Arial">Arial</option>
          <option value="Verdana">Verdana</option>
          <option value="Tahoma">Tahoma</option>
          <option value="Trebuchet MS">Trebuchet MS</option>
          <option value="Century Gothic">Century Gothic</option>
          <option value="Candara">Candara</option>
        </optgroup>
        <optgroup label="Serif">
          <option value="Georgia">Georgia</option>
          <option value="Times New Roman">Times New Roman</option>
          <option value="Cambria">Cambria</option>
          <option value="Garamond">Garamond</option>
          <option value="Palatino Linotype">Palatino Linotype</option>
        </optgroup>
        <optgroup label="Monospace">
          <option value="Consolas">Consolas</option>
          <option value="Courier New">Courier New</option>
          <option value="Lucida Console">Lucida Console</option>
        </optgroup>
      </select>

      <select id="rich-size-select" title="Taille de police" class="h-6 rounded border px-1 text-[11px] outline-none cursor-pointer shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);">
        <option value="2">Petite</option>
        <option value="3" selected>Normale</option>
        <option value="4">Grande</option>
        <option value="5">Très grande</option>
      </select>

      <span class="h-3.5 w-px mx-0.5 shrink-0" style="background-color: var(--card-border);"></span>
      <button type="button" data-rich-cmd="bold" title="Gras" class="w-6 h-6 rounded border inline-flex items-center justify-center font-bold cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">G</button>
      <button type="button" data-rich-cmd="italic" title="Italique" class="w-6 h-6 rounded border inline-flex items-center justify-center italic cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">I</button>
      <button type="button" data-rich-cmd="underline" title="Souligné" class="w-6 h-6 rounded border inline-flex items-center justify-center underline cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">S</button>
      <span class="h-3.5 w-px mx-0.5 shrink-0" style="background-color: var(--card-border);"></span>

      <div class="flex items-center gap-1 shrink-0" title="Couleur du texte">
        ${colors.map((c) => `
          <button type="button" data-rich-cmd="foreColor" data-rich-val="${c.color}" title="${c.label}" class="w-3.5 h-3.5 rounded-full border cursor-pointer hover:scale-110 transition-transform shrink-0" style="background-color: ${c.color}; border-color: rgba(0,0,0,0.22);"></button>
        `).join('')}
        <label title="Autre couleur" class="inline-flex items-center cursor-pointer ml-0.5 shrink-0">
          <input id="rich-color-picker" type="color" value="#1C1A17" class="w-4 h-4 p-0 border rounded cursor-pointer bg-transparent" style="border-color: var(--card-border);" />
        </label>
      </div>

      <span class="h-3.5 w-px mx-0.5 shrink-0" style="background-color: var(--card-border);"></span>
      <button type="button" data-rich-cmd="insertUnorderedList" title="Liste à puces" class="w-6 h-6 rounded border inline-flex items-center justify-center cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/></svg>
      </button>
      <button type="button" data-rich-cmd="insertOrderedList" title="Liste numérotée" class="w-6 h-6 rounded border inline-flex items-center justify-center cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="10" y1="6" x2="20" y2="6"/><line x1="10" y1="12" x2="20" y2="12"/><line x1="10" y1="18" x2="20" y2="18"/><path d="M4 6h1v4M4 10h2M4 15h2l-2 3h2" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <button type="button" data-rich-cmd="removeFormat" title="Effacer le style" class="w-6 h-6 rounded border inline-flex items-center justify-center text-[11px] cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink-muted);">Tx</button>
    </div>
  `;
}

function renderUpdatesTab(patient: PatientRecord): string {
  const entries = patient.clinicalUpdates;
  const isEditing = Boolean(clientState.editingUpdateId);

  return `
    <div class="space-y-4">
      <!-- 1. Avis affichés en premier -->
      <div class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
        ${
          entries.length === 0
            ? `<div class="p-8 text-center text-xs" style="color: var(--ink-muted);">Aucun avis enregistré dans le journal clinique pour le moment.</div>`
            : `<div class="divide-y" style="border-color: var(--card-border);">
                ${entries.map((u) => {
                  const canEditDelete = isEntryOwnedByCurrentUser(u.author);
                  return `
                    <div class="p-5 space-y-2.5 ${clientState.editingUpdateId === u.id ? 'ring-2 ring-inset ring-[#3C5C37]/40 bg-[#F4EFE6]/45' : ''}">
                      <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span class="font-bold tabular-nums">${escapeHtml(u.time)}</span>
                        <div class="flex items-center gap-2">
                          <span class="font-medium" style="color: var(--ink-muted);">${escapeHtml(u.author)}</span>
                          ${
                            canEditDelete
                              ? `<div class="inline-flex items-center gap-1 ml-1">
                                   <button type="button" data-action="edit-update" data-update-id="${escapeHtml(u.id)}" class="rounded-lg border px-2 py-0.5 text-[11px] font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink);">Modifier</button>
                                   <button type="button" data-action="delete-update" data-update-id="${escapeHtml(u.id)}" class="rounded-lg border px-2 py-0.5 text-[11px] font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">Supprimer</button>
                                 </div>`
                              : ''
                          }
                        </div>
                      </div>
                      ${u.noteHtml ? `<div class="rich-note text-xs leading-relaxed">${u.noteHtml}</div>` : `<p class="text-xs leading-relaxed whitespace-pre-line">${escapeHtml(u.note)}</p>`}
                      ${
                        u.attachments.length > 0
                          ? `<div class="pt-1 flex flex-wrap gap-2.5">${u.attachments.map((att) => `
                              <button type="button" data-action="preview-update-att" data-update-id="${escapeHtml(u.id)}" data-att-id="${escapeHtml(att.id)}" class="rounded-xl border p-2 flex items-center gap-2.5 text-left cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                                ${att.mime.startsWith('image/') && att.dataUrl ? `<img src="${att.dataUrl}" alt="${escapeHtml(att.name)}" class="w-16 h-10 rounded-lg object-cover border shrink-0" style="border-color: var(--card-border);" />` : '<span class="w-10 h-10 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0" style="background-color: var(--card-subtle);">PDF</span>'}
                                <div class="min-w-0 pr-1">
                                  <div class="text-xs font-bold truncate max-w-[200px]">${escapeHtml(att.name)}</div>
                                  <div class="text-[11px]" style="color: #3C5C37;">${escapeHtml(att.kind)} · Cliquer pour agrandir</div>
                                </div>
                              </button>`).join('')}</div>`
                          : ''
                      }
                    </div>
                  `;
                }).join('')}
              </div>`
        }
      </div>

      <!-- 2. Saisie d'un nouvel avis en bas -->
      <form id="journal-composer-form" class="rounded-2xl border p-4 space-y-2.5" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <h3 class="text-sm font-bold">${isEditing ? 'Modifier votre avis' : 'Nouvel avis — Journal clinique'}</h3>
            ${
              isEditing
                ? `<button type="button" data-action="cancel-edit-update" class="rounded-lg border px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink-muted);">Annuler</button>`
                : ''
            }
          </div>

          <div class="flex items-center gap-2 text-xs">
            <label for="note-author-select" class="font-semibold" style="color: var(--ink-muted);">Médecin <span class="text-red-600">*</span></label>
            <select
              id="note-author-select"
              class="rounded-lg border px-2.5 py-1 text-xs font-semibold outline-none cursor-pointer"
              style="background-color: var(--canvas-bg); border-color: ${clientState.noteAuthorError ? '#DC2626' : 'var(--card-border)'}; color: var(--ink);"
            >
              <option value="" ${!clientState.selectedNoteAuthor ? 'selected' : ''}>— Sélectionner votre identité —</option>
              ${clientState.doctors.map((d) => `<option value="${escapeHtml(d.name)}" ${clientState.selectedNoteAuthor === d.name ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        ${
          clientState.noteAuthorError
            ? `<div class="rounded-xl border px-3 py-2 text-xs font-medium text-red-800" style="background-color: #FEF2F2; border-color: #FECACA;">${escapeHtml(clientState.noteAuthorError)}</div>`
            : ''
        }

        <div class="rounded-xl border overflow-hidden" style="border-color: var(--card-border); background-color: var(--canvas-bg);">
          ${renderRichToolbar()}
          <div
            id="new-update-editor"
            contenteditable="true"
            data-placeholder="Évolution clinique, constantes saisies manuellement, conduite à tenir…"
            class="rich-note w-full min-h-[84px] p-2.5 text-xs leading-relaxed outline-none"
          >${clientState.draftNoteHtml || ''}</div>
        </div>

        ${
          clientState.draftAttachments.length > 0
            ? `<div class="flex flex-wrap items-center gap-2">${clientState.draftAttachments.map((att) => `
                <div class="inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                  ${att.mime.startsWith('image/') && att.dataUrl ? `<img src="${att.dataUrl}" alt="${escapeHtml(att.name)}" class="w-7 h-7 rounded object-cover border" style="border-color: var(--card-border);" />` : '<span class="rounded px-1.5 py-0.5 text-[10px] font-bold bg-stone-300/70">PDF</span>'}
                  <div class="min-w-0">
                    <div class="font-semibold truncate max-w-[170px]">${escapeHtml(att.name)}</div>
                    <div class="text-[10px]" style="color: var(--ink-muted);">${escapeHtml(att.kind)}</div>
                  </div>
                  <button type="button" data-action="remove-draft-att" data-att-id="${escapeHtml(att.id)}" class="text-red-700 font-bold px-1 cursor-pointer" title="Retirer">×</button>
                </div>`).join('')}</div>`
            : ''
        }

        <input id="upd-file-input" type="file" multiple accept="image/*,.pdf" class="hidden" />

        <div class="flex flex-wrap items-center justify-between gap-2">
          <button type="button" data-action="pick-upd-file" class="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink);">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
            Joindre document
          </button>
          <button type="submit" class="rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">
            ${isEditing ? 'Enregistrer la modification' : 'Enregistrer dans le journal'}
          </button>
        </div>
      </form>
    </div>
  `;
}

function getPatientParamCodes(patient: PatientRecord): string[] {
  const present = new Set<string>();
  for (const lab of patient.labs) {
    for (const [key, val] of Object.entries(lab.values)) {
      if (val !== undefined && val !== null) present.add(key);
    }
  }
  return PARAM_DEFS.filter((d) => present.has(d.code)).map((d) => d.code);
}

function renderLabCell(lab: LabEntry, code: string): string {
  const v = lab.values[code];
  const flag = getValueFlag(code, v);
  const cls = flag.startsWith('critical')
    ? 'text-red-700 font-bold bg-red-600/8'
    : flag !== 'normal'
      ? 'text-amber-800 font-semibold bg-amber-500/8'
      : 'font-medium';
  return `<td class="px-3.5 py-2.5 text-center tabular-nums text-xs ${cls}">${escapeHtml(formatLabValue(code, v))}</td>`;
}

function renderLabsTab(patient: PatientRecord): string {
  const labs = patient.labs;
  const presentCodes = getPatientParamCodes(patient);

  if (labs.length === 0) {
    return `
      <div class="rounded-2xl border p-8 text-center space-y-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="text-sm font-bold">Aucun bilan biologique enregistré</div>
        <button type="button" data-action="open-modal" data-modal="new_lab" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">+ Saisir un premier bilan</button>
      </div>
    `;
  }

  const filteredCodes = presentCodes.filter((code) => {
    const def = PARAM_MAP[code];
    if (!def) return false;
    if (clientState.labGroupFilter !== 'Tous' && def.group !== clientState.labGroupFilter) return false;
    if (clientState.onlyAbnormal) {
      return labs.some((l) => getValueFlag(code, l.values[code]) !== 'normal');
    }
    return true;
  });

  const rowsHtml: string[] = [];
  let currentGroup = '';
  for (const code of filteredCodes) {
    const def = PARAM_MAP[code];
    if (!def) continue;
    if (def.group !== currentGroup) {
      currentGroup = def.group;
      rowsHtml.push(`<tr><td colspan="${labs.length + 1}" class="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider" style="background-color: var(--canvas-bg); color: var(--ink-muted);">${escapeHtml(currentGroup)}</td></tr>`);
    }
    rowsHtml.push(`
      <tr class="border-t" style="border-color: var(--card-border);">
        <td class="px-4 py-2.5 sticky left-0" style="background-color: var(--card-bg);">
          <span class="font-bold text-xs">${escapeHtml(def.short)}</span>
          ${def.unit ? `<span class="text-[11px] ml-1" style="color: var(--ink-muted);">${escapeHtml(def.unit)}</span>` : ''}
        </td>
        ${labs.map((l) => renderLabCell(l, code)).join('')}
      </tr>
    `);
  }

  return `
    <div class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          ${LAB_GROUPS.map((g) => {
            const active = clientState.labGroupFilter === g;
            return `<button type="button" data-action="lab-group" data-group="${escapeHtml(g)}" class="rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer" style="background-color: ${active ? '#3C5C37' : 'var(--card-bg)'}; border-color: ${active ? '#3C5C37' : 'var(--card-border)'}; color: ${active ? '#F4EFE6' : 'var(--ink)'};">${escapeHtml(g)}</button>`;
          }).join('')}
        </div>

        <div class="flex items-center gap-2">
          <label class="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer rounded-xl border px-3 py-1.5" style="background-color: var(--card-bg); border-color: var(--card-border);">
            <input id="only-abnormal-chk" type="checkbox" ${clientState.onlyAbnormal ? 'checked' : ''} class="accent-[#3C5C37] cursor-pointer" />
            <span>Valeurs anormales</span>
          </label>
          <button type="button" data-action="open-modal" data-modal="new_lab" class="rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">+ Nouveau bilan</button>
        </div>
      </div>

      <section class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="border-b" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                <th class="px-4 py-2.5 sticky left-0 min-w-[155px]" style="background-color: var(--card-subtle);"></th>
                ${labs.map((l) => `
                  <th class="px-3.5 py-2.5 text-center text-xs font-bold tabular-nums min-w-[92px]">
                    <div>${escapeHtml(l.label)}</div>
                    <span class="inline-block mt-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold" style="background-color: ${l.source === 'WhatsApp' ? 'rgba(60,92,55,0.16)' : 'rgba(0,0,0,0.06)'}; color: var(--ink);">${escapeHtml(l.source)}</span>
                  </th>
                `).join('')}
              </tr>
            </thead>
            <tbody>${rowsHtml.join('')}</tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

function renderImagingTab(patient: PatientRecord): string {
  const all = patient.imaging;
  const filtered = all.filter(
    (img) => clientState.imagingModalityFilter === 'Toutes' || img.modality === clientState.imagingModalityFilter
  );
  const selected = filtered.find((img) => img.id === clientState.selectedImagingId) ?? filtered[0] ?? null;

  return `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          ${IMAGING_MODALITIES.map((mod) => {
            const active = clientState.imagingModalityFilter === mod;
            return `<button type="button" data-action="img-modality" data-modality="${escapeHtml(mod)}" class="rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer" style="background-color: ${active ? '#3C5C37' : 'var(--card-bg)'}; border-color: ${active ? '#3C5C37' : 'var(--card-border)'}; color: ${active ? '#F4EFE6' : 'var(--ink)'};">${escapeHtml(mod)}</button>`;
          }).join('')}
        </div>
        <button type="button" data-action="open-modal" data-modal="new_imaging" class="rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">+ Nouveau compte rendu</button>
      </div>

      ${
        filtered.length === 0
          ? `<div class="rounded-2xl border p-8 text-center text-xs" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink-muted);">Aucun compte rendu d’imagerie pour ce filtre.</div>`
          : `<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div class="lg:col-span-5 rounded-2xl border overflow-hidden divide-y" style="background-color: var(--card-bg); border-color: var(--card-border);">
                ${filtered.map((img) => {
                  const isSel = selected !== null && selected.id === img.id;
                  return `
                    <button type="button" data-action="select-imaging" data-img-id="${escapeHtml(img.id)}" class="w-full p-4 text-left cursor-pointer transition-colors space-y-1.5" style="background-color: ${isSel ? 'var(--card-subtle)' : 'transparent'};">
                      <div class="flex items-center justify-between gap-2 text-xs">
                        <span class="rounded-md px-2 py-0.5 font-bold" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(img.modality)}</span>
                        <span class="tabular-nums font-medium" style="color: var(--ink-muted);">${escapeHtml(img.date)}</span>
                      </div>
                      <div class="text-sm font-bold">${escapeHtml(img.title)}</div>
                      <div class="text-xs line-clamp-2" style="color: var(--ink-muted);">${escapeHtml(img.conclusion)}</div>
                    </button>
                  `;
                }).join('')}
              </div>

              ${
                selected
                  ? `<div class="lg:col-span-7 rounded-2xl border p-5 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
                      <div class="flex flex-wrap items-start justify-between gap-2 border-b pb-3" style="border-color: var(--card-border);">
                        <div>
                          <div class="flex items-center gap-2 text-xs mb-1">
                            <span class="rounded-md px-2 py-0.5 font-bold" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(selected.modality)}</span>
                            <span class="tabular-nums font-semibold" style="color: var(--ink-muted);">${escapeHtml(selected.date)}</span>
                          </div>
                          <h3 class="text-base font-bold">${escapeHtml(selected.title)}</h3>
                          <div class="text-xs mt-0.5" style="color: var(--ink-muted);">${escapeHtml(selected.author)}</div>
                        </div>
                        <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" style="background-color: var(--card-subtle);">${escapeHtml(selected.source)}</span>
                      </div>
                      <div class="rounded-xl border p-3.5 space-y-1" style="background-color: rgba(60,92,55,0.08); border-color: rgba(60,92,55,0.28);">
                        <div class="text-[11px] font-bold uppercase tracking-wider" style="color: #3C5C37;">Conclusion</div>
                        <div class="text-xs font-semibold leading-relaxed">${escapeHtml(selected.conclusion)}</div>
                      </div>
                      <div class="space-y-1">
                        <div class="text-xs font-bold uppercase tracking-wider" style="color: var(--ink-muted);">Indication</div>
                        <p class="text-xs leading-relaxed">${escapeHtml(selected.indication)}</p>
                      </div>
                      <div class="space-y-1">
                        <div class="text-xs font-bold uppercase tracking-wider" style="color: var(--ink-muted);">Compte rendu détaillé</div>
                        <p class="text-xs leading-relaxed whitespace-pre-line">${escapeHtml(selected.findings)}</p>
                      </div>
                    </div>`
                  : ''
              }
            </div>`
      }
    </div>
  `;
}

export function renderPatientView(service: ServiceDef, patient: PatientRecord): string {
  const tabHtml = clientState.activeTab === 'labs'
    ? renderLabsTab(patient)
    : clientState.activeTab === 'imaging'
      ? renderImagingTab(patient)
      : renderUpdatesTab(patient);

  return `
    <div class="space-y-4">
      <section class="rounded-2xl border p-5 space-y-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <button type="button" data-action="open-service" data-service-id="${escapeHtml(service.id)}" class="text-xs font-semibold hover:underline cursor-pointer" style="color: var(--ink-muted);">← Retour à ${escapeHtml(service.name)}</button>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" data-action="open-modal" data-modal="new_lab" class="rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">+ Nouveau bilan</button>
            <button type="button" data-action="focus-composer" class="rounded-xl border px-3.5 py-1.5 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border);">+ Mise à jour d’état</button>
            <button type="button" data-action="open-modal" data-modal="transfer" class="rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border);">Transférer</button>
            <button type="button" data-action="open-modal" data-modal="discharge" class="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">Sortie</button>
          </div>
        </div>

        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2.5">
              <span class="rounded-lg px-2.5 py-1 text-xs font-bold" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}</span>
              <h1 class="text-xl md:text-2xl font-bold tracking-tight">${escapeHtml(patient.name)}</h1>
              <span class="text-xs font-semibold tabular-nums rounded-md px-2 py-0.5" style="background-color: var(--card-subtle); color: var(--ink-muted);">${patient.sex === 'H' ? 'Homme' : 'Femme'}, ${patient.age} ans · ${escapeHtml(patient.stayDay)}</span>
            </div>
            <p class="text-xs md:text-sm" style="color: var(--ink-muted);">${escapeHtml(patient.dx)}</p>
          </div>

          <div class="flex items-center gap-1.5 rounded-xl border p-1" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
            ${['critique', 'vigilance', 'stable'].map((st) => {
              const active = patient.status === st;
              const activeBg = st === 'critique' ? '#DC2626' : st === 'vigilance' ? '#D97706' : '#3C5C37';
              return `<button type="button" data-action="set-status" data-status="${st}" class="rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors" style="background-color: ${active ? activeBg : 'transparent'}; color: ${active ? '#FFFFFF' : 'var(--ink-muted)'};">${statusLabel(st as 'critique' | 'vigilance' | 'stable')}</button>`;
            }).join('')}
          </div>
        </div>
      </section>

      <div class="flex flex-wrap items-center gap-2 border-b pb-2.5" style="border-color: var(--card-border);">
        ${[
          { id: 'updates', label: `Journal clinique (${patient.clinicalUpdates.length})` },
          { id: 'labs', label: `Journal biologique (${patient.labs.length})` },
          { id: 'imaging', label: `Imagerie (${patient.imaging.length})` }
        ].map((t) => {
          const active = clientState.activeTab === t.id;
          return `<button type="button" data-action="set-tab" data-tab="${t.id}" class="rounded-xl px-4 py-2 text-xs font-bold cursor-pointer border transition-colors" style="background-color: ${active ? 'var(--accent)' : 'var(--card-bg)'}; border-color: ${active ? 'var(--accent)' : 'var(--card-border)'}; color: ${active ? '#FCF9F3' : 'var(--ink)'};">${t.label}</button>`;
        }).join('')}
      </div>

      ${tabHtml}
    </div>
  `;
}
