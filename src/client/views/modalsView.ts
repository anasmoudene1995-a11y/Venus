import { IMAGING_MODALITIES, PARAM_DEFS } from '../../shared/labParams.js';
import { AI_PROVIDERS, AI_PROVIDER_LIST } from '../../shared/providers.js';
import { escapeHtml } from '../dom.js';
import {
  allPatientsFlat,
  clientState,
  getCurrentPatientContext,
  getCurrentUserDisplayName,
  type ModalKind
} from '../state.js';

interface FormModalSpec {
  formId: string;
  title: string;
  subtitle?: string;
  maxWidth: string;
  extraFormClasses?: string;
  bodyHtml: string;
  submitLabel: string;
  submitStyle?: string;
  submitClasses?: string;
  leftFooterHtml?: string;
}

function renderFormModal(spec: FormModalSpec): string {
  const submitCls = spec.submitClasses ?? '';
  const submitStyle = spec.submitStyle ?? 'background-color: var(--accent); color: #FCF9F3;';
  const extraCls = spec.extraFormClasses ?? '';

  return `
    <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" data-action="backdrop-close">
      <form id="${spec.formId}" class="w-full ${spec.maxWidth} rounded-2xl border shadow-2xl p-6 space-y-4 ${extraCls}" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-bold">${spec.title}</h3>
            ${spec.subtitle ? `<p class="text-xs" style="color: var(--ink-muted);">${spec.subtitle}</p>` : ''}
          </div>
          <button type="button" data-action="close-modal" aria-label="Fermer" title="Fermer" class="w-8 h-8 rounded-lg border flex items-center justify-center text-base leading-none cursor-pointer hover:bg-black/5 transition-colors shrink-0" style="border-color: var(--card-border); color: var(--ink-muted);">×</button>
        </div>
        ${spec.bodyHtml}
        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style="border-color: var(--card-border);">
          <div>${spec.leftFooterHtml ?? ''}</div>
          <div class="flex gap-2">
            <button type="button" data-action="close-modal" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
            <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90 ${submitCls}" style="${submitStyle}">${spec.submitLabel}</button>
          </div>
        </div>
      </form>
    </div>
  `;
}

function renderNewPatientModal(): string {
  const services = clientState.workspace.services;
  const defaultSrv = services.find((s) => s.id === clientState.nav.newPatientDefaultServiceId) ?? services[0];
  if (!defaultSrv) return '';
  const prefill = clientState.nav.newPatientPrefill;
  const occupied = new Set(defaultSrv.patients.map((p) => p.bed));
  const firstFree = defaultSrv.rooms.find((r) => !occupied.has(r)) ?? defaultSrv.rooms[0] ?? '';
  const roomOptions = defaultSrv.rooms.map((r) => {
    const isOcc = occupied.has(r);
    return `<option value="${escapeHtml(r)}" ${isOcc ? 'disabled' : ''} ${r === firstFree ? 'selected' : ''}>${escapeHtml(r)}${isOcc ? ' (Occupé)' : ''}</option>`;
  }).join('');

  return renderFormModal({
    formId: 'modal-new-patient-form',
    title: 'Ajouter un nouveau malade',
    maxWidth: 'max-w-lg',
    submitLabel: 'Créer le malade',
    submitStyle: 'background-color: #3C5C37; color: #F4EFE6;',
    bodyHtml: `
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Nom *</label><input id="np-last" type="text" required value="${escapeHtml(prefill?.lastName ?? '')}" class="w-full rounded-lg border px-2.5 py-2 uppercase" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Prénom *</label><input id="np-first" type="text" required value="${escapeHtml(prefill?.firstName ?? '')}" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>

        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Sexe</label><select id="np-sex" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);"><option value="H">Homme</option><option value="F">Femme</option></select></div>
        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Âge</label><input id="np-age" type="number" min="0" placeholder="50" class="w-full rounded-lg border px-2.5 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Poids (kg)</label><input id="np-weight" type="number" min="0" step="0.1" placeholder="70" class="w-full rounded-lg border px-2.5 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>

        <div class="col-span-2 sm:col-span-4">
          <label class="block mb-1.5 font-semibold" style="color: var(--ink-muted);">Statut</label>
          <input id="np-status" type="hidden" value="stable" />
          <div class="grid grid-cols-3 gap-2">
            <button type="button" data-action="np-set-status" data-status="stable" class="np-status-pill rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer transition-colors" style="background-color: #6F8F63; border-color: #6F8F63; color: #FCF9F3;">Stable</button>
            <button type="button" data-action="np-set-status" data-status="vigilance" class="np-status-pill rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer transition-colors" style="background-color: var(--canvas-bg); border-color: #D4A24C; color: #92400E;">À surveiller</button>
            <button type="button" data-action="np-set-status" data-status="critique" class="np-status-pill rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer transition-colors" style="background-color: var(--canvas-bg); border-color: #C93B3B; color: #A12F2F;">Critique</button>
          </div>
        </div>

        <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Service *</label><select id="np-service" data-room-target="np-room" class="room-srv-select w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${services.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === defaultSrv.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
        <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Salle / Box / Chambre *</label><select id="np-room" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${roomOptions}</select></div>

        <div class="col-span-2 sm:col-span-4"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Allergies / ATCD majeurs</label><input id="np-allergies" type="text" placeholder="Ex. : Allergie pénicilline, HTA, IRC" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        <div class="col-span-2 sm:col-span-4"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Diagnostic</label><input id="np-dx" type="text" value="${escapeHtml(prefill?.dx ?? '')}" placeholder="Ex. : Choc septique à point de départ pulmonaire" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
      </div>
    `
  });
}

function renderNewAlertModal(): string {
  const all = allPatientsFlat();
  return renderFormModal({
    formId: 'modal-new-alert-form',
    title: 'Nouvelle alerte importante',
    maxWidth: 'max-w-md',
    submitLabel: 'Ajouter l’alerte',
    submitClasses: 'bg-red-700 text-white',
    submitStyle: '',
    bodyHtml: `
      <div class="space-y-3 text-xs">
        <div>
          <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Malade concerné (optionnel)</label>
          <select id="ma-patient" class="w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
            <option value="">Consigne générale de garde</option>
            ${all.map(({ service, patient }) => `<option value="${escapeHtml(patient.id)}">${escapeHtml(patient.name)} (${escapeHtml(service.name)} · ${escapeHtml(patient.bed)})</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Niveau</label>
          <select id="ma-severity" class="w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
            <option value="critique">Critique (À ne pas manquer)</option>
            <option value="vigilance">Vigilance</option>
          </select>
        </div>
        <div>
          <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Message d’alerte *</label>
          <textarea id="ma-message" rows="3" required placeholder="Ex. : Recontrôler kaliémie à 18h / Vérifier résultat hémoculture…" class="w-full rounded-xl border p-2.5 outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);"></textarea>
        </div>
      </div>
    `
  });
}

function renderModalModelPicker(models: readonly string[], currentModel: string, isPreset: boolean): string {
  const hiddenSel = models.length === 0 ? 'hidden ' : '';
  const hiddenCustom = models.length === 0 || !isPreset ? '' : 'hidden';
  const customMargin = models.length > 0 ? 'mt-1.5' : '';
  const presetOpts = models.map((m) => `<option value="${escapeHtml(m)}" ${currentModel === m ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('');
  const otherOpt = models.length > 0 ? `<option value="__other__" ${!isPreset ? 'selected' : ''}>Autre modèle…</option>` : '';

  return `
    <div>
      <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Modèle</label>
      <select id="modal-model-select" class="${hiddenSel}w-full rounded-lg border px-2.5 py-2 font-semibold" style="background-color: var(--card-bg); border-color: var(--card-border);">
        ${presetOpts}${otherOpt}
      </select>
      <div id="modal-custom-model-wrap" class="${hiddenCustom} ${customMargin}">
        <input id="modal-custom-model" type="text" value="${escapeHtml(!isPreset ? currentModel : '')}" placeholder="Nom exact du modèle…" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--card-bg); border-color: var(--card-border);" />
      </div>
    </div>
  `;
}

function renderStaffPromptGrid(): string {
  const cfg = clientState.staff.config;
  const prov = cfg.provider || 'deepseek';
  const meta = AI_PROVIDERS[prov] || AI_PROVIDERS.custom;
  const isPreset = meta.models.includes(cfg.model);

  return `
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs rounded-xl border p-3.5" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
      <div>
        <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Fournisseur IA</label>
        <select id="modal-provider-select" class="w-full rounded-lg border px-2.5 py-2 font-semibold" style="background-color: var(--card-bg); border-color: var(--card-border);">
          ${AI_PROVIDER_LIST.map((info) => `<option value="${info.id}" ${prov === info.id ? 'selected' : ''}>${escapeHtml(info.label)}</option>`).join('')}
        </select>
      </div>
      ${renderModalModelPicker(meta.models, cfg.model, isPreset)}
      <div>
        <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Nouvelle clé API (laisser vide pour conserver ${escapeHtml(cfg.apiKeyMasked || 'actuelle')})</label>
        <div class="relative">
          <input id="modal-api-key" type="password" value="" placeholder="${escapeHtml(cfg.apiKeyMasked || meta.keyPlaceholder)}" class="w-full rounded-lg border pl-2.5 pr-16 py-2 font-mono" style="background-color: var(--card-bg); border-color: var(--card-border);" />
          <button type="button" data-action="toggle-modal-key" class="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold px-1.5 py-0.5 rounded cursor-pointer" style="color: var(--ink-muted);">Afficher</button>
        </div>
      </div>
      <div>
        <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">URL Endpoint (optionnel)</label>
        <input id="modal-base-url" type="text" value="${escapeHtml(cfg.baseUrl || meta.baseUrl || '')}" placeholder="URL de l’endpoint API" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--card-bg); border-color: var(--card-border);" />
      </div>
      <div class="sm:col-span-2 pt-1">
        <label class="flex items-center gap-2 cursor-pointer select-none">
          <input id="staff-anonymize-chk" type="checkbox" ${cfg.anonymize ? 'checked' : ''} class="rounded accent-[#3C5C37] cursor-pointer" />
          <span class="font-medium">Anonymiser automatiquement le nom et prénom du malade avant envoi à l’API</span>
        </label>
      </div>
    </div>
  `;
}

function renderStaffPromptModal(): string {
  return renderFormModal({
    formId: 'modal-staff-prompt-form',
    title: 'Modifier l’agent IA &amp; Instructions — Staff Médical',
    subtitle: `Compte : ${escapeHtml(getCurrentUserDisplayName())} · Fournisseur, modèle et clé API mémorisés individuellement`,
    maxWidth: 'max-w-3xl',
    extraFormClasses: 'max-h-[92vh] overflow-y-auto',
    submitLabel: 'Enregistrer',
    leftFooterHtml: `
      <div class="flex flex-wrap gap-2">
        <button type="button" data-action="reset-staff-prompt" class="rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink);">Réinitialiser prompt</button>
        <button type="button" data-action="clear-staff-key" class="rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">Supprimer la clé (reconfigurer)</button>
      </div>
    `,
    bodyHtml: `
      ${renderStaffPromptGrid()}
      <div class="text-xs space-y-1.5">
        <label class="block font-semibold" style="color: var(--ink-muted);">Instructions système (System Prompt)</label>
        <textarea id="staff-prompt-editor" rows="11" required class="w-full rounded-xl border p-3 font-mono text-[11px] leading-relaxed outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${escapeHtml(clientState.staff.config.systemPrompt)}</textarea>
      </div>
    `
  });
}

function renderPreviewAttachmentModal(): string {
  const att = clientState.clinical.previewAttachment;
  if (!att) return '';
  const isImage = att.mime.startsWith('image/') && Boolean(att.dataUrl);
  const isPdf = (att.kind === 'PDF' || att.mime === 'application/pdf') && Boolean(att.dataUrl);
  const pdfToolbar = isPdf
    ? `<div id="venus-pdf-toolbar" class="flex items-center gap-1.5 shrink-0 text-xs">
         <span id="venus-pdf-page-indicator" class="rounded-lg border px-2 py-1 text-[11px] font-semibold tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink-muted);">Page — / —</span>
         <div class="inline-flex items-center rounded-lg border overflow-hidden" style="border-color: var(--card-border); background-color: var(--canvas-bg);">
           <button type="button" data-pdf-action="zoom-out" title="Zoom arrière" class="px-2 py-1 font-bold hover:bg-black/5 cursor-pointer">−</button>
           <button type="button" data-pdf-action="zoom-reset" title="Réinitialiser le zoom" class="px-2 py-1 text-[11px] font-semibold tabular-nums border-x hover:bg-black/5 cursor-pointer" style="border-color: var(--card-border);"><span id="venus-pdf-zoom-label">100%</span></button>
           <button type="button" data-pdf-action="zoom-in" title="Zoom avant" class="px-2 py-1 font-bold hover:bg-black/5 cursor-pointer">+</button>
         </div>
       </div>`
    : '';
  return `
    <div class="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 md:p-4" data-action="backdrop-close">
      <div class="w-full max-w-5xl rounded-2xl border shadow-2xl p-4 space-y-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="min-w-0 flex items-center gap-2">
            <span class="rounded-md px-2 py-0.5 text-[11px] font-bold shrink-0" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(att.kind)}</span>
            <span class="text-sm font-bold truncate">${escapeHtml(att.name)}</span>
          </div>
          <div class="flex items-center gap-2 shrink-0">
            ${pdfToolbar}
            <button type="button" data-action="close-modal" class="rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer shrink-0 hover:bg-black/5" style="border-color: var(--card-border);">Fermer</button>
          </div>
        </div>
        <div class="rounded-xl border p-2 flex items-start justify-center max-h-[80vh] overflow-auto" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          ${isImage
            ? `<img src="${escapeHtml(att.dataUrl)}" alt="${escapeHtml(att.name)}" class="max-w-full max-h-[74vh] rounded-lg mx-auto" />`
            : isPdf
              ? `<div id="venus-pdf-viewer" data-pdf-src="${escapeHtml(att.dataUrl)}" class="w-full h-[76vh] overflow-y-auto overflow-x-auto rounded-lg bg-slate-200/60 p-3 text-xs">
                   <div class="h-full flex flex-col items-center justify-center gap-2" style="color: var(--ink-muted);">
                     <div class="w-6 h-6 rounded-full border-2 border-[#3C5C37]/30 border-t-[#3C5C37] animate-spin"></div>
                     <span>Chargement du PDF…</span>
                   </div>
                 </div>`
              : `<div class="p-8 text-center text-xs mx-auto"><div class="font-bold text-sm">Document joint</div><div>${escapeHtml(att.name)}</div></div>`}
        </div>
      </div>
    </div>
  `;
}

function renderNewLabModal(): string {
  const ctx = getCurrentPatientContext();
  if (!ctx) return '';
  return renderFormModal({
    formId: 'modal-new-lab-form',
    title: `Saisir un nouveau bilan — ${escapeHtml(ctx.patient.name)}`,
    subtitle: 'Ajoute une nouvelle colonne dans le Journal biologique',
    maxWidth: 'max-w-2xl',
    extraFormClasses: 'max-h-[90vh] overflow-y-auto',
    submitLabel: 'Enregistrer le bilan',
    bodyHtml: `
      <div class="text-xs"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Date &amp; heure de prélèvement</label><input id="mlab-label" type="text" placeholder="Ex. : Aujourd’hui 16h30" class="w-full rounded-xl border px-3 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        ${PARAM_DEFS.map((def) => `<div><label class="block mb-1 font-semibold truncate" style="color: var(--ink-muted);">${escapeHtml(def.short)} ${def.unit ? `(${escapeHtml(def.unit)})` : ''}</label><input id="mlab-${def.code}" type="text" placeholder="—" class="w-full rounded-lg border px-2.5 py-1.5 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>`).join('')}
      </div>
    `
  });
}

function renderTransferModal(): string {
  const ctx = getCurrentPatientContext();
  if (!ctx) return '';
  const { service, patient } = ctx;
  return renderFormModal({
    formId: 'modal-transfer-form',
    title: `Transférer ${escapeHtml(patient.name)}`,
    maxWidth: 'max-w-md',
    submitLabel: 'Confirmer le transfert',
    bodyHtml: `
      <div class="space-y-3 text-xs">
        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Service de destination</label><select id="tr-service" data-room-target="tr-room" class="room-srv-select w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${clientState.workspace.services.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === service.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Salle / Box / Chambre</label><select id="tr-room" class="w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${service.rooms.map((rm) => `<option value="${escapeHtml(rm)}" ${rm === patient.bed ? 'selected' : ''}>${escapeHtml(rm)}</option>`).join('')}</select></div>
      </div>
    `
  });
}

function renderDischargeModal(): string {
  const ctx = getCurrentPatientContext();
  if (!ctx) return '';
  return renderFormModal({
    formId: 'modal-discharge-form',
    title: `Sortie &amp; archivage — ${escapeHtml(ctx.patient.name)}`,
    maxWidth: 'max-w-md',
    submitLabel: 'Valider la sortie',
    submitClasses: 'bg-red-700 text-white',
    submitStyle: '',
    bodyHtml: `
      <div class="space-y-3 text-xs">
        <div>
          <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Mode de sortie</label>
          <select id="dis-reason" class="w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
            <option>Retour à domicile</option>
            <option>Transfert externe (CHU / autre établissement)</option>
            <option>Sortie contre avis médical</option>
            <option>Décès</option>
          </select>
        </div>
        <div>
          <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Note de synthèse finale</label>
          <textarea id="dis-note" rows="3" placeholder="Ordonnance de sortie, consignes de suivi…" class="w-full rounded-xl border p-2.5 outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);"></textarea>
        </div>
      </div>
    `
  });
}

function renderNewImagingModal(): string {
  const ctx = getCurrentPatientContext();
  if (!ctx) return '';
  return renderFormModal({
    formId: 'modal-new-imaging-form',
    title: `Nouveau compte rendu d’imagerie — ${escapeHtml(ctx.patient.name)}`,
    subtitle: 'Ajouté dans l’onglet Imagerie',
    maxWidth: 'max-w-xl',
    submitLabel: 'Enregistrer',
    bodyHtml: `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Modalité *</label><select id="mimg-mod" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${IMAGING_MODALITIES.filter((m) => m !== 'Toutes').map((m) => `<option>${escapeHtml(m)}</option>`).join('')}</select></div>
        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Date &amp; heure</label><input id="mimg-date" type="text" placeholder="Ex. : Aujourd’hui 16h15" class="w-full rounded-lg border px-2.5 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Médecin / Radiologue</label><input id="mimg-author" type="text" value="Dr Berrada (Radiologie)" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Intitulé de l’examen *</label><input id="mimg-title" type="text" required placeholder="Ex. : TDM cérébrale sans injection" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Indication</label><input id="mimg-indication" type="text" placeholder="Ex. : Contrôle post-réanimation" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
      </div>
      <div class="text-xs"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Conclusion *</label><textarea id="mimg-conclusion" rows="2" required placeholder="Synthèse principale…" class="w-full rounded-xl border p-2.5 outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);"></textarea></div>
      <div class="text-xs"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Compte rendu détaillé</label><textarea id="mimg-findings" rows="3" placeholder="Description complète…" class="w-full rounded-xl border p-2.5 outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);"></textarea></div>
    `
  });
}

const MODAL_RENDERERS: Record<Exclude<ModalKind, null>, () => string> = {
  new_patient: renderNewPatientModal,
  new_alert: renderNewAlertModal,
  staff_prompt: renderStaffPromptModal,
  preview_attachment: renderPreviewAttachmentModal,
  new_lab: renderNewLabModal,
  transfer: renderTransferModal,
  discharge: renderDischargeModal,
  new_imaging: renderNewImagingModal
};

export function renderModalsView(): string {
  const { modal } = clientState.ui;
  if (!modal) return '';
  return MODAL_RENDERERS[modal]?.() ?? '';
}
