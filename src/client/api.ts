import type {
  AuthStateResponse,
  SafeStaffAiConfig,
  SafeUserAccount,
  StaffChatMessage,
  WhatsAppState,
  WorkspaceSnapshot
} from '../shared/types.js';

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const reqOptions = options ?? {};
  const response = await fetch(url, {
    ...reqOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(reqOptions.headers ?? {})
    }
  });
  let data = {} as T & { error?: string };
  try {
    data = (await response.json()) as T & { error?: string };
  } catch {
    data = {} as T & { error?: string };
  }
  if (!response.ok) {
    throw new Error(data.error || `Erreur serveur (${response.status})`);
  }
  return data;
}

export const api = {
  getAuthState: () => requestJson<AuthStateResponse>('/api/auth/state'),
  quickLogin: () => requestJson<{ user: SafeUserAccount }>('/api/auth/quick-login', { method: 'POST', body: '{}' }),
  login: (identifier: string, password: string, remember: boolean) =>
    requestJson<{ user: SafeUserAccount }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, remember })
    }),
  register: (name: string, role: string, username: string, password: string) =>
    requestJson<{ user: SafeUserAccount }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, role, username, password })
    }),
  lockSession: () => requestJson<{ ok: boolean }>('/api/auth/lock', { method: 'POST', body: '{}' }),
  logoutSession: () => requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST', body: '{}' }),

  getWorkspace: () => requestJson<WorkspaceSnapshot>('/api/workspace'),
  createPatient: (payload: Record<string, unknown>) =>
    requestJson<{ serviceId: string; patient: { id: string; name: string } }>('/api/patients', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  setPatientStatus: (patientId: string, status: string) =>
    requestJson('/api/patients/' + encodeURIComponent(patientId) + '/status', {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),
  transferPatient: (patientId: string, targetServiceId: string, targetRoom: string) =>
    requestJson<{ serviceId: string }>('/api/patients/' + encodeURIComponent(patientId) + '/transfer', {
      method: 'POST',
      body: JSON.stringify({ targetServiceId, targetRoom })
    }),
  dischargePatient: (patientId: string, reason: string, note: string) =>
    requestJson<{ serviceId: string }>('/api/patients/' + encodeURIComponent(patientId) + '/discharge', {
      method: 'POST',
      body: JSON.stringify({ reason, note })
    }),

  createClinicalUpdate: (patientId: string, payload: Record<string, unknown>) =>
    requestJson('/api/patients/' + encodeURIComponent(patientId) + '/updates', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  editClinicalUpdate: (patientId: string, updateId: string, payload: Record<string, unknown>) =>
    requestJson('/api/patients/' + encodeURIComponent(patientId) + '/updates/' + encodeURIComponent(updateId), {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),
  deleteClinicalUpdate: (patientId: string, updateId: string) =>
    requestJson('/api/patients/' + encodeURIComponent(patientId) + '/updates/' + encodeURIComponent(updateId), {
      method: 'DELETE'
    }),

  createLab: (patientId: string, label: string, values: Record<string, number>) =>
    requestJson('/api/patients/' + encodeURIComponent(patientId) + '/labs', {
      method: 'POST',
      body: JSON.stringify({ label, values })
    }),
  createImaging: (patientId: string, payload: Record<string, unknown>) =>
    requestJson<{ report: { id: string } }>('/api/patients/' + encodeURIComponent(patientId) + '/imaging', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  createAlert: (payload: Record<string, unknown>) =>
    requestJson('/api/alerts', { method: 'POST', body: JSON.stringify(payload) }),
  dismissAlert: (alertId: string) =>
    requestJson('/api/alerts/' + encodeURIComponent(alertId) + '/dismiss', { method: 'POST', body: '{}' }),
  restoreAlerts: () =>
    requestJson('/api/alerts/restore', { method: 'POST', body: '{}' }),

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
  editWhatsAppChats: () => requestJson<WhatsAppState>('/api/whatsapp/edit-chats', { method: 'POST', body: '{}' }),
  disconnectWhatsApp: () => requestJson<WhatsAppState>('/api/whatsapp/disconnect', { method: 'POST', body: '{}' }),
  simulateWhatsApp: () => requestJson('/api/whatsapp/simulate', { method: 'POST', body: '{}' }),
  validateWhatsAppItem: (queueId: string, payload: Record<string, unknown>) =>
    requestJson<{ serviceId: string; patient: { id: string; name: string } }>(
      '/api/whatsapp/queue/' + encodeURIComponent(queueId) + '/validate',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  rejectWhatsAppItem: (queueId: string) =>
    requestJson('/api/whatsapp/queue/' + encodeURIComponent(queueId), { method: 'DELETE' }),

  getStaffConfig: () =>
    requestJson<{ config: SafeStaffAiConfig; defaultPrompt: string }>('/api/staff/config'),
  saveStaffConfig: (payload: Record<string, unknown>) =>
    requestJson<{ config: SafeStaffAiConfig }>('/api/staff/config', {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  clearStaffKey: () =>
    requestJson<{ config: SafeStaffAiConfig }>('/api/staff/config/key', { method: 'DELETE' }),
  resetStaffPrompt: () =>
    requestJson<{ config: SafeStaffAiConfig }>('/api/staff/config/reset-prompt', { method: 'POST', body: '{}' }),
  getStaffChat: (patientId: string) =>
    requestJson<{ messages: StaffChatMessage[] }>('/api/staff/chat/' + encodeURIComponent(patientId)),
  sendStaffChat: (patientId: string, message: string, attachments: unknown[]) =>
    requestJson<{ messages: StaffChatMessage[] }>('/api/staff/chat/' + encodeURIComponent(patientId), {
      method: 'POST',
      body: JSON.stringify({ message, attachments })
    }),
  copyStaffReplyToJournal: (patientId: string, messageId: string) =>
    requestJson<{ serviceId: string; patientId: string }>(
      '/api/staff/chat/' + encodeURIComponent(patientId) + '/copy-to-journal',
      { method: 'POST', body: JSON.stringify({ messageId }) }
    )
};
