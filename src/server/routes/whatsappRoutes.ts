import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { formatLabValue, getValueFlag, PARAM_MAP } from '../../shared/labParams.js';
import type { PatientRecord, ServiceDef, SexCode, UserAccount, WhatsAppQueueItem } from '../../shared/types.js';
import {
  asRecord,
  formatCurrentTimestamp,
  parseNumericLabMap,
  requireAuth,
  withAuth,
  type AuthenticatedRequest
} from '../http.js';
import { parseLabReportText } from '../labParser.js';
import type { VenusStore } from '../store.js';

function parseWhatsAppValues(rawValues: unknown): Record<string, number> {
  if (!Array.isArray(rawValues)) return {};
  const rawRecord: Record<string, unknown> = {};
  for (const v of rawValues) {
    const entry = asRecord(v);
    if (!entry || typeof entry.code !== 'string') continue;
    rawRecord[entry.code] = entry.value;
  }
  return parseNumericLabMap(rawRecord) ?? {};
}

function findCriticalAlertFromValues(valuesObj: Record<string, number>): string | null {
  for (const [code, val] of Object.entries(valuesObj)) {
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

function resolveAge(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function createPatientFromWhatsAppItem(
  store: VenusStore,
  item: WhatsAppQueueItem,
  body: Record<string, unknown>,
  authorName: string,
  valuesObj: Record<string, number>
): { service: ServiceDef; patient: PatientRecord } | { error: string } {
  const last = String(body.newLastName ?? item.newLastName).trim().toUpperCase();
  const first = String(body.newFirstName ?? item.newFirstName).trim();
  if (!last || !first) {
    return { error: 'Veuillez renseigner le nom et le prénom du nouveau malade.' };
  }
  const srv = store.findServiceById(String(body.newServiceId ?? item.newServiceId));
  if (!srv) {
    return { error: 'Service cible introuvable.' };
  }

  const chosenSex: SexCode = (body.newSex ?? item.newSex) === 'F' ? 'F' : 'H';
  const critAlert = findCriticalAlertFromValues(valuesObj);
  const bed = String(body.newBed ?? item.newBed ?? '').trim() || (srv.rooms[0] ?? 'Salle 1');
  const dx = String(body.newDx ?? item.newDx).trim() || 'Admission via bilan WhatsApp';

  const patient: PatientRecord = {
    id: `pat-${randomUUID().slice(0, 8)}`,
    bed,
    name: `${last} ${first}`,
    age: resolveAge(body.newAge ?? item.newAge, 45),
    sex: chosenSex,
    stayDay: 'J1',
    status: critAlert ? 'critique' : 'vigilance',
    dx,
    alert: critAlert,
    time: 'À l’instant',
    updateNote: `Dossier créé et bilan ${item.fileType} validé depuis WhatsApp.`,
    labs: [{ id: `lab-${randomUUID().slice(0, 8)}`, label: item.sampledLabel, source: 'WhatsApp', values: valuesObj }],
    clinicalUpdates: [{
      id: `cu-${randomUUID().slice(0, 8)}`,
      time: 'Aujourd’hui · À l’instant',
      author: authorName,
      note: `Admission ${srv.name} · ${bed}.`,
      attachments: []
    }],
    imaging: []
  };
  return { service: srv, patient };
}

function handleGetWhatsApp(store: VenusStore, res: Response): void {
  res.json(store.getWhatsAppState());
}

function handlePairWhatsApp(store: VenusStore, res: Response): void {
  const wa = store.getWhatsAppState();
  wa.connected = true;
  wa.waStep = 'select_chats';
  store.save();
  res.json(wa);
}

function handleUpdateDiscussions(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const selectedIds = new Set(Array.isArray(body.selectedIds) ? body.selectedIds.map(String) : []);
  const wa = store.getWhatsAppState();
  for (const d of wa.discussions) {
    d.checked = selectedIds.has(d.id);
  }
  store.save();
  res.json(wa);
}

function handleConfirmWhatsApp(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const wa = store.getWhatsAppState();
  if (Array.isArray(body.selectedIds)) {
    const selected = new Set(body.selectedIds.map(String));
    for (const d of wa.discussions) d.checked = selected.has(d.id);
  }
  if (!wa.discussions.some((d) => d.checked)) {
    res.status(400).json({ error: 'Sélectionnez au moins une discussion fournisseur de bilans.' });
    return;
  }
  wa.connected = true;
  wa.waStep = 'ready';
  store.save();
  res.json(wa);
}

function handleEditChats(store: VenusStore, res: Response): void {
  const wa = store.getWhatsAppState();
  if (wa.connected) wa.waStep = 'select_chats';
  store.save();
  res.json(wa);
}

function handleDisconnectWhatsApp(store: VenusStore, res: Response): void {
  const wa = store.getWhatsAppState();
  wa.connected = false;
  wa.waStep = 'qr';
  store.save();
  res.json(wa);
}

function handleSimulateWhatsApp(store: VenusStore, res: Response): void {
  const wa = store.getWhatsAppState();
  const rawExcerpt = 'LABORATOIRE CENTRAL\nPatient : Mme MOREAU Claire (USI Box 1)\nHb : 112 g/L\nK+ : 4,2 mmol/L\nCRP : 24 mg/L';
  const item: WhatsAppQueueItem = {
    id: `wa-sim-${randomUUID().slice(0, 8)}`,
    fileType: 'PDF',
    filename: `Bilan_Moreau_Controle_${wa.queue.length + 1}.pdf`,
    sender: 'Discussion VENUS (+212 6 00 •• •• 88)',
    caption: 'Contrôle iono + NFS Box 1 USI',
    receivedAt: 'À l’instant',
    sampledLabel: formatCurrentTimestamp(),
    detectedName: 'MOREAU Claire',
    matchedServiceId: 'usi',
    matchedPatientId: 'usi1',
    createNewMode: false,
    newLastName: 'MOREAU',
    newFirstName: 'Claire',
    newSex: 'F',
    newAge: '71',
    newServiceId: 'usi',
    newBed: 'Box 1',
    newDx: '',
    rawExcerpt,
    values: parseLabReportText(rawExcerpt)
  };
  wa.queue.unshift(item);
  store.save();
  res.status(201).json({ item, whatsapp: wa });
}

function handleValidateQueueItem(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }

  const queueId = String(req.params.id ?? '');
  const wa = store.getWhatsAppState();
  const item = wa.queue.find((q) => q.id === queueId);
  if (!item) {
    res.status(404).json({ error: 'Élément introuvable dans la file WhatsApp.' });
    return;
  }

  const valuesObj = parseWhatsAppValues(Array.isArray(body.values) ? body.values : item.values);
  const createNewMode = typeof body.createNewMode === 'boolean' ? body.createNewMode : item.createNewMode;
  let targetServiceId = '';
  let targetPatient: PatientRecord;

  if (createNewMode) {
    const created = createPatientFromWhatsAppItem(store, item, body, user.name, valuesObj);
    if ('error' in created) {
      res.status(400).json({ error: created.error });
      return;
    }
    created.service.patients.unshift(created.patient);
    targetServiceId = created.service.id;
    targetPatient = created.patient;
  } else {
    const ctx = store.findPatientContext(String(body.matchedPatientId ?? item.matchedPatientId));
    if (!ctx) {
      res.status(400).json({ error: 'Sélectionnez un malade existant ou créez un nouveau malade.' });
      return;
    }
    targetPatient = ctx.patient;
    targetServiceId = ctx.service.id;
    targetPatient.labs.push({ id: `lab-${randomUUID().slice(0, 8)}`, label: item.sampledLabel, source: 'WhatsApp', values: valuesObj });
    targetPatient.time = 'À l’instant';
    targetPatient.updateNote = `Nouveau bilan ${item.fileType} validé depuis WhatsApp.`;
  }

  wa.queue = wa.queue.filter((q) => q.id !== queueId);
  store.save();
  res.json({ serviceId: targetServiceId, patient: targetPatient, whatsapp: wa });
}

function handleDeleteQueueItem(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const queueId = String(req.params.id ?? '');
  const wa = store.getWhatsAppState();
  const exists = wa.queue.some((q) => q.id === queueId);
  if (!exists) {
    res.status(404).json({ error: 'Élément introuvable dans la file WhatsApp.' });
    return;
  }
  wa.queue = wa.queue.filter((q) => q.id !== queueId);
  store.save();
  res.json({ whatsapp: wa });
}

export function createWhatsAppRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/', auth, (_req, res) => handleGetWhatsApp(store, res));
  router.post('/pair', auth, (_req, res) => handlePairWhatsApp(store, res));
  router.put('/discussions', auth, (req, res) => handleUpdateDiscussions(store, req, res));
  router.post('/confirm', auth, (req, res) => handleConfirmWhatsApp(store, req, res));
  router.post('/edit-chats', auth, (_req, res) => handleEditChats(store, res));
  router.post('/disconnect', auth, (_req, res) => handleDisconnectWhatsApp(store, res));
  router.post('/simulate', auth, (_req, res) => handleSimulateWhatsApp(store, res));
  router.post('/queue/:id/validate', auth, withAuth((req, res, user) => handleValidateQueueItem(store, req, res, user)));
  router.delete('/queue/:id', auth, (req, res) => handleDeleteQueueItem(store, req, res));

  return router;
}
