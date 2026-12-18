import { randomUUID } from 'node:crypto';
import { formatLabValue, getValueFlag, PARAM_MAP } from '../shared/labParams.js';
import { AI_PROVIDERS } from '../shared/providers.js';
import type {
  AttachmentItem,
  PatientRecord,
  ServiceDef,
  StaffAiConfig,
  StaffChatMessage,
  StaffProviderId
} from '../shared/types.js';
import { ProviderError } from './http.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function asText(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function formatPatientPromptContext(service: ServiceDef, patient: PatientRecord, anonymize: boolean): string {
  const displayName = anonymize ? `Patient #${patient.id.toUpperCase()}` : patient.name;
  const labsSummary = patient.labs
    .map((lab) => {
      const entries = Object.entries(lab.values)
        .map(([code, val]) => {
          const def = PARAM_MAP[code];
          if (!def) return `${code}=${val}`;
          const flag = getValueFlag(code, val);
          const tag = flag === 'normal' ? '' : ` [${flag}]`;
          return `${def.short}: ${formatLabValue(code, val)} ${def.unit}${tag}`.trim();
        })
        .join(', ');
      return `  - ${lab.label} (${lab.source}): ${entries}`;
    })
    .join('\n');

  const updatesSummary = patient.clinicalUpdates
    .slice(0, 6)
    .map((u) => `  - ${u.time} (${u.author}): ${u.note.replace(/<[^>]+>/g, '')}`)
    .join('\n');

  const imagingSummary = patient.imaging
    .slice(0, 5)
    .map((img) => `  - ${img.date} · ${img.modality} · ${img.title}: ${img.conclusion}`)
    .join('\n');

  return [
    `Dossier: ${displayName} (${service.name} · ${patient.bed}, ${patient.stayDay})`,
    `Profil: ${patient.sex === 'H' ? 'Homme' : 'Femme'}, ${patient.age} ans | Statut: ${patient.status}`,
    `Diagnostic: ${patient.dx}`,
    patient.alert ? `Alerte active: ${patient.alert}` : '',
    `Bilans biologiques:\n${labsSummary || '  Aucun'}`,
    `Journal clinique:\n${updatesSummary || '  Aucune note'}`,
    `Imagerie:\n${imagingSummary || '  Aucun compte rendu'}`
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildCriticalHyperkalemiaAdvice(
  vals: Record<string, number>,
  patient: PatientRecord,
  attLine: string
): string {
  const markers: string[] = [];
  if (vals.crp !== undefined) markers.push(`CRP ${formatLabValue('crp', vals.crp)} mg/L`);
  if (vals.lactates !== undefined) markers.push(`lactates ${formatLabValue('lactates', vals.lactates)} mmol/L`);
  const markersSuffix = markers.length > 0 ? ` (${markers.join(', ')})` : '';
  return (
    `**Alertes / Urgences immédiates (Red Flags) :**\n` +
    `• **Hyperkaliémie menaçante à ${formatLabValue('k', vals.k)} mmol/L**${vals.creat ? ` associée à une **insuffisance rénale (Créat ${formatLabValue('creat', vals.creat)} µmol/L)**` : ''} : risque rythmique ventriculaire immédiat.\n\n` +
    `**Analyse du Staff :**\n${attLine}` +
    `• **Contexte :** ${patient.dx}${markersSuffix}.\n\n` +
    `**Conduite à tenir proposée (Actionnable) :**\n` +
    `• **Bilan / Monitorage :** Scope continu + ECG 12 dérivations, K+ et gazométrie à H1–H2, diurèse horaire (objectif ≥ 0,5 mL/kg/h).\n` +
    `• **Stratégie thérapeutique :** Gluconate de Calcium 10 % 1 g IVL sur 3–5 min ; Insuline rapide 10 UI dans G30 % 250 mL IV (glycémie horaire) ; arrêt de tout apport potassique.\n` +
    `• **Alternatives :** Épuration extrarénale (EER) en urgence si K+ réfractaire ≥ 6,0 mmol/L ou anurie/acidose sévère.\n\n` +
    `**Références clés :**\n• **SRLF / SFAR** & **KDIGO AKI** ; **Surviving Sepsis Campaign (2021)**.\n\n` +
    `**Données manquantes :**\n• Diurèse des dernières 6 heures et aspect du tracé ECG post-Gluconate ?`
  );
}

function buildSimulatedEbmReply(
  service: ServiceDef,
  patient: PatientRecord,
  question: string,
  attachments: AttachmentItem[]
): string {
  const q = question.toLowerCase();
  const latest = patient.labs[patient.labs.length - 1];
  const vals = latest?.values ?? {};
  const lastImg = patient.imaging[0];
  const lastNoteText = (patient.clinicalUpdates[0]?.note || patient.updateNote || '').replace(/<[^>]+>/g, '');
  const attLine = attachments.length > 0
    ? `• **Pièces jointes intégrées :** ${attachments.map((a) => `${a.kind} \`${a.name}\``).join(', ')} (mode aperçu local).\n`
    : '';

  if (q.includes('relève') || q.includes('releve')) {
    return (
      `**Alertes / Urgences immédiates (Red Flags) :**\n` +
      `• ${patient.alert ? `${patient.alert} (priorité de garde)` : 'Pas d’alerte biologique critique active.'}\n\n` +
      `**Analyse du Staff :**\n${attLine}` +
      `• **Synthèse de relève (${service.name} · ${patient.bed}, ${patient.stayDay}) :** ${patient.dx} (statut : ${patient.status}).\n` +
      `• **Dernière évolution :** ${lastNoteText || 'Non renseignée.'}\n` +
      (lastImg ? `• **Imagerie clé (${lastImg.date}) :** ${lastImg.conclusion}\n` : '') +
      `\n**Conduite à tenir proposée (Actionnable) :**\n` +
      `• **Bilan / Monitorage :** Reprise systématique des points critiques à la relève et contrôle biologique ciblé.\n` +
      `• **Stratégie thérapeutique :** Poursuite de la stratégie active avec réévaluation hémodynamique/respiratoire.\n` +
      `• **Alternatives :** Appel du senior en cas de variation des constantes.\n\n` +
      `**Références clés :**\n• **SFAR / SRLF** — Sécurisation des transmissions médicales en réanimation.\n\n` +
      `**Données manquantes :**\n• Diurèse horaire et bilan entrées/sorties des 24 dernières heures ?`
    );
  }

  if (getValueFlag('k', vals.k) === 'critical_high') {
    return buildCriticalHyperkalemiaAdvice(vals, patient, attLine);
  }

  const abnormals = latest
    ? Object.entries(latest.values)
        .map(([code, val]) => ({ code, val, flag: getValueFlag(code, val), def: PARAM_MAP[code] }))
        .filter((x) => x.def && x.flag !== 'normal')
    : [];

  return (
    `**Alertes / Urgences immédiates (Red Flags) :**\n` +
    (patient.alert ? `• **${patient.alert}**\n\n` : '• Aucune alerte critique active signalée.\n\n') +
    `**Analyse du Staff :**\n${attLine}` +
    `• **Contexte :** ${patient.name} (${service.name} · ${patient.bed}, ${patient.stayDay}) — ${patient.dx}.\n` +
    `• **Anomalies (${latest?.label ?? 'N/A'}) :** ${abnormals.map((x) => `${x.def?.short} ${formatLabValue(x.code, x.val)} ${x.def?.unit ?? ''}`).join(' ; ') || 'Bilan usuel'}.\n` +
    (lastImg ? `• **Imagerie (${lastImg.date}) :** ${lastImg.conclusion}\n` : '') +
    `\n**Conduite à tenir proposée (Actionnable) :**\n` +
    `• **Bilan / Monitorage :** Contrôle ciblé des paramètres biologiques perturbés et surveillance des constantes.\n` +
    `• **Stratégie thérapeutique :** Adapter les posologies à la fonction rénale/hépatique et maintenir PAM ≥ 65 mmHg, SpO2 92–96 %.\n` +
    `• **Alternatives :** Réévaluation multidisciplinaire si non-amélioration clinique.\n\n` +
    `**Références clés :**\n• **SFAR / SRLF / ESC / Surviving Sepsis Campaign (2021)**\n\n` +
    `**Données manquantes :**\n• Constantes vitales actuelles et diurèse des dernières 24 heures ?`
  );
}

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

async function readErrorBodySnippet(response: Response): Promise<string> {
  try {
    const errText = await response.text();
    return errText.slice(0, 220) || response.statusText;
  } catch {
    return response.statusText;
  }
}

const AI_FETCH_TIMEOUT_MS = 45_000;

async function fetchProviderJson(providerLabel: string, url: string, init: RequestInit): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, signal: AbortSignal.timeout(AI_FETCH_TIMEOUT_MS) });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Erreur réseau';
    throw new ProviderError(`Connexion impossible (${providerLabel}) : ${reason}`, err);
  }
  if (!response.ok) {
    throw new ProviderError(`Erreur ${providerLabel} (${response.status}): ${await readErrorBodySnippet(response)}`);
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch (err) {
    throw new ProviderError(`Réponse JSON invalide reçue de ${providerLabel}.`, err);
  }
  if (!isRecord(data)) {
    throw new ProviderError(`Réponse JSON inattendue reçue de ${providerLabel}.`);
  }
  return data;
}

async function callOpenAiCompatibleChat(
  endpoint: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatTurn[]
): Promise<string> {
  const cleanEndpoint = endpoint.replace(/\/+$/, '');
  const url = cleanEndpoint.endsWith('/chat/completions') ? cleanEndpoint : `${cleanEndpoint}/chat/completions`;
  const data = await fetchProviderJson('API', url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages: [{ role: 'system', content: systemPrompt }, ...messages], temperature: 0.2 })
  });
  const choices = Array.isArray(data.choices) ? data.choices : [];
  const first = isRecord(choices[0]) ? choices[0] : null;
  const message = first && isRecord(first.message) ? first.message : null;
  const reply = asText(message?.content)?.trim();
  if (!reply) throw new ProviderError('Réponse vide reçue du fournisseur IA.');
  return reply;
}

function buildGeminiParts(promptText: string, attachments: AttachmentItem[]): Array<Record<string, unknown>> {
  const parts: Array<Record<string, unknown>> = [{ text: promptText }];
  for (const att of attachments) {
    const commaIdx = att.dataUrl.indexOf(',');
    if (commaIdx > 0 && att.dataUrl.startsWith('data:')) {
      parts.push({ inline_data: { mime_type: att.mime, data: att.dataUrl.slice(commaIdx + 1) } });
    }
  }
  return parts;
}

async function callGeminiChat(
  endpoint: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  historyTurns: ChatTurn[],
  userPayload: string,
  attachments: AttachmentItem[]
): Promise<string> {
  const baseUrl = endpoint.replace(/\/+$/, '');
  const url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const contents = [
    ...historyTurns.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }]
    })),
    { role: 'user', parts: buildGeminiParts(userPayload, attachments) }
  ];

  const data = await fetchProviderJson('Gemini API', url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents
    })
  });
  const candidates = Array.isArray(data.candidates) ? data.candidates : [];
  const first = isRecord(candidates[0]) ? candidates[0] : null;
  const content = first && isRecord(first.content) ? first.content : null;
  const parts = content && Array.isArray(content.parts) ? content.parts : [];
  const reply = parts.map((p) => (isRecord(p) ? asText(p.text) ?? '' : '')).join('\n').trim();
  if (!reply) throw new ProviderError('Réponse vide reçue de Gemini.');
  return reply;
}

async function callAnthropicChat(
  endpoint: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: ChatTurn[]
): Promise<string> {
  const url = `${endpoint.replace(/\/+$/, '')}/messages`;
  const data = await fetchProviderJson('Anthropic API', url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: 2048, system: systemPrompt, messages })
  });
  const blocks = Array.isArray(data.content) ? data.content : [];
  const reply = blocks.map((c) => (isRecord(c) ? asText(c.text) ?? '' : '')).join('\n').trim();
  if (!reply) throw new ProviderError('Réponse vide reçue d’Anthropic.');
  return reply;
}

function buildDemoMessage(
  modelName: string,
  service: ServiceDef | null,
  patient: PatientRecord | null,
  allServices: ServiceDef[],
  question: string,
  attachments: AttachmentItem[]
): StaffChatMessage {
  if (service && patient) {
    return { id: randomUUID(), role: 'ai', time: `${modelName} · Aperçu local`, text: buildSimulatedEbmReply(service, patient, question, attachments) };
  }
  const crits = allServices.flatMap((s) => s.patients.filter((p) => p.status === 'critique').map((p) => ({ s, p })));
  const totalCount = allServices.reduce((acc, s) => acc + s.patients.length, 0);
  const text =
    `**Alertes / Urgences immédiates (Red Flags) :**\n` +
    crits.map((x) => `• **${x.p.name}** (${x.s.name} · ${x.p.bed}) : ${x.p.alert || x.p.dx}`).join('\n') +
    `\n\n**Analyse du Staff :**\n• Tour de garde global (${totalCount} malades).\n\n**Conduite à tenir proposée (Actionnable) :**\n• Sélectionnez un dossier précis pour la stratégie détaillée.\n\n**Références clés :**\n• **SFAR / SRLF / Surviving Sepsis Campaign (2021)**\n\n**Données manquantes :**\n• Dossier prioritaire à ouvrir ?`;
  return { id: randomUUID(), role: 'ai', time: `${modelName} · Aperçu local`, text };
}

export interface RunStaffAiParams {
  cfg: StaffAiConfig;
  systemPrompt: string;
  history: StaffChatMessage[];
  question: string;
  attachments: AttachmentItem[];
  service: ServiceDef | null;
  patient: PatientRecord | null;
  allServices: ServiceDef[];
}

function resolveProviderEndpoint(cfg: StaffAiConfig, providerId: StaffProviderId): string {
  const fallback = AI_PROVIDERS[providerId].baseUrl;
  const raw = (cfg.baseUrl || '').trim();
  if (!raw) return fallback;
  const isAnotherDefault = Object.entries(AI_PROVIDERS).some(
    ([id, meta]) => id !== providerId && meta.baseUrl && raw === meta.baseUrl
  );
  return isAnotherDefault ? fallback : raw;
}

/** Builds an initial or follow-up Staff Médical message using configured cloud AI or demo key fallback. */
export async function runStaffAiTurn(params: RunStaffAiParams): Promise<StaffChatMessage> {
  const { cfg, systemPrompt, history, question, attachments, service, patient, allServices } = params;
  const modelName = cfg.model || cfg.customModel || AI_PROVIDERS.deepseek.defaultModel;

  if (cfg.apiKey.trim().toLowerCase() === 'demo') {
    return buildDemoMessage(modelName, service, patient, allServices, question, attachments);
  }

  const contextBlock = service && patient
    ? formatPatientPromptContext(service, patient, cfg.anonymize)
    : allServices
        .flatMap((s) => s.patients.map((p) => `- ${cfg.anonymize ? `Patient #${p.id.toUpperCase()}` : p.name} (${s.name} · ${p.bed}) : ${p.dx}${p.alert ? ` | Alerte: ${p.alert}` : ''}`))
        .join('\n');

  const attachmentNote = attachments.length > 0
    ? `\n\nPièces jointes fournies : ${attachments.map((a) => `${a.kind} (${a.name})`).join(', ')}`
    : '';
  const userPayload = `CONTEXTE DOSSIER :\n${contextBlock}${attachmentNote}\n\nQUESTION DU CLINICIEN :\n${question}`;

  const historyTurns: ChatTurn[] = history.slice(-6).map((m) => ({
    role: m.role === 'user' ? 'user' : 'assistant',
    content: m.text
  }));
  const mappedHistory: ChatTurn[] = [...historyTurns, { role: 'user', content: userPayload }];

  let replyText: string;
  if (cfg.provider === 'gemini') {
    replyText = await callGeminiChat(
      resolveProviderEndpoint(cfg, 'gemini'),
      cfg.apiKey,
      modelName,
      systemPrompt,
      historyTurns,
      userPayload,
      attachments
    );
  } else if (cfg.provider === 'anthropic') {
    replyText = await callAnthropicChat(
      resolveProviderEndpoint(cfg, 'anthropic'),
      cfg.apiKey,
      modelName,
      systemPrompt,
      mappedHistory
    );
  } else {
    const fallbackProvider = cfg.provider === 'openai' ? 'openai' : 'deepseek';
    replyText = await callOpenAiCompatibleChat(
      resolveProviderEndpoint(cfg, fallbackProvider),
      cfg.apiKey,
      modelName,
      systemPrompt,
      mappedHistory
    );
  }

  return { id: randomUUID(), role: 'ai', time: `${modelName} · Staff`, text: replyText };
}
