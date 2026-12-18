import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../http.js';
import { parseLabReportText } from '../labParser.js';
import type { PatientRecord, SexCode } from '../../shared/types.js';
import type { VenusStore } from '../store.js';

export function createWhatsAppRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/', auth, (_req: AuthenticatedRequest, res: Response) => {
    res.json(store.getWhatsAppState());
  });

  router.post('/pair', auth, (_req: AuthenticatedRequest, res: Response) => {
    const wa = store.getWhatsAppState();
    wa.connected = true;
    wa.waStep = 'select_chats';
    store.save();
    res.json(wa);
  });

  router.put('/discussions', auth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { selectedIds?: string[] };
    const selectedIds = new Set(Array.isArray(body.selectedIds) ? body.selectedIds : []);
    const wa = store.getWhatsAppState();
    for (const d of wa.discussions) {
      d.checked = selectedIds.has(d.id);
    }
    store.save();
    res.json(wa);
  });

  router.post('/confirm', auth, (req: AuthenticatedRequest, res: Response) => {
    const wa = store.getWhatsAppState();
    const body = req.body as { selectedIds?: string[] };
    if (Array.isArray(body.selectedIds)) {
      const selected = new Set(body.selectedIds);
      for (const d of wa.discussions) {
        d.checked = selected.has(d.id);
      }
    }
    const chosenCount = wa.discussions.filter((d) => d.checked).length;
    if (chosenCount === 0) {
      res.status(400).json({ error: 'Sélectionnez au moins une discussion fournisseur de bilans.' });
      return;
    }
    wa.connected = true;
    wa.waStep = 'ready';
    store.save();
    res.json(wa);
  });

  router.post('/edit-chats', auth, (_req: AuthenticatedRequest, res: Response) => {
    const wa = store.getWhatsAppState();
    if (wa.connected) wa.waStep = 'select_chats';
    store.save();
    res.json(wa);
  });

  router.post('/disconnect', auth, (_req: AuthenticatedRequest, res: Response) => {
    const wa = store.getWhatsAppState();
    wa.connected = false;
    wa.waStep = 'qr';
    store.save();
    res.json(wa);
  });

  router.post('/simulate', auth, (_req: AuthenticatedRequest, res: Response) => {
    const wa = store.getWhatsAppState();
    const rawExcerpt =
      'LABORATOIRE CENTRAL\nPatient : Mme MOREAU Claire (USI Box 1)\nHb : 112 g/L\nK+ : 4,2 mmol/L\nCRP : 24 mg/L';
    const parsedValues = parseLabReportText(rawExcerpt);
    const item = {
      id: `wa-sim-${randomUUID().slice(0, 8)}`,
      fileType: 'PDF' as const,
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
      newSex: 'F' as const,
      newAge: '71',
      newServiceId: 'usi',
      newBed: 'Box 1',
      newDx: '',
      rawExcerpt,
      values: parsedValues
    };
    wa.queue.unshift(item);
    store.save();
    res.status(201).json({ item, whatsapp: wa });
  });

  router.post('/queue/:id/validate', auth, (req: AuthenticatedRequest, res: Response) => {
    const queueId = String(req.params.id ?? '');
    const wa = store.getWhatsAppState();
    const item = wa.queue.find((q) => q.id === queueId);
    if (!item) {
      res.status(404).json({ error: 'Élément introuvable dans la file WhatsApp.' });
      return;
    }

    const body = req.body as {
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
    };

    const rawValues = Array.isArray(body.values) ? body.values : item.values;
    const valuesObj: Record<string, number> = {};
    for (const v of rawValues) {
      const num = Number(String(v.value).replace(',', '.'));
      if (!Number.isNaN(num)) valuesObj[v.code] = num;
    }

    let targetPatient: PatientRecord | null = null;
    let targetServiceId = '';

    if (body.createNewMode) {
      const last = String(body.newLastName ?? item.newLastName).trim().toUpperCase();
      const first = String(body.newFirstName ?? item.newFirstName).trim();
      if (!last || !first) {
        res.status(400).json({ error: 'Veuillez renseigner le nom et le prénom du nouveau malade.' });
        return;
      }
      const srv = store.getServices().find((s) => s.id === (body.newServiceId ?? item.newServiceId));
      if (!srv) {
        res.status(400).json({ error: 'Service cible introuvable.' });
        return;
      }
      const critVal = item.values.find((v) => v.flag.startsWith('critical'));
      targetPatient = {
        id: `pat-${randomUUID().slice(0, 8)}`,
        bed: String(body.newBed ?? item.newBed ?? srv.rooms[0] ?? 'Salle 1'),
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
          author: req.venusUser!.name,
          note: `Admission ${srv.name} · ${body.newBed ?? item.newBed}.`,
          attachments: []
        }],
        imaging: []
      };
      srv.patients.unshift(targetPatient);
      targetServiceId = srv.id;
    } else {
      const ctx = store.findPatientContext(String(body.matchedPatientId ?? item.matchedPatientId));
      if (!ctx) {
        res.status(400).json({ error: 'Sélectionnez un malade existant ou créez un nouveau malade.' });
        return;
      }
      targetPatient = ctx.patient;
      targetServiceId = ctx.service.id;
      targetPatient.labs.push({
        id: `lab-${randomUUID().slice(0, 8)}`,
        label: item.sampledLabel,
        source: 'WhatsApp',
        values: valuesObj
      });
      targetPatient.time = 'À l’instant';
      targetPatient.updateNote = `Nouveau bilan ${item.fileType} validé depuis WhatsApp.`;
    }

    wa.queue = wa.queue.filter((q) => q.id !== queueId);
    store.save();
    res.json({ serviceId: targetServiceId, patient: targetPatient, whatsapp: wa });
  });

  router.delete('/queue/:id', auth, (req: AuthenticatedRequest, res: Response) => {
    const queueId = String(req.params.id ?? '');
    const wa = store.getWhatsAppState();
    wa.queue = wa.queue.filter((q) => q.id !== queueId);
    store.save();
    res.json({ whatsapp: wa });
  });

  return router;
}
