import { randomUUID } from 'node:crypto';
import { formatLabValue, getValueFlag, PARAM_MAP } from '../shared/labParams.js';
import type {
  LabEntry,
  PatientRecord,
  PatientStatus,
  ServiceDef,
  SexCode,
  WhatsAppQueueItem
} from '../shared/types.js';
import { resolveAge } from './http.js';

export function resolvePatientStatus(raw: unknown): PatientStatus {
  if (raw === 'critique' || raw === 'vigilance') return raw;
  return 'stable';
}

/** Critical lab highlight shared by manual and WhatsApp admission paths. */
export function criticalAlertFromValues(values: Record<string, number>): string | null {
  for (const [code, val] of Object.entries(values)) {
    const flag = getValueFlag(code, val);
    if (flag === 'critical_high' || flag === 'critical_low') {
      const def = PARAM_MAP[code];
      const label = def?.short ?? code;
      const unit = def?.unit ? ` ${def.unit}` : '';
      return `${label} ${formatLabValue(code, val)}${unit}`;
    }
  }
  return null;
}

export function buildWhatsAppLab(item: WhatsAppQueueItem, values: Record<string, number>): LabEntry {
  return {
    id: `lab-${randomUUID().slice(0, 8)}`,
    label: item.sampledLabel,
    source: 'WhatsApp',
    values
  };
}

export interface NewPatientInput {
  lastName: string;
  firstName: string;
  sex: SexCode;
  age: unknown;
  status: PatientStatus;
  bed: string;
  dx: string;
}

/** Shared base record for manual admissions; `authorName` is always session-controlled. */
export function buildNewPatientRecord(input: NewPatientInput, service: ServiceDef, authorName: string): PatientRecord {
  return {
    id: `pat-${randomUUID().slice(0, 8)}`,
    bed: input.bed,
    name: `${input.lastName} ${input.firstName}`,
    age: resolveAge(input.age, 50),
    sex: input.sex,
    stayDay: 'J1',
    status: input.status,
    dx: input.dx,
    alert: null,
    time: 'À l’instant',
    updateNote: 'Admission dans le service.',
    labs: [],
    clinicalUpdates: [{
      id: `cu-${randomUUID().slice(0, 8)}`,
      time: 'Aujourd’hui · Admission',
      author: authorName,
      note: `Admission ${service.name} · ${input.bed}.`,
      attachments: []
    }],
    imaging: []
  };
}

export interface WhatsAppPatientInput {
  lastName: string;
  firstName: string;
  sex: SexCode;
  age: unknown;
  bed: string;
  dx: string;
}

/** Shared WhatsApp admission record — replaces the duplicated inline construction. */
export function buildWhatsAppPatientRecord(
  item: WhatsAppQueueItem,
  input: WhatsAppPatientInput,
  service: ServiceDef,
  authorName: string,
  values: Record<string, number>
): PatientRecord {
  const critAlert = criticalAlertFromValues(values);
  return {
    id: `pat-${randomUUID().slice(0, 8)}`,
    bed: input.bed,
    name: `${input.lastName} ${input.firstName}`,
    age: resolveAge(input.age, 45),
    sex: input.sex,
    stayDay: 'J1',
    status: critAlert ? 'critique' : 'vigilance',
    dx: input.dx,
    alert: critAlert,
    time: 'À l’instant',
    updateNote: `Dossier créé et bilan ${item.fileType} validé depuis WhatsApp.`,
    labs: [buildWhatsAppLab(item, values)],
    clinicalUpdates: [{
      id: `cu-${randomUUID().slice(0, 8)}`,
      time: 'Aujourd’hui · À l’instant',
      author: authorName,
      note: `Admission ${service.name} · ${input.bed}.`,
      attachments: []
    }],
    imaging: []
  };
}
