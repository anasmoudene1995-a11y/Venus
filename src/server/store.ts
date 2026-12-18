import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defaultStaffAiConfig } from '../shared/providers.js';
import type {
  AlertItem,
  AuthSession,
  PatientRecord,
  SafeStaffAiConfig,
  SafeUserAccount,
  ServiceDef,
  StaffAiConfig,
  StaffChatMessage,
  UserAccount
} from '../shared/types.js';
import { decryptSecret, encryptSecret, ensureMasterKey, maskApiKey } from './crypto.js';
import { createInitialDatabase, type VenusDatabase } from './seed.js';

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

  private loadOrInitializeDb(): VenusDatabase {
    if (fs.existsSync(this.dbPath)) {
      try {
        const raw = fs.readFileSync(this.dbPath, 'utf8');
        const parsed = JSON.parse(raw) as VenusDatabase;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.services)) {
          return parsed;
        }
      } catch {
        // Fall through to clean re-initialization if the file is unreadable.
      }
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

  public findUserById(userId: string): UserAccount | undefined {
    return this.db.users.find((u) => u.id === userId);
  }

  public findUserByIdentifier(identifier: string): UserAccount | undefined {
    const lower = identifier.trim().toLowerCase();
    return this.db.users.find(
      (u) => u.username.toLowerCase() === lower || u.name.toLowerCase() === lower
    );
  }

  public addOrUpdateUser(user: UserAccount): void {
    const idx = this.db.users.findIndex(
      (u) => u.username.toLowerCase() === user.username.toLowerCase()
    );
    if (idx >= 0) {
      this.db.users[idx] = user;
    } else {
      this.db.users.push(user);
    }
    this.save();
  }

  public getRememberedUser(): UserAccount | null {
    if (!this.db.rememberedUserId) return null;
    return this.findUserById(this.db.rememberedUserId) ?? null;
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

  public getSessionUser(sessionId: string | undefined): UserAccount | null {
    if (!sessionId) return null;
    const sess = this.db.sessions.find((s) => s.id === sessionId);
    if (!sess) return null;
    return this.findUserById(sess.userId) ?? null;
  }

  public deleteSession(sessionId: string | undefined): void {
    if (!sessionId) return;
    this.db.sessions = this.db.sessions.filter((s) => s.id !== sessionId);
    this.save();
  }

  public getServices(): ServiceDef[] {
    return this.db.services;
  }

  public findPatientContext(patientId: string): { service: ServiceDef; patient: PatientRecord } | null {
    for (const service of this.db.services) {
      const patient = service.patients.find((p) => p.id === patientId);
      if (patient) return { service, patient };
    }
    return null;
  }

  public getArchivedPatients() {
    return this.db.archivedPatients;
  }

  public getWhatsAppState() {
    return this.db.whatsapp;
  }

  public getCustomAlerts() {
    return this.db.customAlerts;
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

  public getUserStaffChats(userId: string): Record<string, StaffChatMessage[]> {
    if (!this.db.staffChatsByUser[userId]) {
      this.db.staffChatsByUser[userId] = {};
    }
    return this.db.staffChatsByUser[userId];
  }
}
