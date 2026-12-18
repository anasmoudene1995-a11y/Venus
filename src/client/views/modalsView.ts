import { PARAM_DEFS } from '../../shared/labParams.js';
import { AI_PROVIDERS, AI_PROVIDER_LIST } from '../../shared/providers.js';
import { escapeHtml } from '../dom.js';
import {
  allPatientsFlat,
  clientState,
  getCurrentPatientContext,
  getCurrentUserName,
  type ModalKind
} from '../state.js';

function renderNewPatientModal(): string {
  const services = clientState.workspace.services;
  const defaultSrv = services.find((s) => s.id === clientState.nav.newPatientDefaultServiceId) ?? services[0];
  if (!defaultSrv) return '';

  return `
    <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" data-action="backdrop-close">
      <form id="modal-new-patient-form" class="w-full max-w-lg rounded-2xl border shadow-2xl p-6 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between"><h3 class="text-base font-bold">Ajouter un nouveau malade</h3><button type="button" data-action="close-modal" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button></div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Nom *</label><input id="np-last" type="text" required class="w-full rounded-lg border px-2.5 py-2 uppercase" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
          <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Prénom *</label><input id="np-first" type="text" required class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Sexe</label><select id="np-sex" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);"><option value="H">Homme</option><option value="F">Femme</option></select></div>
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Âge</label><input id="np-age" type="number" value="50" class="w-full rounded-lg border px-2.5 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
          <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Statut</label><select id="np-status" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);"><option value="stable">Stable</option><option value="vigilance">Vigilance</option><option value="critique">Critique</option></select></div>
          <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Service *</label><select id="np-service" data-room-target="np-room" class="room-srv-select w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${services.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === defaultSrv.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
          <div class="sm:col-span-2"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Salle / Box / Chambre *</label><select id="np-room" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${defaultSrv.rooms.map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}</select></div>
          <div class="col-span-2 sm:col-span-4"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Diagnostic</label><input id="np-dx" type="text" placeholder="Ex. : Choc septique à point de départ pulmonaire" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
          <button type="button" data-action="close-modal" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
          <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Créer le malade</button>
        </div>
      </form>
    </div>
  `;
}

function renderNewAlertModal(): string {
  const all = allPatientsFlat();
  return `
    <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" data-action="backdrop-close">
      <form id="modal-new-alert-form" class="w-full max-w-md rounded-2xl border shadow-2xl p-6 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between"><h3 class="text-base font-bold">Nouvelle alerte importante</h3><button type="button" data-action="close-modal" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button></div>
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
        <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
          <button type="button" data-action="close-modal" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
          <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer bg-red-700 text-white">Ajouter l’alerte</button>
        </div>
      </form>
    </div>
  `;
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
  return `
    <div class="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4" data-action="backdrop-close">
      <form id="modal-staff-prompt-form" class="w-full max-w-3xl rounded-2xl border shadow-2xl p-6 space-y-4 max-h-[92vh] overflow-y-auto" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="text-base font-bold">Modifier l’agent IA &amp; Instructions — Staff Médical</h3>
            <p class="text-xs" style="color: var(--ink-muted);">Compte : ${escapeHtml(getCurrentUserName())} · Fournisseur, modèle et clé API mémorisés individuellement</p>
          </div>
          <button type="button" data-action="close-modal" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button>
        </div>

        ${renderStaffPromptGrid()}

        <div class="text-xs space-y-1.5">
          <label class="block font-semibold" style="color: var(--ink-muted);">Instructions système (System Prompt)</label>
          <textarea id="staff-prompt-editor" rows="11" required class="w-full rounded-xl border p-3 font-mono text-[11px] leading-relaxed outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${escapeHtml(clientState.staff.config.systemPrompt)}</textarea>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style="border-color: var(--card-border);">
          <div class="flex flex-wrap gap-2">
            <button type="button" data-action="reset-staff-prompt" class="rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink);">Réinitialiser prompt</button>
            <button type="button" data-action="clear-staff-key" class="rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">Supprimer la clé (reconfigurer)</button>
          </div>
          <div class="flex gap-2">
            <button type="button" data-action="close-modal" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
            <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Enregistrer</button>
          </div>
        </div>
      </form>
    </div>
  `;
}

function renderPreviewAttachmentModal(): string {
  const att = clientState.clinical.previewAttachment;
  if (!att) return '';
  return `
    <div class="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" data-action="backdrop-close">
      <div class="w-full max-w-3xl rounded-2xl border shadow-2xl p-5 space-y-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between gap-2">
          <div><span class="rounded-md px-2 py-0.5 text-[11px] font-bold mr-2" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(att.kind)}</span><span class="text-sm font-bold">${escapeHtml(att.name)}</span></div>
          <button type="button" data-action="close-modal" class="rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Fermer</button>
        </div>
        <div class="rounded-xl border p-3 flex items-center justify-center max-h-[75vh] overflow-auto" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          ${att.mime.startsWith('image/') && att.dataUrl ? `<img src="${att.dataUrl}" alt="${escapeHtml(att.name)}" class="max-w-full max-h-[68vh] rounded-lg" />` : `<div class="p-8 text-center text-xs"><div class="font-bold text-sm">Document PDF joint</div><div>${escapeHtml(att.name)}</div></div>`}
        </div>
      </div>
    </div>
  `;
}

function renderNewLabModal(): string {
  const ctx = getCurrentPatientContext();
  if (!ctx) return '';
  return `
    <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" data-action="backdrop-close">
      <form id="modal-new-lab-form" class="w-full max-w-2xl rounded-2xl border shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between gap-2">
          <div><h3 class="text-base font-bold">Saisir un nouveau bilan — ${escapeHtml(ctx.patient.name)}</h3><p class="text-xs" style="color: var(--ink-muted);">Ajoute une nouvelle colonne dans le Journal biologique</p></div>
          <button type="button" data-action="close-modal" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button>
        </div>
        <div class="text-xs"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Date &amp; heure de prélèvement</label><input id="mlab-label" type="text" value="17/12 16h30" class="w-full rounded-xl border px-3 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          ${PARAM_DEFS.map((def) => `<div><label class="block mb-1 font-semibold truncate" style="color: var(--ink-muted);">${escapeHtml(def.short)} ${def.unit ? `(${escapeHtml(def.unit)})` : ''}</label><input id="mlab-${def.code}" type="text" placeholder="—" class="w-full rounded-lg border px-2.5 py-1.5 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>`).join('')}
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
          <button type="button" data-action="close-modal" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
          <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Enregistrer le bilan</button>
        </div>
      </form>
    </div>
  `;
}

function renderTransferModal(): string {
  const ctx = getCurrentPatientContext();
  if (!ctx) return '';
  const { service, patient } = ctx;
  return `
    <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" data-action="backdrop-close">
      <form id="modal-transfer-form" class="w-full max-w-md rounded-2xl border shadow-2xl p-6 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between"><h3 class="text-base font-bold">Transférer ${escapeHtml(patient.name)}</h3><button type="button" data-action="close-modal" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button></div>
        <div class="space-y-3 text-xs">
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Service de destination</label><select id="tr-service" data-room-target="tr-room" class="room-srv-select w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${clientState.workspace.services.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === service.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}</select></div>
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Salle / Box / Chambre</label><select id="tr-room" class="w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">${service.rooms.map((rm) => `<option value="${escapeHtml(rm)}" ${rm === patient.bed ? 'selected' : ''}>${escapeHtml(rm)}</option>`).join('')}</select></div>
        </div>
        <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
          <button type="button" data-action="close-modal" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
          <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Confirmer le transfert</button>
        </div>
      </form>
    </div>
  `;
}

function renderDischargeModal(): string {
  const ctx = getCurrentPatientContext();
  if (!ctx) return '';
  return `
    <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" data-action="backdrop-close">
      <form id="modal-discharge-form" class="w-full max-w-md rounded-2xl border shadow-2xl p-6 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between"><h3 class="text-base font-bold">Sortie &amp; archivage — ${escapeHtml(ctx.patient.name)}</h3><button type="button" data-action="close-modal" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button></div>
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
        <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
          <button type="button" data-action="close-modal" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
          <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer bg-red-700 text-white">Valider la sortie</button>
        </div>
      </form>
    </div>
  `;
}

function renderNewImagingModal(): string {
  const ctx = getCurrentPatientContext();
  if (!ctx) return '';
  return `
    <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" data-action="backdrop-close">
      <form id="modal-new-imaging-form" class="w-full max-w-xl rounded-2xl border shadow-2xl p-6 space-y-3.5" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex items-center justify-between gap-2">
          <div><h3 class="text-base font-bold">Nouveau compte rendu d’imagerie — ${escapeHtml(ctx.patient.name)}</h3><p class="text-xs" style="color: var(--ink-muted);">Ajouté dans l’onglet Imagerie</p></div>
          <button type="button" data-action="close-modal" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Modalité *</label><select id="mimg-mod" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);"><option>TDM / Scanner</option><option>Radiographie</option><option>Échographie / ETT</option><option>IRM</option></select></div>
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Date &amp; heure</label><input id="mimg-date" type="text" value="17/12 16h15" class="w-full rounded-lg border px-2.5 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Médecin / Radiologue</label><input id="mimg-author" type="text" value="Dr Berrada (Radiologie)" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Intitulé de l’examen *</label><input id="mimg-title" type="text" required placeholder="Ex. : TDM cérébrale sans injection" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
          <div><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Indication</label><input id="mimg-indication" type="text" placeholder="Ex. : Contrôle post-réanimation" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" /></div>
        </div>
        <div class="text-xs"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Conclusion *</label><textarea id="mimg-conclusion" rows="2" required placeholder="Synthèse principale…" class="w-full rounded-xl border p-2.5 outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);"></textarea></div>
        <div class="text-xs"><label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Compte rendu détaillé</label><textarea id="mimg-findings" rows="3" placeholder="Description complète…" class="w-full rounded-xl border p-2.5 outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);"></textarea></div>
        <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
          <button type="button" data-action="close-modal" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
          <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Enregistrer</button>
        </div>
      </form>
    </div>
  `;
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

export function renderModals(): string {
  const { modal } = clientState.ui;
  if (!modal) return '';
  return MODAL_RENDERERS[modal]();
}
