import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { requireAuth, sanitizeBasicHtml, type AuthenticatedRequest } from '../http.js';
import type {
  AlertSeverity,
  AttachmentItem,
  ImagingModality,
  PatientRecord,
  PatientStatus,
  SexCode
} from '../../shared/types.js';
import type { VenusStore } from '../store.js';

export function createPatientRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/workspace', auth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.venusUser!;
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
  });

  router.post('/patients', auth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as {
      lastName?: string;
      firstName?: string;
      sex?: SexCode;
      age?: number;
      status?: PatientStatus;
      serviceId?: string;
      bed?: string;
      dx?: string;
    };

    const lastName = String(body.lastName ?? '').trim().toUpperCase();
    const firstName = String(body.firstName ?? '').trim();
    if (!lastName || !firstName) {
      res.status(400).json({ error: 'Le nom et le prénom du malade sont obligatoires.' });
      return;
    }

    const service = store.getServices().find((s) => s.id === body.serviceId);
    if (!service) {
      res.status(400).json({ error: 'Service cible introuvable.' });
      return;
    }

    const bed = String(body.bed ?? service.rooms[0] ?? 'Salle 1');
    const dx = String(body.dx ?? '').trim() || 'Observation clinique en cours';
    const status: PatientStatus = body.status === 'critique' || body.status === 'vigilance' ? body.status : 'stable';
    const patient: PatientRecord = {
      id: `pat-${randomUUID().slice(0, 8)}`,
      bed,
      name: `${lastName} ${firstName}`,
      age: Number(body.age) || 50,
      sex: body.sex === 'F' ? 'F' : 'H',
      stayDay: 'J1',
      status,
      dx,
      alert: null,
      time: 'À l’instant',
      updateNote: 'Admission dans le service.',
      labs: [],
      clinicalUpdates: [
        {
          id: `cu-${randomUUID().slice(0, 8)}`,
          time: 'Aujourd’hui · Admission',
          author: req.venusUser!.name,
          note: `Admission ${service.name} · ${bed}.`,
          attachments: []
        }
      ],
      imaging: []
    };

    service.patients.unshift(patient);
    store.save();
    res.status(201).json({ serviceId: service.id, patient });
  });

  router.patch('/patients/:id/status', auth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.id ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }
    const status = (req.body as { status?: PatientStatus }).status;
    if (status !== 'critique' && status !== 'vigilance' && status !== 'stable') {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }
    ctx.patient.status = status;
    store.save();
    res.json({ patient: ctx.patient });
  });

  router.post('/patients/:id/transfer', auth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.id ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }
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
      author: req.venusUser!.name,
      note: `Transfert effectué vers ${targetSrv.name} · ${targetRoom}.`,
      attachments: []
    });
    store.save();
    res.json({ serviceId: targetSrv.id, patient: ctx.patient });
  });

  router.post('/patients/:id/discharge', auth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.id ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }
    const body = req.body as { reason?: string; note?: string };
    const reason = String(body.reason ?? 'Retour à domicile').trim();
    const note = String(body.note ?? '').trim();

    ctx.service.patients = ctx.service.patients.filter((p) => p.id !== ctx.patient.id);
    ctx.patient.clinicalUpdates.unshift({
      id: `cu-dis-${randomUUID().slice(0, 8)}`,
      time: 'Aujourd’hui · Clôture',
      author: req.venusUser!.name,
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
  });

  router.post('/patients/:id/updates', auth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.id ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }

    const body = req.body as {
      author?: string;
      note?: string;
      noteHtml?: string;
      attachments?: AttachmentItem[];
    };
    const chosenAuthor = String(body.author ?? '').trim();
    const validDoctor = store.listSafeUsers().find(
      (d) => d.name.trim().toLowerCase() === chosenAuthor.toLowerCase()
    );
    if (!validDoctor) {
      res.status(400).json({ error: 'Veuillez sélectionner votre identité dans la liste des médecins avant d’enregistrer votre avis.' });
      return;
    }

    const note = String(body.note ?? '').trim();
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    if (!note && attachments.length === 0) {
      res.status(400).json({ error: 'Veuillez saisir un avis ou joindre un document.' });
      return;
    }

    const cleanHtml = body.noteHtml ? sanitizeBasicHtml(String(body.noteHtml)) : '';
    const entry = {
      id: `cu-${randomUUID().slice(0, 8)}`,
      time: 'Aujourd’hui · À l’instant',
      author: validDoctor.name,
      note: note || 'Document(s) clinique(s) joint(s).',
      noteHtml: cleanHtml || undefined,
      attachments
    };

    ctx.patient.time = 'À l’instant';
    ctx.patient.updateNote = note || `${attachments.length} document(s) joint(s)`;
    ctx.patient.clinicalUpdates.unshift(entry);
    store.save();
    res.status(201).json({ entry });
  });

  router.patch('/patients/:id/updates/:updateId', auth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.id ?? '');
    const updateId = String(req.params.updateId ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }

    const entry = ctx.patient.clinicalUpdates.find((u) => u.id === updateId);
    if (!entry) {
      res.status(404).json({ error: 'Avis introuvable.' });
      return;
    }
    if (entry.author.trim().toLowerCase() !== req.venusUser!.name.trim().toLowerCase()) {
      res.status(403).json({ error: 'Seul l’auteur de cet avis peut le modifier.' });
      return;
    }

    const body = req.body as {
      author?: string;
      note?: string;
      noteHtml?: string;
      attachments?: AttachmentItem[];
    };
    const note = String(body.note ?? '').trim();
    const attachments = Array.isArray(body.attachments) ? body.attachments : entry.attachments;
    if (!note && attachments.length === 0) {
      res.status(400).json({ error: 'L’avis ne peut pas être vide.' });
      return;
    }

    const chosenAuthor = String(body.author ?? entry.author).trim();
    const validDoctor = store.listSafeUsers().find(
      (d) => d.name.trim().toLowerCase() === chosenAuthor.toLowerCase()
    );
    if (!validDoctor) {
      res.status(400).json({ error: 'Identité du médecin invalide.' });
      return;
    }

    entry.author = validDoctor.name;
    entry.note = note || 'Document(s) clinique(s) joint(s).';
    entry.noteHtml = body.noteHtml ? sanitizeBasicHtml(String(body.noteHtml)) : undefined;
    entry.attachments = attachments;
    if (!entry.time.includes('modifié')) entry.time = `${entry.time} · modifié`;

    if (ctx.patient.clinicalUpdates[0]?.id === entry.id) {
      ctx.patient.updateNote = entry.note;
    }
    store.save();
    res.json({ entry });
  });

  router.delete('/patients/:id/updates/:updateId', auth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.id ?? '');
    const updateId = String(req.params.updateId ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }

    const entry = ctx.patient.clinicalUpdates.find((u) => u.id === updateId);
    if (!entry) {
      res.status(404).json({ error: 'Avis introuvable.' });
      return;
    }
    if (entry.author.trim().toLowerCase() !== req.venusUser!.name.trim().toLowerCase()) {
      res.status(403).json({ error: 'Seul l’auteur de cet avis peut le supprimer.' });
      return;
    }

    ctx.patient.clinicalUpdates = ctx.patient.clinicalUpdates.filter((u) => u.id !== updateId);
    ctx.patient.updateNote = ctx.patient.clinicalUpdates[0]?.note ?? '';
    store.save();
    res.json({ ok: true });
  });

  router.post('/patients/:id/labs', auth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.id ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }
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
  });

  router.post('/patients/:id/imaging', auth, (req: AuthenticatedRequest, res: Response) => {
    const patientId = String(req.params.id ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }
    const body = req.body as {
      modality?: ImagingModality;
      title?: string;
      date?: string;
      author?: string;
      indication?: string;
      findings?: string;
      conclusion?: string;
    };
    const title = String(body.title ?? '').trim();
    const conclusion = String(body.conclusion ?? '').trim();
    if (!title || !conclusion) {
      res.status(400).json({ error: 'L’intitulé et la conclusion sont requis.' });
      return;
    }
    const report = {
      id: `img-${randomUUID().slice(0, 8)}`,
      modality: body.modality ?? 'TDM / Scanner',
      title,
      date: String(body.date ?? '17/12 16h15').trim(),
      author: String(body.author ?? req.venusUser!.name).trim(),
      source: 'Saisie manuelle',
      indication: String(body.indication ?? 'Surveillance clinique').trim(),
      findings: String(body.findings ?? conclusion).trim(),
      conclusion
    };
    ctx.patient.imaging.unshift(report);
    store.save();
    res.status(201).json({ report });
  });

  router.post('/alerts', auth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { patientId?: string; severity?: AlertSeverity; message?: string };
    const message = String(body.message ?? '').trim();
    if (!message) {
      res.status(400).json({ error: 'Le message d’alerte est requis.' });
      return;
    }

    let patientName = 'Consigne de garde';
    let location = 'Service';
    let serviceId = '';
    const patientId = String(body.patientId ?? '').trim();
    if (patientId) {
      const found = store.findPatientContext(patientId);
      if (found) {
        patientName = found.patient.name;
        location = `${found.service.name} · ${found.patient.bed}`;
        serviceId = found.service.id;
      }
    }

    const custom = {
      id: `custom-${randomUUID().slice(0, 8)}`,
      severity: body.severity === 'vigilance' ? ('vigilance' as const) : ('critique' as const),
      patientName,
      location,
      message,
      time: 'À l’instant',
      serviceId,
      patientId
    };
    store.getCustomAlerts().unshift(custom);
    store.save();
    res.status(201).json({ alert: custom });
  });

  router.post('/alerts/:id/dismiss', auth, (req: AuthenticatedRequest, res: Response) => {
    store.dismissAlert(String(req.params.id ?? ''));
    res.json({ ok: true });
  });

  router.post('/alerts/restore', auth, (_req: AuthenticatedRequest, res: Response) => {
    store.restoreDismissedAlerts();
    res.json({ ok: true });
  });

  return router;
}
