import type { SexCode } from './types.js';

export interface ExtractedPatientIdentity {
  detectedName: string;
  lastName: string;
  firstName: string;
  fromFilename: boolean;
}

const DEFAULT_EXCLUDED_DOCTOR_TOKENS = ['moudene', 'anas'];

const EXCLUDED_LINE_REGEX =
  /\b(?:m[ée]decin|prescripteur|dr\.?|docteur|clinique|laboratoire|labo|h[ôo]pital|hopital|fax|t[ée]l|adresse|email)\b/i;

const HONORIFIC_PREFIX_REGEX = /^(?:m\.|mr\.?|mme\.?|mlle\.?|monsieur|madame|mademoiselle|enfant)\s+/i;

const EXPLICIT_PATIENT_LABEL_REGEX =
  /^\s*(?:patient(?:e)?|nom\s*(?:et|&)\s*pr[ée]nom(?:s)?|assur[ée])\s*[:=-]\s*(.+)$/i;

const EXPLICIT_LASTNAME_REGEX = /^\s*nom\s*[:=-]\s*(.+)$/i;
const EXPLICIT_FIRSTNAME_REGEX = /^\s*pr[ée]nom(?:s)?\s*[:=-]\s*(.+)$/i;
const HONORIFIC_LINE_REGEX = /^\s*(?:m\.|mr\.?|mme\.?|mlle\.?|monsieur|madame)\s+([A-Za-zÀ-ÖØ-öø-ÿ' -]{2,48})$/i;

function normalizeExcludedTokens(extraTokens: readonly string[] = []): string[] {
  const tokens = new Set<string>(DEFAULT_EXCLUDED_DOCTOR_TOKENS);
  for (const raw of extraTokens) {
    for (const part of raw.toLowerCase().split(/[\s._-]+/)) {
      const cleaned = part.replace(/[^a-zà-öø-ÿ]/gi, '');
      if (cleaned.length >= 3 && cleaned !== 'dr' && cleaned !== 'docteur' && cleaned !== 'pr') {
        tokens.add(cleaned);
      }
    }
  }
  return Array.from(tokens);
}

/** Returns true when a line/value looks like a prescriber, doctor, clinic, or user name. */
export function isExcludedDoctorOrHeader(text: string, extraExcludedTokens: readonly string[] = []): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  if (EXCLUDED_LINE_REGEX.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  const tokens = normalizeExcludedTokens(extraExcludedTokens);
  for (const tok of tokens) {
    if (lower.includes(tok)) return true;
  }
  return false;
}

function cleanPersonSegment(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(?:n[ée](?:e)?\s+le|[âa]ge|s[ée]xe|ddn|ipp|dossier|id)\b.*$/i, ' ')
    .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
    .replace(HONORIFIC_PREFIX_REGEX, '')
    .replace(/[:;|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitFullName(cleaned: string): { lastName: string; firstName: string } {
  const parts = cleaned.split(/\s+/).filter((p) => p.length > 0 && !/^\d+$/.test(p));
  if (parts.length === 0) return { lastName: '', firstName: '' };
  if (parts.length === 1) return { lastName: parts[0]!.toUpperCase(), firstName: '' };
  return {
    lastName: parts[0]!.toUpperCase(),
    firstName: parts.slice(1).join(' ')
  };
}

/** Cleans a PDF/image filename into a readable patient name fallback. */
export function cleanNameFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  const cleaned = withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\b\d{4,}\b/g, ' ')
    .replace(/\s+\d+$/g, '')
    .replace(/\b(?:bilan|controle|contrôle|whatsapp|image|document|scan|pdf|labo|nfs|iono)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 48) || '';
}

function fallbackFromFilename(filename: string): ExtractedPatientIdentity {
  const cleaned = cleanNameFromFilename(filename);
  if (!cleaned) {
    return {
      detectedName: 'Patient à identifier',
      lastName: '',
      firstName: '',
      fromFilename: true
    };
  }
  const { lastName, firstName } = splitFullName(cleaned);
  return {
    detectedName: firstName ? `${lastName} ${firstName}` : lastName,
    lastName,
    firstName,
    fromFilename: true
  };
}

/**
 * Extracts a reliable patient name from raw PDF/OCR text.
 * Excludes doctor/prescriber/clinic lines and user doctor names (MOUDENE, ANAS, etc.),
 * prioritizes explicit patient labels, and falls back to the cleaned filename.
 */
export function extractPatientNameFromLabText(
  rawText: string,
  filename: string,
  extraExcludedTokens: readonly string[] = []
): ExtractedPatientIdentity {
  const lines = rawText.split(/\r?\n/);

  // 1) Explicit "Patient :", "Nom et prénom :", "Assuré :"
  for (const line of lines) {
    if (isExcludedDoctorOrHeader(line, extraExcludedTokens)) continue;
    const m = EXPLICIT_PATIENT_LABEL_REGEX.exec(line);
    if (!m?.[1]) continue;
    const cleaned = cleanPersonSegment(m[1]);
    if (cleaned.length >= 2 && !isExcludedDoctorOrHeader(cleaned, extraExcludedTokens)) {
      const { lastName, firstName } = splitFullName(cleaned);
      if (lastName) {
        return {
          detectedName: firstName ? `${lastName} ${firstName}` : lastName,
          lastName,
          firstName,
          fromFilename: false
        };
      }
    }
  }

  // 2) Explicit "Nom :" and optional "Prénom :" lines
  let foundLast = '';
  let foundFirst = '';
  for (const line of lines) {
    if (isExcludedDoctorOrHeader(line, extraExcludedTokens)) continue;
    if (!foundLast) {
      const mLast = EXPLICIT_LASTNAME_REGEX.exec(line);
      if (mLast?.[1]) {
        const cleaned = cleanPersonSegment(mLast[1]);
        if (cleaned.length >= 2 && !isExcludedDoctorOrHeader(cleaned, extraExcludedTokens)) {
          foundLast = cleaned;
          continue;
        }
      }
    }
    if (!foundFirst) {
      const mFirst = EXPLICIT_FIRSTNAME_REGEX.exec(line);
      if (mFirst?.[1]) {
        const cleaned = cleanPersonSegment(mFirst[1]);
        if (cleaned.length >= 2 && !isExcludedDoctorOrHeader(cleaned, extraExcludedTokens)) {
          foundFirst = cleaned;
        }
      }
    }
  }
  if (foundLast) {
    const split = foundFirst ? { lastName: foundLast.toUpperCase(), firstName: foundFirst } : splitFullName(foundLast);
    if (split.lastName) {
      return {
        detectedName: split.firstName ? `${split.lastName} ${split.firstName}` : split.lastName,
        lastName: split.lastName,
        firstName: split.firstName,
        fromFilename: false
      };
    }
  }

  // 3) Standalone honorific line "M. / Mme / Mlle ..."
  for (const line of lines) {
    if (isExcludedDoctorOrHeader(line, extraExcludedTokens)) continue;
    const mHon = HONORIFIC_LINE_REGEX.exec(line);
    if (!mHon?.[1]) continue;
    const cleaned = cleanPersonSegment(mHon[1]);
    if (cleaned.length >= 2 && !isExcludedDoctorOrHeader(cleaned, extraExcludedTokens)) {
      const { lastName, firstName } = splitFullName(cleaned);
      if (lastName) {
        return {
          detectedName: firstName ? `${lastName} ${firstName}` : lastName,
          lastName,
          firstName,
          fromFilename: false
        };
      }
    }
  }

  // 4) Reliable fallback to filename (e.g. KARYANI_2612192023.pdf -> KARYANI, firstName '')
  return fallbackFromFilename(filename);
}

/** Returns a safe display title for a WhatsApp queue card, never showing a doctor header. */
export function resolveQueueItemDisplayName(detectedName: string, filename: string): string {
  const raw = detectedName.trim();
  if (raw && !isExcludedDoctorOrHeader(raw)) {
    return raw;
  }
  const fromFile = cleanNameFromFilename(filename);
  return fromFile || filename || 'Patient à identifier';
}

const COMMON_FEMALE_FIRST_NAMES = new Set([
  'aicha', 'aïcha', 'alice', 'amina', 'asmaa', 'bouchra', 'camille', 'chaimae', 'chaïmae',
  'chloe', 'chloé', 'claire', 'dounia', 'emma', 'fadwa', 'fatima', 'ghita', 'hajar', 'halima',
  'hanane', 'houda', 'ibtissam', 'ikram', 'imane', 'julie', 'karima', 'kawtar', 'kenza',
  'khadija', 'laila', 'laïla', 'lamia', 'latifa', 'laura', 'leila', 'leïla', 'malika', 'mariam',
  'marie', 'meriem', 'mina', 'mounia', 'nadia', 'naima', 'naïma', 'nissrine', 'oumaima',
  'rachida', 'salma', 'samira', 'sanaa', 'sara', 'sarah', 'siham', 'sophie', 'souad', 'touria',
  'wafaa', 'yamna', 'yasmin', 'yasmine', 'zahra', 'zainab', 'zaynab', 'zineb', 'zohra'
]);

/** Detects patient sex from PDF text (honorifics, explicit sex field, or female first name). */
export function detectSexFromLabText(
  rawText: string,
  firstName = '',
  extraExcludedTokens: readonly string[] = []
): SexCode {
  const lines = rawText.split(/\r?\n/);
  for (const line of lines) {
    if (isExcludedDoctorOrHeader(line, extraExcludedTokens)) continue;
    if (/\b(?:sexe|genre)\s*[:=-]?\s*(?:f[ée]minin|femme|f)\b/i.test(line)) return 'F';
    if (/\b(?:mme|mlle|madame|mademoiselle)\.?\s+/i.test(line)) return 'F';
    if (/\b(?:sexe|genre)\s*[:=-]?\s*(?:masculin|homme|m|h)\b/i.test(line)) return 'H';
  }
  const normalizedFirst = firstName
    .toLowerCase()
    .split(/\s+/)
    .map((p) => p.replace(/[^a-zà-öø-ÿ]/gi, ''))
    .filter(Boolean);
  for (const tok of normalizedFirst) {
    if (COMMON_FEMALE_FIRST_NAMES.has(tok)) return 'F';
  }
  return 'H';
}
