import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLabReportText } from '../src/server/labParser';
import { formatLabValue, getValueFlag, getValueFlagForUnit } from '../src/shared/labParams';

test('parseLabReportText preserves real PDF units without forcing conversions', () => {
  const sample = `
    GAZ DU SANG ARTERIEL
    Hb : 92 g/L
    Créatinine : 8 mg/L
    Urée : 0,32 g/L
    Glycémie : 0,95 g/L
    pH : 7,26
    PaCO2 : 52 mmHg
    PaO2 : 62 mmHg
    Lactates : 4,4 mmol/L
  `;

  const parsed = parseLabReportText(sample);
  const byCode = Object.fromEntries(parsed.map((item) => [item.code, item]));

  assert.equal(byCode.hb?.value, '92');
  assert.equal(byCode.hb?.unit, 'g/L');
  assert.equal(byCode.hb?.converted, false);
  assert.equal(byCode.hb?.flag, 'low');

  assert.equal(byCode.creat?.value, '8');
  assert.equal(byCode.creat?.unit, 'mg/L');
  assert.equal(byCode.creat?.converted, false);
  assert.equal(byCode.creat?.flag, 'normal');

  assert.equal(byCode.uree?.value, '0.32');
  assert.equal(byCode.uree?.unit, 'g/L');
  assert.equal(byCode.uree?.flag, 'normal');

  assert.equal(byCode.gly?.value, '0.95');
  assert.equal(byCode.gly?.unit, 'g/L');
  assert.equal(byCode.gly?.flag, 'normal');

  assert.equal(byCode.ph?.value, '7.26');
  assert.equal(byCode.ph?.flag, 'low');
  assert.equal(getValueFlag('ph', 7.24), 'critical_low');

  assert.equal(byCode.lactates?.value, '4.4');
  assert.equal(byCode.lactates?.flag, 'critical_high');
});

test('getValueFlagForUnit returns check when unit is missing or unrecognized', () => {
  assert.equal(getValueFlagForUnit('creat', 8, ''), 'check');
  assert.equal(getValueFlagForUnit('creat', 8, 'mg/L'), 'normal');
  assert.equal(getValueFlagForUnit('creat', 8, 'µmol/L'), 'low');
  assert.equal(getValueFlagForUnit('creat', 8, 'xyz/L'), 'check');
  assert.equal(getValueFlagForUnit('ph', 7.38, ''), 'normal');
  assert.equal(getValueFlagForUnit('inr', 1.1, ''), 'normal');
});

test('parseLabReportText covers extended francophone/Moroccan lab dictionary', () => {
  const sample = `
    Hématocrite : 41,2 %
    GR : 4,5 T/L
    VGM : 88 fL
    TCMH : 29 pg
    CCMH : 33,5 g/dL
    PNN : 6,2 G/L
    Lymphocytes : 1,8 G/L
    Monocytes : 0,5 G/L
    Chlore : 102 mEq/L
    RA : 24 mmol/L
    DFG : 85 mL/min
    Acide urique : 45 mg/L
    Calcium : 92 mg/L
    Phosphore : 35 mg/L
    Magnésium : 21 mg/L
    GGT : 32 UI/L
    PAL : 74 U/L
    Bilirubine directe : 2 mg/L
    Bilirubine indirecte : 6 mg/L
    Lipase : 38 UI/L
    Amylase : 65 UI/L
    Albumine : 40 g/L
    Protides totaux : 72 g/L
    INR : 1,05
    D-Dimères : 320 µg/L
    VS : 12 mm/h
    Ferritine : 110 µg/L
    HbA1c : 5,6 %
    CPK : 90 UI/L
    LDH : 190 UI/L
    SaO2 : 97 %
    BE : -1,2 mmol/L
  `;

  const parsed = parseLabReportText(sample);
  const byCode = Object.fromEntries(parsed.map((item) => [item.code, item]));

  for (const code of [
    'ht', 'gr', 'vgm', 'tcmh', 'ccmh', 'pnn', 'lymph', 'mono',
    'cl', 'hco3', 'dfg', 'acide_urique', 'ca', 'phos', 'mg',
    'ggt', 'pal', 'bili_dir', 'bili_ind', 'lipase', 'amylase', 'albumine', 'protides',
    'inr', 'ddim', 'vs', 'ferritine', 'hba1c', 'cpk', 'ldh', 'sao2', 'be'
  ]) {
    assert.ok(byCode[code], `Expected parameter ${code} to be extracted`);
  }
  assert.equal(byCode.cl?.unit, 'mEq/L');
  assert.equal(byCode.cl?.flag, 'normal');
  assert.equal(byCode.be?.value, '-1.2');
});

test('getValueFlag and formatLabValue apply French decimal formatting and thresholds', () => {
  assert.equal(getValueFlag('k', 6.3), 'critical_high');
  assert.equal(getValueFlag('k', 4.1), 'normal');
  assert.equal(formatLabValue('hb', 10.8), '10,8');
  assert.equal(formatLabValue('plq', 196), '196');
  assert.equal(formatLabValue('ph', 7.39), '7,39');
});

test('parseLabReportText ignores substrings inside patient names or filenames', () => {
  assert.deepEqual(parseLabReportText('[Document joint : OULKAID Yamna 3.pdf]'), []);
  assert.deepEqual(parseLabReportText('[Document joint : OULKAID Yamna2.pdf]'), []);
  assert.deepEqual(parseLabReportText('[Document joint : FARSAOUI_2612182030.pdf]'), []);
});

test('parseLabReportText extracts multi-line Laboratoire Kandoussi PDF with inline norms and /mm3 -> G/L', () => {
  const sample = `
    LEUCOCYTES : 13 400 /mm3 (3 800−9 100) 13 170
    HEMATIES : 4.50 M/μl (3.84−5.12) 5.00
    HEMOGLOBINE : 11.9 g/dL (11.8−15.0) 13.2
    HEMATOCRITE : 36.5 % (35.0−45.0) 40.1
    V.G.M (Volume globulaire moyen) : 81.1 fL (83.0−97.0) 80.2
    T.C.M.H : 26.4 pg (27.0−33.0) 26.4
    C.C.M.H : 32.6 g/dL (32.0−36.0) 32.9
    POLYNUCLEAIRES NEUTROPHILES : 88.4 % 80.9
    Soit : 11 846 /mm3 (1 900−5 700) 10 655
    LYMPHOCYTES : 7.5 % 10.6
    Soit : 1 005 /mm3 (1 000−3 900) 1 396
    MONOCYTES : 3.8 % 8.1
    Soit : 509 /mm3 (170−560) 1 067
    PLAQUETTES 308 000 /mm3 (177 000−400 000) 356 000
    Sodium (Na) : (RC)
    (Electrode spécifique KONELAB )
    155 mmol/L (136−145) 140
    Potassium (K) :
    (Electrode Spécifique KONELAB)
    4.2 mmol/L (3.5−5.1) 3.6
    Commentaire Prélèvement réalisé avec garrot
    Chlore (CI) : (RC)
    (Electrode spécifique KONELAB )
    116 mmol/L (95−110) 106
    Réserve Alcaline (CO2) : (RC)
    (Dosage enzymatique PEPC point final à 37°c)
    12 mmol/L (23−31) 25
    Protéines totales :
    (Technique de Biuret)
    66 g/L (56−76) 78
    Calcium : 92 mg/L (86−106) 97
    (Dosage colorimétrique : Arsenazo III) 2.30 mmol/L (2.15−2.65)
    Glycémie à jeûn : (RC) 4.78 g/L (0.70−1.10) 3.85
    (Technique enzymatique au glucose oxydase) 26.53 mmol/L (3.89−6.11)
    Urée (RC) 0.52 g/L (0.10−0.50) 0.76
    Créatinine : 7.6 mg/L (5.1−9.5) 7.7
    (Technique enzymatique colorimétrique) 67 μmol/L (45−84)
    Protéine C−réactive (CRP) : (RC)
    (Technique Immunoturbidimétrique)
    92.3 mg/L (0.0−10.0) 203.0
  `;

  const parsed = parseLabReportText(sample);
  const byCode = Object.fromEntries(parsed.map((item) => [item.code, item]));

  assert.equal(byCode.gb?.value, '13.4');
  assert.equal(byCode.gb?.unit, 'G/L');
  assert.equal(byCode.gb?.flag, 'high');

  assert.equal(byCode.plq?.value, '308');
  assert.equal(byCode.plq?.unit, 'G/L');
  assert.equal(byCode.plq?.flag, 'normal');

  // Inline PDF norm (11.8-15.0) => Hb 11.9 g/dL is NORMAL for a woman
  assert.equal(byCode.hb?.value, '11.9');
  assert.equal(byCode.hb?.unit, 'g/dL');
  assert.equal(byCode.hb?.flag, 'normal');

  assert.equal(byCode.ht?.value, '36.5');
  assert.equal(byCode.vgm?.value, '81.1');
  assert.equal(byCode.vgm?.flag, 'low');

  assert.equal(byCode.pnn?.value, '88.4');
  assert.equal(byCode.pnn?.unit, '%');
  assert.equal(byCode.pnn_abs?.value, '11.85');
  assert.equal(byCode.pnn_abs?.unit, 'G/L');
  assert.equal(byCode.pnn_abs?.flag, 'high');

  assert.equal(byCode.lymph?.value, '7.5');
  assert.equal(byCode.lymph_abs?.value, '1.01');
  assert.equal(byCode.lymph_abs?.unit, 'G/L');
  assert.equal(byCode.lymph_abs?.flag, 'normal');

  // Multi-line Ionogramme + OCR "CI" for "Cl"
  assert.equal(byCode.na?.value, '155');
  assert.equal(byCode.na?.unit, 'mmol/L');
  assert.equal(byCode.na?.flag, 'high');

  assert.equal(byCode.k?.value, '4.2');
  assert.equal(byCode.k?.unit, 'mmol/L');
  assert.equal(byCode.k?.flag, 'normal');

  assert.equal(byCode.cl?.value, '116');
  assert.equal(byCode.cl?.unit, 'mmol/L');
  assert.equal(byCode.cl?.flag, 'high');

  assert.equal(byCode.hco3?.value, '12');
  assert.equal(byCode.hco3?.unit, 'mmol/L');
  assert.equal(byCode.hco3?.flag, 'low');

  assert.equal(byCode.protides?.value, '66');
  assert.equal(byCode.protides?.unit, 'g/L');
  assert.equal(byCode.protides?.flag, 'normal');

  assert.equal(byCode.ca?.value, '92');
  assert.equal(byCode.ca?.unit, 'mg/L');
  assert.equal(byCode.ca?.flag, 'normal');

  assert.equal(byCode.gly?.value, '4.78');
  assert.equal(byCode.gly?.unit, 'g/L');
  assert.equal(byCode.gly?.flag, 'high');

  assert.equal(byCode.uree?.value, '0.52');
  assert.equal(byCode.uree?.unit, 'g/L');
  assert.equal(byCode.uree?.flag, 'high');

  assert.equal(byCode.creat?.value, '7.6');
  assert.equal(byCode.creat?.unit, 'mg/L');
  assert.equal(byCode.creat?.flag, 'normal');

  assert.equal(byCode.crp?.value, '92.3');
  assert.equal(byCode.crp?.unit, 'mg/L');
  assert.equal(byCode.crp?.flag, 'high');
});
