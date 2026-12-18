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
  WhatsAppState
} from '../shared/types.js';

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

export interface ClientState {
  authenticated: boolean;
  currentUser: SafeUserAccount | null;
  rememberedAccount: SafeUserAccount | null;
  doctors: SafeUserAccount[];
  authMode: 'quick' | 'login' | 'register';
  loginShowPwd: boolean;
  regShowPwd: boolean;
  loginRemember: boolean;
  loginNotice: string;

  services: ServiceDef[];
  archivedPatients: ArchivedPatient[];
  alerts: AlertItem[];
  dismissedCount: number;

  view: ActiveView;
  selectedServiceId: string;
  selectedPatientId: string;
  activeTab: PatientTab;
  newPatientDefaultServiceId: string | null;
  searchQuery: string;
  sidebarCollapsed: boolean;

  whatsapp: WhatsAppState;
  selectedQueueId: string | null;
  showRawText: boolean;

  staffConfig: SafeStaffAiConfig;
  staffPatientId: string;
  staffChats: Record<string, StaffChatMessage[]>;
  staffDraftAttachments: AttachmentItem[];
  staffSetupProvider: StaffProviderId;
  staffSetupShowKey: boolean;
  staffSetupError: string;
  staffBusy: boolean;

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

  modal: ModalKind;
  toastMessage: string;
  toastActionHtml: string;
}

const baseAi = defaultStaffAiConfig();

export const clientState: ClientState = {
  authenticated: false,
  currentUser: null,
  rememberedAccount: null,
  doctors: [],
  authMode: 'quick',
  loginShowPwd: false,
  regShowPwd: false,
  loginRemember: true,
  loginNotice: '',

  services: [],
  archivedPatients: [],
  alerts: [],
  dismissedCount: 0,

  view: 'home',
  selectedServiceId: 'reanimation',
  selectedPatientId: 'r1',
  activeTab: 'updates',
  newPatientDefaultServiceId: null,
  searchQuery: '',
  sidebarCollapsed: false,

  whatsapp: {
    connected: false,
    waStep: 'qr',
    discussions: [],
    queue: []
  },
  selectedQueueId: null,
  showRawText: false,

  staffConfig: {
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
  staffPatientId: 'r1',
  staffChats: {},
  staffDraftAttachments: [],
  staffSetupProvider: 'deepseek',
  staffSetupShowKey: false,
  staffSetupError: '',
  staffBusy: false,

  labGroupFilter: 'Tous',
  onlyAbnormal: false,
  imagingModalityFilter: 'Toutes',
  selectedImagingId: null,

  draftNoteHtml: '',
  draftAttachments: [],
  editingUpdateId: null,
  selectedNoteAuthor: '',
  noteAuthorError: '',
  previewAttachment: null,

  modal: null,
  toastMessage: '',
  toastActionHtml: ''
};

export function allPatientsFlat(): Array<{ service: ServiceDef; patient: PatientRecord }> {
  const list: Array<{ service: ServiceDef; patient: PatientRecord }> = [];
  for (const service of clientState.services) {
    for (const patient of service.patients) {
      list.push({ service, patient });
    }
  }
  return list;
}

export function getCurrentPatientContext(): { service: ServiceDef; patient: PatientRecord } | null {
  return allPatientsFlat().find((x) => x.patient.id === clientState.selectedPatientId) ?? null;
}

export function getCurrentUserName(): string {
  return (clientState.currentUser?.name || 'Dr MOUDENE Anas').trim();
}
