import { PDFParse } from 'pdf-parse';
import { AI_PROVIDERS } from '../shared/providers.js';
import type { StaffAiConfig, WhatsAppParsedValue } from '../shared/types.js';
import { parseLabReportText } from './labParser.js';
import type { VenusStore } from './store.js';

export interface MediaExtractionResult {
  extractedText: string;
  values: WhatsAppParsedValue[];
  method: 'pdf' | 'ai' | 'text' | 'none';
}

const OCR_SYSTEM_PROMPT =
  'Tu es un extracteur de bilans biologiques médicaux. Retourne UNIQUEMENT du texte brut structuré sans explication, au format:\n' +
  'Patient : <NOM Prénom>\n' +
  'Hb : <valeur> g/dL\nGB : <valeur> G/L\nPlq : <valeur> G/L\nNa+ : <valeur> mmol/L\nK+ : <valeur> mmol/L\n' +
  'Urée : <valeur> g/L\nCréat : <valeur> mg/L\nCRP : <valeur> mg/L\nPCT : <valeur> ng/mL\nTP : <valeur> %\n' +
  'TCA : <valeur>\nFib : <valeur> g/L\nASAT : <valeur> U/L\nALAT : <valeur> U/L\nBili : <valeur> mg/L\n' +
  'Troponine : <valeur> ng/L\nNT-proBNP : <valeur> pg/mL\npH : <valeur>\nPaO2 : <valeur> mmHg\nPaCO2 : <valeur> mmHg\nLactates : <valeur> mmol/L\n' +
  'Omets toute ligne absente du document. N’invente aucune valeur.';

export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return (result.text ?? '').trim();
  } finally {
    await parser.destroy().catch(() => {});
  }
}

function findConfiguredVisionConfig(store: VenusStore, preferredUserId?: string): StaffAiConfig | null {
  const candidateIds: string[] = [];
  if (preferredUserId) candidateIds.push(preferredUserId);
  const remembered = store.getRememberedUser();
  if (remembered && !candidateIds.includes(remembered.id)) candidateIds.push(remembered.id);
  for (const u of store.listSafeUsers()) {
    if (!candidateIds.includes(u.id)) candidateIds.push(u.id);
  }
  for (const uid of candidateIds) {
    const { config } = store.getStaffAiSettings(uid);
    if (!config.configured || !config.apiKey || config.apiKey.trim().toLowerCase() === 'demo') continue;
    if (config.provider === 'gemini' || config.provider === 'openai' || config.provider === 'anthropic') {
      return config;
    }
  }
  return null;
}

async function callGeminiExtract(cfg: StaffAiConfig, buffer: Buffer, mime: string): Promise<string> {
  const model = cfg.model || AI_PROVIDERS.gemini.defaultModel;
  const baseUrl = (cfg.baseUrl || AI_PROVIDERS.gemini.baseUrl).replace(/\/+$/, '');
  const url = `${baseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      system_instruction: { parts: [{ text: OCR_SYSTEM_PROMPT }] },
      contents: [{
        role: 'user',
        parts: [
          { text: 'Extrais tous les paramètres biologiques présents sur ce document.' },
          { inline_data: { mime_type: mime, data: buffer.toString('base64') } }
        ]
      }]
    })
  });
  if (!res.ok) return '';
  const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('\n').trim() ?? '';
}

async function callAnthropicExtract(cfg: StaffAiConfig, buffer: Buffer, mime: string): Promise<string> {
  const model = cfg.model || AI_PROVIDERS.anthropic.defaultModel;
  const baseUrl = (cfg.baseUrl || AI_PROVIDERS.anthropic.baseUrl).replace(/\/+$/, '');
  const block = mime === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buffer.toString('base64') } }
    : { type: 'image', source: { type: 'base64', media_type: mime, data: buffer.toString('base64') } };
  const res = await fetch(`${baseUrl}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      model,
      max_tokens: 1024,
      system: OCR_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: [block, { type: 'text', text: 'Extrais tous les paramètres biologiques.' }] }]
    })
  });
  if (!res.ok) return '';
  const data = (await res.json()) as { content?: Array<{ text?: string }> };
  return data.content?.map((c) => c.text ?? '').join('\n').trim() ?? '';
}

async function callOpenAiImageExtract(cfg: StaffAiConfig, buffer: Buffer, mime: string): Promise<string> {
  if (mime === 'application/pdf') return '';
  const model = cfg.model || AI_PROVIDERS.openai.defaultModel;
  const baseUrl = (cfg.baseUrl || AI_PROVIDERS.openai.baseUrl).replace(/\/+$/, '');
  const dataUrl = `data:${mime};base64,${buffer.toString('base64')}`;
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
    signal: AbortSignal.timeout(45_000),
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        { role: 'system', content: OCR_SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Extrais tous les paramètres biologiques présents sur cette image.' },
            { type: 'image_url', image_url: { url: dataUrl } }
          ]
        }
      ]
    })
  });
  if (!res.ok) return '';
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return data.choices?.[0]?.message?.content?.trim() ?? '';
}

export async function extractLabReportFromMedia(
  buffer: Buffer,
  mime: string,
  fallbackText: string,
  store: VenusStore,
  preferredUserId?: string
): Promise<MediaExtractionResult> {
  let extractedText = '';

  if (mime === 'application/pdf') {
    try {
      extractedText = await extractTextFromPdfBuffer(buffer);
      const pdfValues = parseLabReportText(extractedText);
      if (pdfValues.length > 0) {
        return { extractedText, values: pdfValues, method: 'pdf' };
      }
    } catch {
      // Fall through to AI extraction if PDF is scanned or malformed.
    }
  }

  const aiCfg = findConfiguredVisionConfig(store, preferredUserId);
  if (aiCfg) {
    try {
      const aiText = aiCfg.provider === 'gemini'
        ? await callGeminiExtract(aiCfg, buffer, mime)
        : aiCfg.provider === 'anthropic'
          ? await callAnthropicExtract(aiCfg, buffer, mime)
          : await callOpenAiImageExtract(aiCfg, buffer, mime);
      if (aiText) {
        const aiValues = parseLabReportText(aiText);
        if (aiValues.length > 0) {
          return { extractedText: aiText, values: aiValues, method: 'ai' };
        }
        extractedText = extractedText || aiText;
      }
    } catch {
      // Ignore AI extraction failure and keep fallback text.
    }
  }

  const fallbackValues = fallbackText ? parseLabReportText(fallbackText) : [];
  if (fallbackValues.length > 0) {
    return { extractedText: fallbackText, values: fallbackValues, method: 'text' };
  }
  return { extractedText: extractedText || fallbackText, values: [], method: 'none' };
}
