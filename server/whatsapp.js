const fs = require('fs');
const path = require('path');
const pino = require('pino');
const QRCode = require('qrcode');
const { extractTextFromFile } = require('./ocr');
const { parseLabText } = require('./labParser');

class WhatsAppService {
  constructor(db, broadcast) {
    this.db = db;
    this.broadcast = broadcast;
    this.sock = null;
    this.status = 'disconnected'; // 'disconnected' | 'qr' | 'connecting' | 'connected'
    this.qrDataUrl = null;
    this.accountLabel = '';
    this.lastError = '';
    this.isStarting = false;
  }

  getPublicStatus() {
    const cfg = this.db.getWaConfig();
    return {
      status: this.status,
      qrDataUrl: this.qrDataUrl,
      accountLabel: this.accountLabel,
      lastError: this.lastError,
      chats: cfg.chats || [],
      allowedChatIds: cfg.allowedChatIds || []
    };
  }

  _emitStatus() {
    if (this.broadcast) {
      this.broadcast('wa_status', this.getPublicStatus());
    }
  }

  async connect() {
    if (this.isStarting) return this.getPublicStatus();
    if (this.sock && (this.status === 'connected' || this.status === 'qr')) {
      return this.getPublicStatus();
    }

    this.isStarting = true;
    this.status = 'connecting';
    this.lastError = '';
    this.qrDataUrl = null;
    this._emitStatus();

    try {
      const baileys = await import('@whiskeysockets/baileys');
      const makeWASocket = baileys.default || baileys.makeWASocket;
      const { useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadMediaMessage } = baileys;

      const { state, saveCreds } = await useMultiFileAuthState(this.db.waAuthDir);

      let version;
      try {
        const vInfo = await fetchLatestBaileysVersion();
        version = vInfo.version;
      } catch {
        version = undefined;
      }

      const logger = pino({ level: 'silent' });
      const sock = makeWASocket({
        ...(version ? { version } : {}),
        auth: state,
        logger,
        printQRInTerminal: false,
        browser: ['VENUS', 'Desktop', '0.1.0'],
        syncFullHistory: false
      });

      this.sock = sock;
      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            this.qrDataUrl = await QRCode.toDataURL(qr, { width: 260, margin: 1 });
            this.status = 'qr';
            this.lastError = '';
            this._emitStatus();
          } catch (err) {
            this.lastError = err.message;
            this._emitStatus();
          }
        }

        if (connection === 'open') {
          this.status = 'connected';
          this.qrDataUrl = null;
          this.lastError = '';
          this.accountLabel = sock.user?.name || sock.user?.id?.split(':')[0] || 'WhatsApp connecté';
          await this._refreshChats();
          this._emitStatus();
        }

        if (connection === 'close') {
          const code = lastDisconnect?.error?.output?.statusCode;
          const loggedOut = code === DisconnectReason.loggedOut;
          this.sock = null;
          this.qrDataUrl = null;

          if (loggedOut) {
            this._wipeAuth();
            this.status = 'disconnected';
            this.accountLabel = '';
            this.lastError = 'Session WhatsApp déconnectée depuis le téléphone.';
            this._emitStatus();
          } else if (this.status !== 'disconnected') {
            this.status = 'connecting';
            this._emitStatus();
            setTimeout(() => {
              this.isStarting = false;
              this.connect().catch(() => {});
            }, 2500);
          }
        }
      });

      sock.ev.on('chats.upsert', (newChats) => {
        const mapped = (newChats || [])
          .filter((c) => c.id && c.id !== 'status@broadcast')
          .map((c) => ({
            id: c.id,
            name: c.name || c.subject || c.id.split('@')[0],
            type: c.id.endsWith('@g.us') ? 'groupe' : 'discussion',
            subtitle: c.id.endsWith('@g.us') ? 'Groupe WhatsApp' : 'Contact direct',
            lastMessageAt: 'Actif'
          }));
        if (mapped.length > 0) {
          this.db.setWaChats(mapped);
          this._emitStatus();
        }
      });

      sock.ev.on('messages.upsert', async ({ messages, type }) => {
        if (type !== 'notify' && type !== 'append') return;
        const allowed = new Set(this.db.getWaConfig().allowedChatIds || []);

        for (const msg of messages || []) {
          try {
            const jid = msg.key?.remoteJid;
            if (!jid || jid === 'status@broadcast' || msg.key?.fromMe) continue;

            // Enregistrer la discussion si inconnue
            if (msg.pushName && !jid.endsWith('@g.us')) {
              this.db.setWaChats([{
                id: jid,
                name: msg.pushName,
                type: 'discussion',
                subtitle: jid.split('@')[0],
                lastMessageAt: 'À l’instant'
              }]);
            }

            if (!allowed.has(jid)) continue;

            const content = msg.message || {};
            const docMsg = content.documentMessage || content.documentWithCaptionMessage?.message?.documentMessage;
            const imgMsg = content.imageMessage;

            if (!docMsg && !imgMsg) continue;

            const mime = docMsg ? (docMsg.mimetype || 'application/pdf') : (imgMsg.mimetype || 'image/jpeg');
            const isPdf = mime.includes('pdf') || (docMsg?.fileName || '').toLowerCase().endsWith('.pdf');
            const isImg = mime.startsWith('image/');
            if (!isPdf && !isImg) continue;

            const buffer = await downloadMediaMessage(
              msg,
              'buffer',
              {},
              { logger, reuploadRequest: sock.updateMediaMessage }
            );

            const ext = isPdf ? '.pdf' : (mime.includes('png') ? '.png' : '.jpg');
            const origName = docMsg?.fileName || `WhatsApp_${Date.now()}${ext}`;
            const safeName = `${Date.now()}_${origName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
            const savedPath = path.join(this.db.uploadsDir, safeName);
            fs.writeFileSync(savedPath, buffer);

            const caption = docMsg?.caption || imgMsg?.caption || '';
            const chatObj = (this.db.getWaConfig().chats || []).find((c) => c.id === jid);
            const sender = `${msg.pushName || 'Contact'}${chatObj ? ` (${chatObj.name})` : ''}`;

            await this.ingestFileToQueue({
              filePath: savedPath,
              filename: origName,
              mimeType: mime,
              caption,
              sender
            });
          } catch (err) {
            console.error('[VENUS WA MSG ERR]', err.message);
          }
        }
      });

      this.isStarting = false;
      return this.getPublicStatus();
    } catch (err) {
      this.isStarting = false;
      this.status = 'disconnected';
      this.lastError = `Impossible de démarrer WhatsApp : ${err.message}`;
      this._emitStatus();
      return this.getPublicStatus();
    }
  }

  async _refreshChats() {
    if (!this.sock) return;
    try {
      const groups = await this.sock.groupFetchAllParticipating();
      const mapped = Object.values(groups || {}).map((g) => ({
        id: g.id,
        name: g.subject || g.id,
        type: 'groupe',
        subtitle: `${(g.participants || []).length} membres`,
        lastMessageAt: 'Synchronisé'
      }));
      if (mapped.length > 0) {
        this.db.setWaChats(mapped);
      }
    } catch (err) {
      console.error('[VENUS WA GROUPS ERR]', err.message);
    }
  }

  async refreshChats() {
    await this._refreshChats();
    this._emitStatus();
    return this.getPublicStatus();
  }

  async disconnect() {
    this.status = 'disconnected';
    this.qrDataUrl = null;
    this.accountLabel = '';
    this.lastError = '';
    const s = this.sock;
    this.sock = null;
    if (s) {
      try { await s.logout(); } catch {}
      try { s.end(); } catch {}
    }
    this._wipeAuth();
    this._emitStatus();
    return this.getPublicStatus();
  }

  _wipeAuth() {
    try {
      fs.rmSync(this.db.waAuthDir, { recursive: true, force: true });
      fs.mkdirSync(this.db.waAuthDir, { recursive: true });
    } catch {}
  }

  async ingestFileToQueue({ filePath, filename, mimeType, caption = '', sender = 'Import local' }) {
    const extracted = await extractTextFromFile(filePath, mimeType, this.db.tessdataDir);
    const item = parseLabText({
      rawText: extracted.rawText,
      caption,
      filename,
      sender,
      fileType: extracted.fileType,
      patients: this.db.getPatients()
    });
    this.db.enqueueWaItem(item);
    if (this.broadcast) {
      this.broadcast('queue_updated', this.db.getWaQueue());
    }
    return item;
  }

  simulateIncoming() {
    const samples = [
      {
        filename: `Bilan_Benali_${Date.now().toString().slice(-4)}.pdf`,
        sender: 'Interne Garde Réa (WhatsApp)',
        caption: 'Bilan du soir Box 1 Benali',
        fileType: 'PDF',
        rawText: 'LABORATOIRE CENTRAL - CH\nPatient : M. BENALI Karim (Box 1)\nPrelevement : 17/12/2026 16:15\nHemoglobine : 10,8 g/dL\nLeucocytes : 10,4 G/L\nPlaquettes : 196 G/L\nNatremie : 140 mmol/L\nKaliemie : 5,1 mmol/L\nUree : 15,2 mmol/L\nCreatinine : 186 umol/L\nCRP : 48 mg/L\nProcalcitonine : 1,6 ng/mL\nTP : 81 %\nLactates : 1,1 mmol/L'
      },
      {
        filename: `GDS_ElAmrani_${Date.now().toString().slice(-4)}.jpg`,
        sender: 'Dr Idrissi Urgences (WhatsApp)',
        caption: 'GDS entrée Salle 4 Mme El Amrani Salma',
        fileType: 'Image',
        rawText: 'GAZ DU SANG ARTERIEL\nPatient : Mme EL AMRANI Salma\nDate : 17/12/2026 16:30\nHb : 92 g/L\nK+ : 4,4 mmol/L\nNa+ : 137 mmol/L\npH : 7,26\nPaCO2 : 52 mmHg\nPaO2 : 62 mmHg\nLactates : 4,4 mmol/L'
      }
    ];
    const sample = samples[this.db.getWaQueue().length % samples.length];
    const item = parseLabText({
      ...sample,
      patients: this.db.getPatients()
    });
    this.db.enqueueWaItem(item);
    if (this.broadcast) {
      this.broadcast('queue_updated', this.db.getWaQueue());
    }
    return item;
  }
}

module.exports = { WhatsAppService };
