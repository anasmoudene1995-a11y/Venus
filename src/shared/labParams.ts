import type { ImagingModality, LabFlag, LabParamDef } from './types.js';

export interface LabRange {
  min: number;
  max: number;
  critLow: number;
  critHigh: number;
}

export const PARAM_DEFS: readonly LabParamDef[] = [
  // 1. NFS
  { code: 'hb', name: 'Hémoglobine', short: 'Hb', unit: 'g/dL', group: 'NFS', min: 12.5, max: 17.0, critLow: 7.5, critHigh: 20, decimals: 1 },
  { code: 'ht', name: 'Hématocrite', short: 'Ht', unit: '%', group: 'NFS', min: 37, max: 52, critLow: 22, critHigh: 60, decimals: 1 },
  { code: 'gr', name: 'Globules rouges (GR)', short: 'GR', unit: 'T/L', group: 'NFS', min: 4.0, max: 5.8, critLow: 2.5, critHigh: 7.0, decimals: 2 },
  { code: 'vgm', name: 'VGM', short: 'VGM', unit: 'fL', group: 'NFS', min: 80, max: 100, critLow: 60, critHigh: 125, decimals: 1 },
  { code: 'tcmh', name: 'TCMH', short: 'TCMH', unit: 'pg', group: 'NFS', min: 27, max: 32, critLow: 20, critHigh: 40, decimals: 1 },
  { code: 'ccmh', name: 'CCMH', short: 'CCMH', unit: 'g/dL', group: 'NFS', min: 32, max: 36, critLow: 26, critHigh: 40, decimals: 1 },
  { code: 'gb', name: 'Leucocytes (GB)', short: 'GB', unit: 'G/L', group: 'NFS', min: 4.0, max: 10.0, critLow: 1.5, critHigh: 25, decimals: 1 },
  { code: 'pnn', name: 'Polynucléaires neutrophiles (PNN)', short: 'PNN', unit: 'G/L', group: 'NFS', min: 1.5, max: 7.5, critLow: 0.5, critHigh: 20, decimals: 2 },
  { code: 'lymph', name: 'Lymphocytes', short: 'Lymph', unit: 'G/L', group: 'NFS', min: 1.0, max: 4.0, critLow: 0.3, critHigh: 10, decimals: 2 },
  { code: 'mono', name: 'Monocytes', short: 'Mono', unit: 'G/L', group: 'NFS', min: 0.2, max: 1.0, critLow: 0, critHigh: 3.0, decimals: 2 },
  { code: 'plq', name: 'Plaquettes', short: 'Plq', unit: 'G/L', group: 'NFS', min: 150, max: 400, critLow: 50, critHigh: 800, decimals: 0 },

  // 2. Ionogramme & Rénal
  { code: 'na', name: 'Natrémie (Na+)', short: 'Na+', unit: 'mmol/L', group: 'Ionogramme', min: 136, max: 145, critLow: 125, critHigh: 155, decimals: 0 },
  { code: 'k', name: 'Kaliémie (K+)', short: 'K+', unit: 'mmol/L', group: 'Ionogramme', min: 3.5, max: 4.8, critLow: 2.8, critHigh: 5.8, decimals: 1 },
  { code: 'cl', name: 'Chlorémie (Cl-)', short: 'Cl-', unit: 'mmol/L', group: 'Ionogramme', min: 98, max: 107, critLow: 85, critHigh: 120, decimals: 0 },
  { code: 'hco3', name: 'Bicarbonates (RA / HCO3-)', short: 'HCO3-', unit: 'mmol/L', group: 'Ionogramme', min: 22, max: 28, critLow: 12, critHigh: 40, decimals: 1 },
  { code: 'uree', name: 'Urée', short: 'Urée', unit: 'mmol/L', group: 'Ionogramme', min: 2.5, max: 7.5, critLow: 0, critHigh: 25, decimals: 2 },
  { code: 'creat', name: 'Créatininémie', short: 'Créat', unit: 'µmol/L', group: 'Ionogramme', min: 53, max: 115, critLow: 0, critHigh: 350, decimals: 1 },
  { code: 'dfg', name: 'DFG / Clairance', short: 'DFG', unit: 'mL/min', group: 'Ionogramme', min: 60, max: 140, critLow: 15, critHigh: 0, decimals: 0 },
  { code: 'acide_urique', name: 'Acide urique', short: 'AU', unit: 'mg/L', group: 'Ionogramme', min: 25, max: 70, critLow: 0, critHigh: 120, decimals: 0 },
  { code: 'ca', name: 'Calcium', short: 'Ca', unit: 'mg/L', group: 'Ionogramme', min: 85, max: 105, critLow: 70, critHigh: 130, decimals: 1 },
  { code: 'phos', name: 'Phosphore', short: 'P', unit: 'mg/L', group: 'Ionogramme', min: 25, max: 45, critLow: 15, critHigh: 70, decimals: 1 },
  { code: 'mg', name: 'Magnésium', short: 'Mg', unit: 'mg/L', group: 'Ionogramme', min: 16, max: 26, critLow: 10, critHigh: 40, decimals: 1 },

  // 3. Marqueurs inflammatoires & infectieux
  { code: 'crp', name: 'CRP', short: 'CRP', unit: 'mg/L', group: 'Marqueurs inflammatoires', min: 0, max: 5, critLow: 0, critHigh: 150, decimals: 1 },
  { code: 'pct', name: 'Procalcitonine', short: 'PCT', unit: 'ng/mL', group: 'Marqueurs inflammatoires', min: 0, max: 0.5, critLow: 0, critHigh: 10, decimals: 2 },
  { code: 'vs', name: 'VS', short: 'VS', unit: 'mm/h', group: 'Marqueurs inflammatoires', min: 0, max: 20, critLow: 0, critHigh: 100, decimals: 0 },
  { code: 'ferritine', name: 'Ferritine', short: 'Ferritine', unit: 'µg/L', group: 'Marqueurs inflammatoires', min: 20, max: 300, critLow: 0, critHigh: 1000, decimals: 0 },

  // 4. Bilan de crase / Hémostase
  { code: 'tp', name: 'TP', short: 'TP', unit: '%', group: 'Bilan de crase', min: 70, max: 100, critLow: 40, critHigh: 120, decimals: 0 },
  { code: 'inr', name: 'INR', short: 'INR', unit: '', group: 'Bilan de crase', min: 0.8, max: 1.2, critLow: 0, critHigh: 4.5, decimals: 2 },
  { code: 'tca', name: 'TCA (ratio)', short: 'TCA', unit: '', group: 'Bilan de crase', min: 0.8, max: 1.2, critLow: 0.5, critHigh: 2.0, decimals: 2 },
  { code: 'fib', name: 'Fibrinogène', short: 'Fib', unit: 'g/L', group: 'Bilan de crase', min: 2.0, max: 4.0, critLow: 1.0, critHigh: 8.0, decimals: 2 },
  { code: 'ddim', name: 'D-Dimères', short: 'D-Dim', unit: 'µg/L', group: 'Bilan de crase', min: 0, max: 500, critLow: 0, critHigh: 4000, decimals: 0 },

  // 5. Bilan hépatique & pancréatique
  { code: 'asat', name: 'ASAT (TGO)', short: 'ASAT', unit: 'UI/L', group: 'Bilan hépatique', min: 10, max: 40, critLow: 0, critHigh: 200, decimals: 0 },
  { code: 'alat', name: 'ALAT (TGP)', short: 'ALAT', unit: 'UI/L', group: 'Bilan hépatique', min: 10, max: 45, critLow: 0, critHigh: 200, decimals: 0 },
  { code: 'ggt', name: 'GGT', short: 'GGT', unit: 'UI/L', group: 'Bilan hépatique', min: 8, max: 55, critLow: 0, critHigh: 300, decimals: 0 },
  { code: 'pal', name: 'PAL', short: 'PAL', unit: 'UI/L', group: 'Bilan hépatique', min: 30, max: 120, critLow: 0, critHigh: 400, decimals: 0 },
  { code: 'bili', name: 'Bilirubine totale', short: 'Bili', unit: 'µmol/L', group: 'Bilan hépatique', min: 2, max: 17, critLow: 0, critHigh: 50, decimals: 1 },
  { code: 'bili_dir', name: 'Bilirubine directe', short: 'Bili D', unit: 'mg/L', group: 'Bilan hépatique', min: 0, max: 3, critLow: 0, critHigh: 20, decimals: 1 },
  { code: 'bili_ind', name: 'Bilirubine indirecte', short: 'Bili I', unit: 'mg/L', group: 'Bilan hépatique', min: 2, max: 9, critLow: 0, critHigh: 30, decimals: 1 },
  { code: 'lipase', name: 'Lipase', short: 'Lipase', unit: 'UI/L', group: 'Bilan hépatique', min: 10, max: 60, critLow: 0, critHigh: 180, decimals: 0 },
  { code: 'amylase', name: 'Amylase', short: 'Amylase', unit: 'UI/L', group: 'Bilan hépatique', min: 25, max: 110, critLow: 0, critHigh: 330, decimals: 0 },
  { code: 'albumine', name: 'Albumine', short: 'Alb', unit: 'g/L', group: 'Bilan hépatique', min: 35, max: 50, critLow: 20, critHigh: 60, decimals: 1 },
  { code: 'protides', name: 'Protides totaux', short: 'Prot', unit: 'g/L', group: 'Bilan hépatique', min: 65, max: 80, critLow: 45, critHigh: 100, decimals: 1 },

  // 6. Métabolique & Marqueurs cardiaques
  { code: 'gly', name: 'Glycémie', short: 'Gly', unit: 'g/L', group: 'Marqueurs cardiaques', min: 0.7, max: 1.1, critLow: 0.5, critHigh: 3.5, decimals: 2 },
  { code: 'hba1c', name: 'HbA1c', short: 'HbA1c', unit: '%', group: 'Marqueurs cardiaques', min: 4.0, max: 6.0, critLow: 0, critHigh: 10.0, decimals: 1 },
  { code: 'tropo', name: 'Troponine hs', short: 'Tropo', unit: 'ng/L', group: 'Marqueurs cardiaques', min: 0, max: 14, critLow: 0, critHigh: 100, decimals: 1 },
  { code: 'bnp', name: 'NT-proBNP', short: 'NT-proBNP', unit: 'pg/mL', group: 'Marqueurs cardiaques', min: 0, max: 300, critLow: 0, critHigh: 3000, decimals: 0 },
  { code: 'cpk', name: 'CPK', short: 'CPK', unit: 'UI/L', group: 'Marqueurs cardiaques', min: 20, max: 200, critLow: 0, critHigh: 1000, decimals: 0 },
  { code: 'ldh', name: 'LDH', short: 'LDH', unit: 'UI/L', group: 'Marqueurs cardiaques', min: 120, max: 250, critLow: 0, critHigh: 800, decimals: 0 },

  // 7. Gaz du sang
  { code: 'ph', name: 'pH artériel', short: 'pH', unit: '', group: 'Gaz du sang', min: 7.35, max: 7.45, critLow: 7.25, critHigh: 7.55, decimals: 2 },
  { code: 'pao2', name: 'PaO2', short: 'PaO2', unit: 'mmHg', group: 'Gaz du sang', min: 80, max: 100, critLow: 55, critHigh: 200, decimals: 0 },
  { code: 'paco2', name: 'PaCO2', short: 'PaCO2', unit: 'mmHg', group: 'Gaz du sang', min: 35, max: 45, critLow: 22, critHigh: 65, decimals: 0 },
  { code: 'sao2', name: 'SaO2', short: 'SaO2', unit: '%', group: 'Gaz du sang', min: 95, max: 100, critLow: 88, critHigh: 0, decimals: 0 },
  { code: 'be', name: 'Excès de base (BE)', short: 'BE', unit: 'mmol/L', group: 'Gaz du sang', min: -2, max: 2, critLow: -10, critHigh: 10, decimals: 1 },
  { code: 'lactates', name: 'Lactates artériels', short: 'Lactates', unit: 'mmol/L', group: 'Gaz du sang', min: 0.5, max: 2.0, critLow: 0, critHigh: 4.0, decimals: 1 }
];

export const PARAM_MAP: Record<string, LabParamDef> = Object.fromEntries(
  PARAM_DEFS.map((p) => [p.code, p])
);

export const LAB_GROUPS: readonly string[] = [
  'Tous',
  'NFS',
  'Ionogramme',
  'Marqueurs inflammatoires',
  'Bilan de crase',
  'Bilan hépatique',
  'Marqueurs cardiaques',
  'Gaz du sang'
];

export const IMAGING_MODALITIES: readonly ('Toutes' | ImagingModality)[] = [
  'Toutes',
  'TDM / Scanner',
  'Radiographie',
  'Échographie / ETT',
  'IRM'
];

/** Normalizes a unit string for reliable range lookup (e.g. "μmol/L" -> "umol/l"). */
export function normalizeLabUnit(rawUnit: string): string {
  return rawUnit
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[µμ]/g, 'u')
    .replace(/³|3/g, '3')
    .replace(/10\^3\/ul|10e3\/ul|10\*3\/ul|k\/ul/g, 'g/l')
    .replace(/10\^6\/ul|10e6\/ul|10\*6\/ul|m\/ul/g, 't/l')
    .replace(/^u\/l$/g, 'ui/l')
    .replace(/^sec(?:onde)?s?$/g, 'sec')
    .replace(/^s$/g, 'sec')
    .replace(/^mm\/1h$/g, 'mm/h')
    .replace(/^ml\/min\/1[.,]73m2$/g, 'ml/min')
    .replace(/^meq\/l$/g, 'mmol/l');
}

const UNITLESS_ALLOWED_CODES = new Set(['ph', 'inr', 'tca', 'be']);

const UNIT_SPECIFIC_RANGES: Record<string, Record<string, LabRange>> = {
  hb: {
    'g/dl': { min: 12.5, max: 17.0, critLow: 7.5, critHigh: 20 },
    'g/l': { min: 125, max: 170, critLow: 75, critHigh: 200 }
  },
  ccmh: {
    'g/dl': { min: 32, max: 36, critLow: 26, critHigh: 40 },
    'g/l': { min: 320, max: 360, critLow: 260, critHigh: 400 },
    '%': { min: 32, max: 36, critLow: 26, critHigh: 40 }
  },
  gb: {
    'g/l': { min: 4.0, max: 10.0, critLow: 1.5, critHigh: 25 },
    '/mm3': { min: 4000, max: 10000, critLow: 1500, critHigh: 25000 }
  },
  pnn: {
    'g/l': { min: 1.5, max: 7.5, critLow: 0.5, critHigh: 20 },
    '/mm3': { min: 1500, max: 7500, critLow: 500, critHigh: 20000 },
    '%': { min: 40, max: 75, critLow: 15, critHigh: 92 }
  },
  lymph: {
    'g/l': { min: 1.0, max: 4.0, critLow: 0.3, critHigh: 10 },
    '/mm3': { min: 1000, max: 4000, critLow: 300, critHigh: 10000 },
    '%': { min: 20, max: 45, critLow: 5, critHigh: 70 }
  },
  mono: {
    'g/l': { min: 0.2, max: 1.0, critLow: 0, critHigh: 3.0 },
    '/mm3': { min: 200, max: 1000, critLow: 0, critHigh: 3000 },
    '%': { min: 2, max: 10, critLow: 0, critHigh: 20 }
  },
  plq: {
    'g/l': { min: 150, max: 400, critLow: 50, critHigh: 800 },
    '/mm3': { min: 150000, max: 400000, critLow: 50000, critHigh: 800000 }
  },
  gr: {
    't/l': { min: 4.0, max: 5.8, critLow: 2.5, critHigh: 7.0 },
    '/mm3': { min: 4000000, max: 5800000, critLow: 2500000, critHigh: 7000000 }
  },
  uree: {
    'mmol/l': { min: 2.5, max: 7.5, critLow: 0, critHigh: 25 },
    'g/l': { min: 0.15, max: 0.45, critLow: 0, critHigh: 1.5 },
    'mg/dl': { min: 15, max: 45, critLow: 0, critHigh: 150 }
  },
  creat: {
    'umol/l': { min: 53, max: 115, critLow: 0, critHigh: 350 },
    'mg/l': { min: 6, max: 13, critLow: 0, critHigh: 40 },
    'mg/dl': { min: 0.6, max: 1.3, critLow: 0, critHigh: 4.0 }
  },
  acide_urique: {
    'mg/l': { min: 25, max: 70, critLow: 0, critHigh: 120 },
    'umol/l': { min: 150, max: 420, critLow: 0, critHigh: 700 },
    'mg/dl': { min: 2.5, max: 7.0, critLow: 0, critHigh: 12 }
  },
  ca: {
    'mg/l': { min: 85, max: 105, critLow: 70, critHigh: 130 },
    'mmol/l': { min: 2.15, max: 2.6, critLow: 1.75, critHigh: 3.25 },
    'mg/dl': { min: 8.5, max: 10.5, critLow: 7.0, critHigh: 13.0 }
  },
  phos: {
    'mg/l': { min: 25, max: 45, critLow: 15, critHigh: 70 },
    'mmol/l': { min: 0.81, max: 1.45, critLow: 0.48, critHigh: 2.26 }
  },
  mg: {
    'mg/l': { min: 16, max: 26, critLow: 10, critHigh: 40 },
    'mmol/l': { min: 0.66, max: 1.07, critLow: 0.41, critHigh: 1.65 }
  },
  crp: {
    'mg/l': { min: 0, max: 5, critLow: 0, critHigh: 150 },
    'mg/dl': { min: 0, max: 0.5, critLow: 0, critHigh: 15 }
  },
  tca: {
    '': { min: 0.8, max: 1.2, critLow: 0.5, critHigh: 2.0 },
    ratio: { min: 0.8, max: 1.2, critLow: 0.5, critHigh: 2.0 },
    sec: { min: 25, max: 38, critLow: 0, critHigh: 70 }
  },
  fib: {
    'g/l': { min: 2.0, max: 4.0, critLow: 1.0, critHigh: 8.0 },
    'mg/dl': { min: 200, max: 400, critLow: 100, critHigh: 800 }
  },
  ddim: {
    'ug/l': { min: 0, max: 500, critLow: 0, critHigh: 4000 },
    'ng/ml': { min: 0, max: 500, critLow: 0, critHigh: 4000 },
    'mg/l': { min: 0, max: 0.5, critLow: 0, critHigh: 4.0 },
    'ug/ml': { min: 0, max: 0.5, critLow: 0, critHigh: 4.0 }
  },
  bili: {
    'umol/l': { min: 2, max: 17, critLow: 0, critHigh: 50 },
    'mg/l': { min: 2, max: 12, critLow: 0, critHigh: 35 },
    'mg/dl': { min: 0.2, max: 1.2, critLow: 0, critHigh: 3.5 }
  },
  bili_dir: {
    'mg/l': { min: 0, max: 3, critLow: 0, critHigh: 20 },
    'umol/l': { min: 0, max: 5, critLow: 0, critHigh: 35 }
  },
  bili_ind: {
    'mg/l': { min: 2, max: 9, critLow: 0, critHigh: 30 },
    'umol/l': { min: 2, max: 12, critLow: 0, critHigh: 50 }
  },
  albumine: {
    'g/l': { min: 35, max: 50, critLow: 20, critHigh: 60 },
    'g/dl': { min: 3.5, max: 5.0, critLow: 2.0, critHigh: 6.0 }
  },
  protides: {
    'g/l': { min: 65, max: 80, critLow: 45, critHigh: 100 },
    'g/dl': { min: 6.5, max: 8.0, critLow: 4.5, critHigh: 10.0 }
  },
  gly: {
    'g/l': { min: 0.7, max: 1.1, critLow: 0.5, critHigh: 3.5 },
    'mmol/l': { min: 3.9, max: 6.1, critLow: 2.8, critHigh: 19.4 },
    'mg/dl': { min: 70, max: 110, critLow: 50, critHigh: 350 }
  },
  tropo: {
    'ng/l': { min: 0, max: 14, critLow: 0, critHigh: 100 },
    'pg/ml': { min: 0, max: 14, critLow: 0, critHigh: 100 },
    'ng/ml': { min: 0, max: 0.04, critLow: 0, critHigh: 0.4 },
    'ug/l': { min: 0, max: 0.04, critLow: 0, critHigh: 0.4 }
  },
  lactates: {
    'mmol/l': { min: 0.5, max: 2.0, critLow: 0, critHigh: 4.0 },
    'mg/l': { min: 45, max: 180, critLow: 0, critHigh: 360 }
  }
};

function classifyRange(range: LabRange, num: number): LabFlag {
  if (range.critHigh > 0 && num >= range.critHigh) return 'critical_high';
  if (range.critLow > 0 && num <= range.critLow) return 'critical_low';
  if (num > range.max) return 'high';
  if (num < range.min) return 'low';
  return 'normal';
}

/**
 * Classifies a biological measurement against unit-specific reference thresholds.
 * Returns `'check'` ("À vérifier") when the unit is absent or unrecognized for unit-dependent parameters.
 */
export function getValueFlagForUnit(code: string, val: unknown, rawUnit: string): LabFlag {
  const def = PARAM_MAP[code];
  if (!def || val === undefined || val === null || val === '') return 'check';
  const num = Number(String(val).replace(',', '.'));
  if (!Number.isFinite(num)) return 'check';

  const unitNorm = normalizeLabUnit(rawUnit);
  const specificMap = UNIT_SPECIFIC_RANGES[code];

  if (specificMap) {
    const matched = specificMap[unitNorm];
    if (matched) return classifyRange(matched, num);
    if (!unitNorm && !UNITLESS_ALLOWED_CODES.has(code)) return 'check';
    return 'check';
  }

  const defUnitNorm = normalizeLabUnit(def.unit);
  if (!defUnitNorm || UNITLESS_ALLOWED_CODES.has(code)) {
    return classifyRange(def, num);
  }
  if (!unitNorm || unitNorm !== defUnitNorm) {
    return 'check';
  }
  return classifyRange(def, num);
}

/** Classifies a biological measurement against default normal and critical thresholds. */
export function getValueFlag(code: string, val: unknown): LabFlag {
  const def = PARAM_MAP[code];
  if (!def || val === undefined || val === null || val === '') return 'normal';
  const num = Number(val);
  if (Number.isNaN(num)) return 'normal';
  return classifyRange(def, num);
}

/** Formats a numeric lab value in French decimal style with parameter precision. */
export function formatLabValue(code: string, val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  const def = PARAM_MAP[code];
  const num = Number(val);
  if (Number.isNaN(num) || !def) return String(val);
  return num.toFixed(def.decimals).replace('.', ',');
}
