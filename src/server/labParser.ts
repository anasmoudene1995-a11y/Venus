import { getValueFlag, PARAM_MAP } from '../shared/labParams.js';
import type { LabFlag, WhatsAppParsedValue } from '../shared/types.js';

interface LabPatternRule {
  code: string;
  regex: RegExp;
  gPerLToGdL?: boolean;
}

const LAB_PATTERN_RULES: readonly LabPatternRule[] = [
  { code: 'hb', regex: /(?:h[ée]moglobine|hb)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(g\/l|g\/dl)?/i, gPerLToGdL: true },
  { code: 'gb', regex: /(?:leucocytes|gb)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'plq', regex: /(?:plaquettes|plq)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'na', regex: /(?:natr[ée]mie|na\+?)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'k', regex: /(?:kali[ée]mie|k\+)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'uree', regex: /(?:ur[ée]e)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'creat', regex: /(?:cr[ée]atinin[ée]mie|cr[ée]atinine|cr[ée]at)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'crp', regex: /(?:crp)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'pct', regex: /(?:procalcitonine|pct)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'tp', regex: /\btp\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'tca', regex: /\btca\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'fib', regex: /(?:fibrinog[èe]ne|fib)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'asat', regex: /(?:asat|tgo)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'alat', regex: /(?:alat|tgp)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'bili', regex: /(?:bilirubine(?:\s+totale)?|bili)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'tropo', regex: /(?:troponine(?:\s+hs)?|tropo)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'bnp', regex: /(?:nt-?probnp|bnp)\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'ph', regex: /\bph\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'pao2', regex: /\bpao2\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'paco2', regex: /\bpaco2\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i },
  { code: 'lactates', regex: /\blactates?\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i }
];

/** Extracts biological parameters from raw French lab text/OCR and normalizes units. */
export function parseLabReportText(rawText: string): WhatsAppParsedValue[] {
  const results: WhatsAppParsedValue[] = [];

  for (const rule of LAB_PATTERN_RULES) {
    const match = rule.regex.exec(rawText);
    if (!match || !match[1]) continue;
    const def = PARAM_MAP[rule.code];
    if (!def) continue;

    let num = Number(match[1].replace(',', '.'));
    if (Number.isNaN(num)) continue;

    let converted = false;
    const unitHint = (match[2] ?? '').toLowerCase();
    if (rule.gPerLToGdL && (unitHint === 'g/l' || num > 35)) {
      num = Number((num / 10).toFixed(1));
      converted = true;
    }

    const flag: LabFlag = getValueFlag(def.code, num);
    results.push({
      code: def.code,
      name: def.name,
      value: num.toFixed(def.decimals),
      unit: def.unit,
      flag,
      converted
    });
  }

  return results;
}
