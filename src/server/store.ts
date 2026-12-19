import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defaultStaffAiConfig, isStaffProviderId } from '../shared/providers.js';
import type {
  AlertItem,
  ArchivedPatient,
  AuthSession,
  ClinicalUpdate,
  CustomAlert,
  LabEntry,
  PatientRecord,
  SafeStaffAiConfig,
  SafeUserAccount,
  ServiceDef,
  StaffAiConfig,
  StaffChatMessage,
  UserAccount,
  WorkspaceSnapshot,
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

/** Deep-copies plain JSON state so read accessors never expose mutable internals. */
function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function normalizeStaffAiConfig(raw: unknown, fallback: StaffAiConfig): StaffAiConfig {
  const rec = isPlainRecord(raw) ? raw : null;
  if (!rec) return { ...fallback };
  return {
    configured: typeof rec.configured === 'boolean' ? rec.configured : fallback.configured,
    provider: isStaffProviderId(rec.provider) ? rec.provider : fallback.provider,
    model: asString(rec.model, fallback.model),
    customModel: asString(rec.customModel, fallback.customModel),
    apiKey: asString(rec.apiKey, fallback.apiKey),
    baseUrl: asString(rec.baseUrl, fallback.baseUrl),
    anonymize: typeof rec.anonymize === 'boolean' ? rec.anonymize : fallback.anonymize
  };
}

function normalizeStaffAiConfigMap(
  raw: unknown,
  fallback: VenusDatabase['staffAiByUser']
): VenusDatabase['staffAiByUser'] {
  if (!isPlainRecord(raw)) return { ...fallback };
  const defaults = defaultStaffAiConfig();
  const out: VenusDatabase['staffAiByUser'] = {};
  for (const [userId, value] of Object.entries(raw)) {
    out[userId] = normalizeStaffAiConfig(value, defaults);
  }
  return out;
}

function normalizeStringMap(raw: unknown, fallback: VenusDatabase['staffPromptsByUser']): VenusDatabase['staffPromptsByUser'] {
  if (!isPlainRecord(raw)) return { ...fallback };
  const out: VenusDatabase['staffPromptsByUser'] = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') out[key] = value;
  }
  return out;
}

function normalizeStaffChatMessage(raw: unknown): StaffChatMessage | null {
  const rec = isPlainRecord(raw) ? raw : null;
  if (!rec) return null;
  if (rec.role !== 'user' && rec.role !== 'ai') return null;
  if (typeof rec.id !== 'string' || typeof rec.time !== 'string' || typeof rec.text !== 'string') return null;
  const attachments = Array.isArray(rec.attachments)
    ? rec.attachments.filter((a) => isPlainRecord(a) && typeof a.id === 'string' && typeof a.dataUrl === 'string')
    : undefined;
  return {
    id: rec.id,
    role: rec.role,
    time: rec.time,
    text: rec.text,
    ...(attachments ? { attachments: attachments as StaffChatMessage['attachments'] } : {})
  };
}

function normalizeStaffChatsMap(
  raw: unknown,
  fallback: VenusDatabase['staffChatsByUser']
): VenusDatabase['staffChatsByUser'] {
  if (!isPlainRecord(raw)) return { ...fallback };
  const out: VenusDatabase['staffChatsByUser'] = {};
  for (const [userId, value] of Object.entries(raw)) {
    if (!isPlainRecord(value)) continue;
    const threads: Record<string, StaffChatMessage[]> = {};
    for (const [patientId, thread] of Object.entries(value)) {
      if (!Array.isArray(thread)) continue;
      const messages = thread
        .map(normalizeStaffChatMessage)
        .filter((m): m is StaffChatMessage => m !== null);
      if (messages.length > 0 || Array.isArray(thread)) threads[patientId] = messages;
    }
    out[userId] = threads;
  }
  return out;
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
      staffAiByUser: normalizeStaffAiConfigMap(parsed.staffAiByUser, seed.staffAiByUser),
      staffPromptsByUser: normalizeStringMap(parsed.staffPromptsByUser, seed.staffPromptsByUser),
      staffChatsByUser: normalizeStaffChatsMap(parsed.staffChatsByUser, seed.staffChatsByUser)
    };
  }

  private loadOrInitializeDb(): VenusDatabase {
    if (fs.existsSync(this.dbPath)) {
      let loadError: unknown = null;
      try {
        const raw = fs.readFileSync(this.dbPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<VenusDatabase>;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.services)) {
          return this.normalizeLoadedDb(parsed);
        }
        loadError = new Error('Structure de base VENUS invalide (users/services manquants).');
      } catch (err) {
        loadError = err;
      }
      // Preserve the original failure instead of silently discarding it.
      const reason = loadError instanceof Error ? loadError.message : String(loadError);
      console.warn(`VENUS: base illisible (${reason}); sauvegarde puis réinitialisation.`);
      const backupPath = `${this.dbPath}.corrupt.${Date.now()}`;
      fs.renameSync(this.dbPath, backupPath);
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

  private isSessionExpired(sess: AuthSession): boolean {
    const createdMs = Date.parse(sess.createdAt);
    return Number.isNaN(createdMs) || Date.now() - createdMs > SESSION_MAX_AGE_MS;
  }

  /** Pure lookup: never prunes state. Use for GET/read handlers. */
  public peekActiveSessionUser(sessionId: string | undefined): UserAccount | null {
    if (!sessionId) return null;
    const sess = this.db.sessions.find((s) => s.id === sessionId);
    if (!sess || this.isSessionExpired(sess)) return null;
    return this.findUserById(sess.userId);
  }

  /** Explicit command-style resolution: prunes an expired session as part of authentication. */
  public resolveActiveSessionUser(sessionId: string | undefined): UserAccount | null {
    const user = this.peekActiveSessionUser(sessionId);
    if (!user && sessionId) {
      const sess = this.db.sessions.find((s) => s.id === sessionId);
      if (sess && this.isSessionExpired(sess)) this.deleteSession(sessionId);
    }
    return user;
  }

  public deleteSession(sessionId: string | undefined): void {
    if (!sessionId) return;
    this.db.sessions = this.db.sessions.filter((s) => s.id !== sessionId);
    this.save();
  }

  /** Immutable snapshot for read handlers; callers must use command methods to write. */
  public getServices(): ServiceDef[] {
    return cloneJson(this.db.services);
  }

  public buildWorkspaceSnapshot(user: UserAccount): WorkspaceSnapshot {
    return {
      currentUser: this.toSafeUser(user),
      doctors: this.listSafeUsers(),
      services: this.getServices(),
      archivedPatients: this.getArchivedPatients(),
      alerts: this.computeActiveAlerts(),
      dismissedCount: this.getDismissedAlertIds().size,
      whatsapp: this.getWhatsAppState(),
      staffConfig: this.getSafeStaffConfig(user.id)
    };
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

  /** Command seam: the store owns mutation + persistence for a single patient. */
  public updatePatient<T>(
    patientId: string,
    mutate: (patient: PatientRecord) => T
  ): { result: T; patient: PatientRecord } | null {
    const ctx = this.findPatientContext(patientId);
    if (!ctx) return null;
    const result = mutate(ctx.patient);
    this.save();
    return { result, patient: cloneJson(ctx.patient) };
  }

  public setPatientStatus(patientId: string, status: PatientRecord['status']): PatientRecord | null {
    return this.updatePatient(patientId, (patient) => {
      patient.status = status;
    })?.patient ?? null;
  }

  public addClinicalUpdate(
    patientId: string,
    entry: ClinicalUpdate,
    summaryOverride?: string
  ): ClinicalUpdate | null {
    return this.updatePatient(patientId, (patient) => {
      prependClinicalUpdate(patient, entry, summaryOverride);
      return entry;
    })?.result ?? null;
  }

  public updateClinicalUpdate(
    patientId: string,
    updateId: string,
    mutate: (entry: ClinicalUpdate) => void
  ): ClinicalUpdate | null {
    return this.updatePatient(patientId, (patient) => {
      const entry = patient.clinicalUpdates.find((u) => u.id === updateId);
      if (!entry) return null;
      mutate(entry);
      return entry;
    })?.result ?? null;
  }

  public deleteClinicalUpdate(patientId: string, updateId: string): boolean {
    const outcome = this.updatePatient(patientId, (patient) => {
      const before = patient.clinicalUpdates.length;
      patient.clinicalUpdates = patient.clinicalUpdates.filter((u) => u.id !== updateId);
      if (before === patient.clinicalUpdates.length) return false;
      const top = patient.clinicalUpdates[0];
      patient.updateNote = top?.note ?? '';
      patient.time = top?.time ?? '';
      return true;
    });
    return outcome?.result === true;
  }

  public addLabEntry(patientId: string, lab: LabEntry): LabEntry | null {
    return this.updatePatient(patientId, (patient) => {
      patient.labs.push(lab);
      return lab;
    })?.result ?? null;
  }

  public addImagingReport(patientId: string, report: PatientRecord['imaging'][number]): PatientRecord['imaging'][number] | null {
    return this.updatePatient(patientId, (patient) => {
      patient.imaging.unshift(report);
      return report;
    })?.result ?? null;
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
    return cloneJson(this.db.archivedPatients);
  }

  public deleteArchivedPatient(archiveId: string): boolean {
    const before = this.db.archivedPatients.length;
    this.db.archivedPatients = this.db.archivedPatients.filter((a) => a.id !== archiveId);
    if (this.db.archivedPatients.length === before) return false;
    this.save();
    return true;
  }

  /** Immutable snapshot for GET handlers. */
  public getWhatsAppState(): WhatsAppState {
    return cloneJson(this.db.whatsapp);
  }

  /** Store-owned WhatsApp mutation: one save boundary, no mutable handle leaks. */
  public updateWhatsApp(mutate: (wa: WhatsAppState) => void): WhatsAppState {
    mutate(this.db.whatsapp);
    this.save();
    return cloneJson(this.db.whatsapp);
  }

  /**
   * Atomically applies a WhatsApp queue decision: the queue item is removed only when
   * `apply` succeeds, and all changes are persisted in a single save.
   */
  public commitWhatsAppValidation<T>(
    queueId: string,
    apply: (wa: WhatsAppState) => T | null
  ): { result: T; whatsapp: WhatsAppState } | null {
    const wa = this.db.whatsapp;
    if (!wa.queue.some((q) => q.id === queueId)) return null;
    const result = apply(wa);
    if (result === null || result === undefined) return null;
    wa.queue = wa.queue.filter((q) => q.id !== queueId);
    this.save();
    return { result, whatsapp: cloneJson(wa) };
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

  public getStaffAiSettings(userId: string): { config: StaffAiConfig; systemPrompt: string } {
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
    const { config, systemPrompt } = this.getStaffAiSettings(userId);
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

  public saveStaffAiSettings(userId: string, config: StaffAiConfig, systemPrompt?: string): void {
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

  /** Read-only snapshot: returns cloned threads so callers cannot mutate canonical DB state. */
  public getUserStaffChats(userId: string): Readonly<Record<string, StaffChatMessage[]>> {
    return cloneJson(this.db.staffChatsByUser[userId] ?? {});
  }

  /** Returns or initializes a persisted chat thread array for writes. */
  public ensureUserStaffChatThread(userId: string, patientId: string): StaffChatMessage[] {
    const userChats = this.db.staffChatsByUser[userId] ?? (this.db.staffChatsByUser[userId] = {});
    return userChats[patientId] ?? (userChats[patientId] = []);
  }
}
