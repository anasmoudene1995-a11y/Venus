import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { buildWhatsAppLab, buildWhatsAppPatientRecord, criticalAlertFromValues, resolvePatientStatus } from '../domain.js';
import type {
  PatientRecord,
  ServiceDef,
  SexCode,
  UserAccount,
  WhatsAppHistoryResponse,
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
  withAuth,
  type AuthenticatedRequest
} from '../http.js';
import { parseLabReportText } from '../labParser.js';
import type { VenusStore } from '../store.js';
import type { WhatsAppBridge } from '../whatsappBridge.js';

function withBridgeStatus(state: WhatsAppState, bridge?: WhatsAppBridge): WhatsAppState {
  return bridge ? bridge.mergeState(state) : state;
}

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
  const bed = normalizeText(body.newBed ?? item.newBed, srv.rooms[0] ?? 'Salle 1');
  const dx = normalizeText(body.newDx ?? item.newDx, 'Admission via bilan WhatsApp');
  const rawStatus = body.newStatus ?? item.newStatus;
  const status = rawStatus === 'critique' || rawStatus === 'vigilance' || rawStatus === 'stable'
    ? resolvePatientStatus(rawStatus)
    : undefined;

  const patient = buildWhatsAppPatientRecord(
    item,
    {
      lastName: last,
      firstName: first,
      sex: chosenSex,
      age: body.newAge ?? item.newAge,
      ...(status ? { status } : {}),
      bed,
      dx
    },
    srv,
    authorName,
    valuesObj
  );
  return { service: srv, patient };
}

function handleGetWhatsApp(store: VenusStore, res: Response, bridge?: WhatsAppBridge): void {
  res.json(withBridgeStatus(store.getWhatsAppState(), bridge) satisfies WhatsAppState);
}

async function handleConnectWhatsApp(store: VenusStore, res: Response, bridge?: WhatsAppBridge): Promise<void> {
  if (bridge) {
    await bridge.connect();
  }
  res.json(withBridgeStatus(store.getWhatsAppState(), bridge) satisfies WhatsAppState);
}

async function handleRefreshChats(store: VenusStore, res: Response, bridge?: WhatsAppBridge): Promise<void> {
  if (bridge) {
    await bridge.refreshChats();
  }
  res.json(withBridgeStatus(store.getWhatsAppState(), bridge) satisfies WhatsAppState);
}

function handlePairWhatsApp(store: VenusStore, res: Response, bridge?: WhatsAppBridge): void {
  const wa = store.updateWhatsApp((state) => {
    state.connected = true;
    state.waStep = 'select_chats';
  });
  res.json(withBridgeStatus(wa, bridge) satisfies WhatsAppState);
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

async function handleConfirmWhatsApp(
  store: VenusStore,
  req: AuthenticatedRequest,
  res: Response,
  bridge?: WhatsAppBridge
): Promise<void> {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const wa = store.getWhatsAppState();
  const requestedIds = Array.isArray(body.selectedIds) ? body.selectedIds.map(String) : null;
  if (requestedIds) {
    const selected = new Set(requestedIds);
    if (!wa.discussions.some((d) => selected.has(d.id))) {
      res.status(400).json({ error: 'Sélectionnez au moins une discussion fournisseur de bilans.' });
      return;
    }
  } else if (!wa.discussions.some((d) => d.checked)) {
    res.status(400).json({ error: 'Sélectionnez au moins une discussion fournisseur de bilans.' });
    return;
  }
  const updated = store.updateWhatsApp((state) => {
    if (requestedIds) {
      const selected = new Set(requestedIds);
      for (const d of state.discussions) d.checked = selected.has(d.id);
    }
    state.connected = true;
    state.waStep = 'ready';
  });
  if (bridge) {
    await bridge.syncSelectedGroupsHistory(requestedIds ?? undefined);
  }
  res.json(withBridgeStatus(store.getWhatsAppState() || updated, bridge) satisfies WhatsAppState);
}

async function handleSyncHistory(store: VenusStore, res: Response, bridge?: WhatsAppBridge): Promise<void> {
  if (bridge) {
    await bridge.syncSelectedGroupsHistory();
  }
  res.json(withBridgeStatus(store.getWhatsAppState(), bridge) satisfies WhatsAppState);
}

function handleGetHistory(req: AuthenticatedRequest, res: Response, bridge?: WhatsAppBridge): void {
  const jid = typeof req.query.jid === 'string' && req.query.jid.trim() ? req.query.jid.trim() : undefined;
  const messages = bridge ? bridge.getHistory(jid) : [];
  const syncing = bridge ? bridge.getStatus().historySyncing : false;
  res.json({ messages, total: messages.length, syncing } satisfies WhatsAppHistoryResponse);
}

async function handleExtractMessage(
  store: VenusStore,
  req: AuthenticatedRequest,
  res: Response,
  user: UserAccount,
  bridge?: WhatsAppBridge
): Promise<void> {
  if (!bridge) {
    res.status(404).json({ error: 'Pont WhatsApp non actif.' });
    return;
  }
  const msgId = String(req.params.msgId ?? '');
  const result = await bridge.extractHistoryMessageToQueue(msgId, user.id);
  if (!result.item) {
    res.status(400).json({ error: result.error || 'Aucune valeur biologique trouvée dans ce document.' });
    return;
  }
  res.json({
    item: result.item,
    method: result.method,
    valueCount: result.valueCount,
    whatsapp: withBridgeStatus(store.getWhatsAppState(), bridge)
  });
}

async function handleGetMedia(req: AuthenticatedRequest, res: Response, bridge?: WhatsAppBridge): Promise<void> {
  if (!bridge) {
    res.status(404).json({ error: 'Pont WhatsApp non actif.' });
    return;
  }
  const msgId = String(req.params.msgId ?? '');
  const media = await bridge.downloadHistoryMedia(msgId);
  if (!media) {
    res.status(404).send('Fichier WhatsApp indisponible ou expiré sur le serveur. Cliquez sur « Synchroniser tout l’historique » puis réessayez.');
    return;
  }
  const isJson = req.query.format === 'json';
  const isRaw = req.query.raw === '1' || req.query.raw === 'true';
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (isJson) {
    // Return base64 JSON so download managers (IDM) never see application/pdf or Content-Disposition.
    res.removeHeader('Content-Disposition');
    res.json({
      filename: media.filename,
      base64: media.buffer.toString('base64')
    });
    return;
  }
  if (isRaw) {
    // Generic binary stream without .pdf extension prevents download managers (e.g. IDM) from intercepting.
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'inline');
    res.send(media.buffer);
    return;
  }
  const safeFile = media.filename.replace(/["\r\n]/g, '_');
  res.setHeader('Content-Type', media.mime);
  res.setHeader('Content-Disposition', `inline; filename="${safeFile}"`);
  res.send(media.buffer);
}

function handleReopenChatSelection(store: VenusStore, res: Response): void {
  const wa = store.updateWhatsApp((state) => {
    if (state.connected) state.waStep = 'select_chats';
  });
  res.json(wa satisfies WhatsAppState);
}

async function handleDisconnectWhatsApp(store: VenusStore, res: Response, bridge?: WhatsAppBridge): Promise<void> {
  if (bridge) {
    await bridge.disconnect();
    res.json(withBridgeStatus(store.getWhatsAppState(), bridge) satisfies WhatsAppState);
    return;
  }
  const wa = store.updateWhatsApp((state) => {
    state.connected = false;
    state.waStep = 'qr';
  });
  res.json(wa satisfies WhatsAppState);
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
    const critAlert = criticalAlertFromValues(valuesObj);
    outcome = store.commitWhatsAppValidation(queueId, () => {
      ctx.patient.labs.push(buildWhatsAppLab(item, valuesObj));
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

export function createWhatsAppRouter(store: VenusStore, bridge?: WhatsAppBridge): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/', auth, withAuth((_req, res) => handleGetWhatsApp(store, res, bridge)));
  router.post('/connect', auth, withAuth((_req, res) => handleConnectWhatsApp(store, res, bridge)));
  router.post('/refresh-chats', auth, withAuth((_req, res) => handleRefreshChats(store, res, bridge)));
  router.post('/pair', auth, withAuth((_req, res) => handlePairWhatsApp(store, res, bridge)));
  router.put('/discussions', auth, withAuth((req, res) => handleUpdateDiscussions(store, req, res)));
  router.post('/confirm', auth, withAuth((req, res) => handleConfirmWhatsApp(store, req, res, bridge)));
  router.post('/sync-history', auth, withAuth((_req, res) => handleSyncHistory(store, res, bridge)));
  router.get('/history', auth, withAuth((req, res) => handleGetHistory(req, res, bridge)));
  router.post('/history/:msgId/extract', auth, withAuth((req, res, user) => handleExtractMessage(store, req, res, user, bridge)));
  router.get('/media/:msgId', auth, withAuth((req, res) => handleGetMedia(req, res, bridge)));
  router.post('/reopen-chats', auth, withAuth((_req, res) => handleReopenChatSelection(store, res)));
  router.post('/disconnect', auth, withAuth((_req, res) => handleDisconnectWhatsApp(store, res, bridge)));
  router.post('/simulate', auth, withAuth((_req, res) => handleSimulateWhatsApp(store, res)));
  router.post('/queue/:id/validate', auth, withAuth((req, res, user) => handleValidateQueueItem(store, req, res, user)));
  router.delete('/queue/:id', auth, withAuth((req, res) => handleDeleteQueueItem(store, req, res)));

  return router;
}
