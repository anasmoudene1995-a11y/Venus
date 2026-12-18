import type { ImagingModality, LabFlag, LabParamDef } from './types.js';

export const PARAM_DEFS: readonly LabParamDef[] = [
  // 1. NFS
  { code: 'hb', name: 'Hémoglobine', short: 'Hb', unit: 'g/dL', group: 'NFS', min: 12.5, max: 17.0, critLow: 7.5, critHigh: 20, decimals: 1 },
  { code: 'gb', name: 'Leucocytes (GB)', short: 'GB', unit: 'G/L', group: 'NFS', min: 4.0, max: 10.0, critLow: 1.5, critHigh: 25, decimals: 1 },
  { code: 'plq', name: 'Plaquettes', short: 'Plq', unit: 'G/L', group: 'NFS', min: 150, max: 400, critLow: 50, critHigh: 800, decimals: 0 },

  // 2. Ionogramme
  { code: 'na', name: 'Natrémie (Na+)', short: 'Na+', unit: 'mmol/L', group: 'Ionogramme', min: 136, max: 145, critLow: 125, critHigh: 155, decimals: 0 },
  { code: 'k', name: 'Kaliémie (K+)', short: 'K+', unit: 'mmol/L', group: 'Ionogramme', min: 3.5, max: 4.8, critLow: 2.8, critHigh: 5.8, decimals: 1 },
  { code: 'uree', name: 'Urée', short: 'Urée', unit: 'mmol/L', group: 'Ionogramme', min: 2.5, max: 7.5, critLow: 0, critHigh: 25, decimals: 1 },
  { code: 'creat', name: 'Créatininémie', short: 'Créat', unit: 'µmol/L', group: 'Ionogramme', min: 62, max: 106, critLow: 0, critHigh: 250, decimals: 0 },

  // 3. Marqueurs inflammatoires
  { code: 'crp', name: 'CRP', short: 'CRP', unit: 'mg/L', group: 'Marqueurs inflammatoires', min: 0, max: 5, critLow: 0, critHigh: 150, decimals: 0 },
  { code: 'pct', name: 'Procalcitonine', short: 'PCT', unit: 'ng/mL', group: 'Marqueurs inflammatoires', min: 0, max: 0.5, critLow: 0, critHigh: 10, decimals: 1 },

  // 4. Bilan de crase
  { code: 'tp', name: 'TP', short: 'TP', unit: '%', group: 'Bilan de crase', min: 70, max: 100, critLow: 40, critHigh: 120, decimals: 0 },
  { code: 'tca', name: 'TCA (ratio)', short: 'TCA', unit: '', group: 'Bilan de crase', min: 0.8, max: 1.2, critLow: 0.5, critHigh: 2.0, decimals: 2 },
  { code: 'fib', name: 'Fibrinogène', short: 'Fib', unit: 'g/L', group: 'Bilan de crase', min: 2.0, max: 4.0, critLow: 1.0, critHigh: 8.0, decimals: 1 },

  // 5. Bilan hépatique
  { code: 'asat', name: 'ASAT (TGO)', short: 'ASAT', unit: 'UI/L', group: 'Bilan hépatique', min: 10, max: 40, critLow: 0, critHigh: 200, decimals: 0 },
  { code: 'alat', name: 'ALAT (TGP)', short: 'ALAT', unit: 'UI/L', group: 'Bilan hépatique', min: 10, max: 45, critLow: 0, critHigh: 200, decimals: 0 },
  { code: 'bili', name: 'Bilirubine totale', short: 'Bili', unit: 'µmol/L', group: 'Bilan hépatique', min: 2, max: 17, critLow: 0, critHigh: 50, decimals: 0 },

  // 6. Marqueurs cardiaques
  { code: 'tropo', name: 'Troponine hs', short: 'Tropo', unit: 'ng/L', group: 'Marqueurs cardiaques', min: 0, max: 14, critLow: 0, critHigh: 100, decimals: 0 },
  { code: 'bnp', name: 'NT-proBNP', short: 'NT-proBNP', unit: 'pg/mL', group: 'Marqueurs cardiaques', min: 0, max: 300, critLow: 0, critHigh: 3000, decimals: 0 },

  // 7. Gaz du sang
  { code: 'ph', name: 'pH artériel', short: 'pH', unit: '', group: 'Gaz du sang', min: 7.35, max: 7.45, critLow: 7.25, critHigh: 7.55, decimals: 2 },
  { code: 'pao2', name: 'PaO2', short: 'PaO2', unit: 'mmHg', group: 'Gaz du sang', min: 80, max: 100, critLow: 55, critHigh: 200, decimals: 0 },
  { code: 'paco2', name: 'PaCO2', short: 'PaCO2', unit: 'mmHg', group: 'Gaz du sang', min: 35, max: 45, critLow: 22, critHigh: 65, decimals: 0 },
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

/** Classifies a biological measurement against normal and critical thresholds. */
export function getValueFlag(code: string, val: unknown): LabFlag {
  const def = PARAM_MAP[code];
  if (!def || val === undefined || val === null || val === '') return 'normal';
  const num = Number(val);
  if (Number.isNaN(num)) return 'normal';
  if (def.critHigh > 0 && num >= def.critHigh) return 'critical_high';
  if (def.critLow > 0 && num <= def.critLow) return 'critical_low';
  if (num > def.max) return 'high';
  if (num < def.min) return 'low';
  return 'normal';
}

/** Formats a numeric lab value in French decimal style with parameter precision. */
export function formatLabValue(code: string, val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  const def = PARAM_MAP[code];
  const num = Number(val);
  if (Number.isNaN(num) || !def) return String(val);
  return num.toFixed(def.decimals).replace('.', ',');
}
