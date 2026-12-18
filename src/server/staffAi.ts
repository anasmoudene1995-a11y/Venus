import { randomUUID } from 'node:crypto';
import { formatLabValue, getValueFlag, PARAM_MAP } from '../shared/labParams.js';
import type {
  AttachmentItem,
  PatientRecord,
  ServiceDef,
  StaffAiConfig,
  StaffChatMessage
} from '../shared/types.js';

function sanitizePatientContext(
  service: ServiceDef,
  patient: PatientRecord,
  anonymize: boolean
): string {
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

function buildSimulatedEbmReply(
  service: ServiceDef,
  patient: PatientRecord,
  question: string,
  attachments: AttachmentItem[]
): string {
  const q = question.toLowerCase();
  const latest = patient.labs[patient.labs.length - 1];
  const first = patient.labs[0];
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
      `**Analyse du Staff :**\n` +
      `${attLine}` +
      `• **Synthèse de relève (${service.name} · ${patient.bed}, ${patient.stayDay}) :** ${patient.dx} (statut : ${patient.status}).\n` +
      `• **Dernière évolution :** ${lastNoteText || 'Non renseignée.'}\n` +
      (lastImg ? `• **Imagerie clé (${lastImg.date}) :** ${lastImg.conclusion}\n` : '') +
      `\n**Conduite à tenir proposée (Actionnable) :**\n` +
      `• **Bilan / Monitorage :** Reprise systématique des points critiques à la relève et contrôle biologique ciblé.\n` +
      `• **Stratégie thérapeutique :** Poursuite de la stratégie active avec réévaluation hémodynamique/respiratoire.\n` +
      `• **Alternatives :** Appel du senior en cas de variation des constantes.\n\n` +
      `**Références clés :**\n` +
      `• **SFAR / SRLF** — Sécurisation des transmissions médicales en réanimation.\n\n` +
      `**Données manquantes :**\n` +
      `• Diurèse horaire et bilan entrées/sorties des 24 dernières heures ?`
    );
  }

  if (patient.id === 'r1') {
    return (
      `**Alertes / Urgences immédiates (Red Flags) :**\n` +
      `• **Hyperkaliémie menaçante à ${formatLabValue('k', vals.k)} mmol/L** associée à une **insuffisance rénale aiguë (Créat ${formatLabValue('creat', vals.creat)} µmol/L)** : risque rythmique ventriculaire immédiat.\n\n` +
      `**Analyse du Staff :**\n` +
      `${attLine}` +
      `• **Cinétique :** Choc septique pulmonaire en amélioration inflammatoire (CRP 245 → ${formatLabValue('crp', vals.crp)} mg/L, lactates 3,9 → ${formatLabValue('lactates', vals.lactates)} mmol/L) mais majoration de la kaliémie (4,3 → 6,3 mmol/L).\n\n` +
      `**Conduite à tenir proposée (Actionnable) :**\n` +
      `• **Bilan / Monitorage :** Scope continu + ECG 12 dérivations, K+ et gazométrie à H1–H2, diurèse horaire (objectif ≥ 0,5 mL/kg/h).\n` +
      `• **Stratégie thérapeutique :** Gluconate de Calcium 10 % 1 g IVL sur 3–5 min ; Insuline rapide 10 UI dans G30 % 250 mL IV (glycémie horaire) ; arrêt de tout apport potassique.\n` +
      `• **Alternatives :** Épuration extrarénale (EER) en urgence si K+ réfractaire ≥ 6,0 mmol/L ou anurie/acidose sévère.\n\n` +
      `**Références clés :**\n` +
      `• **SRLF / SFAR** & **KDIGO AKI** ; **Surviving Sepsis Campaign (2021)** (PAM ≥ 65 mmHg).\n\n` +
      `**Données manquantes :**\n` +
      `• Diurèse des dernières 6 heures ?\n` +
      `• Régression des ondes T amples sur l’ECG post-Gluconate ?`
    );
  }

  const abnormals = latest
    ? Object.entries(latest.values)
        .map(([code, val]) => ({ code, val, flag: getValueFlag(code, val), def: PARAM_MAP[code], prev: first && first !== latest ? first.values[code] : undefined }))
        .filter((x) => x.def && x.flag !== 'normal')
    : [];

  return (
    `**Alertes / Urgences immédiates (Red Flags) :**\n` +
    (patient.alert ? `• **${patient.alert}**\n\n` : `• Aucune alerte critique active signalée.\n\n`) +
    `**Analyse du Staff :**\n` +
    `${attLine}` +
    `• **Contexte :** ${patient.name} (${service.name} · ${patient.bed}, ${patient.stayDay}) — ${patient.dx}.\n` +
    `• **Anomalies (${latest?.label ?? 'N/A'}) :** ${abnormals.map((x) => `${x.def?.short} ${formatLabValue(x.code, x.val)} ${x.def?.unit ?? ''}`).join(' ; ') || 'Bilan usuel'}.\n` +
    (lastImg ? `• **Imagerie (${lastImg.date}) :** ${lastImg.conclusion}\n` : '') +
    `\n**Conduite à tenir proposée (Actionnable) :**\n` +
    `• **Bilan / Monitorage :** Contrôle ciblé des paramètres biologiques perturbés et surveillance des constantes.\n` +
    `• **Stratégie thérapeutique :** Adapter les posologies à la fonction rénale/hépatique et maintenir PAM ≥ 65 mmHg, SpO2 92–96 %.\n` +
    `• **Alternatives :** Réévaluation multidisciplinaire si non-amélioration clinique.\n\n` +
    `**Références clés :**\n` +
    `• **SFAR / SRLF / ESC / Surviving Sepsis Campaign (2021)**\n\n` +
    `**Données manquantes :**\n` +
    `• Constantes vitales actuelles et diurèse des dernières 24 heures ?`
  );
}

async function callOpenAiCompatibleChat(
  endpoint: string,
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  extraHeaders: Record<string, string> = {}
): Promise<string> {
  const cleanEndpoint = endpoint.replace(/\/+$/, '');
  const url = cleanEndpoint.endsWith('/chat/completions')
    ? cleanEndpoint
    : `${cleanEndpoint}/chat/completions`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      temperature: 0.2
    })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Erreur API (${response.status}): ${errText.slice(0, 220) || response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error('Réponse vide reçue du fournisseur IA.');
  return reply;
}

async function callGeminiChat(
  apiKey: string,
  model: string,
  systemPrompt: string,
  promptText: string,
  attachments: AttachmentItem[]
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const parts: Array<Record<string, unknown>> = [{ text: promptText }];

  for (const att of attachments) {
    const commaIdx = att.dataUrl.indexOf(',');
    if (commaIdx > 0 && att.dataUrl.startsWith('data:')) {
      const b64 = att.dataUrl.slice(commaIdx + 1);
      parts.push({ inline_data: { mime_type: att.mime, data: b64 } });
    }
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts }]
    })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Erreur Gemini API (${response.status}): ${errText.slice(0, 220) || response.statusText}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const reply = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n').trim();
  if (!reply) throw new Error('Réponse vide reçue de Gemini.');
  return reply;
}

async function callAnthropicChat(
  apiKey: string,
  model: string,
  systemPrompt: string,
  messages: Array<{ role: 'user' | 'assistant'; content: string }>
): Promise<string> {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model,
      max_tokens: 2048,
      system: systemPrompt,
      messages
    })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Erreur Anthropic API (${response.status}): ${errText.slice(0, 220) || response.statusText}`);
  }

  const data = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const reply = data.content?.map((c) => c.text ?? '').join('\n').trim();
  if (!reply) throw new Error('Réponse vide reçue d’Anthropic.');
  return reply;
}

/** Builds an initial or follow-up Staff Médical message using configured cloud AI or demo key fallback. */
export async function runStaffAiTurn(params: {
  cfg: StaffAiConfig;
  systemPrompt: string;
  history: StaffChatMessage[];
  question: string;
  attachments: AttachmentItem[];
  service: ServiceDef | null;
  patient: PatientRecord | null;
  allServices: ServiceDef[];
}): Promise<StaffChatMessage> {
  const { cfg, systemPrompt, history, question, attachments, service, patient, allServices } = params;
  const modelName = cfg.model || cfg.customModel || 'deepseek-reasoner';

  if (cfg.apiKey.trim().toLowerCase() === 'demo') {
    let text: string;
    if (service && patient) {
      text = buildSimulatedEbmReply(service, patient, question, attachments);
    } else {
      const crits = allServices.flatMap((s) => s.patients.filter((p) => p.status === 'critique').map((p) => ({ s, p })));
      text =
        `**Alertes / Urgences immédiates (Red Flags) :**\n` +
        crits.map((x) => `• **${x.p.name}** (${x.s.name} · ${x.p.bed}) : ${x.p.alert || x.p.dx}`).join('\n') +
        `\n\n**Analyse du Staff :**\n• Tour de garde global (${allServices.reduce((acc, s) => acc + s.patients.length, 0)} malades).\n\n**Conduite à tenir proposée (Actionnable) :**\n• Sélectionnez un dossier précis pour la stratégie détaillée.\n\n**Références clés :**\n• **SFAR / SRLF / Surviving Sepsis Campaign (2021)**\n\n**Données manquantes :**\n• Dossier prioritaire à ouvrir ?`;
    }
    return { id: randomUUID(), role: 'ai', time: `${modelName} · Aperçu local`, text };
  }

  const contextBlock = service && patient
    ? sanitizePatientContext(service, patient, cfg.anonymize)
    : allServices
        .flatMap((s) => s.patients.map((p) => `- ${cfg.anonymize ? `Patient #${p.id.toUpperCase()}` : p.name} (${s.name} · ${p.bed}) : ${p.dx}${p.alert ? ` | Alerte: ${p.alert}` : ''}`))
        .join('\n');

  const attachmentNote = attachments.length > 0
    ? `\n\nPièces jointes fournies : ${attachments.map((a) => `${a.kind} (${a.name})`).join(', ')}`
    : '';

  const userPayload = `CONTEXTE DOSSIER :\n${contextBlock}${attachmentNote}\n\nQUESTION DU CLINICIEN :\n${question}`;

  const mappedHistory: Array<{ role: 'user' | 'assistant'; content: string }> = history.slice(-6).map((m) => ({
    role: m.role === 'user' ? 'user' : 'assistant',
    content: m.text
  }));
  mappedHistory.push({ role: 'user', content: userPayload });

  let replyText: string;
  if (cfg.provider === 'gemini') {
    replyText = await callGeminiChat(cfg.apiKey, modelName, systemPrompt, userPayload, attachments);
  } else if (cfg.provider === 'anthropic') {
    replyText = await callAnthropicChat(cfg.apiKey, modelName, systemPrompt, mappedHistory);
  } else {
    const endpoint = cfg.baseUrl || (
      cfg.provider === 'openai' ? 'https://api.openai.com/v1' : 'https://api.deepseek.com'
    );
    replyText = await callOpenAiCompatibleChat(endpoint, cfg.apiKey, modelName, systemPrompt, mappedHistory);
  }

  return { id: randomUUID(), role: 'ai', time: `${modelName} · Staff`, text: replyText };
}
