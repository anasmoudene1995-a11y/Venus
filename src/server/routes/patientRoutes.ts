import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { getAuthenticatedUser, requireAuth, sanitizeBasicHtml, type AuthenticatedRequest } from '../http.js';
import type {
  AlertSeverity,
  AttachmentItem,
  ImagingModality,
  PatientRecord,
  PatientStatus,
  ServiceDef,
  SexCode
} from '../../shared/types.js';
import type { VenusStore } from '../store.js';

interface CreatePatientBody {
  lastName?: string;
  firstName?: string;
  sex?: SexCode;
  age?: number;
  status?: PatientStatus;
  serviceId?: string;
  bed?: string;
  dx?: string;
}

interface UpdateEntryBody {
  author?: string;
  note?: string;
  noteHtml?: string;
  attachments?: AttachmentItem[];
}

interface ImagingReportBody {
  modality?: ImagingModality;
  title?: string;
  date?: string;
  author?: string;
  indication?: string;
  findings?: string;
  conclusion?: string;
}

function findPatientOr404(store: VenusStore, req: AuthenticatedRequest, res: Response) {
  const ctx = store.findPatientContext(String(req.params.id ?? ''));
  if (!ctx) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return null;
  }
  return ctx;
}

function normalizeText(value: unknown, fallback = ''): string {
  const trimmed = String(value ?? '').trim();
  return trimmed || fallback;
}

function resolveStatus(raw: unknown): PatientStatus {
  if (raw === 'critique' || raw === 'vigilance') return raw;
  return 'stable';
}

function buildNewPatientRecord(body: CreatePatientBody, service: ServiceDef, authorName: string): PatientRecord {
  const lastName = normalizeText(body.lastName).toUpperCase();
  const firstName = normalizeText(body.firstName);
  const bed = String(body.bed ?? service.rooms[0] ?? 'Salle 1');

  return {
    id: `pat-${randomUUID().slice(0, 8)}`,
    bed,
    name: `${lastName} ${firstName}`,
    age: Number(body.age) || 50,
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

function handleGetWorkspace(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;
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

function handleCreatePatient(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;

  const body = req.body as CreatePatientBody;
  if (!String(body.lastName ?? '').trim() || !String(body.firstName ?? '').trim()) {
    res.status(400).json({ error: 'Le nom et le prénom du malade sont obligatoires.' });
    return;
  }

  const service = store.getServices().find((s) => s.id === body.serviceId);
  if (!service) {
    res.status(400).json({ error: 'Service cible introuvable.' });
    return;
  }

  const patient = buildNewPatientRecord(body, service, user.name);
  service.patients.unshift(patient);
  store.save();
  res.status(201).json({ serviceId: service.id, patient });
}

function handleSetStatus(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;
  const status = (req.body as { status?: PatientStatus }).status;
  if (status !== 'critique' && status !== 'vigilance' && status !== 'stable') {
    res.status(400).json({ error: 'Statut invalide.' });
    return;
  }
  ctx.patient.status = status;
  store.save();
  res.json({ patient: ctx.patient });
}

function handleTransferPatient(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  const ctx = user ? findPatientOr404(store, req, res) : null;
  if (!user || !ctx) return;

  const body = req.body as { targetServiceId?: string; targetRoom?: string };
  const targetSrv = store.getServices().find((s) => s.id === body.targetServiceId);
  if (!targetSrv) {
    res.status(400).json({ error: 'Service de destination introuvable.' });
    return;
  }
  const targetRoom = String(body.targetRoom ?? targetSrv.rooms[0] ?? 'Salle 1');

  if (ctx.service.id !== targetSrv.id) {
    ctx.service.patients = ctx.service.patients.filter((p) => p.id !== ctx.patient.id);
    targetSrv.patients.unshift(ctx.patient);
  }
  ctx.patient.bed = targetRoom;
  ctx.patient.clinicalUpdates.unshift({
    id: `cu-tr-${randomUUID().slice(0, 8)}`,
    time: 'Aujourd’hui · À l’instant',
    author: user.name,
    note: `Transfert effectué vers ${targetSrv.name} · ${targetRoom}.`,
    attachments: []
  });
  store.save();
  res.json({ serviceId: targetSrv.id, patient: ctx.patient });
}

function handleDischargePatient(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  const ctx = user ? findPatientOr404(store, req, res) : null;
  if (!user || !ctx) return;

  const body = req.body as { reason?: string; note?: string };
  const reason = String(body.reason ?? 'Retour à domicile').trim();
  const note = String(body.note ?? '').trim();

  ctx.service.patients = ctx.service.patients.filter((p) => p.id !== ctx.patient.id);
  ctx.patient.clinicalUpdates.unshift({
    id: `cu-dis-${randomUUID().slice(0, 8)}`,
    time: 'Aujourd’hui · Clôture',
    author: user.name,
    note: `Sortie du service (${reason})${note ? ` — ${note}` : ''}.`,
    attachments: []
  });

  const archived = {
    id: `arch-${randomUUID().slice(0, 8)}`,
    serviceId: ctx.service.id,
    serviceName: ctx.service.name,
    dischargedAt: 'Aujourd’hui',
    reason,
    patient: ctx.patient
  };
  store.getArchivedPatients().unshift(archived);
  store.save();
  res.json({ archived, serviceId: ctx.service.id });
}

function findRegisteredDoctor(store: VenusStore, authorInput: unknown) {
  const name = String(authorInput ?? '').trim().toLowerCase();
  return store.listSafeUsers().find((d) => d.name.trim().toLowerCase() === name) ?? null;
}

function parseUpdatePayload(
  store: VenusStore,
  body: UpdateEntryBody,
  fallbackAuthor?: string,
  fallbackAtts: AttachmentItem[] = []
) {
  const doctor = findRegisteredDoctor(store, body.author ?? fallbackAuthor ?? '');
  if (!doctor) {
    return { error: 'Veuillez sélectionner votre identité dans la liste des médecins avant d’enregistrer votre avis.' };
  }
  const note = String(body.note ?? '').trim();
  const attachments = Array.isArray(body.attachments) ? body.attachments : fallbackAtts;
  if (!note && attachments.length === 0) {
    return { error: 'Veuillez saisir un avis ou joindre un document.' };
  }
  return {
    author: doctor.name,
    note: note || 'Document(s) clinique(s) joint(s).',
    rawNote: note,
    noteHtml: body.noteHtml ? sanitizeBasicHtml(String(body.noteHtml)) : undefined,
    attachments
  };
}

function handleCreateUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;

  const parsed = parseUpdatePayload(store, req.body as UpdateEntryBody);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  const entry = {
    id: `cu-${randomUUID().slice(0, 8)}`,
    time: 'Aujourd’hui · À l’instant',
    author: parsed.author,
    note: parsed.note,
    noteHtml: parsed.noteHtml,
    attachments: parsed.attachments
  };
  ctx.patient.time = 'À l’instant';
  ctx.patient.updateNote = parsed.rawNote || `${parsed.attachments.length} document(s) joint(s)`;
  ctx.patient.clinicalUpdates.unshift(entry);
  store.save();
  res.status(201).json({ entry });
}

function handleEditUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  const ctx = user ? findPatientOr404(store, req, res) : null;
  if (!user || !ctx) return;

  const entry = ctx.patient.clinicalUpdates.find((u) => u.id === String(req.params.updateId ?? ''));
  if (!entry) {
    res.status(404).json({ error: 'Avis introuvable.' });
    return;
  }
  if (entry.author.trim().toLowerCase() !== user.name.trim().toLowerCase()) {
    res.status(403).json({ error: 'Seul l’auteur de cet avis peut le modifier.' });
    return;
  }

  const parsed = parseUpdatePayload(store, req.body as UpdateEntryBody, entry.author, entry.attachments);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  entry.author = parsed.author;
  entry.note = parsed.note;
  entry.noteHtml = parsed.noteHtml;
  entry.attachments = parsed.attachments;
  if (!entry.time.includes('modifié')) entry.time = `${entry.time} · modifié`;
  if (ctx.patient.clinicalUpdates[0]?.id === entry.id) ctx.patient.updateNote = entry.note;
  store.save();
  res.json({ entry });
}

function handleDeleteUpdate(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  const ctx = user ? findPatientOr404(store, req, res) : null;
  if (!user || !ctx) return;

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
  const ctx = findPatientOr404(store, req, res);
  if (!ctx) return;
  const body = req.body as { label?: string; values?: Record<string, number> };
  const values = body.values ?? {};
  if (Object.keys(values).length === 0) {
    res.status(400).json({ error: 'Saisissez au moins une valeur biologique.' });
    return;
  }
  const lab = {
    id: `lab-${randomUUID().slice(0, 8)}`,
    label: String(body.label ?? '17/12 16h30').trim(),
    source: 'Manuel' as const,
    values
  };
  ctx.patient.labs.push(lab);
  store.save();
  res.status(201).json({ lab });
}

function buildImagingReport(body: ImagingReportBody, fallbackAuthor: string) {
  const title = normalizeText(body.title);
  const conclusion = normalizeText(body.conclusion);
  if (!title || !conclusion) return null;

  return {
    id: `img-${randomUUID().slice(0, 8)}`,
    modality: body.modality ?? ('TDM / Scanner' as const),
    title,
    date: normalizeText(body.date, '17/12 16h15'),
    author: normalizeText(body.author, fallbackAuthor),
    source: 'Saisie manuelle',
    indication: normalizeText(body.indication, 'Surveillance clinique'),
    findings: normalizeText(body.findings, conclusion),
    conclusion
  };
}

function handleCreateImaging(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  const ctx = user ? findPatientOr404(store, req, res) : null;
  if (!user || !ctx) return;

  const report = buildImagingReport(req.body as ImagingReportBody, user.name);
  if (!report) {
    res.status(400).json({ error: 'L’intitulé et la conclusion sont requis.' });
    return;
  }
  ctx.patient.imaging.unshift(report);
  store.save();
  res.status(201).json({ report });
}

function buildCustomAlert(store: VenusStore, patientId: string, severity: AlertSeverity | undefined, message: string) {
  const found = patientId ? store.findPatientContext(patientId) : null;
  return {
    id: `custom-${randomUUID().slice(0, 8)}`,
    severity: severity === 'vigilance' ? ('vigilance' as const) : ('critique' as const),
    patientName: found?.patient.name ?? 'Consigne de garde',
    location: found ? `${found.service.name} · ${found.patient.bed}` : 'Service',
    message,
    time: 'À l’instant',
    serviceId: found?.service.id ?? '',
    patientId
  };
}

function handleCreateAlert(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const body = req.body as { patientId?: string; severity?: AlertSeverity; message?: string };
  const message = String(body.message ?? '').trim();
  if (!message) {
    res.status(400).json({ error: 'Le message d’alerte est requis.' });
    return;
  }
  const custom = buildCustomAlert(store, String(body.patientId ?? '').trim(), body.severity, message);
  store.getCustomAlerts().unshift(custom);
  store.save();
  res.status(201).json({ alert: custom });
}

export function createPatientRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/workspace', auth, (req, res) => handleGetWorkspace(store, req, res));
  router.post('/patients', auth, (req, res) => handleCreatePatient(store, req, res));
  router.patch('/patients/:id/status', auth, (req, res) => handleSetStatus(store, req, res));
  router.post('/patients/:id/transfer', auth, (req, res) => handleTransferPatient(store, req, res));
  router.post('/patients/:id/discharge', auth, (req, res) => handleDischargePatient(store, req, res));
  router.post('/patients/:id/updates', auth, (req, res) => handleCreateUpdate(store, req, res));
  router.patch('/patients/:id/updates/:updateId', auth, (req, res) => handleEditUpdate(store, req, res));
  router.delete('/patients/:id/updates/:updateId', auth, (req, res) => handleDeleteUpdate(store, req, res));
  router.post('/patients/:id/labs', auth, (req, res) => handleCreateLab(store, req, res));
  router.post('/patients/:id/imaging', auth, (req, res) => handleCreateImaging(store, req, res));
  router.post('/alerts', auth, (req, res) => handleCreateAlert(store, req, res));
  router.post('/alerts/:id/dismiss', auth, (req, res) => {
    store.dismissAlert(String(req.params.id ?? ''));
    res.json({ ok: true });
  });
  router.post('/alerts/restore', auth, (_req, res) => {
    store.restoreDismissedAlerts();
    res.json({ ok: true });
  });

  return router;
}
