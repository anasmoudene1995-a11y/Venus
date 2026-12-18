import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { getAuthenticatedUser, requireAuth, type AuthenticatedRequest } from '../http.js';
import { parseLabReportText } from '../labParser.js';
import type { PatientRecord, SexCode, WhatsAppQueueItem } from '../../shared/types.js';
import type { VenusStore } from '../store.js';

interface ValidateWhatsAppBody {
  createNewMode?: boolean;
  matchedPatientId?: string;
  newLastName?: string;
  newFirstName?: string;
  newSex?: SexCode;
  newAge?: string;
  newServiceId?: string;
  newBed?: string;
  newDx?: string;
  values?: Array<{ code: string; value: string }>;
}

function parseValuesMap(rawValues: Array<{ code: string; value: string }>): Record<string, number> {
  const valuesObj: Record<string, number> = {};
  for (const v of rawValues) {
    const num = Number(String(v.value).replace(',', '.'));
    if (!Number.isNaN(num)) valuesObj[v.code] = num;
  }
  return valuesObj;
}

function createPatientFromWhatsAppItem(
  store: VenusStore,
  item: WhatsAppQueueItem,
  body: ValidateWhatsAppBody,
  authorName: string,
  valuesObj: Record<string, number>
): { serviceId: string; patient: PatientRecord } | { error: string } {
  const last = String(body.newLastName ?? item.newLastName).trim().toUpperCase();
  const first = String(body.newFirstName ?? item.newFirstName).trim();
  if (!last || !first) {
    return { error: 'Veuillez renseigner le nom et le prénom du nouveau malade.' };
  }
  const srv = store.getServices().find((s) => s.id === (body.newServiceId ?? item.newServiceId));
  if (!srv) {
    return { error: 'Service cible introuvable.' };
  }

  const critVal = item.values.find((v) => v.flag.startsWith('critical'));
  const bed = String(body.newBed ?? item.newBed ?? srv.rooms[0] ?? 'Salle 1');
  const patient: PatientRecord = {
    id: `pat-${randomUUID().slice(0, 8)}`,
    bed,
    name: `${last} ${first}`,
    age: Number(body.newAge ?? item.newAge) || 45,
    sex: body.newSex === 'F' || item.newSex === 'F' ? 'F' : 'H',
    stayDay: 'J1',
    status: critVal ? 'critique' : 'vigilance',
    dx: String(body.newDx ?? item.newDx).trim() || 'Admission via bilan WhatsApp',
    alert: critVal ? `${critVal.name} ${critVal.value}` : null,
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
  srv.patients.unshift(patient);
  return { serviceId: srv.id, patient };
}

function handlePairWhatsApp(store: VenusStore, res: Response): void {
  const wa = store.getWhatsAppState();
  wa.connected = true;
  wa.waStep = 'select_chats';
  store.save();
  res.json(wa);
}

function handleUpdateDiscussions(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = req.body as { selectedIds?: string[] };
  const selectedIds = new Set(Array.isArray(body.selectedIds) ? body.selectedIds : []);
  const wa = store.getWhatsAppState();
  for (const d of wa.discussions) {
    d.checked = selectedIds.has(d.id);
  }
  store.save();
  res.json(wa);
}

function handleConfirmWhatsApp(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const wa = store.getWhatsAppState();
  const body = req.body as { selectedIds?: string[] };
  if (Array.isArray(body.selectedIds)) {
    const selected = new Set(body.selectedIds);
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
    sampledLabel: '17/12 16h40',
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

function handleValidateQueueItem(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;

  const queueId = String(req.params.id ?? '');
  const wa = store.getWhatsAppState();
  const item = wa.queue.find((q) => q.id === queueId);
  if (!item) {
    res.status(404).json({ error: 'Élément introuvable dans la file WhatsApp.' });
    return;
  }

  const body = req.body as ValidateWhatsAppBody;
  const valuesObj = parseValuesMap(Array.isArray(body.values) ? body.values : item.values);
  let targetServiceId = '';
  let targetPatient: PatientRecord;

  if (body.createNewMode) {
    const created = createPatientFromWhatsAppItem(store, item, body, user.name, valuesObj);
    if ('error' in created) {
      res.status(400).json({ error: created.error });
      return;
    }
    targetServiceId = created.serviceId;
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
  wa.queue = wa.queue.filter((q) => q.id !== queueId);
  store.save();
  res.json({ whatsapp: wa });
}

export function createWhatsAppRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/', auth, (_req, res) => res.json(store.getWhatsAppState()));
  router.post('/pair', auth, (_req, res) => handlePairWhatsApp(store, res));
  router.put('/discussions', auth, (req, res) => handleUpdateDiscussions(store, req, res));
  router.post('/confirm', auth, (req, res) => handleConfirmWhatsApp(store, req, res));
  router.post('/edit-chats', auth, (_req, res) => {
    const wa = store.getWhatsAppState();
    if (wa.connected) wa.waStep = 'select_chats';
    store.save();
    res.json(wa);
  });
  router.post('/disconnect', auth, (_req, res) => {
    const wa = store.getWhatsAppState();
    wa.connected = false;
    wa.waStep = 'qr';
    store.save();
    res.json(wa);
  });
  router.post('/simulate', auth, (_req, res) => handleSimulateWhatsApp(store, res));
  router.post('/queue/:id/validate', auth, (req, res) => handleValidateQueueItem(store, req, res));
  router.delete('/queue/:id', auth, (req, res) => handleDeleteQueueItem(store, req, res));

  return router;
}
