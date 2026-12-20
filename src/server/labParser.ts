import { getValueFlagForUnit, PARAM_MAP } from '../shared/labParams.js';
import type { LabFlag, WhatsAppParsedValue } from '../shared/types.js';

interface LabPatternRule {
  code: string;
  labelRegex: RegExp;
  /** True for leucocytes/plaquettes/PNN/lymph/mono where /mm3 converts cleanly to G/L (÷1000). */
  convertMm3ToGL?: boolean;
  /** Optional custom display name override (e.g. for exact % vs /mm3 clarity). */
  displayName?: string;
}

/**
 * Valid biological units ordered longest-first.
 * A number MUST be paired with one of these units (except unitless pH/INR/BE).
 * Isolated numbers from chart axes are ignored.
 */
const UNIT_CAPTURE =
  '(ml\\/min(?:\\/1[.,]73\\s*m[²2])?|10\\s*\\^?\\s*[369]\\s*\\/\\s*(?:µl|μl|ul|mm[³3]|l)|m\\/\\s*(?:µl|μl|ul)|mm\\/1h|mm\\/h|mmol\\/l|µmol\\/l|μmol\\/l|umol\\/l|meq\\/l|mg\\/dl|mg\\/l|g\\/dl|g\\/l|µg\\/l|μg\\/l|ug\\/l|µg\\/ml|μg\\/ml|ug\\/ml|ng\\/ml|ng\\/l|pg\\/ml|ui\\/l|u\\/l|t\\/l|\\/(?:mm[³3]|µl|ul)|mmhg|sec(?:ondes?)?|ratio|fl|pg|%)';

const VALUE_UNIT_REGEX = new RegExp(`(-?\\d+(?:[.,]\\d+)?)\\s*${UNIT_CAPTURE}`, 'i');
const REF_RANGE_REGEX = /\(\s*(-?\d+(?:[.,]\d+)?)\s*-\s*(-?\d+(?:[.,]\d+)?)\s*\)/;

const UNITLESS_CODES = new Set(['ph', 'inr', 'be']);
const UNITLESS_VALUE_REGEX = /(-?\d+(?:[.,]\d+)?)/;

const NOISE_LINE_REGEX =
  /^\s*(?:\((?:electrode|technique|dosage|automates?|rc|m[ée]thode)[^)]*\)|commentaire\b.*|pr[ée]l[èe]vement\s+r[ée]alis[ée]\s+avec\s+garrot.*|aspect\s+du\s+s[ée]rum.*|morphologie\s+erythrocytaire.*|\(rc\)\s*:.*|demande\s+valid[ée]e\b.*|page\s*:\s*\d+\s*\/\s*\d+|r[ée]sultats\s+unit[ée]\b.*|ionogramme\s+sanguin\b.*|biochimie\s+sanguine\b.*|num[ée]ration\s+(?:formule|globulaire)\b.*|formule\s+leucocytaire\b.*|h[ée]matologie\b.*|\d{1,2}-\d{1,2}-\d{4}\s*)\s*$/i;

const LAB_RULES: readonly LabPatternRule[] = [
  // 1. NFS
  { code: 'hb', labelRegex: /\b(?:h[ée]moglobine|hgb|hb)\b/i },
  { code: 'ht', labelRegex: /\b(?:h[ée]matocrite|hct|hte?)\b/i },
  { code: 'gr', labelRegex: /\b(?:h[ée]maties|globules\s+rouges|gr|rbc)\b/i },
  { code: 'vgm', labelRegex: /\b(?:v\.?g\.?m\.?|mcv)\b/i },
  { code: 'tcmh', labelRegex: /\b(?:t\.?c\.?m\.?h\.?|mch)\b/i },
  { code: 'ccmh', labelRegex: /\b(?:c\.?c\.?m\.?h\.?|mchc)\b/i },
  { code: 'gb', labelRegex: /\b(?:leucocytes|globules\s+blancs|gb|wbc)\b/i, convertMm3ToGL: true },
  { code: 'pnn', labelRegex: /\b(?:polynucl[ée]aires\s+neutrophiles|neutrophiles|pnn)\b/i, convertMm3ToGL: true },
  { code: 'lymph', labelRegex: /\b(?:lymphocytes|lympho?)\b/i, convertMm3ToGL: true },
  { code: 'mono', labelRegex: /\b(?:monocytes|mono)\b/i, convertMm3ToGL: true },
  { code: 'plq', labelRegex: /\b(?:plaquettes|plq|plt|thrombocytes)\b/i, convertMm3ToGL: true },

  // 2. Ionogramme & Rénal (handles OCR typo "CI" for "Cl")
  { code: 'na', labelRegex: /\b(?:sodium\s*\(\s*na\+?\s*\)|natr[ée]mie|sodium|na\+)\b/i },
  { code: 'k', labelRegex: /\b(?:potassium\s*\(\s*k\+?\s*\)|kali[ée]mie|potassium|k\+)\b/i },
  { code: 'cl', labelRegex: /\b(?:chlore\s*\(\s*(?:cl|ci)-?\s*\)|chlor[ée]mie|chlore|cl-)\b/i },
  { code: 'hco3', labelRegex: /\b(?:r[ée]serve\s+alcaline\s*\(\s*co2\s*\)|r[ée]serve\s+alcaline|bicarbonates|hco3-?|\bra\b)\b/i },
  { code: 'protides', labelRegex: /\b(?:prot[ée]ines\s+totales|protides(?:\s+totaux)?)\b/i },
  { code: 'ca', labelRegex: /\b(?:calc[ée]mie|calcium(?:\s+total)?)\b/i },
  { code: 'phos', labelRegex: /\b(?:phosphor[ée]mie|phosphore|phosphates)\b/i },
  { code: 'mg', labelRegex: /\b(?:magn[ée]s[ée]mie|magn[ée]sium)\b/i },
  { code: 'acide_urique', labelRegex: /\b(?:acide\s+urique|uric[ée]mie)\b/i },
  { code: 'dfg', labelRegex: /\b(?:dfg|clairance(?:\s+cr[ée]atinine)?|ckd[-\s]?epi|mdrd)\b/i },
  { code: 'uree', labelRegex: /\b(?:ur[ée]e(?:\s+sanguine)?)\b/i },
  { code: 'creat', labelRegex: /\b(?:cr[ée]atinin[ée]mie|cr[ée]atinine|cr[ée]at\.?)\b/i },

  // 3. Métabolique & Cardiaque
  { code: 'hba1c', labelRegex: /\b(?:hba1c|hb\s*a1c)\b/i },
  { code: 'gly', labelRegex: /\b(?:glyc[ée]mie(?:\s+[àa]\s+je[ûu]n)?|glucose|gly)\b/i },
  { code: 'tropo', labelRegex: /\b(?:troponine(?:\s+(?:hs|us|i|t))?|tropo)\b/i },
  { code: 'bnp', labelRegex: /\b(?:nt[-\s]?pro[-\s]?bnp|bnp)\b/i },
  { code: 'cpk', labelRegex: /\b(?:cpk|ck)\b/i },
  { code: 'ldh', labelRegex: /\b(?:ldh)\b/i },

  // 4. Inflammatoire & Infectieux
  { code: 'crp', labelRegex: /\b(?:prot[ée]ine\s+c[-\s]?r[ée]active(?:\s*\(\s*crp\s*\))?|crp)\b/i },
  { code: 'pct', labelRegex: /\b(?:procalcitonine|pct)\b/i },
  { code: 'vs', labelRegex: /\b(?:vitesse\s+de\s+s[ée]dimentation|vs)\b/i },
  { code: 'ferritine', labelRegex: /\b(?:ferritin[ée]mie|ferritine)\b/i },

  // 5. Hémostase
  { code: 'inr', labelRegex: /\b(?:inr)\b/i },
  { code: 'tp', labelRegex: /\b(?:taux\s+de\s+prothrombine|tp)\b/i },
  { code: 'tca', labelRegex: /\b(?:temps\s+de\s+c[ée]phaline(?:\s+activ[ée]e)?|tca|tck)\b/i },
  { code: 'fib', labelRegex: /\b(?:fibrinog[èe]ne|fib)\b/i },
  { code: 'ddim', labelRegex: /\b(?:d[-\s]?dim[èe]res?)\b/i },

  // 6. Hépatique & Pancréatique
  { code: 'asat', labelRegex: /\b(?:asat|sgot|tgo)\b/i },
  { code: 'alat', labelRegex: /\b(?:alat|sgpt|tgp)\b/i },
  { code: 'ggt', labelRegex: /\b(?:gamma[-\s]?gt|ggt)\b/i },
  { code: 'pal', labelRegex: /\b(?:phosphatases\s+alcalines|pal)\b/i },
  { code: 'bili_dir', labelRegex: /\b(?:bilirubine\s+(?:directe|conjugu[ée]e)|bili\.?\s*(?:d|dir))\b/i },
  { code: 'bili_ind', labelRegex: /\b(?:bilirubine\s+(?:indirecte|libre)|bili\.?\s*(?:i|ind))\b/i },
  { code: 'bili', labelRegex: /\b(?:bilirubine(?:\s+totale)?|bili\.?\s*t|bili)\b/i },
  { code: 'lipase', labelRegex: /\b(?:lipas[ée]mie|lipase)\b/i },
  { code: 'amylase', labelRegex: /\b(?:amylas[ée]mie|amylase)\b/i },
  { code: 'albumine', labelRegex: /\b(?:albumin[ée]mie|albumine|alb)\b/i },

  // 7. Gazométrie (GDS)
  { code: 'ph', labelRegex: /\b(?:ph)\b/i },
  { code: 'pao2', labelRegex: /\b(?:pao2|po2)\b/i },
  { code: 'paco2', labelRegex: /\b(?:paco2|pco2)\b/i },
  { code: 'sao2', labelRegex: /\b(?:sao2)\b/i },
  { code: 'be', labelRegex: /\b(?:exc[èe]s\s+de\s+base|be)\b/i },
  { code: 'lactates', labelRegex: /\b(?:lactat[ée]mie|lactates?)\b/i }
];

/** Normalizes unicode dashes, strips method/technique noise lines, and collapses space thousands separators. */
function preprocessLabLines(rawText: string): string[] {
  const normalized = rawText
    .replace(/[−–—]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/μ/g, 'µ')
    .replace(/³|3/g, '3')
    // Strip inline "(RC)" controlled-result markers
    .replace(/\(\s*RC\s*\)/gi, ' ')
    // Collapse space thousands separators: "13 400" -> "13400", "308 000" -> "308000"
    .replace(/(\d)\s+(\d{3})(?!\d)/g, '$1$2')
    .replace(/(\d)\s+(\d{3})(?!\d)/g, '$1$2');

  const out: string[] = [];
  for (const rawLine of normalized.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === '.') continue;
    if (NOISE_LINE_REGEX.test(line)) continue;
    // Skip pure parenthetical method notes even if wording varies
    if (/^\([^()]{8,}\)$/.test(line) && !/\d\s*[-]\s*\d/.test(line)) continue;
    out.push(line);
  }
  return out;
}

function cleanUnit(raw: string): string {
  return raw.trim().replace(/\s+/g, '');
}

function formatConvertedGL(num: number): string {
  const gl = num / 1000;
  if (Math.abs(gl - Math.round(gl)) < 1e-6) return String(Math.round(gl));
  if (Math.abs(gl * 10 - Math.round(gl * 10)) < 1e-6) return gl.toFixed(1);
  return (Math.round((gl + Number.EPSILON) * 100) / 100).toFixed(2).replace(/0$/, '');
}

function classifyWithPdfRef(
  code: string,
  num: number,
  unit: string,
  refMin: number | null,
  refMax: number | null
): LabFlag {
  if (refMin !== null && refMax !== null && refMax >= refMin) {
    if (num < refMin) return 'low';
    if (num > refMax) return 'high';
    return 'normal';
  }
  return getValueFlagForUnit(code, num, unit);
}

function parseRefRangeFromLine(line: string, divideBy1000: boolean): { min: number | null; max: number | null } {
  const m = REF_RANGE_REGEX.exec(line);
  if (!m?.[1] || !m?.[2]) return { min: null, max: null };
  const min = Number(m[1].replace(',', '.'));
  const max = Number(m[2].replace(',', '.'));
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: null, max: null };
  return divideBy1000 ? { min: min / 1000, max: max / 1000 } : { min, max };
}

function isAnotherLabLabelLine(line: string, currentCode: string): boolean {
  if (/^soit\s*:/i.test(line)) return false;
  return LAB_RULES.some((r) => r.code !== currentCode && r.labelRegex.test(line));
}

function findValueMatchInWindow(
  lines: string[],
  startIdx: number,
  labelEndPos: number,
  rule: LabPatternRule
): { valueStr: string; num: number; unit: string; refMin: number | null; refMax: number | null; converted: boolean; line: string } | null {
  const sameLineTail = lines[startIdx]?.slice(labelEndPos) ?? '';
  const allowUnitless = UNITLESS_CODES.has(rule.code);

  const tryLine = (segment: string, fullLine: string) => {
    const unitMatch = VALUE_UNIT_REGEX.exec(segment);
    if (unitMatch?.[1] && unitMatch?.[2]) {
      const rawNumStr = unitMatch[1].replace(',', '.');
      const rawNum = Number(rawNumStr);
      if (!Number.isFinite(rawNum)) return null;
      const unit = cleanUnit(unitMatch[2]);
      const isMm3 = /^\/(?:mm3|µl|ul)$/i.test(unit);
      if (rule.convertMm3ToGL && isMm3) {
        const ref = parseRefRangeFromLine(fullLine, true);
        return {
          valueStr: formatConvertedGL(rawNum),
          num: rawNum / 1000,
          unit: 'G/L',
          refMin: ref.min,
          refMax: ref.max,
          converted: true,
          line: fullLine
        };
      }
      const ref = parseRefRangeFromLine(fullLine, false);
      return {
        valueStr: rawNumStr,
        num: rawNum,
        unit,
        refMin: ref.min,
        refMax: ref.max,
        converted: false,
        line: fullLine
      };
    }

    if (allowUnitless) {
      const m = UNITLESS_VALUE_REGEX.exec(segment);
      if (m?.[1]) {
        const rawNumStr = m[1].replace(',', '.');
        const rawNum = Number(rawNumStr);
        if (Number.isFinite(rawNum)) {
          const ref = parseRefRangeFromLine(fullLine, false);
          return {
            valueStr: rawNumStr,
            num: rawNum,
            unit: '',
            refMin: ref.min,
            refMax: ref.max,
            converted: false,
            line: fullLine
          };
        }
      }
    }
    return null;
  };

  // 1) Check remainder of the label line first
  const sameHit = tryLine(sameLineTail, lines[startIdx] ?? '');
  if (sameHit) return sameHit;

  // 2) Scan 1..4 lines after the parameter label
  for (let offset = 1; offset <= 4 && startIdx + offset < lines.length; offset += 1) {
    const candidate = lines[startIdx + offset]!;
    // Stop before bleeding into the next parameter label
    if (isAnotherLabLabelLine(candidate, rule.code)) break;
    const hit = tryLine(candidate, candidate);
    if (hit) return hit;
  }
  return null;
}

/**
 * Extracts biological parameters from raw French/Moroccan lab PDF text (including multi-line layouts
 * such as Laboratoire Kandoussi). Cleans method noise lines, normalizes thousands separators,
 * requires a valid unit (ignoring chart-axis numbers), converts /mm3 WBC/platelet counts to G/L,
 * and evaluates status flags against inline PDF reference ranges `(min-max)` when present.
 */
export function parseLabReportText(rawText: string): WhatsAppParsedValue[] {
  const results: WhatsAppParsedValue[] = [];
  const seenCodes = new Set<string>();
  const lines = preprocessLabLines(rawText);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    // Skip "Soit : 11846 /mm3" continuation lines when matching primary labels
    if (/^soit\s*:/i.test(line)) continue;

    for (const rule of LAB_RULES) {
      if (seenCodes.has(rule.code)) continue;
      const labelMatch = rule.labelRegex.exec(line);
      if (!labelMatch) continue;
      const def = PARAM_MAP[rule.code];
      if (!def) continue;

      const labelEndPos = labelMatch.index + labelMatch[0].length;
      const found = findValueMatchInWindow(lines, i, labelEndPos, rule);
      if (!found) continue;

      const flag = classifyWithPdfRef(def.code, found.num, found.unit, found.refMin, found.refMax);
      seenCodes.add(def.code);
      results.push({
        code: def.code,
        name: rule.displayName ?? def.name,
        value: found.valueStr,
        unit: found.unit,
        flag,
        converted: found.converted
      });

      // Emit absolute G/L count from the following "Soit : X /mm3 (min-max)" line for differential WBCs
      if ((rule.code === 'pnn' || rule.code === 'lymph' || rule.code === 'mono') && found.unit === '%') {
        const nextLine = lines[i + 1] ?? '';
        if (/^soit\s*:/i.test(nextLine)) {
          const absMatch = VALUE_UNIT_REGEX.exec(nextLine);
          if (absMatch?.[1] && absMatch?.[2] && /^\/(?:mm3|µl|ul)$/i.test(cleanUnit(absMatch[2]))) {
            const rawAbs = Number(absMatch[1].replace(',', '.'));
            if (Number.isFinite(rawAbs)) {
              const absRef = parseRefRangeFromLine(nextLine, true);
              const absFlag = classifyWithPdfRef(def.code, rawAbs / 1000, 'G/L', absRef.min, absRef.max);
              results.push({
                code: `${def.code}_abs`,
                name: `${def.name} (G/L)`,
                value: formatConvertedGL(rawAbs),
                unit: 'G/L',
                flag: absFlag,
                converted: true
              });
            }
          }
        }
      }
    }
  }

  return results;
}
