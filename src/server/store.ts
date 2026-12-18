import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defaultStaffAiConfig } from '../shared/providers.js';
import type {
  AlertItem,
  ArchivedPatient,
  AuthSession,
  ClinicalUpdate,
  CustomAlert,
  PatientRecord,
  SafeStaffAiConfig,
  SafeUserAccount,
  ServiceDef,
  StaffAiConfig,
  StaffChatMessage,
  UserAccount,
  WhatsAppState
} from '../shared/types.js';
import { decryptSecret, encryptSecret, ensureMasterKey, maskApiKey } from './crypto.js';
import { createInitialDatabase, type VenusDatabase } from './seed.js';

export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1e3;

export const FALLBACK_STAFF_SYSTEM_PROMPT = `# RÔLE
Tu es un **Staff Médical Senior en Anesthésie-Réanimation et Médecine Intensive**.
Adopte un ton de pair à pair avec un collègue Médecin Anesthésiste-Réanimateur.

# EXIGENCES SCIENTIFIQUES (EVIDENCE-BASED MEDICINE)
Sources prioritaires : SFAR, SRLF, ESC, Surviving Sepsis Campaign, ESAIC, ESICM, HAS, IDSA, ASA, SCCM.
N'invente jamais de référence ni de posologie.

# FORMAT DE RÉPONSE ATTENDU
1. **Alertes / Urgences immédiates (Red Flags) :**
2. **Analyse du Staff :**
3. **Conduite à tenir proposée (Actionnable) :** (Bilan / Monitorage, Stratégie thérapeutique, Alternatives)
4. **Références clés :**
5. **Données manquantes :**`;

/** Prepends a clinical update while keeping patient.time and patient.updateNote consistent. */
export function prependClinicalUpdate(patient: PatientRecord, entry: ClinicalUpdate, summaryOverride?: string): void {
  patient.clinicalUpdates.unshift(entry);
  patient.time = entry.time;
  patient.updateNote = summaryOverride ?? entry.note;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function normalizeWhatsAppState(raw: unknown, fallback: WhatsAppState): WhatsAppState {
  if (!isPlainRecord(raw) || !Array.isArray(raw.discussions) || !Array.isArray(raw.queue)) {
    return fallback;
  }
  const waStep = raw.waStep === 'select_chats' || raw.waStep === 'ready' ? raw.waStep : 'qr';
  return {
    connected: typeof raw.connected === 'boolean' ? raw.connected : fallback.connected,
    waStep,
    discussions: raw.discussions,
    queue: raw.queue
  };
}

export class VenusStore {
  private readonly dbPath: string;
  private readonly masterKey: Buffer;
  private readonly defaultPrompt: string;
  private db: VenusDatabase;

  constructor(dataDir: string, promptPath?: string) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.dbPath = path.join(dataDir, 'venus-db.json');
    this.masterKey = ensureMasterKey(dataDir);
    this.defaultPrompt = this.loadPromptFromDisk(promptPath);
    this.db = this.loadOrInitializeDb();
  }

  private loadPromptFromDisk(promptPath?: string): string {
    if (promptPath && fs.existsSync(promptPath)) {
      const text = fs.readFileSync(promptPath, 'utf8').trim();
      if (text) return text;
    }
    return FALLBACK_STAFF_SYSTEM_PROMPT;
  }

  private normalizeLoadedDb(parsed: Partial<VenusDatabase>): VenusDatabase {
    const seed = createInitialDatabase(this.defaultPrompt);
    return {
      users: Array.isArray(parsed.users) ? parsed.users : seed.users,
      rememberedUserId: typeof parsed.rememberedUserId === 'string' ? parsed.rememberedUserId : null,
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      services: Array.isArray(parsed.services) ? parsed.services : seed.services,
      archivedPatients: Array.isArray(parsed.archivedPatients) ? parsed.archivedPatients : [],
      customAlerts: Array.isArray(parsed.customAlerts) ? parsed.customAlerts : [],
      dismissedAlerts: Array.isArray(parsed.dismissedAlerts) ? parsed.dismissedAlerts : [],
      whatsapp: normalizeWhatsAppState(parsed.whatsapp, seed.whatsapp),
      staffAiByUser: isPlainRecord(parsed.staffAiByUser) ? (parsed.staffAiByUser as VenusDatabase['staffAiByUser']) : {},
      staffPromptsByUser: isPlainRecord(parsed.staffPromptsByUser)
        ? (parsed.staffPromptsByUser as VenusDatabase['staffPromptsByUser'])
        : seed.staffPromptsByUser,
      staffChatsByUser: isPlainRecord(parsed.staffChatsByUser) ? (parsed.staffChatsByUser as VenusDatabase['staffChatsByUser']) : {}
    };
  }

  private loadOrInitializeDb(): VenusDatabase {
    if (fs.existsSync(this.dbPath)) {
      try {
        const raw = fs.readFileSync(this.dbPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<VenusDatabase>;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.services)) {
          return this.normalizeLoadedDb(parsed);
        }
      } catch {
        // Backup corrupt DB before initializing a clean replacement.
      }
      fs.renameSync(this.dbPath, `${this.dbPath}.corrupt.${Date.now()}`);
    }
    const fresh = createInitialDatabase(this.defaultPrompt);
    this.persist(fresh);
    return fresh;
  }

  public save(): void {
    this.persist(this.db);
  }

  private persist(data: VenusDatabase): void {
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.dbPath);
  }

  public getDefaultPrompt(): string {
    return this.defaultPrompt;
  }

  public toSafeUser(user: UserAccount): SafeUserAccount {
    return {
      id: user.id,
      name: user.name,
      shortGreeting: user.shortGreeting,
      role: user.role,
      username: user.username
    };
  }

  public listSafeUsers(): SafeUserAccount[] {
    return this.db.users.map((u) => this.toSafeUser(u));
  }

  public findUserById(userId: string): UserAccount | null {
    return this.db.users.find((u) => u.id === userId) ?? null;
  }

  public findUserByIdentifier(identifier: string): UserAccount | null {
    const lower = identifier.trim().toLowerCase();
    return this.db.users.find(
      (u) => u.username.toLowerCase() === lower || u.name.toLowerCase() === lower
    ) ?? null;
  }

  public registerUser(user: UserAccount): void {
    this.db.users.push(user);
    this.save();
  }

  public getRememberedUser(): UserAccount | null {
    if (!this.db.rememberedUserId) return null;
    return this.findUserById(this.db.rememberedUserId);
  }

  public setRememberedUserId(userId: string | null): void {
    this.db.rememberedUserId = userId;
    this.save();
  }

  public createSession(userId: string): AuthSession {
    const session: AuthSession = {
      id: randomUUID(),
      userId,
      createdAt: new Date().toISOString()
    };
    this.db.sessions.push(session);
    this.save();
    return session;
  }

  public resolveActiveSessionUser(sessionId: string | undefined): UserAccount | null {
    if (!sessionId) return null;
    const sess = this.db.sessions.find((s) => s.id === sessionId);
    if (!sess) return null;
    const createdMs = Date.parse(sess.createdAt);
    if (Number.isNaN(createdMs) || Date.now() - createdMs > SESSION_MAX_AGE_MS) {
      this.deleteSession(sessionId);
      return null;
    }
    return this.findUserById(sess.userId);
  }

  public deleteSession(sessionId: string | undefined): void {
    if (!sessionId) return;
    this.db.sessions = this.db.sessions.filter((s) => s.id !== sessionId);
    this.save();
  }

  public getServices(): ServiceDef[] {
    return this.db.services;
  }

  public findServiceById(serviceId: string): ServiceDef | null {
    return this.db.services.find((s) => s.id === serviceId) ?? null;
  }

  public findPatientContext(patientId: string): { service: ServiceDef; patient: PatientRecord } | null {
    for (const service of this.db.services) {
      const patient = service.patients.find((p) => p.id === patientId);
      if (patient) return { service, patient };
    }
    return null;
  }

  public admitPatient(service: ServiceDef, patient: PatientRecord): void {
    service.patients.unshift(patient);
    this.save();
  }

  public transferPatientRecord(
    fromService: ServiceDef,
    toService: ServiceDef,
    patient: PatientRecord,
    targetRoom: string,
    authorName: string
  ): void {
    if (fromService.id !== toService.id) {
      fromService.patients = fromService.patients.filter((p) => p.id !== patient.id);
      toService.patients.unshift(patient);
    }
    patient.bed = targetRoom;
    prependClinicalUpdate(patient, {
      id: `cu-tr-${randomUUID().slice(0, 8)}`,
      time: 'Aujourd’hui · À l’instant',
      author: authorName,
      note: `Transfert effectué vers ${toService.name} · ${targetRoom}.`,
      attachments: []
    });
    this.save();
  }

  public dischargePatientRecord(
    service: ServiceDef,
    patient: PatientRecord,
    reason: string,
    note: string,
    authorName: string
  ): ArchivedPatient {
    service.patients = service.patients.filter((p) => p.id !== patient.id);
    prependClinicalUpdate(patient, {
      id: `cu-dis-${randomUUID().slice(0, 8)}`,
      time: 'Aujourd’hui · Clôture',
      author: authorName,
      note: `Sortie du service (${reason})${note ? ` — ${note}` : ''}.`,
      attachments: []
    });
    const archived: ArchivedPatient = {
      id: `arch-${randomUUID().slice(0, 8)}`,
      serviceId: service.id,
      serviceName: service.name,
      dischargedAt: 'Aujourd’hui',
      reason,
      patient
    };
    this.db.archivedPatients.unshift(archived);
    this.save();
    return archived;
  }

  public getArchivedPatients(): ArchivedPatient[] {
    return this.db.archivedPatients;
  }

  public getWhatsAppState(): WhatsAppState {
    return this.db.whatsapp;
  }

  public addCustomAlert(alert: CustomAlert): void {
    this.db.customAlerts.unshift(alert);
    this.save();
  }

  public getDismissedAlertIds(): Set<string> {
    return new Set(this.db.dismissedAlerts);
  }

  public dismissAlert(alertId: string): void {
    if (!this.db.dismissedAlerts.includes(alertId)) {
      this.db.dismissedAlerts.push(alertId);
      this.save();
    }
  }

  public restoreDismissedAlerts(): void {
    this.db.dismissedAlerts = [];
    this.save();
  }

  public computeActiveAlerts(): AlertItem[] {
    const dismissed = this.getDismissedAlertIds();
    const alerts: AlertItem[] = [];

    for (const custom of this.db.customAlerts) {
      alerts.push({
        id: custom.id,
        severity: custom.severity,
        title: custom.patientName || 'Consigne de garde',
        location: custom.location || 'Général',
        message: custom.message,
        time: custom.time || 'À l’instant',
        targetType: custom.patientId ? 'patient' : null,
        serviceId: custom.serviceId || '',
        patientId: custom.patientId || '',
        queueId: ''
      });
    }

    for (const service of this.db.services) {
      for (const patient of service.patients) {
        if (!patient.alert) continue;
        alerts.push({
          id: `pat-${patient.id}`,
          severity: patient.status === 'critique' ? 'critique' : 'vigilance',
          title: patient.name,
          location: `${service.name} · ${patient.bed}`,
          message: patient.alert,
          time: patient.time || 'Aujourd’hui',
          targetType: 'patient',
          serviceId: service.id,
          patientId: patient.id,
          queueId: ''
        });
      }
    }

    for (const q of this.db.whatsapp.queue) {
      const crits = q.values.filter((v) => v.flag.startsWith('critical'));
      if (crits.length === 0) continue;
      alerts.push({
        id: `wa-${q.id}`,
        severity: 'critique',
        title: q.detectedName,
        location: 'WhatsApp · À valider',
        message: crits.map((c) => `${c.name} ${c.value}${c.unit ? ' ' + c.unit : ''}`).join(' · '),
        time: q.receivedAt || 'En attente',
        targetType: 'whatsapp',
        serviceId: '',
        patientId: '',
        queueId: q.id
      });
    }

    return alerts
      .filter((a) => !dismissed.has(a.id))
      .sort((a, b) => (a.severity === 'critique' ? 0 : 1) - (b.severity === 'critique' ? 0 : 1));
  }

  public getUserStaffConfig(userId: string): { config: StaffAiConfig; systemPrompt: string } {
    const rawCfg = this.db.staffAiByUser[userId] ?? defaultStaffAiConfig();
    const decryptedKey = rawCfg.apiKey ? decryptSecret(rawCfg.apiKey, this.masterKey) : '';
    if (rawCfg.apiKey && !decryptedKey) {
      console.warn('VENUS: configuration Staff Médical à ressaisir (donnée chiffrée illisible).');
    }
    const prompt = this.db.staffPromptsByUser[userId] ?? this.defaultPrompt;
    return {
      config: { ...rawCfg, apiKey: decryptedKey },
      systemPrompt: prompt
    };
  }

  public getSafeStaffConfig(userId: string): SafeStaffAiConfig {
    const { config, systemPrompt } = this.getUserStaffConfig(userId);
    return {
      configured: config.configured && Boolean(config.apiKey),
      provider: config.provider,
      model: config.model,
      customModel: config.customModel,
      hasApiKey: Boolean(config.apiKey),
      apiKeyMasked: maskApiKey(config.apiKey),
      baseUrl: config.baseUrl,
      anonymize: config.anonymize,
      systemPrompt
    };
  }

  public saveUserStaffConfig(userId: string, config: StaffAiConfig, systemPrompt?: string): void {
    const existingRaw = this.db.staffAiByUser[userId];
    const effectiveKey = config.apiKey
      ? encryptSecret(config.apiKey, this.masterKey)
      : (config.configured && existingRaw?.apiKey ? existingRaw.apiKey : '');

    this.db.staffAiByUser[userId] = {
      ...config,
      configured: Boolean(config.configured && effectiveKey),
      apiKey: effectiveKey
    };

    if (typeof systemPrompt === 'string' && systemPrompt.trim()) {
      this.db.staffPromptsByUser[userId] = systemPrompt.trim();
    }
    this.save();
  }

  public clearUserStaffApiKey(userId: string): void {
    const current = this.db.staffAiByUser[userId] ?? defaultStaffAiConfig();
    this.db.staffAiByUser[userId] = {
      ...current,
      configured: false,
      apiKey: ''
    };
    this.save();
  }

  /** Read-only access to a user's Staff AI chats (never mutates DB state). */
  public getUserStaffChats(userId: string): Readonly<Record<string, StaffChatMessage[]>> {
    return this.db.staffChatsByUser[userId] ?? {};
  }

  /** Returns or initializes a persisted chat thread array for writes. */
  public ensureUserStaffChatThread(userId: string, patientId: string): StaffChatMessage[] {
    const userChats = this.db.staffChatsByUser[userId] ?? (this.db.staffChatsByUser[userId] = {});
    return userChats[patientId] ?? (userChats[patientId] = []);
  }
}
