import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectSexFromLabText,
  extractPatientNameFromLabText,
  resolveQueueItemDisplayName
} from '../src/shared/patientName';

test('extractPatientNameFromLabText excludes doctor/prescriber/clinic lines and falls back to filename', () => {
  const raw = `
    Médecin : Dr MOUDENE ANAS
    Clinique Internationale
    Prescripteur : Docteur MOUDENE
    Hb : 11,4 g/dL
    CRP : 32 mg/L
  `;
  const result = extractPatientNameFromLabText(raw, 'KARYANI_2612192023.pdf', ['Dr MOUDENE Anas']);
  assert.equal(result.lastName, 'KARYANI');
  assert.equal(result.firstName, '');
  assert.equal(result.detectedName, 'KARYANI');
  assert.equal(result.fromFilename, true);
});

test('extractPatientNameFromLabText prioritizes explicit Patient label', () => {
  const raw = `
    Médecin : Dr MOUDENE ANAS
    LABORATOIRE CENTRAL
    Patient : Mme MOREAU Claire (USI Box 1)
    Hb : 112 g/L
  `;
  const result = extractPatientNameFromLabText(raw, 'doc_123456.pdf');
  assert.equal(result.lastName, 'MOREAU');
  assert.equal(result.firstName, 'Claire');
  assert.equal(result.detectedName, 'MOREAU Claire');
  assert.equal(result.fromFilename, false);
});

test('extractPatientNameFromLabText supports separate Nom and Prénom lines', () => {
  const raw = `
    Prescripteur : Dr MOUDENE Anas
    Nom : FARSAOUI
    Prénom : Mina
    K+ : 4,1 mmol/L
  `;
  const result = extractPatientNameFromLabText(raw, 'bilan_9999.pdf');
  assert.equal(result.lastName, 'FARSAOUI');
  assert.equal(result.firstName, 'Mina');
  assert.equal(result.detectedName, 'FARSAOUI Mina');
});

test('resolveQueueItemDisplayName replaces legacy doctor headers with cleaned filename', () => {
  assert.equal(
    resolveQueueItemDisplayName('Médecin : Dr MOUDENE ANAS', 'KARYANI_2612192023.pdf'),
    'KARYANI'
  );
  assert.equal(
    resolveQueueItemDisplayName('MOREAU Claire', 'Bilan_Moreau.pdf'),
    'MOREAU Claire'
  );
});

test('detectSexFromLabText detects female patients from honorifics, explicit sex, and first name', () => {
  assert.equal(detectSexFromLabText('Patient : Mme KARYANI\nHb : 11 g/dL'), 'F');
  assert.equal(detectSexFromLabText('Sexe : Féminin\nCRP : 12 mg/L'), 'F');
  assert.equal(detectSexFromLabText('Patient : FARSAOUI Mina', 'Mina'), 'F');
  assert.equal(detectSexFromLabText('Sexe : M\nPatient : BENALI Karim', 'Karim'), 'H');
});
