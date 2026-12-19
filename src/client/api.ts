import type {
  AlertMutationResponse,
  ApiErrorResponse,
  AttachmentItem,
  AuthStateResponse,
  AuthUserResponse,
  ClinicalUpdatePayload,
  ClinicalUpdateResponse,
  CreateAlertPayload,
  CreatePatientPayload,
  DischargePatientResponse,
  ImagingMutationResponse,
  ImagingReportPayload,
  LabMutationResponse,
  OkResponse,
  PatientMutationResponse,
  PatientStatus,
  PatientStatusResponse,
  StaffChatMessage,
  StaffChatResponse,
  StaffConfigPayload,
  StaffConfigQueryResponse,
  StaffConfigResponse,
  StaffJournalCopyResponse,
  ValidateWhatsAppPayload,
  WhatsAppHistoryResponse,
  WhatsAppQueueItem,
  WhatsAppRejectResponse,
  WhatsAppSimulateResponse,
  WhatsAppState,
  WhatsAppValidateResponse,
  WorkspaceSnapshot
} from '../shared/types.js';

export class ApiError extends Error {
  public readonly status: number;
  public readonly messages?: StaffChatMessage[];

  constructor(message: string, status: number, messages?: StaffChatMessage[]) {
    super(message);
    this.status = status;
    this.messages = messages;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function parseJsonPayload<T>(response: Response): Promise<T & ApiErrorResponse> {
  return response
    .json()
    .then((data) => data as T & ApiErrorResponse)
    .catch(() => {
      if (response.ok) {
        throw new ApiError('RÃƒÂ©ponse serveur invalide (JSON attendu).', response.status);
      }
      return {} as T & ApiErrorResponse;
    });
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const reqOptions = options ?? {};
  const response = await fetch(url, {
    ...reqOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(reqOptions.headers ?? {})
    }
  });
  const data = await parseJsonPayload<T>(response);
  if (response.status === 401) {
    unauthorizedHandler?.();
  }
  if (!response.ok) {
    throw new ApiError(data.error || `Erreur serveur (${response.status})`, response.status, data.messages);
  }
  return data;
}

export const api = {
  getAuthState: () => requestJson<AuthStateResponse>('/api/auth/state'),
  quickLogin: () => requestJson<AuthUserResponse>('/api/auth/quick-login', { method: 'POST', body: '{}' }),
  login: (identifier: string, password: string, remember: boolean) =>
    requestJson<AuthUserResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, remember })
    }),
  register: (name: string, role: string, username: string, password: string) =>
    requestJson<AuthUserResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, role, username, password })
    }),
  lockSession: () => requestJson<OkResponse>('/api/auth/lock', { method: 'POST', body: '{}' }),
  logoutSession: () => requestJson<OkResponse>('/api/auth/logout', { method: 'POST', body: '{}' }),

  getWorkspace: () => requestJson<WorkspaceSnapshot>('/api/workspace'),
  createPatient: (payload: CreatePatientPayload) =>
    requestJson<PatientMutationResponse>('/api/patients', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  setPatientStatus: (patientId: string, status: PatientStatus) =>
    requestJson<PatientStatusResponse>('/api/patients/' + encodeURIComponent(patientId) + '/status', {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),
  transferPatient: (patientId: string, targetServiceId: string, targetRoom: string) =>
    requestJson<PatientMutationResponse>('/api/patients/' + encodeURIComponent(patientId) + '/transfer', {
      method: 'POST',
      body: JSON.stringify({ targetServiceId, targetRoom })
    }),
  dischargePatient: (patientId: string, reason: string, note: string) =>
    requestJson<DischargePatientResponse>('/api/patients/' + encodeURIComponent(patientId) + '/discharge', {
      method: 'POST',
      body: JSON.stringify({ reason, note })
    }),
  deleteArchive: (archiveId: string) =>
    requestJson<OkResponse>('/api/archives/' + encodeURIComponent(archiveId), { method: 'DELETE' }),

  createClinicalUpdate: (patientId: string, payload: ClinicalUpdatePayload) =>
    requestJson<ClinicalUpdateResponse>('/api/patients/' + encodeURIComponent(patientId) + '/updates', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  editClinicalUpdate: (patientId: string, updateId: string, payload: Omit<ClinicalUpdatePayload, 'author'>) =>
    requestJson<ClinicalUpdateResponse>('/api/patients/' + encodeURIComponent(patientId) + '/updates/' + encodeURIComponent(updateId), {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  deleteClinicalUpdate: (patientId: string, updateId: string) =>
    requestJson<OkResponse>('/api/patients/' + encodeURIComponent(patientId) + '/updates/' + encodeURIComponent(updateId), {
      method: 'DELETE'
    }),

  createLab: (patientId: string, label: string, values: Record<string, number>) =>
    requestJson<LabMutationResponse>('/api/patients/' + encodeURIComponent(patientId) + '/labs', {
      method: 'POST',
      body: JSON.stringify({ label, values })
    }),
  createImaging: (patientId: string, payload: ImagingReportPayload) =>
    requestJson<ImagingMutationResponse>('/api/patients/' + encodeURIComponent(patientId) + '/imaging', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  createAlert: (payload: CreateAlertPayload) =>
    requestJson<AlertMutationResponse>('/api/alerts', { method: 'POST', body: JSON.stringify(payload) }),
  dismissAlert: (alertId: string) =>
    requestJson<OkResponse>('/api/alerts/' + encodeURIComponent(alertId) + '/dismiss', { method: 'POST', body: '{}' }),
  restoreAlerts: () =>
    requestJson<OkResponse>('/api/alerts/restore', { method: 'POST', body: '{}' }),

  getWhatsAppState: () => requestJson<WhatsAppState>('/api/whatsapp'),
  connectWhatsApp: () => requestJson<WhatsAppState>('/api/whatsapp/connect', { method: 'POST', body: '{}' }),
  refreshWhatsAppChats: () => requestJson<WhatsAppState>('/api/whatsapp/refresh-chats', { method: 'POST', body: '{}' }),
  syncWhatsAppHistory: () => requestJson<WhatsAppState>('/api/whatsapp/sync-history', { method: 'POST', body: '{}' }),
  getWhatsAppHistory: (jid?: string) =>
    requestJson<WhatsAppHistoryResponse>('/api/whatsapp/history' + (jid ? '?jid=' + encodeURIComponent(jid) : '')),
  extractWhatsAppMessage: (msgId: string) =>
    requestJson<{ item: WhatsAppQueueItem; method: string; valueCount: number; whatsapp: WhatsAppState }>(
      '/api/whatsapp/history/' + encodeURIComponent(msgId) + '/extract',
      { method: 'POST', body: '{}' }
    ),
  pairWhatsApp: () => requestJson<WhatsAppState>('/api/whatsapp/pair', { method: 'POST', body: '{}' }),
  saveWhatsAppDiscussions: (selectedIds: string[]) =>
    requestJson<WhatsAppState>('/api/whatsapp/discussions', {
      method: 'PUT',
      body: JSON.stringify({ selectedIds })
    }),
  confirmWhatsApp: (selectedIds: string[]) =>
    requestJson<WhatsAppState>('/api/whatsapp/confirm', {
      method: 'POST',
      body: JSON.stringify({ selectedIds })
    }),
  reopenWhatsAppChatSelection: () => requestJson<WhatsAppState>('/api/whatsapp/reopen-chats', { method: 'POST', body: '{}' }),
  disconnectWhatsApp: () => requestJson<WhatsAppState>('/api/whatsapp/disconnect', { method: 'POST', body: '{}' }),
  simulateWhatsApp: () => requestJson<WhatsAppSimulateResponse>('/api/whatsapp/simulate', { method: 'POST', body: '{}' }),
  validateWhatsAppItem: (queueId: string, payload: ValidateWhatsAppPayload) =>
    requestJson<WhatsAppValidateResponse>(
      '/api/whatsapp/queue/' + encodeURIComponent(queueId) + '/validate',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  rejectWhatsAppItem: (queueId: string) =>
    requestJson<WhatsAppRejectResponse>('/api/whatsapp/queue/' + encodeURIComponent(queueId), { method: 'DELETE' }),

  getStaffConfig: () =>
    requestJson<StaffConfigQueryResponse>('/api/staff/config'),
  saveStaffConfig: (payload: StaffConfigPayload) =>
    requestJson<StaffConfigResponse>('/api/staff/config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  clearStaffKey: () =>
    requestJson<StaffConfigResponse>('/api/staff/config/key', { method: 'DELETE' }),
  resetStaffPrompt: () =>
    requestJson<StaffConfigResponse>('/api/staff/config/reset-prompt', { method: 'POST', body: '{}' }),
  getStaffChat: (patientId: string) =>
    requestJson<StaffChatResponse>('/api/staff/chat/' + encodeURIComponent(patientId)),
  sendStaffChat: (patientId: string, message: string, attachments: AttachmentItem[]) =>
    requestJson<StaffChatResponse>('/api/staff/chat/' + encodeURIComponent(patientId), {
      method: 'POST',
      body: JSON.stringify({ message, attachments })
    }),
  copyStaffReplyToJournal: (patientId: string, messageId: string) =>
    requestJson<StaffJournalCopyResponse>(
      '/api/staff/chat/' + encodeURIComponent(patientId) + '/copy-to-journal',
      { method: 'POST', body: JSON.stringify({ messageId }) }
    )
};
