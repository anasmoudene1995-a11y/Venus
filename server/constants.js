const PARAM_DEFS = [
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

const PARAM_MAP = Object.fromEntries(PARAM_DEFS.map((p) => [p.code, p]));
const LAB_GROUPS = [
  'Tous',
  'NFS',
  'Ionogramme',
  'Marqueurs inflammatoires',
  'Bilan de crase',
  'Bilan hépatique',
  'Marqueurs cardiaques',
  'Gaz du sang'
];
const IMAGING_MODALITIES = ['Toutes', 'TDM / Scanner', 'Radiographie', 'Échographie / ETT', 'IRM'];

const SERVICES_META = [
  { id: 'urgences', name: 'Urgences', subtitle: '4 Salles', showSubtitle: true, rooms: ['Salle 1', 'Salle 2', 'Salle 3', 'Salle 4'] },
  { id: 'reanimation', name: 'Réanimation', subtitle: '5 Box', showSubtitle: true, rooms: ['Box 1', 'Box 2', 'Box 3', 'Box 4', 'Box 5'] },
  { id: 'etage1', name: 'Étage 1', subtitle: 'Chambres 11 à 18', showSubtitle: true, rooms: ['Chambre 11', 'Chambre 12', 'Chambre 13', 'Chambre 14', 'Chambre 15', 'Chambre 16', 'Chambre 17', 'Chambre 18'] },
  { id: 'etage2', name: 'Étage 2', subtitle: 'Chambres 21 à 28', showSubtitle: true, rooms: ['Chambre 21', 'Chambre 22', 'Chambre 23', 'Chambre 24', 'Chambre 25', 'Chambre 26', 'Chambre 27', 'Chambre 28'] },
  { id: 'usi', name: 'USI', subtitle: 'Unité de soins intensifs', showSubtitle: true, rooms: ['Box 1', 'Box 2', 'Box 3', 'Box 4'] },
  { id: 'maternite', name: 'Maternité', subtitle: 'Obstétrique & Salle de naissance', showSubtitle: false, rooms: ['Chambre 1', 'Chambre 2', 'Chambre 3', 'Chambre 4'] }
];

function getValueFlag(code, val) {
  const def = PARAM_MAP[code];
  if (!def || val === undefined || val === null || val === '') return 'normal';
  const num = Number(val);
  if (Number.isNaN(num)) return 'normal';
  if (def.critHigh && num >= def.critHigh) return 'critical_high';
  if (def.critLow && num <= def.critLow) return 'critical_low';
  if (num > def.max) return 'high';
  if (num < def.min) return 'low';
  return 'normal';
}

function formatVal(code, val) {
  if (val === undefined || val === null || val === '') return '—';
  const def = PARAM_MAP[code];
  const num = Number(val);
  if (Number.isNaN(num) || !def) return String(val);
  return num.toFixed(def.decimals).replace('.', ',');
}

function buildActiveLabAlerts(patient) {
  if (!patient.labs || !patient.labs.length) return [];
  const latest = patient.labs[patient.labs.length - 1];
  const alerts = [];
  for (const [code, val] of Object.entries(latest.values || {})) {
    const flag = getValueFlag(code, val);
    if (flag === 'normal') continue;
    const def = PARAM_MAP[code];
    if (!def) continue;
    const arrow = flag.endsWith('high')
      ? (flag.startsWith('critical') ? '↑↑' : '↑')
      : (flag.startsWith('critical') ? '↓↓' : '↓');
    alerts.push({
      code,
      label: `${def.short} ${formatVal(code, val)}${def.unit ? ' ' + def.unit : ''} ${arrow}`,
      critical: flag.startsWith('critical')
    });
  }
  alerts.sort((a, b) => Number(b.critical) - Number(a.critical));
  return alerts;
}

const ECG_SAMPLE_DATA_URL = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 150">` +
  `<rect width="520" height="150" fill="#FFF7F5"/>` +
  `<g stroke="#F5C6C0" stroke-width="0.6">` +
  Array.from({ length: 26 }, (_, i) => `<line x1="${i * 20}" y1="0" x2="${i * 20}" y2="150"/>`).join('') +
  Array.from({ length: 8 }, (_, i) => `<line x1="0" y1="${i * 20}" x2="520" y2="${i * 20}"/>`).join('') +
  `</g>` +
  `<text x="12" y="20" font-family="Segoe UI, sans-serif" font-size="11" font-weight="700" fill="#7F1D1D">ECG 12 dérivations (V2–V4) · Ondes T amples pointues (K+ 6,3 mmol/L)</text>` +
  `<polyline fill="none" stroke="#1C1A17" stroke-width="2" stroke-linejoin="round" points="10,95 45,95 55,89 65,95 82,95 86,105 93,34 100,118 106,95 118,95 130,52 142,95 190,95 200,89 210,95 227,95 231,105 238,32 245,118 251,95 263,95 275,50 287,95 335,95 345,89 355,95 372,95 376,105 383,34 390,118 396,95 408,95 420,52 432,95 510,95"/>` +
  `</svg>`
);

module.exports = {
  PARAM_DEFS,
  PARAM_MAP,
  LAB_GROUPS,
  IMAGING_MODALITIES,
  SERVICES_META,
  getValueFlag,
  formatVal,
  buildActiveLabAlerts,
  ECG_SAMPLE_DATA_URL
};
