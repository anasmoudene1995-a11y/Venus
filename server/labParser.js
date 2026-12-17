const { PARAM_DEFS, getValueFlag, SERVICES_META } = require('./constants');

function normalizeStr(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PARAM_PATTERNS = [
  { code: 'hb', regex: /(?:h[ée]moglobine|hgb|hb)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)\s*(g\/dl|g\/l)?/i },
  { code: 'gb', regex: /(?:leucocytes|globules\s*blancs|wbc|gb)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)\s*(g\/l|\/mm3|10\^?3\/ul|10\^?9\/l)?/i },
  { code: 'plq', regex: /(?:plaquettes|thrombocytes|plt|plq)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)\s*(g\/l|\/mm3|10\^?3\/ul)?/i },

  { code: 'na', regex: /(?:natr[ée]mie|sodium|na\+?)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },
  { code: 'k', regex: /(?:kali[ée]mie|potassium|k\+?)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },
  { code: 'uree', regex: /(?:ur[ée]e(?:\s*sanguine)?)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)\s*(mmol\/l|g\/l)?/i },
  { code: 'creat', regex: /(?:cr[ée]atinin[ée]mie|cr[ée]atinine|cr[ée]at)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)\s*(µmol\/l|umol\/l|mg\/l)?/i },

  { code: 'crp', regex: /(?:crp(?:\s*us)?|prot[ée]ine\s*c\s*r[ée]active)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)\s*(mg\/l|mg\/dl)?/i },
  { code: 'pct', regex: /(?:procalcitonine|pct)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },

  { code: 'tp', regex: /(?:taux\s*de\s*prothrombine|tp)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)\s*%?/i },
  { code: 'tca', regex: /(?:tca(?:\s*ratio)?|temps\s*de\s*c[ée]phaline)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },
  { code: 'fib', regex: /(?:fibrinog[èe]ne|fib)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },

  { code: 'asat', regex: /(?:asat|tgo|sgot)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },
  { code: 'alat', regex: /(?:alat|tgp|sgpt)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },
  { code: 'bili', regex: /(?:bilirubine\s*(?:totale)?|bili)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)\s*(µmol\/l|umol\/l|mg\/l)?/i },

  { code: 'tropo', regex: /(?:troponine(?:\s*[ih]|(?:\s*hs))?|tropo)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },
  { code: 'bnp', regex: /(?:nt-?\s*probnp|pro-?bnp|bnp)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i },

  { code: 'ph', regex: /(?:ph\s*(?:art[ée]riel)?)\b[^\d\n]{0,15}(7[.,]\d{1,2}|6[.,]\d{1,2})/i },
  { code: 'pao2', regex: /(?:pao2|po2)\b[^\d\n]{0,15}(\d+(?:[.,]\d+)?)/i },
  { code: 'paco2', regex: /(?:paco2|pco2)\b[^\d\n]{0,15}(\d+(?:[.,]\d+)?)/i },
  { code: 'lactates', regex: /(?:lactates?(?:\s*art[ée]riels?)?|acide\s*lactique)\b[^\d\n]{0,18}(\d+(?:[.,]\d+)?)/i }
];

function convertUnitIfNeeded(code, rawNum, unitStr) {
  const u = (unitStr || '').toLowerCase();
  let val = rawNum;
  let converted = false;

  if (code === 'hb' && (u === 'g/l' || val > 35)) {
    val = Number((val / 10).toFixed(1));
    converted = true;
  } else if (code === 'gb' && (u === '/mm3' || val > 300)) {
    val = Number((val / 1000).toFixed(1));
    converted = true;
  } else if (code === 'plq' && (u === '/mm3' || val > 2000)) {
    val = Math.round(val / 1000);
    converted = true;
  } else if (code === 'creat' && u === 'mg/l') {
    val = Math.round(val * 8.84);
    converted = true;
  } else if (code === 'uree' && u === 'g/l') {
    val = Number((val * 16.65).toFixed(1));
    converted = true;
  } else if (code === 'crp' && u === 'mg/dl') {
    val = Math.round(val * 10);
    converted = true;
  } else if (code === 'bili' && u === 'mg/l') {
    val = Math.round(val * 1.71);
    converted = true;
  }
  return { val, converted };
}

function detectPatientIdentity(rawText, caption) {
  const combined = `${rawText || ''}\n${caption || ''}`;
  const patMatch = combined.match(/(?:patient|nom\s*(?:et\s*pr[ée]nom)?|malade)\s*[:\-]\s*(?:M\.|Mme|Mr|Monsieur|Madame)?\s*([^\n\r(,]{3,48})/i);
  if (patMatch) {
    return patMatch[1].trim();
  }
  const titleMatch = combined.match(/(?:M\.|Mme|Mr)\s+([A-ZÀ-Ÿ][A-Za-zÀ-ÿ\-']+\s+[A-ZÀ-Ÿ][A-Za-zÀ-ÿ\-']+)/);
  if (titleMatch) return titleMatch[1].trim();
  if (caption && caption.trim()) return caption.trim().slice(0, 48);
  return 'Patient non identifié';
}

function detectSampledDate(rawText) {
  const m = String(rawText || '').match(/(\d{2})[\/\-](\d{2})(?:[\/\-]\d{2,4})?\s+(?:[àa]\s*)?(\d{2})[:h](\d{2})/i);
  if (m) return `${m[1]}/${m[2]} ${m[3]}h${m[4]}`;
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
}

function matchExistingPatient(detectedName, caption, patients) {
  const hay = normalizeStr(`${detectedName} ${caption || ''}`);
  if (!hay) return null;

  let best = null;
  let bestScore = 0;

  for (const p of patients) {
    const pTokens = normalizeStr(p.name).split(' ').filter((t) => t.length >= 3);
    let score = 0;
    for (const tok of pTokens) {
      if (hay.includes(tok)) score += 2;
    }
    if (hay.includes(normalizeStr(p.bed))) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  return bestScore >= 2 ? best : null;
}

function parseLabText({ rawText, caption = '', filename = '', sender = '', fileType = 'PDF', patients = [] }) {
  const text = String(rawText || '');
  const detectedName = detectPatientIdentity(text, caption);
  const sampledLabel = detectSampledDate(text);
  const matched = matchExistingPatient(detectedName, caption, patients);

  const values = [];
  for (const def of PARAM_DEFS) {
    const rule = PARAM_PATTERNS.find((r) => r.code === def.code);
    if (!rule) continue;
    const m = text.match(rule.regex);
    if (!m) continue;
    const parsedNum = Number(m[1].replace(',', '.'));
    if (Number.isNaN(parsedNum)) continue;
    const { val, converted } = convertUnitIfNeeded(def.code, parsedNum, m[2]);
    const formatted = def.decimals === 0 ? String(Math.round(val)) : val.toFixed(def.decimals);
    values.push({
      code: def.code,
      name: def.name,
      value: formatted,
      unit: def.unit,
      flag: getValueFlag(def.code, val),
      converted
    });
  }

  const parts = detectedName.replace(/^(?:M\.|Mme|Mr)\s+/i, '').trim().split(/\s+/);
  const newLastName = (parts[0] || 'PATIENT').toUpperCase();
  const newFirstName = parts.slice(1).join(' ') || 'Nouveau';
  const isFemale = /\b(?:mme|madame|femme)\b/i.test(`${text} ${caption}`);

  const d = new Date();
  const receivedAt = `Aujourd’hui ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  return {
    id: 'wa-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    fileType,
    filename: filename || 'Bilan_WhatsApp',
    sender: sender || 'Discussion WhatsApp',
    caption: caption || 'Bilan reçu',
    receivedAt,
    sampledLabel,
    detectedName,
    matchedServiceId: matched ? matched.serviceId : null,
    matchedPatientId: matched ? matched.id : '',
    createNewMode: !matched,
    newLastName,
    newFirstName,
    newSex: isFemale ? 'F' : 'H',
    newAge: '45',
    newServiceId: SERVICES_META[0].id,
    newBed: SERVICES_META[0].rooms[0],
    newDx: '',
    rawExcerpt: text.trim().slice(0, 2000) || '(Aucun texte détecté — saisissez ou complétez les valeurs manuellement)',
    values
  };
}

module.exports = { parseLabText };
