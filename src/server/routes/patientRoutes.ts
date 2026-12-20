import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { sanitizeHtmlFallback } from '../../shared/html.js';
import { IMAGING_MODALITIES } from '../../shared/labParams.js';
import type {
  AlertMutationResponse,
  ClinicalUpdateResponse,
  DischargePatientResponse,
  ImagingModality,
  ImagingMutationResponse,
  LabMutationResponse,
  OkResponse,
  PatientMutationResponse,
  PatientStatusResponse,
  UserAccount,
  WorkspaceSnapshot
} from '../../shared/types.js';
import {
  formatCurrentTimestamp,
  normalizeText,
  parseNumericLabMap,
  readBodyRecordOr400,
  requireAuth,
  sanitizeAttachmentsInput,
  withAuth,
  type AuthenticatedRequest
} from '../http.js';
import { buildNewPatientRecord, resolvePatientStatus } from '../domain.js';
import type { VenusStore } from '../store.js';
import type { WhatsAppBridge } from '../whatsappBridge.js';

function findPatientOr404(store: VenusStore, req: AuthenticatedRequest, res: Response) {
  const ctx = store.findPatientContext(String(req.params.id ?? ''));
  if (!ctx) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return null;
  }
  return ctx;
}

function handleGetWorkspace(store: VenusStore, res: Response, user: UserAccount): void {
  res.json(store.buildWorkspaceSnapshot(user) satisfies WorkspaceSnapshot);
}

async function handleCreatePatient(
  store: VenusStore,
  req: AuthenticatedRequest,
  res: Response,
  user: UserAccount,
  bridge?: WhatsAppBridge
): Promise<void> {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  if (!normalizeText(body.lastName) || !normalizeText(body.firstName)) {
    res.status(400).json({ error: 'Le nom et le prénom du malade sont obligatoires.' });
    return;
  }

  const service = store.findServiceById(normalizeText(body.serviceId));
  if (!service) {
    res.status(400).json({ error: 'Service cible introuvable.' });
    return;
  }

  const patient = buildNewPatientRecord({
    lastName: normalizeText(body.lastName).toUpperCase(),
    firstName: normalizeText(body.firstName),
    sex: body.sex === 'F' ? 'F' : 'H',
    age: body.age,
    weightKg: body.weightKg,
    allergies: normalizeText(body.allergies),
    status: resolvePatientStatus(body.status),
    bed: normalizeText(body.bed, service.rooms[0] ?? 'Salle 1'),
    dx: normalizeText(body.dx, 'Observation clinique en cours')
  }, service, user.name);
  store.admitPatient(service, patient);

  const whatsappMsgId = normalizeText(body.whatsappMsgId);
  if (whatsappMsgId && bridge) {
    await bridge.extractHistoryMessageToPatient(whatsappMsgId, patient.id, user.id).catch(() => {});
  }

  const fresh = store.findPatientContext(patient.id)?.patient ?? patient;
  res.status(201).json({ serviceId: service.id, patient: fresh } satisfies PatientMutationResponse);
}

function handleSetStatus(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const status = body.status;
  if (status !== 'critique' && status !== 'vigilance' && status !== 'stable') {
    res.status(400).json({ error: 'Statut invalide.' });
    return;
  }
  const patient = store.setPatientStatus(String(req.params.id ?? ''), status);
  if (!patient) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return;
  }
  res.json({ patient } satisfies PatientStatusResponse);
}

function handleTransferPatient(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const targetSrv = store.findServiceById(normalizeText(body.targetServiceId));
  if (!targetSrv) {
    res.status(400).json({ error: 'Service de destination introuvable.' });
    return;
  }
  const targetRoom = normalizeText(body.targetRoom, targetSrv.rooms[0] ?? 'Salle 1');
  store.transferPatientRecord(ctx.service, targetSrv, ctx.patient, targetRoom, user.name);
  res.json({ serviceId: targetSrv.id, patient: ctx.patient } satisfies PatientMutationResponse);
}

function handleDischargePatient(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const reason = normalizeText(body.reason, 'Retour à domicile');
  const note = normalizeText(body.note);
  const archived = store.dischargePatientRecord(ctx.service, ctx.patient, reason, note, user.name);
  res.json({ archived, serviceId: ctx.service.id } satisfies DischargePatientResponse);
}

function handleCreateUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const chosenAuthor = normalizeText(body.author);
  const validDoctor = store.listSafeUsers().find((d) => d.name.trim().toLowerCase() === chosenAuthor.toLowerCase());
  if (!validDoctor) {
    res.status(400).json({ error: 'Veuillez sélectionner votre identité dans la liste des médecins avant d’enregistrer votre avis.' });
    return;
  }
  if (validDoctor.id !== user.id) {
    res.status(403).json({ error: 'Vous ne pouvez enregistrer un avis que sous votre propre identité de session.' });
    return;
  }

  const attachments = sanitizeAttachmentsInput(body.attachments);
  if (!attachments) {
    res.status(400).json({ error: 'Format de pièce jointe invalide.' });
    return;
  }
  const note = normalizeText(body.note);
  if (!note && attachments.length === 0) {
    res.status(400).json({ error: 'Veuillez saisir un avis ou joindre un document.' });
    return;
  }

  const entry = {
    id: `cu-${randomUUID().slice(0, 8)}`,
    time: 'Aujourd’hui Â· À l’instant',
    author: user.name,
    authorId: user.id,
    note: note || 'Document(s) clinique(s) joint(s).',
    noteHtml: typeof body.noteHtml === 'string' && body.noteHtml ? sanitizeHtmlFallback(body.noteHtml) : undefined,
    attachments
  };
  const saved = store.addClinicalUpdate(String(req.params.id ?? ''), entry, note || `${attachments.length} document(s) joint(s)`);
  if (!saved) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return;
  }
  res.status(201).json({ entry: saved } satisfies ClinicalUpdateResponse);
}

function findOwnedUpdateOrError(
  store: VenusStore,
  req: AuthenticatedRequest,
  res: Response,
  user: UserAccount,
  actionWord: string
) {
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return null;

  const entry = ctx.patient.clinicalUpdates.find((u) => u.id === String(req.params.updateId ?? ''));
  if (!entry) {
    res.status(404).json({ error: 'Avis introuvable.' });
    return null;
  }
  const isOwner = entry.authorId
    ? entry.authorId === user.id
    : entry.author.trim().toLowerCase() === user.name.trim().toLowerCase();
  if (!isOwner) {
    res.status(403).json({ error: `Seul l’auteur de cet avis peut le ${actionWord}.` });
    return null;
  }
  return { ctx, entry };
}

function handleEditUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const owned = findOwnedUpdateOrError(store, req, res, user, 'modifier');
  if (!owned) return;
  const { ctx, entry } = owned;

  const attachments = body.attachments === undefined ? entry.attachments : sanitizeAttachmentsInput(body.attachments);
  if (!attachments) {
    res.status(400).json({ error: 'Format de pièce jointe invalide.' });
    return;
  }
  const note = normalizeText(body.note);
  if (!note && attachments.length === 0) {
    res.status(400).json({ error: 'L’avis ne peut pas être vide.' });
    return;
  }

  const saved = store.updateClinicalUpdate(String(req.params.id ?? ''), entry.id, (target) => {
    target.note = note || 'Document(s) clinique(s) joint(s).';
    target.noteHtml = typeof body.noteHtml === 'string' && body.noteHtml ? sanitizeHtmlFallback(body.noteHtml) : undefined;
    target.attachments = attachments;
    if (!target.time.includes('modifié')) target.time = `${target.time} Â· modifié`;
    if (ctx.patient.clinicalUpdates[0]?.id === target.id) {
      ctx.patient.updateNote = target.note;
      ctx.patient.time = target.time;
    }
  });
  if (!saved) {
    res.status(404).json({ error: 'Avis introuvable.' });
    return;
  }
  res.json({ entry: saved } satisfies ClinicalUpdateResponse);
}

function handleDeleteUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const owned = findOwnedUpdateOrError(store, req, res, user, 'supprimer');
  if (!owned) return;
  const { ctx, entry } = owned;

  store.deleteClinicalUpdate(String(req.params.id ?? ''), entry.id);
  res.json({ ok: true } satisfies OkResponse);
}

function handleCreateLab(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const values = parseNumericLabMap(body.values);
  if (!values || Object.keys(values).length === 0) {
    res.status(400).json({ error: 'Saisissez au moins une valeur biologique numérique valide.' });
    return;
  }

  const lab = {
    id: `lab-${randomUUID().slice(0, 8)}`,
    label: normalizeText(body.label, formatCurrentTimestamp()),
    source: 'Manuel' as const,
    values
  };
  const saved = store.addLabEntry(String(req.params.id ?? ''), lab);
  if (!saved) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return;
  }
  res.status(201).json({ lab: saved } satisfies LabMutationResponse);
}

function resolveImagingModality(raw: unknown): ImagingModality | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') return 'TDM / Scanner';
  const val = String(raw).trim();
  const valid: readonly string[] = IMAGING_MODALITIES.filter((m) => m !== 'Toutes');
  return valid.includes(val) ? (val as ImagingModality) : null;
}

function handleCreateImaging(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const modality = resolveImagingModality(body.modality);
  const title = normalizeText(body.title);
  const conclusion = normalizeText(body.conclusion);
  if (!modality) {
    res.status(400).json({ error: 'Modalité d’imagerie invalide.' });
    return;
  }
  if (!title || !conclusion) {
    res.status(400).json({ error: 'L’intitulé et la conclusion sont requis.' });
    return;
  }

  const report = {
    id: `img-${randomUUID().slice(0, 8)}`,
    modality,
    title,
    date: normalizeText(body.date, formatCurrentTimestamp()),
    author: user.name,
    source: 'Saisie manuelle',
    indication: normalizeText(body.indication, 'Surveillance clinique'),
    findings: normalizeText(body.findings, conclusion),
    conclusion
  };
  const saved = store.addImagingReport(String(req.params.id ?? ''), report);
  if (!saved) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return;
  }
  res.status(201).json({ report: saved } satisfies ImagingMutationResponse);
}

function handleCreateAlert(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const message = normalizeText(body.message);
  if (!message) {
    res.status(400).json({ error: 'Le message d’alerte est requis.' });
    return;
  }

  const patientId = normalizeText(body.patientId);
  const found = patientId ? store.findPatientContext(patientId) : null;
  if (patientId && !found) {
    res.status(404).json({ error: 'Malade introuvable pour cette alerte.' });
    return;
  }
  const custom = {
    id: `custom-${randomUUID().slice(0, 8)}`,
    severity: body.severity === 'vigilance' ? ('vigilance' as const) : ('critique' as const),
    patientName: found?.patient.name ?? 'Consigne de garde',
    location: found ? `${found.service.name} · ${found.patient.bed}` : 'Service',
    message,
    time: 'À l’instant',
    serviceId: found?.service.id ?? '',
    patientId
  };
  store.addCustomAlert(custom);
  res.status(201).json({ alert: custom } satisfies AlertMutationResponse);
}

function handleDismissAlert(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  store.dismissAlert(String(req.params.id ?? ''));
  res.json({ ok: true } satisfies OkResponse);
}

function handleRestoreAlerts(store: VenusStore, res: Response): void {
  store.restoreDismissedAlerts();
  res.json({ ok: true } satisfies OkResponse);
}

function handleDeleteArchive(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const archiveId = String(req.params.id ?? '');
  const removed = store.deleteArchivedPatient(archiveId);
  if (!removed) {
    res.status(404).json({ error: 'Dossier archivé introuvable.' });
    return;
  }
  res.json({ ok: true } satisfies OkResponse);
}

export function createPatientRouter(store: VenusStore, bridge?: WhatsAppBridge): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/workspace', auth, withAuth((_req, res, user) => handleGetWorkspace(store, res, user)));
  router.post('/patients', auth, withAuth((req, res, user) => handleCreatePatient(store, req, res, user, bridge)));
  router.patch('/patients/:id/status', auth, withAuth((req, res) => handleSetStatus(store, req, res)));
  router.post('/patients/:id/transfer', auth, withAuth((req, res, user) => handleTransferPatient(store, req, res, user)));
  router.post('/patients/:id/discharge', auth, withAuth((req, res, user) => handleDischargePatient(store, req, res, user)));
  router.delete('/archives/:id', auth, withAuth((req, res) => handleDeleteArchive(store, req, res)));
  router.post('/patients/:id/updates', auth, withAuth((req, res, user) => handleCreateUpdate(store, req, res, user)));
  router.patch('/patients/:id/updates/:updateId', auth, withAuth((req, res, user) => handleEditUpdate(store, req, res, user)));
  router.delete('/patients/:id/updates/:updateId', auth, withAuth((req, res, user) => handleDeleteUpdate(store, req, res, user)));
  router.post('/patients/:id/labs', auth, withAuth((req, res) => handleCreateLab(store, req, res)));
  router.post('/patients/:id/imaging', auth, withAuth((req, res, user) => handleCreateImaging(store, req, res, user)));
  router.post('/alerts', auth, withAuth((req, res) => handleCreateAlert(store, req, res)));
  router.post('/alerts/:id/dismiss', auth, withAuth((req, res) => handleDismissAlert(store, req, res)));
  router.post('/alerts/restore', auth, withAuth((_req, res) => handleRestoreAlerts(store, res)));

  return router;
}
