import { getValueFlag, PARAM_MAP } from '../shared/labParams.js';
import type { LabFlag, WhatsAppParsedValue } from '../shared/types.js';

interface LabPatternRule {
  code: string;
  regex: RegExp;
  gPerLToGdL: boolean;
}

type RuleSpec = readonly [code: string, labelExpr: string, convertGPerL?: boolean];

const LAB_RULE_SPECS: readonly RuleSpec[] = [
  ['hb', '(?:h[ée]moglobine|hb)', true],
  ['gb', '(?:leucocytes|gb)'],
  ['plq', '(?:plaquettes|plq)'],
  ['na', '(?:natr[ée]mie|na\\+?)'],
  ['k', '(?:kali[ée]mie|k\\+)'],
  ['uree', '(?:ur[ée]e)'],
  ['creat', '(?:cr[ée]atinin[ée]mie|cr[ée]atinine|cr[ée]at)'],
  ['crp', '\\bcrp'],
  ['pct', '(?:procalcitonine|pct)'],
  ['tp', '\\btp'],
  ['tca', '\\btca'],
  ['fib', '(?:fibrinog[èe]ne|fib)'],
  ['asat', '(?:asat|tgo)'],
  ['alat', '(?:alat|tgp)'],
  ['bili', '(?:bilirubine(?:\\s+totale)?|bili)'],
  ['tropo', '(?:troponine(?:\\s+hs)?|tropo)'],
  ['bnp', '(?:nt-?probnp|bnp)'],
  ['ph', '\\bph'],
  ['pao2', '\\bpao2'],
  ['paco2', '\\bpaco2'],
  ['lactates', '\\blactates?']
];

function compileLabRule([code, labelExpr, convert = false]: RuleSpec): LabPatternRule {
  const unitSuffix = convert ? '\\s*(g\\/l|g\\/dl)?' : '';
  return {
    code,
    regex: new RegExp(`${labelExpr}\\s*[:=]?\\s*(\\d+(?:[.,]\\d+)?)${unitSuffix}`, 'i'),
    gPerLToGdL: convert
  };
}

const LAB_PATTERN_RULES: readonly LabPatternRule[] = LAB_RULE_SPECS.map(compileLabRule);

/** Extracts biological parameters from raw French lab text/OCR and normalizes units. */
export function parseLabReportText(rawText: string): WhatsAppParsedValue[] {
  const results: WhatsAppParsedValue[] = [];

  for (const rule of LAB_PATTERN_RULES) {
    const match = rule.regex.exec(rawText);
    const rawNum = match?.[1];
    const def = PARAM_MAP[rule.code];
    if (!rawNum || !def) continue;

    let num = Number(rawNum.replace(',', '.'));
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
