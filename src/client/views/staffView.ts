import { formatLabValue, getValueFlag, PARAM_MAP } from '../../shared/labParams.js';
import { AI_PROVIDERS, AI_PROVIDER_LIST, getActiveModelLabel } from '../../shared/providers.js';
import type { AttachmentItem, PatientRecord, ServiceDef, StaffChatMessage } from '../../shared/types.js';
import { escapeHtml, formatStaffRichMessage, renderBackHomeButton, statusLabel, statusPillClasses } from '../dom.js';
import { allPatientsFlat, clientState, getCurrentUserDisplayName } from '../state.js';

function renderSetupModelFields(prov: keyof typeof AI_PROVIDERS, currentModel: string, isPreset: boolean, customBaseUrl: string): string {
  const meta = AI_PROVIDERS[prov];
  const hasModels = meta.models.length > 0;
  const selectHtml = hasModels
    ? `<div>
         <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">2. Modèle ${escapeHtml(meta.label)}</label>
         <select id="setup-model-select" class="w-full rounded-xl border px-3 py-2 font-semibold outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
           ${meta.models.map((m) => `<option value="${escapeHtml(m)}" ${currentModel === m ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
           <option value="__other__" ${!isPreset && currentModel ? 'selected' : ''}>Autre modèle…</option>
         </select>
       </div>`
    : '';
  const showCustom = !hasModels || (!isPreset && Boolean(currentModel));
  const customInputHtml = `
    <div id="setup-custom-wrap" class="${showCustom ? '' : 'hidden'} ${hasModels ? '' : 'sm:col-span-2'}">
      <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">${hasModels ? 'Préciser le nom du modèle *' : '2. Nom exact du modèle *'}</label>
      <input id="setup-custom-model" type="text" value="${escapeHtml(!isPreset ? currentModel : '')}" placeholder="Ex. gemini-2.5-pro, deepseek-reasoner…" class="w-full rounded-xl border px-3 py-2 font-medium outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
    </div>
  `;
  const endpointHtml = prov === 'custom'
    ? `<div class="sm:col-span-2">
         <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">URL de l’endpoint API (optionnel, format OpenAI)</label>
         <input id="setup-base-url" type="text" value="${escapeHtml(customBaseUrl)}" placeholder="URL de l’endpoint compatible OpenAI" class="w-full rounded-xl border px-3 py-2 outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
       </div>`
    : '';

  return `<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">${selectHtml}${customInputHtml}${endpointHtml}</div>`;
}

function renderStaffSetupGate(): string {
  const { staff } = clientState;
  const prov = staff.setupProvider || 'deepseek';
  const meta = AI_PROVIDERS[prov] || AI_PROVIDERS.custom;
  const cfg = staff.config;
  const currentModel = cfg.provider === prov && cfg.model ? cfg.model : meta.defaultModel;
  const isPreset = meta.models.includes(currentModel);
  const customUrl = cfg.provider === 'custom' ? cfg.baseUrl : '';

  return `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-2">
          ${renderBackHomeButton()}
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-xl md:text-2xl font-bold tracking-tight">Staff Médical</h1>
            <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" style="background-color: #24211D; color: #FCF9F3;">Configuration requise</span>
          </div>
        </div>
      </div>

      <form id="staff-setup-form" class="rounded-2xl border p-6 md:p-7 max-w-2xl mx-auto space-y-5 shadow-sm" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="space-y-1.5">
          <div class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style="background-color: var(--card-subtle); color: #3C5C37;">
            Compte : ${escapeHtml(getCurrentUserDisplayName())} — fournisseur et clé mémorisés individuellement pour vos prochaines connexions
          </div>
          <h2 class="text-lg font-bold tracking-tight">Configurer votre clé API avant d’utiliser l’agent IA</h2>
          <p class="text-xs" style="color: var(--ink-muted);">
            Choisissez votre fournisseur (DeepSeek, Google Gemini ou autre modèle), précisez le modèle et renseignez votre clé API personnelle (ou saisissez <code class="px-1 py-0.5 rounded bg-black/5">demo</code> pour un aperçu local).
          </p>
        </div>

        <div class="space-y-2">
          <div class="text-xs font-semibold" style="color: var(--ink-muted);">1. Fournisseur / Moteur IA</div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            ${AI_PROVIDER_LIST.map((info) => {
              const active = prov === info.id;
              return `<button type="button" data-action="setup-provider" data-provider="${info.id}" class="rounded-xl border px-2.5 py-2.5 text-xs font-bold cursor-pointer transition-colors text-center" style="background-color: ${active ? '#3C5C37' : 'var(--canvas-bg)'}; border-color: ${active ? '#3C5C37' : 'var(--card-border)'}; color: ${active ? '#F4EFE6' : 'var(--ink)'};">${escapeHtml(info.label)}</button>`;
            }).join('')}
          </div>
        </div>

        ${renderSetupModelFields(prov, currentModel, isPreset, customUrl)}

        <div class="text-xs space-y-1">
          <label class="block font-semibold" style="color: var(--ink-muted);">3. Clé API (${escapeHtml(meta.label)}) <span class="text-red-600">*</span></label>
          <div class="relative">
            <input id="setup-api-key" type="${staff.setupShowKey ? 'text' : 'password'}" placeholder="${escapeHtml(meta.keyPlaceholder)}" class="w-full rounded-xl border pl-3.5 pr-20 py-2.5 text-sm font-mono outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            <button type="button" data-action="toggle-setup-key" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold px-2 py-1 rounded cursor-pointer" style="color: var(--ink-muted);">${staff.setupShowKey ? 'Masquer' : 'Afficher'}</button>
          </div>
          <div class="text-[11px]" style="color: var(--ink-muted);">Chiffrée localement côté serveur (AES-256-GCM) par compte utilisateur.</div>
        </div>

        <label class="flex items-start gap-2 text-xs cursor-pointer select-none">
          <input id="setup-anonymize-chk" type="checkbox" ${cfg.anonymize ? 'checked' : ''} class="mt-0.5 rounded accent-[#3C5C37] cursor-pointer" />
          <span class="font-medium">Anonymiser automatiquement le nom et prénom du malade avant envoi à l’API</span>
        </label>

        ${staff.setupError ? `<div class="rounded-xl border px-3 py-2 text-xs font-medium text-red-800" style="background-color: #FEF2F2; border-color: #FECACA;">${escapeHtml(staff.setupError)}</div>` : ''}

        <div class="pt-2 border-t flex items-center justify-end gap-2" style="border-color: var(--card-border);">
          <button type="submit" class="rounded-xl px-5 py-2.5 text-xs font-bold cursor-pointer transition-opacity hover:opacity-90" style="background-color: var(--accent); color: #FCF9F3;">
            Activer l’agent IA et ouvrir Staff Médical →
          </button>
        </div>
      </form>
    </div>
  `;
}

function renderPatientContextCard(service: ServiceDef, patient: PatientRecord): string {
  const latest = patient.labs[patient.labs.length - 1];
  const abnormalPills = latest
    ? Object.entries(latest.values)
        .map(([code, val]) => ({ code, val, flag: getValueFlag(code, val), def: PARAM_MAP[code] }))
        .filter((x) => x.def && x.flag !== 'normal')
        .slice(0, 6)
        .map((x) => `<span class="rounded-md px-2 py-0.5 text-[11px] font-bold tabular-nums ${x.flag.startsWith('critical') ? 'bg-red-600/12 text-red-700' : 'bg-amber-500/15 text-amber-800'}">${escapeHtml(x.def?.short)} ${escapeHtml(formatLabValue(x.code, x.val))} ${escapeHtml(x.def?.unit ?? '')}</span>`)
        .join('')
    : '';

  return `
    <div class="rounded-2xl border p-5 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex items-start justify-between gap-2">
        <div class="space-y-1 min-w-0">
          <span class="inline-block rounded-md px-2 py-0.5 text-xs font-bold" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}</span>
          <h2 class="text-base font-bold truncate">${escapeHtml(patient.name)}</h2>
          <div class="text-xs tabular-nums" style="color: var(--ink-muted);">${patient.sex === 'H' ? 'Homme' : 'Femme'}, ${patient.age} ans · ${escapeHtml(patient.stayDay)}</div>
        </div>
        <span class="rounded-full border px-2.5 py-0.5 text-xs font-semibold shrink-0 ${statusPillClasses(patient.status)}">${statusLabel(patient.status)}</span>
      </div>
      <div class="text-xs" style="color: var(--ink-muted);">${escapeHtml(patient.dx)}</div>
      ${abnormalPills ? `<div class="space-y-1.5"><div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--ink-muted);">Anomalies récentes</div><div class="flex flex-wrap gap-1.5">${abnormalPills}</div></div>` : ''}
      <div class="grid grid-cols-3 gap-2 text-center text-xs pt-2 border-t" style="border-color: var(--card-border);">
        <div class="rounded-lg p-2" style="background-color: var(--canvas-bg);"><div class="font-bold tabular-nums">${patient.labs.length}</div><div class="text-[11px]" style="color: var(--ink-muted);">Bilans</div></div>
        <div class="rounded-lg p-2" style="background-color: var(--canvas-bg);"><div class="font-bold tabular-nums">${patient.clinicalUpdates.length}</div><div class="text-[11px]" style="color: var(--ink-muted);">Notes</div></div>
        <div class="rounded-lg p-2" style="background-color: var(--canvas-bg);"><div class="font-bold tabular-nums">${patient.imaging.length}</div><div class="text-[11px]" style="color: var(--ink-muted);">Imageries</div></div>
      </div>
      <button type="button" data-action="select-patient" data-service-id="${escapeHtml(service.id)}" data-patient-id="${escapeHtml(patient.id)}" data-tab="updates" class="w-full rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink);">Ouvrir la fiche →</button>
    </div>
  `;
}

function renderGlobalTourCard(): string {
  const all = allPatientsFlat();
  const crits = all.filter((x) => x.patient.status === 'critique').length;
  return `
    <div class="rounded-2xl border p-5 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div>
        <span class="inline-block rounded-md px-2 py-0.5 text-xs font-bold mb-1.5" style="background-color: #24211D; color: #FCF9F3;">Vue globale</span>
        <h2 class="text-base font-bold">Tour de garde</h2>
      </div>
      <div class="grid grid-cols-3 gap-2 text-center text-xs">
        <div class="rounded-lg p-2.5" style="background-color: var(--canvas-bg);"><div class="font-bold text-sm tabular-nums">${all.length}</div><div class="text-[11px]" style="color: var(--ink-muted);">Malades</div></div>
        <div class="rounded-lg p-2.5" style="background-color: var(--canvas-bg);"><div class="font-bold text-sm tabular-nums text-red-700">${crits}</div><div class="text-[11px]" style="color: var(--ink-muted);">Critiques</div></div>
        <div class="rounded-lg p-2.5" style="background-color: var(--canvas-bg);"><div class="font-bold text-sm tabular-nums text-amber-800">${clientState.workspace.alerts.length}</div><div class="text-[11px]" style="color: var(--ink-muted);">Alertes</div></div>
      </div>
    </div>
  `;
}

function renderAttachmentChip(att: AttachmentItem): string {
  return att.kind === 'PDF'
    ? '<span class="rounded px-1 py-0.5 text-[10px] font-bold bg-red-600 text-white">PDF</span>'
    : att.dataUrl
      ? `<img src="${escapeHtml(att.dataUrl)}" alt="${escapeHtml(att.name)}" class="w-4 h-4 rounded object-cover" />`
      : '<span class="rounded px-1 py-0.5 text-[10px] font-bold bg-emerald-700 text-white">IMG</span>';
}

function renderChatMessageBubble(m: StaffChatMessage, hasSelectedPatient: boolean): string {
  const isUser = m.role === 'user';
  const attHtml = m.attachments && m.attachments.length > 0
    ? `<div class="pt-1.5 flex flex-wrap gap-1.5">${m.attachments.map((att) => `
        <button type="button" data-action="preview-staff-att" data-msg-id="${escapeHtml(m.id)}" data-att-id="${escapeHtml(att.id)}" class="inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium cursor-pointer hover:opacity-90" style="background-color: ${isUser ? 'rgba(255,255,255,0.14)' : 'var(--canvas-bg)'}; border-color: ${isUser ? 'rgba(255,255,255,0.28)' : 'var(--card-border)'}; color: inherit;">
          ${renderAttachmentChip(att)}
          <span class="truncate max-w-[140px]">${escapeHtml(att.name)}</span>
        </button>`).join('')}</div>`
    : '';

  const copyBtnHtml = !isUser && hasSelectedPatient
    ? `<div class="pt-1.5 border-t flex justify-end" style="border-color: var(--card-border);"><button type="button" data-action="copy-staff-journal" data-msg-id="${escapeHtml(m.id)}" class="text-[11px] font-semibold underline cursor-pointer" style="color: #3C5C37;">Copier dans le Journal clinique</button></div>`
    : '';

  return `
    <div class="flex ${isUser ? 'justify-end' : 'justify-start'}">
      <div class="max-w-[88%] rounded-2xl px-4 py-3 text-xs space-y-1.5 border" style="background-color: ${isUser ? '#3C5C37' : 'var(--card-bg)'}; border-color: ${isUser ? '#3C5C37' : 'var(--card-border)'}; color: ${isUser ? '#F4EFE6' : 'var(--ink)'};">
        <div class="flex items-center justify-between gap-3 text-[11px] opacity-80 font-semibold">
          <span>${isUser ? escapeHtml(getCurrentUserDisplayName()) : 'Agent IA · Staff Médical'}</span>
          <span>${escapeHtml(m.time)}</span>
        </div>
        <div class="whitespace-pre-line leading-relaxed">${isUser ? escapeHtml(m.text) : formatStaffRichMessage(m.text)}</div>
        ${attHtml}
        ${copyBtnHtml}
      </div>
    </div>
  `;
}

function renderStaffComposer(): string {
  const { staff } = clientState;
  const quickPrompts = ['Staff complet (format EBM)', 'Évolution biologique', 'Stratégie thérapeutique & CAT', 'Préparer la relève'];

  return `
    <div class="p-3.5 border-t space-y-2.5" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex flex-wrap gap-1.5">
        ${quickPrompts.map((prompt) => `<button type="button" data-action="staff-quick-prompt" data-prompt="${escapeHtml(prompt)}" class="rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink);">${escapeHtml(prompt)}</button>`).join('')}
      </div>

      ${
        staff.draftAttachments.length > 0
          ? `<div class="flex flex-wrap gap-2">${staff.draftAttachments.map((att) => `
              <div class="inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                <button type="button" data-action="preview-staff-att" data-msg-id="" data-att-id="${escapeHtml(att.id)}" class="inline-flex items-center gap-1.5 cursor-pointer hover:underline">${renderAttachmentChip(att)}<span class="font-medium truncate max-w-[150px]">${escapeHtml(att.name)}</span></button>
                <button type="button" data-action="remove-staff-att" data-att-id="${escapeHtml(att.id)}" title="Retirer" class="text-red-700 font-bold cursor-pointer px-1">×</button>
              </div>`).join('')}</div>`
          : ''
      }

      <input id="staff-file-input" type="file" accept="image/*,.pdf,application/pdf" multiple class="hidden" />

      <form id="staff-chat-form" class="flex flex-wrap sm:flex-nowrap gap-2">
        <button type="button" data-action="pick-staff-file" title="Joindre des images ou PDF" class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer hover:opacity-85 shrink-0" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink);">
          <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
          <span>Joindre fichier</span>
        </button>
        <input id="staff-chat-input" type="text" placeholder="Poser une question clinique à l’agent IA sur ce dossier…" class="flex-1 min-w-[180px] rounded-xl border px-3.5 py-2 text-xs outline-none" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
        <button type="submit" ${staff.busy ? 'disabled' : ''} class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 shrink-0 disabled:opacity-50" style="background-color: var(--accent); color: #FCF9F3;">
          ${staff.busy ? 'Analyse…' : 'Envoyer'}
        </button>
      </form>
    </div>
  `;
}

export function renderStaffView(): string {
  const { staff, workspace } = clientState;
  if (!staff.config.configured || !staff.config.hasApiKey) {
    return renderStaffSetupGate();
  }

  const pid = staff.patientId || 'r1';
  const chat = staff.chats[pid] ?? [];
  const found = pid === '__all__' ? null : allPatientsFlat().find((x) => x.patient.id === pid) ?? null;
  const contextCardHtml = found ? renderPatientContextCard(found.service, found.patient) : renderGlobalTourCard();

  return `
    <div class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="space-y-2">
          ${renderBackHomeButton()}
          <div class="flex flex-wrap items-center gap-2">
            <h1 class="text-xl md:text-2xl font-bold tracking-tight">Staff Médical</h1>
            <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold" style="background-color: #24211D; color: #FCF9F3;">${escapeHtml(getActiveModelLabel(staff.config))} · SFAR / SRLF / ESC / SSC</span>
            <span class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${staff.config.anonymize ? 'bg-emerald-600/15 text-emerald-800' : 'bg-amber-500/20 text-amber-900'}">
              ${staff.config.anonymize ? 'Anonymisation ON' : 'Anonymisation OFF'}
            </span>
            <button type="button" data-action="open-modal" data-modal="staff_prompt" class="rounded-xl border px-3 py-1 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);">
              Modifier l’agent &amp; Instructions
            </button>
          </div>
        </div>

        <div class="flex items-center gap-2 text-xs">
          <label class="font-semibold" style="color: var(--ink-muted);">Dossier discuté :</label>
          <select id="staff-patient-select" class="rounded-xl border px-3 py-2 font-semibold outline-none" style="background-color: var(--card-bg); border-color: var(--card-border);">
            <option value="__all__" ${pid === '__all__' ? 'selected' : ''}>Tour de garde (tous les malades)</option>
            ${workspace.services.map((s) => `<optgroup label="${escapeHtml(s.name)}">${s.patients.map((p) => `<option value="${escapeHtml(p.id)}" ${pid === p.id ? 'selected' : ''}>${escapeHtml(p.bed)} — ${escapeHtml(p.name)}</option>`).join('')}</optgroup>`).join('')}
          </select>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div class="lg:col-span-4">${contextCardHtml}</div>
        <section class="lg:col-span-8 rounded-2xl border overflow-hidden flex flex-col" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div id="staff-chat-feed" class="p-4 space-y-3 max-h-[420px] min-h-[280px] overflow-y-auto" style="background-color: var(--canvas-bg);">
            ${chat.length === 0 ? '<div class="p-6 text-center text-xs" style="color: var(--ink-muted);">Chargement de l’analyse initiale…</div>' : chat.map((m) => renderChatMessageBubble(m, Boolean(found))).join('')}
          </div>
          ${renderStaffComposer()}
        </section>
      </div>
    </div>
  `;
}
