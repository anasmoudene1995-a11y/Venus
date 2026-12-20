import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket
} from '@whiskeysockets/baileys';
import QRCode from 'qrcode';
import type {
  PatientRecord,
  WhatsAppBridgeStatus,
  WhatsAppDiscussion,
  WhatsAppHistoryMessage,
  WhatsAppQueueItem,
  WhatsAppState
} from '../shared/types.js';
import { detectSexFromLabText, extractPatientNameFromLabText } from '../shared/patientName.js';
import { formatCurrentTimestamp } from './http.js';
import { buildWhatsAppLab, criticalAlertFromValues } from './domain.js';
import { parseLabReportText } from './labParser.js';
import { extractLabReportFromMedia } from './mediaExtractor.js';
import type { VenusStore } from './store.js';

export interface WhatsAppBridgeSnapshot {
  bridgeStatus: WhatsAppBridgeStatus;
  qrDataUrl: string | null;
  bridgeError: string | null;
  connectedPhone: string | null;
  connectedName: string | null;
  historyCount: number;
  historySyncing: boolean;
}

const MAX_MESSAGES_PER_GROUP = 2000;

const silentLogger = {
  level: 'silent' as const,
  child: () => silentLogger,
  trace: () => {},
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  fatal: () => {}
};

function extractPhoneFromJid(jid: string | undefined): string | null {
  if (!jid) return null;
  const base = jid.split(':')[0]?.split('@')[0];
  return base ? `+${base}` : null;
}

function toTimestampSeconds(raw: WAMessage['messageTimestamp']): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw && typeof raw === 'object' && 'toNumber' in raw && typeof raw.toNumber === 'function') {
    return raw.toNumber();
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : Math.floor(Date.now() / 1000);
}

function formatUnixTimestamp(tsSeconds: number): string {
  const d = new Date(tsSeconds * 1000);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}h${min}`;
}

function extractMessageContent(msg: WAMessage): {
  rawText: string;
  displayText: string;
  fileType: 'Texte' | 'PDF' | 'Image';
  filename: string;
} {
  const m = msg.message;
  if (!m) return { rawText: '', displayText: '', fileType: 'Texte', filename: '' };

  const doc = m.documentMessage ?? m.documentWithCaptionMessage?.message?.documentMessage;
  if (doc) {
    const filename = doc.fileName || 'Document_WhatsApp.pdf';
    const rawText = (doc.caption || '').trim();
    const isPdf = (doc.mimetype || '').includes('pdf') || filename.toLowerCase().endsWith('.pdf');
    return {
      rawText,
      displayText: rawText || `[Document joint : ${filename}]`,
      fileType: isPdf ? 'PDF' : 'Image',
      filename
    };
  }
  if (m.imageMessage) {
    const rawText = (m.imageMessage.caption || '').trim();
    return {
      rawText,
      displayText: rawText || '[Image reçue]',
      fileType: 'Image',
      filename: `Image_WhatsApp_${toTimestampSeconds(msg.messageTimestamp)}.jpg`
    };
  }
  const rawText = (m.conversation || m.extendedTextMessage?.text || '').trim();
  return { rawText, displayText: rawText, fileType: 'Texte', filename: '' };
}

function detectPatientMatch(
  store: VenusStore,
  rawText: string,
  filename: string
): { serviceId: string; patientId: string; detectedName: string; lastName: string; firstName: string; sex: 'H' | 'F' } {
  const doctorTokens = store.listSafeUsers().map((u) => u.name);
  const extracted = extractPatientNameFromLabText(rawText, filename, doctorTokens);
  const detectedSex = detectSexFromLabText(rawText, extracted.firstName, doctorTokens);
  const searchable = `${extracted.detectedName} ${filename}`.toLowerCase();
  for (const srv of store.getServices()) {
    for (const p of srv.patients) {
      const last = p.name.split(' ')[0]?.toLowerCase() ?? '';
      if (last.length >= 3 && searchable.includes(last)) {
        const [pLast = '', ...pFirst] = p.name.split(' ');
        return {
          serviceId: srv.id,
          patientId: p.id,
          detectedName: p.name,
          lastName: pLast.toUpperCase(),
          firstName: pFirst.join(' '),
          sex: p.sex
        };
      }
    }
  }
  return {
    serviceId: 'reanimation',
    patientId: '',
    detectedName: extracted.detectedName,
    lastName: extracted.lastName,
    firstName: extracted.firstName,
    sex: detectedSex
  };
}

export class WhatsAppBridge {
  private readonly store: VenusStore;
  private readonly authDir: string;
  private readonly historyPath: string;
  private readonly mediaDir: string;
  private sock: WASocket | null = null;
  private bridgeStatus: WhatsAppBridgeStatus = 'disconnected';
  private qrDataUrl: string | null = null;
  private bridgeError: string | null = null;
  private connectedPhone: string | null = null;
  private connectedName: string | null = null;
  private historySyncing = false;
  private manualDisconnect = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly seenMessageIds = new Set<string>();
  private readonly rawBufferByJid = new Map<string, Map<string, WAMessage>>();
  private historyByJid: Record<string, WhatsAppHistoryMessage[]> = {};
  private connectInFlight = false;

  constructor(store: VenusStore, dataDir: string) {
    this.store = store;
    this.authDir = path.join(dataDir, 'whatsapp-auth');
    this.historyPath = path.join(dataDir, 'whatsapp-history.json');
    this.mediaDir = path.join(dataDir, 'whatsapp-media');
    this.loadHistoryFromDisk();
  }

  private loadHistoryFromDisk(): void {
    try {
      if (!fs.existsSync(this.historyPath)) return;
      const parsed = JSON.parse(fs.readFileSync(this.historyPath, 'utf8')) as Record<string, WhatsAppHistoryMessage[]>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        this.historyByJid = parsed;
      }
    } catch {
      this.historyByJid = {};
    }
  }

  private saveHistoryToDisk(): void {
    try {
      fs.mkdirSync(path.dirname(this.historyPath), { recursive: true });
      const tmp = `${this.historyPath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.historyByJid, null, 2), 'utf8');
      fs.renameSync(tmp, this.historyPath);
    } catch {
      // Ignore write failures silently to avoid crashing message listener.
    }
  }

  private countSelectedHistory(): number {
    const selected = this.store.getWhatsAppState().discussions.filter((d) => d.checked).map((d) => d.id);
    if (selected.length === 0) return 0;
    return selected.reduce((acc, jid) => acc + (this.historyByJid[jid]?.length ?? 0), 0);
  }

  public getStatus(): WhatsAppBridgeSnapshot {
    return {
      bridgeStatus: this.bridgeStatus,
      qrDataUrl: this.qrDataUrl,
      bridgeError: this.bridgeError,
      connectedPhone: this.connectedPhone,
      connectedName: this.connectedName,
      historyCount: this.countSelectedHistory(),
      historySyncing: this.historySyncing
    };
  }

  public mergeState(state: WhatsAppState): WhatsAppState {
    return { ...state, ...this.getStatus() };
  }

  public async downloadHistoryMedia(msgId: string): Promise<{ buffer: Buffer; mime: string; filename: string } | null> {
    const safeId = msgId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId) return null;

    let entry: WhatsAppHistoryMessage | undefined;
    for (const list of Object.values(this.historyByJid)) {
      entry = list.find((m) => m.id === msgId);
      if (entry) break;
    }

    const mimeFromType = (fileType: string | undefined, filename: string): string => {
      if (fileType === 'PDF' || filename.toLowerCase().endsWith('.pdf')) return 'application/pdf';
      const lower = filename.toLowerCase();
      if (lower.endsWith('.png')) return 'image/png';
      if (lower.endsWith('.webp')) return 'image/webp';
      return 'image/jpeg';
    };

    const cachedPath = path.join(this.mediaDir, safeId);
    if (fs.existsSync(cachedPath)) {
      const filename = entry?.filename || `${safeId}.pdf`;
      return {
        buffer: fs.readFileSync(cachedPath),
        mime: mimeFromType(entry?.fileType, filename),
        filename
      };
    }

    let rawMsg: WAMessage | undefined;
    for (const buf of this.rawBufferByJid.values()) {
      rawMsg = buf.get(msgId);
      if (rawMsg) break;
    }
    if (!rawMsg || !rawMsg.message) return null;

    try {
      const buffer = await downloadMediaMessage(
        rawMsg,
        'buffer',
        {},
        { logger: silentLogger, reuploadRequest: this.sock?.updateMediaMessage ?? (async (m) => m) }
      );
      fs.mkdirSync(this.mediaDir, { recursive: true });
      fs.writeFileSync(cachedPath, buffer);
      const { filename, fileType } = extractMessageContent(rawMsg);
      const finalName = filename || entry?.filename || `${safeId}.pdf`;
      return {
        buffer,
        mime: mimeFromType(fileType, finalName),
        filename: finalName
      };
    } catch {
      return null;
    }
  }

  public async extractHistoryMessageToPatient(
    msgId: string,
    patientId: string,
    preferredUserId?: string
  ): Promise<{ valueCount: number; method: string; error?: string }> {
    const res = await this.extractHistoryMessageToQueue(msgId, preferredUserId);
    if (!res.item) {
      return { valueCount: 0, method: res.method, error: res.error };
    }
    const ctx = this.store.findPatientContext(patientId);
    if (!ctx) return { valueCount: 0, method: res.method, error: 'Malade introuvable.' };

    const valuesObj: Record<string, number> = {};
    for (const v of res.item.values) {
      const n = Number(String(v.value).replace(',', '.'));
      if (Number.isFinite(n)) valuesObj[v.code] = n;
    }
    if (Object.keys(valuesObj).length === 0) {
      return { valueCount: 0, method: res.method, error: 'Aucune valeur numérique extraite.' };
    }
    const critAlert = criticalAlertFromValues(valuesObj);
    const outcome = this.store.commitWhatsAppValidation(res.item.id, () => {
      ctx.patient.labs.push(buildWhatsAppLab(res.item!, valuesObj));
      ctx.patient.time = 'À l’instant';
      ctx.patient.updateNote = `Bilan ${res.item!.fileType} importé automatiquement depuis WhatsApp (${res.item!.filename}).`;
      if (critAlert) {
        ctx.patient.alert = critAlert;
        ctx.patient.status = 'critique';
      }
      return { ok: true };
    });
    if (!outcome) {
      return { valueCount: 0, method: res.method, error: 'Échec d’enregistrement du bilan.' };
    }
    return { valueCount: Object.keys(valuesObj).length, method: res.method };
  }

  public async extractHistoryMessageToQueue(
    msgId: string,
    preferredUserId?: string
  ): Promise<{ item: WhatsAppQueueItem | null; method: string; valueCount: number; error?: string }> {
    let entry: WhatsAppHistoryMessage | undefined;
    for (const list of Object.values(this.historyByJid)) {
      entry = list.find((m) => m.id === msgId);
      if (entry) break;
    }
    if (!entry) {
      return { item: null, method: 'none', valueCount: 0, error: 'Message introuvable dans l’historique.' };
    }

    const media = await this.downloadHistoryMedia(msgId);
    if (!media) {
      return {
        item: null,
        method: 'none',
        valueCount: 0,
        error: 'Fichier WhatsApp indisponible. Laissez WhatsApp se reconnecter ou cliquez sur « Synchroniser tout l’historique » puis réessayez.'
      };
    }

    const extracted = await extractLabReportFromMedia(
      media.buffer,
      media.mime,
      entry.text.startsWith('[') ? '' : entry.text,
      this.store,
      preferredUserId
    );

    if (extracted.values.length === 0) {
      return {
        item: null,
        method: extracted.method,
        valueCount: 0,
        error: media.mime === 'application/pdf'
          ? 'Aucun paramètre lisible trouvé dans ce PDF (PDF scanné ?). Ajoutez une clé Gemini ou Anthropic dans Staff Médical pour activer l’OCR IA automatique.'
          : 'Aucune valeur détectée sur cette image. Ajoutez une clé Gemini, OpenAI ou Anthropic dans Staff Médical pour activer la lecture IA automatique.'
      };
    }

    entry.hasLabValues = true;
    this.saveHistoryToDisk();

    const wa = this.store.getWhatsAppState();
    const disc = wa.discussions.find((d) => d.id === entry!.jid) ?? {
      id: entry.jid,
      name: entry.chatName,
      type: 'Groupe',
      subtitle: '',
      checked: true
    };
    const match = detectPatientMatch(this.store, extracted.extractedText, entry.filename || media.filename);
    const itemId = `wa-ext-${msgId.slice(0, 12)}`;
    const item: WhatsAppQueueItem = {
      id: itemId,
      sourceMsgId: msgId,
      fileType: entry.fileType === 'PDF' || media.mime === 'application/pdf' ? 'PDF' : 'Image',
      filename: entry.filename || media.filename,
      sender: `${disc.name} · ${entry.sender}`,
      caption: entry.text.slice(0, 140),
      receivedAt: entry.timeLabel,
      sampledLabel: formatCurrentTimestamp(),
      detectedName: match.detectedName,
      matchedServiceId: match.serviceId,
      matchedPatientId: match.patientId,
      createNewMode: !match.patientId,
      newLastName: match.lastName,
      newFirstName: match.firstName,
      newSex: match.sex,
      newAge: '',
      newStatus: 'stable',
      newServiceId: match.serviceId || 'reanimation',
      newBed: 'Box 1',
      newDx: '',
      rawExcerpt: extracted.extractedText.slice(0, 2000),
      values: extracted.values
    };

    this.store.updateWhatsApp((state) => {
      state.queue = [item, ...state.queue.filter((q) => q.id !== itemId)];
    });

    return { item, method: extracted.method, valueCount: extracted.values.length };
  }

  public getHistory(jid?: string): WhatsAppHistoryMessage[] {
    const checkedIds = new Set(
      this.store.getWhatsAppState().discussions.filter((d) => d.checked).map((d) => d.id)
    );
    const targetJids = jid ? [jid] : Array.from(checkedIds);
    const out: WhatsAppHistoryMessage[] = [];
    for (const id of targetJids) {
      const list = this.historyByJid[id];
      if (list) out.push(...list);
    }
    return out.sort((a, b) => a.timestamp - b.timestamp);
  }

  public hasSavedCredentials(): boolean {
    return fs.existsSync(path.join(this.authDir, 'creds.json'));
  }

  public startIfPaired(): void {
    if (this.hasSavedCredentials()) {
      void this.connect();
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearAuthFiles(): void {
    try {
      fs.rmSync(this.authDir, { recursive: true, force: true });
      fs.rmSync(this.historyPath, { force: true });
    } catch {
      // Ignore cleanup errors if files are temporarily locked.
    }
    this.historyByJid = {};
    this.rawBufferByJid.clear();
  }

  public async connect(): Promise<void> {
    if (this.connectInFlight) return;
    if (this.sock && (this.bridgeStatus === 'connected' || this.bridgeStatus === 'qr')) return;

    this.manualDisconnect = false;
    this.clearReconnectTimer();
    this.connectInFlight = true;
    this.bridgeError = null;
    this.bridgeStatus = 'connecting';

    try {
      fs.mkdirSync(this.authDir, { recursive: true });
      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

      if (this.sock) {
        this.sock.end(undefined);
        this.sock = null;
      }

      const sock = makeWASocket({
        version,
        auth: state,
        logger: silentLogger,
        printQRInTerminal: false,
        markOnlineOnConnect: false,
        syncFullHistory: true,
        browser: ['VENUS', 'Windows', '0.0.1']
      });
      this.sock = sock;

      sock.ev.on('creds.update', () => {
        void saveCreds();
      });

      sock.ev.on('connection.update', (update) => {
        void this.handleConnectionUpdate(sock, update);
      });

      sock.ev.on('messaging-history.set', (event) => {
        this.bufferMessages(event.messages, true);
      });

      sock.ev.on('messages.upsert', (event) => {
        const isLive = event.type === 'notify';
        this.bufferMessages(event.messages, isLive);
        if (isLive) {
          for (const msg of event.messages) {
            void this.handleIncomingMessage(msg, false);
          }
        }
      });
    } catch (err) {
      this.bridgeStatus = 'error';
      this.bridgeError = err instanceof Error ? err.message : 'Impossible d’initialiser la connexion WhatsApp.';
    } finally {
      this.connectInFlight = false;
    }
  }

  private bufferMessages(messages: WAMessage[], persistChecked: boolean): void {
    const wa = this.store.getWhatsAppState();
    const checkedById = new Map(wa.discussions.filter((d) => d.checked).map((d) => [d.id, d]));
    let dirtyHistory = false;

    for (const msg of messages) {
      const jid = msg.key.remoteJid;
      const msgId = msg.key.id;
      if (!jid || !msgId || !msg.message) continue;

      let groupBuf = this.rawBufferByJid.get(jid);
      if (!groupBuf) {
        groupBuf = new Map();
        this.rawBufferByJid.set(jid, groupBuf);
      }
      groupBuf.set(msgId, msg);

      const disc = checkedById.get(jid);
      if (persistChecked && disc) {
        if (this.recordMessageToHistory(msg, disc.name)) {
          dirtyHistory = true;
        }
      }
    }

    if (dirtyHistory) {
      this.saveHistoryToDisk();
    }
  }

  private recordMessageToHistory(msg: WAMessage, chatName: string): boolean {
    const jid = msg.key.remoteJid;
    const msgId = msg.key.id;
    if (!jid || !msgId) return false;
    const { rawText, displayText, fileType, filename } = extractMessageContent(msg);
    if (!displayText) return false;

    const list = this.historyByJid[jid] ?? [];
    if (list.some((m) => m.id === msgId)) return false;

    const timestamp = toTimestampSeconds(msg.messageTimestamp);
    const hasLabValues = rawText ? parseLabReportText(rawText).length > 0 : false;
    list.push({
      id: msgId,
      jid,
      chatName,
      sender: msg.key.fromMe ? 'Moi' : (msg.pushName || extractPhoneFromJid(msg.key.participant || jid) || 'Membre'),
      fromMe: Boolean(msg.key.fromMe),
      timestamp,
      timeLabel: formatUnixTimestamp(timestamp),
      text: displayText.slice(0, 2000),
      fileType,
      filename,
      hasLabValues
    });
    list.sort((a, b) => a.timestamp - b.timestamp);
    this.historyByJid[jid] = list.slice(-MAX_MESSAGES_PER_GROUP);
    return true;
  }

  public async syncSelectedGroupsHistory(overrideIds?: string[]): Promise<number> {
    this.historySyncing = true;
    try {
      const wa = this.store.getWhatsAppState();
      const targetDiscussions = overrideIds
        ? wa.discussions.filter((d) => overrideIds.includes(d.id))
        : wa.discussions.filter((d) => d.checked);

      let importedCount = 0;
      const queuedNew: WhatsAppQueueItem[] = [];
      const existingQueueIds = new Set(wa.queue.map((q) => q.id));

      for (const disc of targetDiscussions) {
        const buf = this.rawBufferByJid.get(disc.id);
        if (buf && buf.size > 0) {
          let oldestMsg: WAMessage | null = null;
          let oldestTs = Number.POSITIVE_INFINITY;

          for (const msg of buf.values()) {
            const ts = toTimestampSeconds(msg.messageTimestamp);
            if (ts < oldestTs) {
              oldestTs = ts;
              oldestMsg = msg;
            }
            if (this.recordMessageToHistory(msg, disc.name)) {
              importedCount += 1;
            }
            const candidate = this.buildQueueItemFromMessage(msg, disc, true);
            if (candidate && !existingQueueIds.has(candidate.id)) {
              existingQueueIds.add(candidate.id);
              queuedNew.push(candidate);
            }
          }

          if (this.sock && this.bridgeStatus === 'connected' && oldestMsg?.key) {
            try {
              await this.sock.fetchMessageHistory(100, oldestMsg.key, oldestTs * 1000);
            } catch {
              // Some WhatsApp versions throttle fetchMessageHistory; keep buffered history.
            }
          }
        }
      }

      if (importedCount > 0) {
        this.saveHistoryToDisk();
      }
      if (queuedNew.length > 0) {
        this.store.updateWhatsApp((state) => {
          state.queue.unshift(...queuedNew.slice(0, 50));
        });
      }
      return importedCount;
    } finally {
      this.historySyncing = false;
    }
  }

  private async handleConnectionUpdate(
    sock: WASocket,
    update: { connection?: string; qr?: string; lastDisconnect?: { error?: unknown } }
  ): Promise<void> {
    if (this.sock !== sock) return;

    if (update.qr) {
      try {
        this.qrDataUrl = await QRCode.toDataURL(update.qr, {
          width: 260,
          margin: 2,
          color: { dark: '#1C1A17', light: '#FFFFFF' }
        });
        this.bridgeStatus = 'qr';
        this.bridgeError = null;
      } catch {
        this.bridgeError = 'Échec de génération de l’image QR.';
      }
    }

    if (update.connection === 'open') {
      this.bridgeStatus = 'connected';
      this.qrDataUrl = null;
      this.bridgeError = null;
      this.connectedPhone = extractPhoneFromJid(sock.user?.id);
      this.connectedName = sock.user?.name || sock.user?.notify || this.connectedPhone || 'WhatsApp personnel';
      await this.refreshChats();
      this.store.updateWhatsApp((wa) => {
        wa.connected = true;
        const hasChecked = wa.discussions.some((d) => d.checked);
        wa.waStep = hasChecked ? 'ready' : 'select_chats';
      });
      await this.syncSelectedGroupsHistory();
      return;
    }

    if (update.connection === 'close') {
      this.sock = null;
      this.qrDataUrl = null;
      const statusCode = (update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)?.output?.statusCode;
      const loggedOut = statusCode === DisconnectReason.loggedOut;

      if (loggedOut || this.manualDisconnect) {
        this.bridgeStatus = 'disconnected';
        this.connectedPhone = null;
        this.connectedName = null;
        if (loggedOut) {
          this.clearAuthFiles();
          this.store.updateWhatsApp((wa) => {
            wa.connected = false;
            wa.waStep = 'qr';
          });
        }
        return;
      }

      this.bridgeStatus = 'connecting';
      this.clearReconnectTimer();
      this.reconnectTimer = setTimeout(() => {
        void this.connect();
      }, 5000);
    }
  }

  public async refreshChats(): Promise<void> {
    if (!this.sock || this.bridgeStatus !== 'connected') return;
    try {
      const groups = await this.sock.groupFetchAllParticipating();
      const groupList = Object.values(groups);
      if (groupList.length === 0) return;

      this.store.updateWhatsApp((wa) => {
        const existingById = new Map(wa.discussions.map((d) => [d.id, d]));
        const hasAnyRealChecked = wa.discussions.some((d) => d.id.includes('@') && d.checked);
        const mapped: WhatsAppDiscussion[] = groupList
          .sort((a, b) => a.subject.localeCompare(b.subject, 'fr'))
          .map((g) => {
            const prev = existingById.get(g.id);
            const isVenus = g.subject.toLowerCase().includes('venus');
            return {
              id: g.id,
              name: g.subject || 'Groupe WhatsApp',
              type: `Groupe · ${g.participants?.length ?? 0} participant(s)`,
              subtitle: g.desc?.slice(0, 80) || 'Groupe WhatsApp réel',
              checked: prev ? prev.checked : (!hasAnyRealChecked && isVenus)
            };
          });

        wa.discussions = mapped;
      });
    } catch (err) {
      this.bridgeError = err instanceof Error ? err.message : 'Impossible de récupérer les discussions WhatsApp.';
    }
  }

  private buildQueueItemFromMessage(msg: WAMessage, disc: WhatsAppDiscussion, onlyWithLabs: boolean): WhatsAppQueueItem | null {
    const msgId = msg.key.id;
    if (!msgId) return null;
    const { rawText, displayText, fileType, filename } = extractMessageContent(msg);
    if (!displayText) return null;
    const parsedValues = rawText ? parseLabReportText(rawText) : [];
    if (onlyWithLabs && parsedValues.length === 0) return null;

    const match = detectPatientMatch(this.store, rawText, filename);
    const prefix = onlyWithLabs ? 'wa-hist-' : 'wa-live-';
    return {
      id: `${prefix}${msgId.slice(0, 12)}`,
      sourceMsgId: msgId,
      fileType: fileType === 'Texte' ? 'Image' : fileType,
      filename: filename || `Message_${msgId.slice(0, 6)}.txt`,
      sender: `${disc.name}${msg.pushName ? ` · ${msg.pushName}` : ''}`,
      caption: displayText.slice(0, 140),
      receivedAt: formatUnixTimestamp(toTimestampSeconds(msg.messageTimestamp)),
      sampledLabel: formatCurrentTimestamp(),
      detectedName: match.detectedName,
      matchedServiceId: match.serviceId,
      matchedPatientId: match.patientId,
      createNewMode: !match.patientId,
      newLastName: match.lastName,
      newFirstName: match.firstName,
      newSex: match.sex,
      newAge: '',
      newStatus: 'stable',
      newServiceId: match.serviceId || 'reanimation',
      newBed: 'Box 1',
      newDx: '',
      rawExcerpt: (rawText || displayText).slice(0, 1200),
      values: parsedValues
    };
  }

  private async handleIncomingMessage(msg: WAMessage, onlyWithLabs: boolean): Promise<void> {
    const jid = msg.key.remoteJid;
    const msgId = msg.key.id;
    if (!jid || !msgId || this.seenMessageIds.has(msgId)) return;

    const wa = this.store.getWhatsAppState();
    const disc = wa.discussions.find((d) => d.id === jid && d.checked);
    if (!disc) return;

    this.seenMessageIds.add(msgId);
    if (this.seenMessageIds.size > 500) {
      const first = this.seenMessageIds.values().next().value;
      if (first) this.seenMessageIds.delete(first);
    }

    const content = extractMessageContent(msg);
    if (this.recordMessageToHistory(msg, disc.name)) {
      this.saveHistoryToDisk();
    }

    // Automatically download & extract real lab values from incoming PDFs/images
    if (content.fileType === 'PDF' || content.fileType === 'Image') {
      const res = await this.extractHistoryMessageToQueue(msgId);
      if (res.item) return;
    }

    const item = this.buildQueueItemFromMessage(msg, disc, onlyWithLabs);
    if (!item) return;

    this.store.updateWhatsApp((state) => {
      if (!state.queue.some((q) => q.id === item.id)) {
        state.queue.unshift(item);
      }
    });
  }

  public async disconnect(): Promise<void> {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    const current = this.sock;
    this.sock = null;
    this.bridgeStatus = 'disconnected';
    this.qrDataUrl = null;
    this.bridgeError = null;
    this.connectedPhone = null;
    this.connectedName = null;

    if (current) {
      try {
        await current.logout();
      } catch {
        current.end(undefined);
      }
    }
    this.clearAuthFiles();
    this.store.updateWhatsApp((wa) => {
      wa.connected = false;
      wa.waStep = 'qr';
    });
  }

  public dispose(): void {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    if (this.sock) {
      this.sock.end(undefined);
      this.sock = null;
    }
  }
}
