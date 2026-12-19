import assert from 'node:assert/strict';
import test from 'node:test';
import { parseLabReportText } from '../src/server/labParser';
import { formatLabValue, getValueFlag } from '../src/shared/labParams';

test('parseLabReportText normalizes g/L to g/dL and flags critical values', () => {
  const sample = `
    GAZ DU SANG ARTERIEL
    Hb : 92 g/L
    pH : 7,26
    PaCO2 : 52 mmHg
    PaO2 : 62 mmHg
    Lactates : 4,4 mmol/L
  `;

  const parsed = parseLabReportText(sample);
  const byCode = Object.fromEntries(parsed.map((item) => [item.code, item]));

  assert.equal(byCode.hb?.value, '9.2');
  assert.equal(byCode.hb?.converted, true);
  assert.equal(byCode.hb?.flag, 'low');

  assert.equal(byCode.ph?.value, '7.26');
  assert.equal(byCode.ph?.flag, 'low');
  assert.equal(getValueFlag('ph', 7.24), 'critical_low');

  assert.equal(byCode.lactates?.value, '4.4');
  assert.equal(byCode.lactates?.flag, 'critical_high');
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
