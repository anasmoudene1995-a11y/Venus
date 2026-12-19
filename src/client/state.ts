import { defaultStaffAiConfig } from '../shared/providers.js';
import type {
  AlertItem,
  ArchivedPatient,
  AttachmentItem,
  PatientRecord,
  SafeStaffAiConfig,
  SafeUserAccount,
  ServiceDef,
  StaffChatMessage,
  StaffProviderId,
  WhatsAppHistoryMessage,
  WhatsAppQueueItem,
  WhatsAppState
} from '../shared/types.js';

export type ActionHandler = (target: HTMLElement) => Promise<void> | void;
export type ActiveView = 'home' | 'service' | 'search' | 'patient' | 'whatsapp' | 'staff' | 'archives';
export type PatientTab = 'updates' | 'labs' | 'imaging';
export type ModalKind =
  | null
  | 'new_patient'
  | 'new_alert'
  | 'new_lab'
  | 'new_imaging'
  | 'transfer'
  | 'discharge'
  | 'preview_attachment'
  | 'staff_prompt';

const KNOWN_MODALS = new Set<Exclude<ModalKind, null>>([
  'new_patient',
  'new_alert',
  'new_lab',
  'new_imaging',
  'transfer',
  'discharge',
  'preview_attachment',
  'staff_prompt'
]);

export function parseModalKind(raw: string | undefined): ModalKind {
  if (!raw) return null;
  return KNOWN_MODALS.has(raw as Exclude<ModalKind, null>) ? (raw as Exclude<ModalKind, null>) : null;
}

export interface AuthViewState {
  authenticated: boolean;
  currentUser: SafeUserAccount | null;
  rememberedAccount: SafeUserAccount | null;
  doctors: SafeUserAccount[];
  authMode: 'quick' | 'login' | 'register';
  loginShowPwd: boolean;
  regShowPwd: boolean;
  loginRemember: boolean;
  loginNotice: string;
}

export interface WorkspaceViewState {
  services: ServiceDef[];
  archivedPatients: ArchivedPatient[];
  alerts: AlertItem[];
  dismissedCount: number;
}

export interface NavigationState {
  view: ActiveView;
  selectedServiceId: string;
  selectedPatientId: string;
  activeTab: PatientTab;
  newPatientDefaultServiceId: string | null;
  newPatientPrefill: { lastName: string; firstName: string; dx: string; sourceMsgId?: string } | null;
  searchQuery: string;
  sidebarCollapsed: boolean;
}

export interface WhatsAppViewState {
  data: WhatsAppState;
  history: WhatsAppHistoryMessage[];
  historySearchQuery: string;
  selectedQueueId: string | null;
  showRawText: boolean;
  /** Uncommitted edits keyed by queue item id; canonical queue data stays untouched until validation. */
  drafts: Record<string, Partial<WhatsAppQueueItem>>;
}

export interface StaffViewState {
  config: SafeStaffAiConfig;
  patientId: string;
  chats: Record<string, StaffChatMessage[]>;
  draftAttachments: AttachmentItem[];
  setupProvider: StaffProviderId;
  setupShowKey: boolean;
  setupError: string;
  busy: boolean;
}

export interface ClinicalEditorState {
  labGroupFilter: string;
  onlyAbnormal: boolean;
  imagingModalityFilter: string;
  selectedImagingId: string | null;
  draftNoteHtml: string;
  draftAttachments: AttachmentItem[];
  editingUpdateId: string | null;
  selectedNoteAuthor: string;
  noteAuthorError: string;
  previewAttachment: AttachmentItem | null;
}

export interface UiFeedbackState {
  modal: ModalKind;
  toastMessage: string;
  toastActionHtml: string;
}

export interface ClientState {
  auth: AuthViewState;
  workspace: WorkspaceViewState;
  nav: NavigationState;
  whatsapp: WhatsAppViewState;
  staff: StaffViewState;
  clinical: ClinicalEditorState;
  ui: UiFeedbackState;
}

const baseAi = defaultStaffAiConfig();

export function createInitialClientState(): ClientState {
  return {
    auth: {
      authenticated: false,
      currentUser: null,
      rememberedAccount: null,
      doctors: [],
      authMode: 'quick',
      loginShowPwd: false,
      regShowPwd: false,
      loginRemember: true,
      loginNotice: ''
    },
    workspace: {
      services: [],
      archivedPatients: [],
      alerts: [],
      dismissedCount: 0
    },
    nav: {
      view: 'home',
      selectedServiceId: 'reanimation',
      selectedPatientId: 'r1',
      activeTab: 'updates',
      newPatientDefaultServiceId: null,
      newPatientPrefill: null,
      searchQuery: '',
      sidebarCollapsed: false
    },
    whatsapp: {
      data: {
        connected: false,
        waStep: 'qr',
        discussions: [],
        queue: []
      },
      selectedQueueId: null,
      history: [],
      historySearchQuery: '',
      showRawText: false,
      drafts: {}
    },
    staff: {
      config: {
        configured: false,
        provider: baseAi.provider,
        model: baseAi.model,
        customModel: baseAi.customModel,
        hasApiKey: false,
        apiKeyMasked: '',
        baseUrl: baseAi.baseUrl,
        anonymize: true,
        systemPrompt: ''
      },
      patientId: 'r1',
      chats: {},
      draftAttachments: [],
      setupProvider: 'deepseek',
      setupShowKey: false,
      setupError: '',
      busy: false
    },
    clinical: {
      labGroupFilter: 'Tous',
      onlyAbnormal: false,
      imagingModalityFilter: 'Toutes',
      selectedImagingId: null,
      draftNoteHtml: '',
      draftAttachments: [],
      editingUpdateId: null,
      selectedNoteAuthor: '',
      noteAuthorError: '',
      previewAttachment: null
    },
    ui: {
      modal: null,
      toastMessage: '',
      toastActionHtml: ''
    }
  };
}

export const clientState: ClientState = createInitialClientState();

export function resetClientState(): void {
  Object.assign(clientState, createInitialClientState());
}

export function allPatientsFlat(): Array<{ service: ServiceDef; patient: PatientRecord }> {
  const list: Array<{ service: ServiceDef; patient: PatientRecord }> = [];
  for (const service of clientState.workspace.services) {
    for (const patient of service.patients) {
      list.push({ service, patient });
    }
  }
  return list;
}

export function getCurrentPatientContext(): { service: ServiceDef; patient: PatientRecord } | null {
  return allPatientsFlat().find((x) => x.patient.id === clientState.nav.selectedPatientId) ?? null;
}

/** Explicit display label; never falls back to a hardcoded clinician identity. */
export function getCurrentUserDisplayName(): string {
  return clientState.auth.currentUser?.name.trim() || 'Utilisateur VENUS';
}

/** Returns the selected queue item with uncommitted draft edits applied, without mutating canonical state. */
export function getDisplayQueueItem(id: string | null = clientState.whatsapp.selectedQueueId): WhatsAppQueueItem | null {
  const item = clientState.whatsapp.data.queue.find((q) => q.id === id) ?? clientState.whatsapp.data.queue[0];
  if (!item) return null;
  const draft = clientState.whatsapp.drafts[item.id];
  return draft ? { ...item, ...draft } : item;
}
