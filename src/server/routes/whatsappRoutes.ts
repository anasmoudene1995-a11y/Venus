import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { formatLabValue, getValueFlag, PARAM_MAP } from '../../shared/labParams.js';
import type {
  PatientRecord,
  ServiceDef,
  SexCode,
  UserAccount,
  WhatsAppQueueItem,
  WhatsAppRejectResponse,
  WhatsAppSimulateResponse,
  WhatsAppState,
  WhatsAppValidateResponse
} from '../../shared/types.js';
import {
  asRecord,
  formatCurrentTimestamp,
  normalizeText,
  parseNumericLabMap,
  readBodyRecordOr400,
  requireAuth,
  resolveAge,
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

function buildPatientFromWhatsAppItem(
  store: VenusStore,
  item: WhatsAppQueueItem,
  body: Record<string, unknown>,
  authorName: string,
  valuesObj: Record<string, number>
): { service: ServiceDef; patient: PatientRecord } | { error: string } {
  const last = normalizeText(body.newLastName ?? item.newLastName).toUpperCase();
  const first = normalizeText(body.newFirstName ?? item.newFirstName);
  if (!last || !first) {
    return { error: 'Veuillez renseigner le nom et le prénom du nouveau malade.' };
  }
  const srv = store.findServiceById(normalizeText(body.newServiceId ?? item.newServiceId));
  if (!srv) {
    return { error: 'Service cible introuvable.' };
  }

  const chosenSex: SexCode = (body.newSex ?? item.newSex) === 'F' ? 'F' : 'H';
  const critAlert = findCriticalAlertFromValues(valuesObj);
  const bed = normalizeText(body.newBed ?? item.newBed, srv.rooms[0] ?? 'Salle 1');
  const dx = normalizeText(body.newDx ?? item.newDx, 'Admission via bilan WhatsApp');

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
  res.json(store.getWhatsAppState() satisfies WhatsAppState);
}

function handlePairWhatsApp(store: VenusStore, res: Response): void {
  const wa = store.updateWhatsApp((state) => {
    state.connected = true;
    state.waStep = 'select_chats';
  });
  res.json(wa satisfies WhatsAppState);
}

function handleUpdateDiscussions(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const selectedIds = new Set(Array.isArray(body.selectedIds) ? body.selectedIds.map(String) : []);
  const wa = store.updateWhatsApp((state) => {
    for (const d of state.discussions) {
      d.checked = selectedIds.has(d.id);
    }
  });
  res.json(wa satisfies WhatsAppState);
}

function handleConfirmWhatsApp(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const wa = store.getWhatsAppState();
  if (Array.isArray(body.selectedIds)) {
    const selected = new Set(body.selectedIds.map(String));
    if (!wa.discussions.some((d) => selected.has(d.id))) {
      res.status(400).json({ error: 'Sélectionnez au moins une discussion fournisseur de bilans.' });
      return;
    }
  } else if (!wa.discussions.some((d) => d.checked)) {
    res.status(400).json({ error: 'Sélectionnez au moins une discussion fournisseur de bilans.' });
    return;
  }
  const updated = store.updateWhatsApp((state) => {
    if (Array.isArray(body.selectedIds)) {
      const selected = new Set(body.selectedIds.map(String));
      for (const d of state.discussions) d.checked = selected.has(d.id);
    }
    state.connected = true;
    state.waStep = 'ready';
  });
  res.json(updated);
}

function handleEditChats(store: VenusStore, res: Response): void {
  const wa = store.updateWhatsApp((state) => {
    if (state.connected) state.waStep = 'select_chats';
  });
  res.json(wa);
}

function handleDisconnectWhatsApp(store: VenusStore, res: Response): void {
  const wa = store.updateWhatsApp((state) => {
    state.connected = false;
    state.waStep = 'qr';
  });
  res.json(wa);
}

function handleSimulateWhatsApp(store: VenusStore, res: Response): void {
  const queueSize = store.getWhatsAppState().queue.length;
  const rawExcerpt = 'LABORATOIRE CENTRAL\nPatient : Mme MOREAU Claire (USI Box 1)\nHb : 112 g/L\nK+ : 4,2 mmol/L\nCRP : 24 mg/L';
  const item: WhatsAppQueueItem = {
    id: `wa-sim-${randomUUID().slice(0, 8)}`,
    fileType: 'PDF',
    filename: `Bilan_Moreau_Controle_${queueSize + 1}.pdf`,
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
  const whatsapp = store.updateWhatsApp((state) => {
    state.queue.unshift(item);
  });
  res.status(201).json({ item, whatsapp } satisfies WhatsAppSimulateResponse);
}

function handleValidateQueueItem(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;

  const queueId = String(req.params.id ?? '');
  const wa = store.getWhatsAppState();
  const item = wa.queue.find((q) => q.id === queueId);
  if (!item) {
    res.status(404).json({ error: 'Élément introuvable dans la file WhatsApp.' });
    return;
  }

  const valuesObj = parseWhatsAppValues(Array.isArray(body.values) ? body.values : item.values);
  if (Object.keys(valuesObj).length === 0) {
    res.status(400).json({ error: 'Le bilan doit contenir au moins une valeur biologique numérique valide.' });
    return;
  }
  const createNewMode = typeof body.createNewMode === 'boolean' ? body.createNewMode : item.createNewMode;
  let outcome: { result: { serviceId: string; patient: PatientRecord }; whatsapp: WhatsAppState } | null = null;

  if (createNewMode) {
    const created = buildPatientFromWhatsAppItem(store, item, body, user.name, valuesObj);
    if ('error' in created) {
      res.status(400).json({ error: created.error });
      return;
    }
    outcome = store.commitWhatsAppValidation(queueId, () => {
      created.service.patients.unshift(created.patient);
      return { serviceId: created.service.id, patient: created.patient };
    });
  } else {
    const ctx = store.findPatientContext(String(body.matchedPatientId ?? item.matchedPatientId));
    if (!ctx) {
      res.status(400).json({ error: 'Sélectionnez un malade existant ou créez un nouveau malade.' });
      return;
    }
    const critAlert = findCriticalAlertFromValues(valuesObj);
    outcome = store.commitWhatsAppValidation(queueId, () => {
      ctx.patient.labs.push({ id: `lab-${randomUUID().slice(0, 8)}`, label: item.sampledLabel, source: 'WhatsApp', values: valuesObj });
      ctx.patient.time = 'À l’instant';
      ctx.patient.updateNote = `Nouveau bilan ${item.fileType} validé depuis WhatsApp.`;
      if (critAlert) {
        ctx.patient.alert = critAlert;
        ctx.patient.status = 'critique';
      }
      return { serviceId: ctx.service.id, patient: ctx.patient };
    });
  }

  if (!outcome) {
    res.status(400).json({ error: 'Élément introuvable dans la file WhatsApp.' });
    return;
  }
  res.json({
    serviceId: outcome.result.serviceId,
    patient: outcome.result.patient,
    whatsapp: outcome.whatsapp
  } satisfies WhatsAppValidateResponse);
}

function handleDeleteQueueItem(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const queueId = String(req.params.id ?? '');
  const exists = store.getWhatsAppState().queue.some((q) => q.id === queueId);
  if (!exists) {
    res.status(404).json({ error: 'Élément introuvable dans la file WhatsApp.' });
    return;
  }
  const wa = store.updateWhatsApp((state) => {
    state.queue = state.queue.filter((q) => q.id !== queueId);
  });
  res.json({ whatsapp: wa } satisfies WhatsAppRejectResponse);
}

export function createWhatsAppRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/', auth, withAuth((_req, res) => handleGetWhatsApp(store, res)));
  router.post('/pair', auth, withAuth((_req, res) => handlePairWhatsApp(store, res)));
  router.put('/discussions', auth, withAuth((req, res) => handleUpdateDiscussions(store, req, res)));
  router.post('/confirm', auth, withAuth((req, res) => handleConfirmWhatsApp(store, req, res)));
  router.post('/edit-chats', auth, withAuth((_req, res) => handleEditChats(store, res)));
  router.post('/disconnect', auth, withAuth((_req, res) => handleDisconnectWhatsApp(store, res)));
  router.post('/simulate', auth, withAuth((_req, res) => handleSimulateWhatsApp(store, res)));
  router.post('/queue/:id/validate', auth, withAuth((req, res, user) => handleValidateQueueItem(store, req, res, user)));
  router.delete('/queue/:id', auth, withAuth((req, res) => handleDeleteQueueItem(store, req, res)));

  return router;
}
