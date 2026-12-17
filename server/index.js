const fs = require('fs');
const path = require('path');
const express = require('express');
const multer = require('multer');
const {
  PARAM_DEFS,
  LAB_GROUPS,
  IMAGING_MODALITIES,
  buildActiveLabAlerts
} = require('./constants');
const { VenusDb } = require('./db');
const { WhatsAppService } = require('./whatsapp');

function createVenusApp({ dataDir }) {
  const db = new VenusDb(dataDir);
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const sseClients = new Set();
  function broadcast(event, data) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  const waService = new WhatsAppService(db, broadcast);

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, db.uploadsDir),
    filename: (_req, file, cb) => {
      const safe = `${Date.now()}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      cb(null, safe);
    }
  });
  const upload = multer({ storage, limits: { fileSize: 25 * 1024 * 1024 } });

  function buildFullState() {
    const services = db.getServicesWithPatients();
    const activeAlerts = [];
    for (const srv of services) {
      for (const pat of srv.patients) {
        const patAlerts = buildActiveLabAlerts(pat);
        if (pat.alert || patAlerts.length > 0) {
          activeAlerts.push({
            serviceId: srv.id,
            serviceName: srv.name,
            patientId: pat.id,
            patientName: pat.name,
            bed: pat.bed,
            status: pat.status,
            alert: pat.alert || patAlerts[0]?.label || ''
          });
        }
      }
    }
    return {
      meta: {
        paramDefs: PARAM_DEFS,
        labGroups: LAB_GROUPS,
        imagingModalities: IMAGING_MODALITIES
      },
      services,
      activeAlerts,
      whatsapp: waService.getPublicStatus(),
      waQueue: db.getWaQueue(),
      dataDir: db.dataDir
    };
  }

  // Static assets & compiled frontend
  const publicDir = path.join(__dirname, '..', 'public');
  const assetsDir = path.join(__dirname, '..', 'assets');
  app.use('/assets', express.static(assetsDir));
  app.use('/uploads', express.static(db.uploadsDir));
  app.use(express.static(publicDir));

  // SSE stream
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);
    req.on('close', () => sseClients.delete(res));
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'VENUS', version: '0.1.0' });
  });

  app.get('/api/state', (_req, res) => {
    res.json(buildFullState());
  });

  app.post('/api/demo/reset', (_req, res) => {
    db.resetDemo();
    const state = buildFullState();
    broadcast('state_changed', state);
    res.json(state);
  });

  // Patients CRUD
  app.post('/api/patients', (req, res) => {
    try {
      const patient = db.createPatient(req.body || {});
      broadcast('state_changed', buildFullState());
      res.status(201).json({ patient, state: buildFullState() });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch('/api/patients/:id', (req, res) => {
    try {
      const patient = db.updatePatient(req.params.id, req.body || {});
      broadcast('state_changed', buildFullState());
      res.json({ patient, state: buildFullState() });
    } catch (err) {
      res.status(404).json({ error: err.message });
    }
  });

  app.post('/api/patients/:id/transfer', (req, res) => {
    try {
      const { serviceId, bed } = req.body || {};
      const patient = db.transferPatient(req.params.id, serviceId, bed);
      broadcast('state_changed', buildFullState());
      res.json({ patient, state: buildFullState() });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/patients/:id', (req, res) => {
    try {
      db.deletePatient(req.params.id);
      broadcast('state_changed', buildFullState());
      res.json({ state: buildFullState() });
    } catch (err) {
      res.status(404).json({ error: err.message });
    }
  });

  // Clinical notes + attachments
  app.post('/api/patients/:id/notes', upload.array('files', 10), (req, res) => {
    try {
      const attachments = (req.files || []).map((f) => {
        const lower = f.originalname.toLowerCase();
        const isPdf = f.mimetype === 'application/pdf' || lower.endsWith('.pdf');
        const kind = lower.includes('ecg') ? 'ECG' : isPdf ? 'Document PDF' : 'Image clinique';
        return {
          id: 'att-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
          name: f.originalname,
          kind,
          mime: f.mimetype || (isPdf ? 'application/pdf' : 'image/jpeg'),
          url: `/uploads/${encodeURIComponent(path.basename(f.path))}`
        };
      });

      const entry = db.addClinicalNote(req.params.id, {
        note: req.body?.note || '',
        noteHtml: req.body?.noteHtml || '',
        attachments
      });
      broadcast('state_changed', buildFullState());
      res.status(201).json({ entry, state: buildFullState() });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Manual lab panel
  app.post('/api/patients/:id/labs', (req, res) => {
    try {
      const panel = db.addLabPanel(req.params.id, req.body || {});
      broadcast('state_changed', buildFullState());
      res.status(201).json({ panel, state: buildFullState() });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // Imaging report
  app.post('/api/patients/:id/imaging', (req, res) => {
    try {
      const report = db.addImagingReport(req.params.id, req.body || {});
      broadcast('state_changed', buildFullState());
      res.status(201).json({ report, state: buildFullState() });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  // WhatsApp endpoints
  app.get('/api/whatsapp/status', (_req, res) => {
    res.json(waService.getPublicStatus());
  });

  app.post('/api/whatsapp/connect', async (_req, res) => {
    const status = await waService.connect();
    res.json(status);
  });

  app.post('/api/whatsapp/refresh-chats', async (_req, res) => {
    const status = await waService.refreshChats();
    res.json(status);
  });

  app.post('/api/whatsapp/disconnect', async (_req, res) => {
    const status = await waService.disconnect();
    res.json(status);
  });

  app.post('/api/whatsapp/chats', (req, res) => {
    const allowedChatIds = Array.isArray(req.body?.allowedChatIds) ? req.body.allowedChatIds : [];
    db.setWaAllowedChats(allowedChatIds);
    broadcast('wa_status', waService.getPublicStatus());
    res.json(waService.getPublicStatus());
  });

  app.post('/api/whatsapp/import-file', upload.single('file'), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'Aucun fichier sélectionné.' });
      const item = await waService.ingestFileToQueue({
        filePath: req.file.path,
        filename: req.file.originalname,
        mimeType: req.file.mimetype,
        caption: req.body?.caption || '',
        sender: 'Import local'
      });
      res.status(201).json({ item, waQueue: db.getWaQueue() });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/simulate', (_req, res) => {
    const item = waService.simulateIncoming();
    res.status(201).json({ item, waQueue: db.getWaQueue() });
  });

  app.patch('/api/whatsapp/queue/:id', (req, res) => {
    try {
      const item = db.updateWaItem(req.params.id, req.body || {});
      res.json({ item, waQueue: db.getWaQueue() });
    } catch (err) {
      res.status(404).json({ error: err.message });
    }
  });

  app.post('/api/whatsapp/queue/:id/validate', (req, res) => {
    try {
      const result = db.validateWaItem(req.params.id, req.body || {});
      const state = buildFullState();
      broadcast('state_changed', state);
      broadcast('queue_updated', state.waQueue);
      res.json({ ...result, state });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.delete('/api/whatsapp/queue/:id', (req, res) => {
    try {
      db.rejectWaItem(req.params.id);
      const waQueue = db.getWaQueue();
      broadcast('queue_updated', waQueue);
      res.json({ waQueue });
    } catch (err) {
      res.status(404).json({ error: err.message });
    }
  });

  return { app, db, waService };
}

function startServer({ port = Number(process.env.PORT) || 4780, host = '127.0.0.1', dataDir } = {}) {
  const resolvedDataDir = dataDir || process.env.VENUS_DATA_DIR || path.join(__dirname, '..', 'data');
  const { app, db, waService } = createVenusApp({ dataDir: resolvedDataDir });

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => {
      const addr = server.address();
      console.log(`[VENUS] Serveur prêt sur http://${host}:${addr.port} (données : ${resolvedDataDir})`);
      resolve({
        server,
        port: addr.port,
        url: `http://${host}:${addr.port}`,
        db,
        waService,
        close: async () => {
          await waService.disconnect().catch(() => {});
          await new Promise((r) => server.close(r));
        }
      });
    });
    server.on('error', reject);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('[VENUS] Erreur au démarrage:', err);
    process.exit(1);
  });
}

module.exports = { createVenusApp, startServer };
