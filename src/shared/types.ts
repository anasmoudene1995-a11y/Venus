export type PatientStatus = 'critique' | 'vigilance' | 'stable';
export type SexCode = 'H' | 'F';
export type LabFlag = 'normal' | 'low' | 'high' | 'critical_low' | 'critical_high' | 'check';
export type LabSource = 'Manuel' | 'WhatsApp';
export type ImagingModality = 'TDM / Scanner' | 'Radiographie' | 'Échographie / ETT' | 'IRM';
export type StaffProviderId = 'deepseek' | 'gemini' | 'openai' | 'anthropic' | 'custom';
export type AlertSeverity = 'critique' | 'vigilance';
export type WhatsAppStep = 'qr' | 'select_chats' | 'ready';

export interface SafeUserAccount {
  id: string;
  name: string;
  shortGreeting: string;
  role: string;
  username: string;
}

export interface UserAccount extends SafeUserAccount {
  passwordHash: string;
}

export interface LabParamDef {
  code: string;
  name: string;
  short: string;
  unit: string;
  group: string;
  min: number;
  max: number;
  critLow: number;
  critHigh: number;
  decimals: number;
}

export interface LabEntry {
  id: string;
  label: string;
  source: LabSource;
  values: Record<string, number>;
}

export interface AttachmentItem {
  id: string;
  name: string;
  kind: string;
  mime: string;
  dataUrl: string;
}

export interface ClinicalUpdate {
  id: string;
  time: string;
  author: string;
  /** Stable session user id when the note was created in-app; legacy notes may omit it. */
  authorId?: string;
  note: string;
  noteHtml?: string;
  attachments: AttachmentItem[];
}

export interface ImagingReport {
  id: string;
  modality: ImagingModality;
  title: string;
  date: string;
  author: string;
  source: string;
  indication: string;
  findings: string;
  conclusion: string;
}

export interface PatientRecord {
  id: string;
  bed: string;
  name: string;
  age: number;
  sex: SexCode;
  weightKg?: number | null;
  allergies?: string;
  stayDay: string;
  status: PatientStatus;
  dx: string;
  alert: string | null;
  time: string;
  updateNote: string;
  labs: LabEntry[];
  clinicalUpdates: ClinicalUpdate[];
  imaging: ImagingReport[];
}

export interface ServiceDef {
  id: string;
  name: string;
  subtitle: string;
  showSubtitle: boolean;
  rooms: string[];
  patients: PatientRecord[];
}

export interface ArchivedPatient {
  id: string;
  serviceId: string;
  serviceName: string;
  dischargedAt: string;
  reason: string;
  patient: PatientRecord;
}

export interface CustomAlert {
  id: string;
  severity: AlertSeverity;
  patientName: string;
  location: string;
  message: string;
  time: string;
  serviceId: string;
  patientId: string;
}

export interface AlertItem {
  id: string;
  severity: AlertSeverity;
  title: string;
  location: string;
  message: string;
  time: string;
  targetType: 'patient' | 'whatsapp' | null;
  serviceId: string;
  patientId: string;
  queueId: string;
}

export interface WhatsAppDiscussion {
  id: string;
  name: string;
  type: string;
  subtitle: string;
  checked: boolean;
}

export interface WhatsAppParsedValue {
  code: string;
  name: string;
  value: string;
  unit: string;
  flag: LabFlag;
  converted: boolean;
}

export interface WhatsAppQueueItem {
  id: string;
  sourceMsgId?: string;
  fileType: 'PDF' | 'Image';
  filename: string;
  sender: string;
  caption: string;
  receivedAt: string;
  sampledLabel: string;
  detectedName: string;
  matchedServiceId: string | null;
  matchedPatientId: string;
  createNewMode: boolean;
  newLastName: string;
  newFirstName: string;
  newSex: SexCode;
  newAge: string;
  newStatus?: PatientStatus;
  newServiceId: string;
  newBed: string;
  newDx: string;
  rawExcerpt: string;
  values: WhatsAppParsedValue[];
}

export type WhatsAppBridgeStatus = 'disconnected' | 'connecting' | 'qr' | 'connected' | 'error';

export interface WhatsAppHistoryMessage {
  id: string;
  jid: string;
  chatName: string;
  sender: string;
  fromMe: boolean;
  timestamp: number;
  timeLabel: string;
  text: string;
  fileType: 'Texte' | 'PDF' | 'Image';
  filename: string;
  hasLabValues: boolean;
}

export interface WhatsAppHistoryResponse {
  messages: WhatsAppHistoryMessage[];
  total: number;
  syncing: boolean;
}

export interface WhatsAppState {
  connected: boolean;
  waStep: WhatsAppStep;
  discussions: WhatsAppDiscussion[];
  queue: WhatsAppQueueItem[];
  bridgeStatus?: WhatsAppBridgeStatus;
  qrDataUrl?: string | null;
  bridgeError?: string | null;
  connectedPhone?: string | null;
  connectedName?: string | null;
  historyCount?: number;
  historySyncing?: boolean;
}

export interface StaffAiConfig {
  configured: boolean;
  provider: StaffProviderId;
  model: string;
  customModel: string;
  apiKey: string;
  baseUrl: string;
  anonymize: boolean;
}

export interface SafeStaffAiConfig {
  configured: boolean;
  provider: StaffProviderId;
  model: string;
  customModel: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  baseUrl: string;
  anonymize: boolean;
  systemPrompt: string;
}

export interface StaffChatMessage {
  id: string;
  role: 'user' | 'ai';
  time: string;
  text: string;
  attachments?: AttachmentItem[];
}

export interface AuthSession {
  id: string;
  userId: string;
  createdAt: string;
}

export interface AuthStateResponse {
  authenticated: boolean;
  currentUser: SafeUserAccount | null;
  rememberedAccount: SafeUserAccount | null;
  accounts: SafeUserAccount[];
}

export interface AuthUserResponse {
  user: SafeUserAccount;
}

export interface ApiErrorResponse {
  error: string;
  messages?: StaffChatMessage[];
}

export interface WorkspaceSnapshot {
  currentUser: SafeUserAccount;
  doctors: SafeUserAccount[];
  services: ServiceDef[];
  archivedPatients: ArchivedPatient[];
  alerts: AlertItem[];
  dismissedCount: number;
  whatsapp: WhatsAppState;
  staffConfig: SafeStaffAiConfig;
}

export interface PatientStatusResponse {
  patient: PatientRecord;
}

export interface StaffConfigQueryResponse {
  config: SafeStaffAiConfig;
  defaultPrompt: string;
}

export interface StaffConfigResponse {
  config: SafeStaffAiConfig;
}

export interface StaffChatResponse {
  messages: StaffChatMessage[];
}

export interface StaffJournalCopyResponse {
  serviceId: string;
  patientId: string;
}

export interface OkResponse {
  ok: boolean;
}

export interface CreatePatientPayload {
  lastName: string;
  firstName: string;
  sex: SexCode;
  age: number;
  weightKg?: number;
  allergies?: string;
  status: PatientStatus;
  serviceId: string;
  bed: string;
  dx: string;
  whatsappMsgId?: string;
}

export interface PatientMutationResponse {
  serviceId: string;
  patient: PatientRecord;
}

export interface ClinicalUpdatePayload {
  author: string;
  note: string;
  noteHtml?: string;
  attachments: AttachmentItem[];
}

export interface ClinicalUpdateResponse {
  entry: ClinicalUpdate;
}

export interface LabMutationResponse {
  lab: LabEntry;
}

export interface ImagingReportPayload {
  modality: ImagingModality;
  title: string;
  date: string;
  author: string;
  indication: string;
  findings: string;
  conclusion: string;
}

export interface ImagingMutationResponse {
  report: ImagingReport;
}

export interface CreateAlertPayload {
  patientId: string;
  severity: AlertSeverity;
  message: string;
}

export interface AlertMutationResponse {
  alert: CustomAlert;
}

export interface ValidateWhatsAppPayload {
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
}

export interface WhatsAppValidateResponse {
  serviceId: string;
  patient: PatientRecord;
  whatsapp: WhatsAppState;
}

export interface WhatsAppRejectResponse {
  whatsapp: WhatsAppState;
}

export interface DischargePatientResponse {
  archived: ArchivedPatient;
  serviceId: string;
}

export interface WhatsAppSimulateResponse {
  item: WhatsAppQueueItem;
  whatsapp: WhatsAppState;
}

export interface StaffConfigPayload {
  provider: StaffProviderId;
  model: string;
  customModel: string;
  apiKey: string;
  baseUrl: string;
  anonymize: boolean;
  systemPrompt?: string;
}
