import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { IMAGING_MODALITIES } from '../../shared/labParams.js';
import type {
  ImagingModality,
  PatientRecord,
  PatientStatus,
  ServiceDef,
  UserAccount
} from '../../shared/types.js';
import {
  asRecord,
  formatCurrentTimestamp,
  parseNumericLabMap,
  requireAuth,
  sanitizeAttachmentsInput,
  sanitizeBasicHtml,
  withAuth,
  type AuthenticatedRequest
} from '../http.js';
import { prependClinicalUpdate, type VenusStore } from '../store.js';

function normalizeText(value: unknown, fallback = ''): string {
  const trimmed = String(value ?? '').trim();
  return trimmed || fallback;
}

function resolveAge(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function resolveStatus(raw: unknown): PatientStatus {
  if (raw === 'critique' || raw === 'vigilance') return raw;
  return 'stable';
}

function findPatientOr404(store: VenusStore, req: AuthenticatedRequest, res: Response) {
  const ctx = store.findPatientContext(String(req.params.id ?? ''));
  if (!ctx) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return null;
  }
  return ctx;
}

function buildNewPatientRecord(body: Record<string, unknown>, service: ServiceDef, authorName: string): PatientRecord {
  const lastName = normalizeText(body.lastName).toUpperCase();
  const firstName = normalizeText(body.firstName);
  const bed = normalizeText(body.bed, service.rooms[0] ?? 'Salle 1');

  return {
    id: `pat-${randomUUID().slice(0, 8)}`,
    bed,
    name: `${lastName} ${firstName}`,
    age: resolveAge(body.age, 50),
    sex: body.sex === 'F' ? 'F' : 'H',
    stayDay: 'J1',
    status: resolveStatus(body.status),
    dx: normalizeText(body.dx, 'Observation clinique en cours'),
    alert: null,
    time: 'À l’instant',
    updateNote: 'Admission dans le service.',
    labs: [],
    clinicalUpdates: [{
      id: `cu-${randomUUID().slice(0, 8)}`,
      time: 'Aujourd’hui · Admission',
      author: authorName,
      note: `Admission ${service.name} · ${bed}.`,
      attachments: []
    }],
    imaging: []
  };
}

function handleGetWorkspace(store: VenusStore, res: Response, user: UserAccount): void {
  res.json({
    currentUser: store.toSafeUser(user),
    doctors: store.listSafeUsers(),
    services: store.getServices(),
    archivedPatients: store.getArchivedPatients(),
    alerts: store.computeActiveAlerts(),
    dismissedCount: store.getDismissedAlertIds().size,
    whatsapp: store.getWhatsAppState(),
    staffConfig: store.getSafeStaffConfig(user.id)
  });
}

function handleCreatePatient(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = asRecord(req.body);
  if (!body || !normalizeText(body.lastName) || !normalizeText(body.firstName)) {
    res.status(400).json({ error: 'Le nom et le prénom du malade sont obligatoires.' });
    return;
  }

  const service = store.findServiceById(normalizeText(body.serviceId));
  if (!service) {
    res.status(400).json({ error: 'Service cible introuvable.' });
    return;
  }

  const patient = buildNewPatientRecord(body, service, user.name);
  store.admitPatient(service, patient);
  res.status(201).json({ serviceId: service.id, patient });
}

function handleSetStatus(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = asRecord(req.body);
  const ctx = body ? findPatientOr404(store, req, res) : null;
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  if (!ctx) return;

  const status = body.status;
  if (status !== 'critique' && status !== 'vigilance' && status !== 'stable') {
    res.status(400).json({ error: 'Statut invalide.' });
    return;
  }
  ctx.patient.status = status;
  store.save();
  res.json({ patient: ctx.patient });
}

function handleTransferPatient(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const targetSrv = store.findServiceById(normalizeText(body.targetServiceId));
  if (!targetSrv) {
    res.status(400).json({ error: 'Service de destination introuvable.' });
    return;
  }
  const targetRoom = normalizeText(body.targetRoom, targetSrv.rooms[0] ?? 'Salle 1');
  store.transferPatientRecord(ctx.service, targetSrv, ctx.patient, targetRoom, user.name);
  res.json({ serviceId: targetSrv.id, patient: ctx.patient });
}

function handleDischargePatient(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const reason = normalizeText(body.reason, 'Retour à domicile');
  const note = normalizeText(body.note);
  const archived = store.dischargePatientRecord(ctx.service, ctx.patient, reason, note, user.name);
  res.json({ archived, serviceId: ctx.service.id });
}

function handleCreateUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const chosenAuthor = normalizeText(body.author);
  const validDoctor = store.listSafeUsers().find((d) => d.name.trim().toLowerCase() === chosenAuthor.toLowerCase());
  if (!validDoctor) {
    res.status(400).json({ error: 'Veuillez sélectionner votre identité dans la liste des médecins avant d’enregistrer votre avis.' });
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
    time: 'Aujourd’hui · À l’instant',
    author: validDoctor.name,
    note: note || 'Document(s) clinique(s) joint(s).',
    noteHtml: typeof body.noteHtml === 'string' && body.noteHtml ? sanitizeBasicHtml(body.noteHtml) : undefined,
    attachments
  };
  prependClinicalUpdate(ctx.patient, entry, note || `${attachments.length} document(s) joint(s)`);
  store.save();
  res.status(201).json({ entry });
}

function handleEditUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const entry = ctx.patient.clinicalUpdates.find((u) => u.id === String(req.params.updateId ?? ''));
  if (!entry) {
    res.status(404).json({ error: 'Avis introuvable.' });
    return;
  }
  if (entry.author.trim().toLowerCase() !== user.name.trim().toLowerCase()) {
    res.status(403).json({ error: 'Seul l’auteur de cet avis peut le modifier.' });
    return;
  }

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

  entry.note = note || 'Document(s) clinique(s) joint(s).';
  entry.noteHtml = typeof body.noteHtml === 'string' && body.noteHtml ? sanitizeBasicHtml(body.noteHtml) : undefined;
  entry.attachments = attachments;
  if (!entry.time.includes('modifié')) entry.time = `${entry.time} · modifié`;
  if (ctx.patient.clinicalUpdates[0]?.id === entry.id) {
    ctx.patient.updateNote = entry.note;
    ctx.patient.time = entry.time;
  }
  store.save();
  res.json({ entry });
}

function handleDeleteUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const updateId = String(req.params.updateId ?? '');
  const entry = ctx.patient.clinicalUpdates.find((u) => u.id === updateId);
  if (!entry) {
    res.status(404).json({ error: 'Avis introuvable.' });
    return;
  }
  if (entry.author.trim().toLowerCase() !== user.name.trim().toLowerCase()) {
    res.status(403).json({ error: 'Seul l’auteur de cet avis peut le supprimer.' });
    return;
  }

  ctx.patient.clinicalUpdates = ctx.patient.clinicalUpdates.filter((u) => u.id !== updateId);
  ctx.patient.updateNote = ctx.patient.clinicalUpdates[0]?.note ?? '';
  store.save();
  res.json({ ok: true });
}

function handleCreateLab(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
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
  ctx.patient.labs.push(lab);
  store.save();
  res.status(201).json({ lab });
}

function resolveImagingModality(raw: unknown): ImagingModality | null {
  if (raw === undefined || raw === null || String(raw).trim() === '') return 'TDM / Scanner';
  const val = String(raw).trim();
  const valid: readonly string[] = IMAGING_MODALITIES.filter((m) => m !== 'Toutes');
  return valid.includes(val) ? (val as ImagingModality) : null;
}

function handleCreateImaging(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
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
    author: normalizeText(body.author, user.name),
    source: 'Saisie manuelle',
    indication: normalizeText(body.indication, 'Surveillance clinique'),
    findings: normalizeText(body.findings, conclusion),
    conclusion
  };
  ctx.patient.imaging.unshift(report);
  store.save();
  res.status(201).json({ report });
}

function handleCreateAlert(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const message = normalizeText(body.message);
  if (!message) {
    res.status(400).json({ error: 'Le message d’alerte est requis.' });
    return;
  }

  const patientId = normalizeText(body.patientId);
  const found = patientId ? store.findPatientContext(patientId) : null;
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
  res.status(201).json({ alert: custom });
}

function handleDismissAlert(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  store.dismissAlert(String(req.params.id ?? ''));
  res.json({ ok: true });
}

function handleRestoreAlerts(store: VenusStore, res: Response): void {
  store.restoreDismissedAlerts();
  res.json({ ok: true });
}

export function createPatientRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/workspace', auth, withAuth((_req, res, user) => handleGetWorkspace(store, res, user)));
  router.post('/patients', auth, withAuth((req, res, user) => handleCreatePatient(store, req, res, user)));
  router.patch('/patients/:id/status', auth, (req, res) => handleSetStatus(store, req, res));
  router.post('/patients/:id/transfer', auth, withAuth((req, res, user) => handleTransferPatient(store, req, res, user)));
  router.post('/patients/:id/discharge', auth, withAuth((req, res, user) => handleDischargePatient(store, req, res, user)));
  router.post('/patients/:id/updates', auth, (req, res) => handleCreateUpdate(store, req, res));
  router.patch('/patients/:id/updates/:updateId', auth, withAuth((req, res, user) => handleEditUpdate(store, req, res, user)));
  router.delete('/patients/:id/updates/:updateId', auth, withAuth((req, res, user) => handleDeleteUpdate(store, req, res, user)));
  router.post('/patients/:id/labs', auth, (req, res) => handleCreateLab(store, req, res));
  router.post('/patients/:id/imaging', auth, withAuth((req, res, user) => handleCreateImaging(store, req, res, user)));
  router.post('/alerts', auth, (req, res) => handleCreateAlert(store, req, res));
  router.post('/alerts/:id/dismiss', auth, (req, res) => handleDismissAlert(store, req, res));
  router.post('/alerts/restore', auth, (_req, res) => handleRestoreAlerts(store, res));

  return router;
}
