const SERVICE_ICONS = {
  urgences: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/><rect x="3" y="3" width="18" height="18" rx="3"/></svg>',
  reanimation: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>',
  etage1: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4"/></svg>',
  etage2: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M3 21h18M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M9 9h2m4 0h2m-8 4h2m4 0h2"/></svg>',
  usi: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12h6M12 9v6"/></svg>',
  maternite: '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 21s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.5-7 10-7 10z"/></svg>'
};

const state = {
  meta: {
    paramDefs: [],
    labGroups: ['Tous'],
    imagingModalities: ['Toutes']
  },
  services: [],
  activeAlerts: [],
  whatsapp: {
    status: 'disconnected',
    qrDataUrl: null,
    accountLabel: '',
    lastError: '',
    chats: [],
    allowedChatIds: []
  },
  waQueue: [],

  // UI Navigation
  view: 'home', // 'home' | 'patient' | 'whatsapp'
  selectedServiceId: 'reanimation',
  selectedPatientId: null,
  activeTab: 'updates', // 'updates' | 'labs' | 'imaging'
  expandedServices: new Set(['reanimation', 'urgences']),
  searchQuery: '',
  notifOpen: false,
  locked: false,

  // WhatsApp UI Flow (Étape 2)
  waStep: 'qr', // 'qr' | 'select_chats' | 'ready'
  draftAllowedChatIds: [],
  selectedQueueId: null,
  showRawText: false,
  isImportingFile: false,

  // Onglet Journal biologique
  labGroupFilter: 'Tous',
  onlyAbnormal: false,

  // Onglet Imagerie
  imagingModalityFilter: 'Toutes',
  selectedImagingId: null,

  // Brouillon Journal clinique
  draftNoteHtml: '',
  draftFiles: [], // { id, file, name, kind, mime, previewUrl }
  previewAttachment: null,

  // Modales & Toast
  modal: null, // null | 'new_patient' | 'new_lab' | 'new_imaging' | 'transfer' | 'preview_attachment'
  toastMessage: '',
  toastError: false
};

let savedEditorRange = null;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, isError = false) {
  state.toastMessage = msg;
  state.toastError = isError;
  renderWorkspace();
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => {
    state.toastMessage = '';
    state.toastError = false;
    renderWorkspace();
  }, 4000);
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erreur HTTP ${res.status}`);
  }
  return data;
}

function applyServerState(payload) {
  if (!payload) return;
  if (payload.meta) state.meta = payload.meta;
  if (Array.isArray(payload.services)) state.services = payload.services;
  if (Array.isArray(payload.activeAlerts)) state.activeAlerts = payload.activeAlerts;
  if (payload.whatsapp) applyWaStatus(payload.whatsapp, false);
  if (Array.isArray(payload.waQueue)) {
    state.waQueue = payload.waQueue;
    if (!state.selectedQueueId || !state.waQueue.some((q) => q.id === state.selectedQueueId)) {
      state.selectedQueueId = state.waQueue[0]?.id || null;
    }
  }
}

function applyWaStatus(wa, shouldRender = true) {
  const prevStatus = state.whatsapp.status;
  state.whatsapp = wa;

  if (wa.status === 'connected' && prevStatus !== 'connected') {
    state.draftAllowedChatIds = [...(wa.allowedChatIds || [])];
    if (state.waStep === 'qr') {
      state.waStep = (wa.allowedChatIds && wa.allowedChatIds.length > 0) ? 'ready' : 'select_chats';
    }
  } else if (wa.status === 'qr' && state.waStep !== 'ready') {
    state.waStep = 'qr';
  }

  if (shouldRender && state.view === 'whatsapp') {
    renderWorkspace();
  }
}

function paramMap() {
  return Object.fromEntries((state.meta.paramDefs || []).map((p) => [p.code, p]));
}

function getValueFlag(code, val) {
  const def = paramMap()[code];
  if (!def || val === undefined || val === null || val === '') return 'normal';
  const num = Number(val);
  if (Number.isNaN(num)) return 'normal';
  if (def.critHigh && num >= def.critHigh) return 'critical_high';
  if (def.critLow && num <= def.critLow) return 'critical_low';
  if (num > def.max) return 'high';
  if (num < def.min) return 'low';
  return 'normal';
}

function formatVal(code, val) {
  if (val === undefined || val === null || val === '') return '—';
  const def = paramMap()[code];
  const num = Number(val);
  if (Number.isNaN(num) || !def) return String(val);
  return num.toFixed(def.decimals).replace('.', ',');
}

function allPatientsFlat() {
  const list = [];
  for (const s of state.services) {
    for (const p of s.patients || []) {
      list.push({ service: s, patient: p });
    }
  }
  return list;
}

function getCurrentPatientContext() {
  return allPatientsFlat().find((x) => x.patient.id === state.selectedPatientId) || null;
}

function statusDotHtml(status) {
  if (status === 'critique') return '<span class="w-2 h-2 rounded-full bg-red-500 shrink-0"></span>';
  if (status === 'vigilance') return '<span class="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>';
  return '<span class="w-2 h-2 rounded-full bg-emerald-400 shrink-0"></span>';
}

function statusLabel(status) {
  if (status === 'critique') return 'Critique';
  if (status === 'vigilance') return 'Vigilance';
  return 'Stable';
}

function statusPillClasses(status) {
  if (status === 'critique') return 'bg-red-600/12 text-red-700 border-red-600/25';
  if (status === 'vigilance') return 'bg-amber-500/15 text-amber-800 border-amber-500/30';
  return 'bg-emerald-600/12 text-emerald-800 border-emerald-600/25';
}

function flagBadgeHtml(flag) {
  if (flag === 'critical_high' || flag === 'critical_low') {
    return `<span class="rounded px-1.5 py-0.5 text-xs font-bold bg-red-600 text-white">${flag === 'critical_high' ? 'CRITIQUE ↑↑' : 'CRITIQUE ↓↓'}</span>`;
  }
  if (flag === 'high' || flag === 'low') {
    return `<span class="rounded px-1.5 py-0.5 text-xs font-semibold bg-amber-500/20 text-amber-900">${flag === 'high' ? 'Haut ↑' : 'Bas ↓'}</span>`;
  }
  return `<span class="rounded px-1.5 py-0.5 text-xs font-medium" style="background-color: var(--card-subtle); color: var(--ink-muted);">Normal</span>`;
}

// ---- Navigation Actions ----

function goHome() {
  state.view = 'home';
  state.notifOpen = false;
  renderSidebar();
  renderWorkspace();
}

function toggleService(serviceId) {
  if (state.expandedServices.has(serviceId)) state.expandedServices.delete(serviceId);
  else state.expandedServices.add(serviceId);
  renderSidebar();
}

function selectPatient(serviceId, patientId, targetTab = 'updates') {
  state.view = 'patient';
  state.selectedServiceId = serviceId;
  state.selectedPatientId = patientId;
  state.activeTab = targetTab;
  state.expandedServices.add(serviceId);
  state.selectedImagingId = null;
  state.imagingModalityFilter = 'Toutes';
  state.draftNoteHtml = '';
  state.draftFiles = [];
  state.notifOpen = false;
  renderSidebar();
  renderWorkspace();
}

function handleSearch(q) {
  state.searchQuery = q.trim().toLowerCase();
  if (state.searchQuery) {
    state.services.forEach((srv) => {
      const matches = (srv.patients || []).some((p) =>
        (p.name + ' ' + p.bed + ' ' + p.dx).toLowerCase().includes(state.searchQuery)
      );
      if (matches) state.expandedServices.add(srv.id);
    });
  }
  renderSidebar();
}

function toggleNotifs(e) {
  if (e) e.stopPropagation();
  state.notifOpen = !state.notifOpen;
  renderWorkspace();
}

function toggleLockScreen(locked) {
  state.locked = locked;
  const root = document.getElementById('lock-root');
  if (!locked) {
    root.innerHTML = '';
    return;
  }
  root.innerHTML = `
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4" style="background-color: #3C5C37; color: #F4EFE6;">
      <div class="w-full max-w-sm rounded-3xl border p-8 text-center space-y-5 shadow-2xl" style="background-color: #2F4B2B; border-color: #4D6F47;">
        <img src="/assets/logo-venus-beige.png" alt="VENUS" class="w-36 mx-auto" />
        <div class="space-y-1">
          <div class="text-base font-bold">Session verrouillée</div>
          <div class="text-xs opacity-80">Dr MOUDENE Anas · Anesthésiste-Réanimateur</div>
        </div>
        <button
          type="button"
          onclick="toggleLockScreen(false)"
          class="w-full rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer hover:opacity-90"
          style="background-color: #F4EFE6; color: #24211D;"
        >
          Déverrouiller VENUS
        </button>
      </div>
    </div>
  `;
}

// ---- Sidebar Rendering ----

function renderSidebar() {
  const nav = document.getElementById('services-nav');
  const q = state.searchQuery;

  nav.innerHTML = state.services.map((srv) => {
    const filtered = q
      ? (srv.patients || []).filter((p) => (p.name + ' ' + p.bed + ' ' + p.dx).toLowerCase().includes(q))
      : (srv.patients || []);

    const isExpanded = state.expandedServices.has(srv.id);
    const subList = isExpanded
      ? `
        <div class="mt-1 ml-3 pl-2.5 border-l space-y-1 py-1" style="border-color: var(--sidebar-border);">
          ${
            filtered.length === 0
              ? '<div class="px-2 py-1.5 text-xs opacity-70">Aucun malade</div>'
              : filtered.map((p) => {
                  const active = state.view === 'patient' && state.selectedPatientId === p.id;
                  return `
                    <button
                      type="button"
                      onclick="selectPatient('${srv.id}', '${p.id}')"
                      class="w-full text-left rounded-lg px-2.5 py-2 transition-colors cursor-pointer flex items-center justify-between gap-2"
                      style="background-color: ${active ? 'var(--sidebar-surface)' : 'transparent'}; border: 1px solid ${active ? 'var(--sidebar-border)' : 'transparent'};"
                    >
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5 text-xs font-semibold truncate">
                          ${statusDotHtml(p.status)}
                          <span class="truncate">${escapeHtml(p.name)}</span>
                        </div>
                        <div class="text-xs opacity-75 truncate pl-3.5 tabular-nums">${escapeHtml(p.bed)} · ${p.age} ans</div>
                      </div>
                    </button>
                  `;
                }).join('')
          }
        </div>
      `
      : '';

    return `
      <div>
        <button
          type="button"
          onclick="toggleService('${srv.id}')"
          class="w-full rounded-lg px-3 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
          style="background-color: ${isExpanded ? 'var(--sidebar-surface)' : 'transparent'};"
        >
          <span class="flex items-center gap-2.5 min-w-0">
            <span class="opacity-85 shrink-0">${SERVICE_ICONS[srv.id] || ''}</span>
            <span class="min-w-0">
              <span class="block text-sm font-semibold truncate">${escapeHtml(srv.name)}</span>
              ${srv.showSubtitle ? `<span class="block text-xs opacity-75 truncate">${escapeHtml(srv.subtitle)}</span>` : ''}
            </span>
          </span>
          <span class="flex items-center gap-2 shrink-0">
            <span class="tabular-nums rounded-full px-2 py-0.5 text-xs font-semibold" style="background-color: var(--badge-bg); color: var(--badge-text);">
              ${(srv.patients || []).length}
            </span>
            <svg class="w-4 h-4 opacity-80 transition-transform duration-150 ${isExpanded ? 'rotate-90' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path d="m9 18 6-6-6-6"/>
            </svg>
          </span>
        </button>
        ${subList}
      </div>
    `;
  }).join('');
}

// ---- Home Header (Étape 1) ----

function renderTopHeaderBar() {
  const alerts = state.activeAlerts || [];
  const queueCount = state.waQueue.length;
  const waConnected = state.whatsapp.status === 'connected';

  return `
    <header class="space-y-4">
      <h1 class="text-2xl md:text-3xl font-bold tracking-tight" style="color: var(--ink);">
        Bonjour Dr ANAS
      </h1>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <!-- Left Actions: + Nouveau malade + Synchro WhatsApp -->
        <div class="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onclick="openModal('new_patient')"
            class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer transition-opacity hover:opacity-90"
            style="background-color: var(--accent); color: #FBF8F2;"
          >
            + Nouveau malade
          </button>

          <button
            type="button"
            onclick="openWhatsAppView()"
            class="rounded-xl border px-3.5 py-2 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-85"
            style="background-color: ${state.view === 'whatsapp' ? 'var(--accent)' : 'var(--card-bg)'}; border-color: ${state.view === 'whatsapp' ? 'var(--accent)' : 'var(--card-border)'}; color: ${state.view === 'whatsapp' ? '#FBF8F2' : 'var(--ink)'};"
          >
            <span class="w-2 h-2 rounded-full ${waConnected ? 'bg-emerald-500' : 'bg-amber-400'}"></span>
            <span>Synchro WhatsApp</span>
            ${
              queueCount > 0
                ? `<span class="tabular-nums rounded-full px-1.5 py-0.5 text-xs font-bold ${state.view === 'whatsapp' ? 'bg-white/20 text-white' : 'bg-emerald-600/15 text-emerald-800'}">${queueCount}</span>`
                : ''
            }
          </button>
        </div>

        <!-- Far Right: Alertes biologiques -->
        <div class="relative">
          <button
            type="button"
            onclick="toggleNotifs(event)"
            class="rounded-xl border px-3.5 py-2 text-xs font-semibold flex items-center gap-2 cursor-pointer transition-opacity hover:opacity-85"
            style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);"
          >
            <svg class="w-4 h-4 text-red-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
            </svg>
            <span>Alertes biologiques</span>
            <span class="tabular-nums rounded-full px-2 py-0.5 text-xs font-bold bg-red-600 text-white">${alerts.length}</span>
          </button>

          ${
            state.notifOpen
              ? `
                <div
                  onclick="event.stopPropagation()"
                  class="absolute right-0 mt-2 w-96 max-w-[90vw] rounded-2xl border shadow-2xl overflow-hidden z-30"
                  style="background-color: var(--card-bg); border-color: var(--card-border);"
                >
                  <div class="px-4 py-3 border-b flex items-center justify-between" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                    <span class="text-xs font-bold">Alertes biologiques actives (${alerts.length})</span>
                    <button type="button" onclick="toggleNotifs(event)" class="text-xs underline cursor-pointer" style="color: var(--ink-muted);">Fermer</button>
                  </div>
                  <div class="max-h-80 overflow-y-auto divide-y" style="border-color: var(--card-border);">
                    ${
                      alerts.length === 0
                        ? '<div class="p-4 text-center text-xs" style="color: var(--ink-muted);">Aucune alerte active</div>'
                        : alerts.map((a) => `
                            <button
                              type="button"
                              onclick="selectPatient('${a.serviceId}', '${a.patientId}', 'labs')"
                              class="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#F3ECE0]"
                            >
                              <div class="min-w-0">
                                <div class="text-xs font-semibold truncate">${escapeHtml(a.patientName)}</div>
                                <div class="text-xs truncate" style="color: var(--ink-muted);">${escapeHtml(a.serviceName)} · ${escapeHtml(a.bed)}</div>
                              </div>
                              <span class="text-xs font-bold tabular-nums shrink-0 ${a.status === 'critique' ? 'text-red-600' : 'text-amber-700'}">
                                ${escapeHtml(a.alert)}
                              </span>
                            </button>
                          `).join('')
                    }
                  </div>
                </div>
              `
              : ''
          }
        </div>
      </div>
    </header>
  `;
}

// ---- WhatsApp View (Étape 2 : QR -> Discussions -> File à valider) ----

async function openWhatsAppView() {
  state.view = 'whatsapp';
  state.notifOpen = false;
  if (state.whatsapp.status === 'connected') {
    state.draftAllowedChatIds = [...(state.whatsapp.allowedChatIds || [])];
    state.waStep = (state.whatsapp.allowedChatIds && state.whatsapp.allowedChatIds.length > 0) ? 'ready' : 'select_chats';
  } else {
    state.waStep = 'qr';
    if (state.whatsapp.status === 'disconnected') {
      connectWhatsApp();
    }
  }
  renderSidebar();
  renderWorkspace();
}

async function connectWhatsApp() {
  try {
    state.waStep = 'qr';
    const wa = await apiJson('/api/whatsapp/connect', { method: 'POST' });
    applyWaStatus(wa, true);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function refreshWaChats() {
  try {
    const wa = await apiJson('/api/whatsapp/refresh-chats', { method: 'POST' });
    applyWaStatus(wa, true);
    showToast('Liste des discussions mise à jour.');
  } catch (err) {
    showToast(err.message, true);
  }
}

async function disconnectWhatsApp() {
  try {
    const wa = await apiJson('/api/whatsapp/disconnect', { method: 'POST' });
    state.waStep = 'qr';
    applyWaStatus(wa, true);
    showToast('Session WhatsApp déconnectée.');
  } catch (err) {
    showToast(err.message, true);
  }
}

function toggleDraftChat(chatId) {
  if (state.draftAllowedChatIds.includes(chatId)) {
    state.draftAllowedChatIds = state.draftAllowedChatIds.filter((id) => id !== chatId);
  } else {
    state.draftAllowedChatIds.push(chatId);
  }
  renderWorkspace();
}

async function saveAllowedChats() {
  try {
    const wa = await apiJson('/api/whatsapp/chats', {
      method: 'POST',
      body: JSON.stringify({ allowedChatIds: state.draftAllowedChatIds })
    });
    state.waStep = 'ready';
    applyWaStatus(wa, false);
    showToast(`Surveillance activée sur ${state.draftAllowedChatIds.length} discussion(s).`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function handleLocalLabImport(fileList) {
  if (!fileList || fileList.length === 0) return;
  const file = fileList[0];
  state.isImportingFile = true;
  renderWorkspace();

  try {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('caption', file.name);
    const res = await fetch('/api/whatsapp/import-file', { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Import impossible.');

    state.waQueue = data.waQueue || state.waQueue;
    state.selectedQueueId = data.item?.id || state.waQueue[0]?.id || null;
    state.waStep = 'ready';
    state.isImportingFile = false;
    showToast(`Bilan « ${file.name} » analysé (${data.item?.values?.length || 0} paramètres extraits).`);
  } catch (err) {
    state.isImportingFile = false;
    showToast(err.message, true);
  }
}

async function simulateIncomingWhatsApp() {
  try {
    const data = await apiJson('/api/whatsapp/simulate', { method: 'POST' });
    state.waQueue = data.waQueue || state.waQueue;
    state.selectedQueueId = data.item?.id || state.waQueue[0]?.id || null;
    state.waStep = 'ready';
    showToast('Nouveau bilan simulé ajouté dans la file à valider.');
  } catch (err) {
    showToast(err.message, true);
  }
}

function getActiveQueueItem() {
  return state.waQueue.find((q) => q.id === state.selectedQueueId) || state.waQueue[0] || null;
}

function selectQueueItem(id) {
  state.selectedQueueId = id;
  state.showRawText = false;
  renderWorkspace();
}

function updateQueueItemLocal(queueId, patch, rerender = false) {
  const item = state.waQueue.find((q) => q.id === queueId);
  if (!item) return;
  Object.assign(item, patch);
  if (rerender) renderWorkspace();
}

function setMatchPatient(queueId, patientId) {
  const item = state.waQueue.find((q) => q.id === queueId);
  if (!item) return;
  if (patientId === '__new__') {
    item.createNewMode = true;
    item.matchedPatientId = '';
  } else {
    item.createNewMode = false;
    item.matchedPatientId = patientId;
    const found = allPatientsFlat().find((x) => x.patient.id === patientId);
    if (found) item.matchedServiceId = found.service.id;
  }
  renderWorkspace();
}

function updateNewPatientField(queueId, field, value) {
  const item = state.waQueue.find((q) => q.id === queueId);
  if (!item) return;
  item[field] = value;
  if (field === 'newServiceId') {
    const srv = state.services.find((s) => s.id === value);
    if (srv && srv.rooms.length > 0) item.newBed = srv.rooms[0];
    renderWorkspace();
  }
}

function updateQueueValue(queueId, idx, val) {
  const item = state.waQueue.find((q) => q.id === queueId);
  if (!item || !item.values[idx]) return;
  item.values[idx].value = val;
}

async function validateQueueItem(queueId) {
  const item = state.waQueue.find((q) => q.id === queueId);
  if (!item) return;
  try {
    const data = await apiJson(`/api/whatsapp/queue/${queueId}/validate`, {
      method: 'POST',
      body: JSON.stringify(item)
    });
    applyServerState(data.state);
    renderSidebar();
    showToast(`Bilan enregistré dans le dossier de ${data.patient.name}.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function rejectQueueItem(queueId) {
  try {
    const data = await apiJson(`/api/whatsapp/queue/${queueId}`, { method: 'DELETE' });
    state.waQueue = data.waQueue || [];
    state.selectedQueueId = state.waQueue[0]?.id || null;
    showToast('Message retiré de la file.');
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderWhatsAppView() {
  const wa = state.whatsapp;

  const stepBar = `
    <div class="rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex flex-wrap items-center gap-2">
        <span class="rounded-full px-2.5 py-1 font-semibold" style="background-color: ${state.waStep === 'qr' ? 'var(--accent)' : 'var(--card-subtle)'}; color: ${state.waStep === 'qr' ? '#FBF8F2' : 'var(--ink)'};">
          1. Connexion WhatsApp (QR)
        </span>
        <span style="color: var(--ink-muted);">→</span>
        <span class="rounded-full px-2.5 py-1 font-semibold" style="background-color: ${state.waStep === 'select_chats' ? 'var(--accent)' : 'var(--card-subtle)'}; color: ${state.waStep === 'select_chats' ? '#FBF8F2' : 'var(--ink)'};">
          2. Choix des discussions
        </span>
        <span style="color: var(--ink-muted);">→</span>
        <span class="rounded-full px-2.5 py-1 font-semibold" style="background-color: ${state.waStep === 'ready' ? 'var(--accent)' : 'var(--card-subtle)'}; color: ${state.waStep === 'ready' ? '#FBF8F2' : 'var(--ink)'};">
          3. File à valider (${state.waQueue.length})
        </span>
      </div>

      <button type="button" onclick="goHome()" class="font-semibold underline cursor-pointer" style="color: var(--ink-muted);">
        ← Retour au Journal clinique
      </button>
    </div>
  `;

  // Hidden local PDF/Photo input for direct OCR testing
  const hiddenImportInput = `<input id="wa-import-input" type="file" accept=".pdf,image/*" class="hidden" onchange="handleLocalLabImport(this.files)" />`;

  // STEP 1: QR CODE FIRST
  if (state.waStep === 'qr') {
    const qrBody = wa.qrDataUrl
      ? `<img src="${wa.qrDataUrl}" alt="QR Code WhatsApp" class="w-52 h-52 rounded-xl border p-2 bg-white mx-auto" style="border-color: var(--card-border);" />`
      : wa.status === 'connecting'
        ? `<div class="w-52 h-52 rounded-xl border mx-auto flex flex-col items-center justify-center p-4 text-xs space-y-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
             <div class="font-bold">Génération du QR code…</div>
             <div style="color: var(--ink-muted);">Connexion aux serveurs WhatsApp Web en cours</div>
           </div>`
        : `<div class="w-52 h-52 rounded-xl border mx-auto flex flex-col items-center justify-center p-4 text-xs space-y-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
             <div class="font-bold">Session non connectée</div>
             <div style="color: var(--ink-muted);">Cliquez ci-dessous pour générer le QR code</div>
           </div>`;

    return `
      ${hiddenImportInput}
      <div class="space-y-4">
        ${stepBar}
        <div class="rounded-2xl border p-6 md:p-8 max-w-2xl mx-auto text-center space-y-5" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="space-y-1.5">
            <h2 class="text-lg font-bold">Connecter votre WhatsApp personnel</h2>
            <p class="text-xs" style="color: var(--ink-muted);">
              Ouvrez WhatsApp sur votre téléphone → <strong>Appareils connectés</strong> → <strong>Connecter un appareil</strong> et scannez ce QR code.
            </p>
          </div>

          ${qrBody}

          ${wa.lastError ? `<div class="rounded-xl border px-3.5 py-2 text-xs text-red-700 bg-red-600/10 border-red-600/25">${escapeHtml(wa.lastError)}</div>` : ''}

          <div class="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onclick="connectWhatsApp()"
              class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
              style="background-color: var(--accent); color: #FBF8F2;"
            >
              ${wa.qrDataUrl ? 'Rafraîchir le QR code' : 'Générer le QR code WhatsApp'}
            </button>

            <button
              type="button"
              onclick="document.getElementById('wa-import-input').click()"
              class="rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer"
              style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink);"
            >
              ${state.isImportingFile ? 'Extraction OCR en cours…' : 'Importer un bilan PDF / Photo local'}
            </button>

            ${
              state.waQueue.length > 0
                ? `<button type="button" onclick="state.waStep='ready'; renderWorkspace();" class="rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: #3C5C37; color: #F4EFE6; border-color: #3C5C37;">Voir la file (${state.waQueue.length})</button>`
                : ''
            }
          </div>

          <p class="text-[11px]" style="color: var(--ink-muted);">
            Connexion locale directe en lecture seule · Aucun message n’est envoyé depuis VENUS.
          </p>
        </div>
      </div>
    `;
  }

  // STEP 2: SELECT DISCUSSIONS
  if (state.waStep === 'select_chats') {
    const chats = wa.chats || [];
    const selectedCount = state.draftAllowedChatIds.length;

    return `
      ${hiddenImportInput}
      <div class="space-y-4">
        ${stepBar}
        <div class="rounded-2xl border p-6 space-y-5" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div>
              <span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-600/15 text-emerald-900 mb-2">
                WhatsApp connecté (${escapeHtml(wa.accountLabel || 'Appareil lié')})
              </span>
              <h2 class="text-lg font-bold">Choisir les discussions fournisseurs de bilans</h2>
              <p class="text-xs mt-1" style="color: var(--ink-muted);">
                Cochez uniquement les groupes ou discussions dont VENUS doit extraire les bilans PDF et photos.
              </p>
            </div>

            <div class="flex items-center gap-2">
              <button type="button" onclick="refreshWaChats()" class="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                Rafraîchir la liste
              </button>
              <button type="button" onclick="disconnectWhatsApp()" class="rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink-muted);">
                Déconnecter
              </button>
            </div>
          </div>

          ${
            chats.length === 0
              ? `<div class="rounded-xl border p-6 text-center text-xs space-y-2" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink-muted);">
                   <div class="font-bold" style="color: var(--ink);">Aucune discussion détectée pour l’instant</div>
                   <p>Cliquez sur « Rafraîchir la liste » ou attendez quelques secondes que WhatsApp synchronise vos groupes.</p>
                 </div>`
              : `<div class="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                   ${chats.map((c) => {
                     const checked = state.draftAllowedChatIds.includes(c.id);
                     return `
                       <label
                         class="rounded-xl border p-3.5 flex items-start gap-3 cursor-pointer transition-colors"
                         style="background-color: ${checked ? 'var(--card-subtle)' : 'var(--canvas-bg)'}; border-color: ${checked ? 'var(--accent)' : 'var(--card-border)'};"
                       >
                         <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleDraftChat('${escapeHtml(c.id)}')" class="mt-0.5 rounded accent-[#3C5C37] cursor-pointer" />
                         <div class="min-w-0 flex-1">
                           <div class="flex items-center justify-between gap-2">
                             <span class="font-bold text-xs truncate">${escapeHtml(c.name)}</span>
                             <span class="rounded px-2 py-0.5 text-[11px] font-semibold" style="background-color: var(--card-bg); color: var(--ink-muted);">${c.type === 'groupe' ? 'Groupe' : 'Discussion'}</span>
                           </div>
                           <div class="text-[11px] mt-0.5 truncate" style="color: var(--ink-muted);">${escapeHtml(c.subtitle || '')}</div>
                         </div>
                       </label>
                     `;
                   }).join('')}
                 </div>`
          }

          <div class="pt-3 border-t flex flex-wrap items-center justify-between gap-3" style="border-color: var(--card-border);">
            <button type="button" onclick="state.waStep='ready'; renderWorkspace();" class="text-xs font-semibold underline cursor-pointer" style="color: var(--ink-muted);">
              Aller directement à la file (${state.waQueue.length})
            </button>
            <button type="button" onclick="saveAllowedChats()" class="rounded-xl px-5 py-2.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
              Activer la surveillance (${selectedCount} sélectionnée${selectedCount > 1 ? 's' : ''}) →
            </button>
          </div>
        </div>
      </div>
    `;
  }

  // STEP 3: VALIDATION QUEUE
  const item = getActiveQueueItem();
  const patientsFlat = allPatientsFlat();
  const activeCount = (wa.allowedChatIds || []).length;

  const topControlsHtml = `
    ${hiddenImportInput}
    ${stepBar}
    <div class="rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="flex flex-wrap items-center gap-2">
        <span class="rounded-full px-2.5 py-1 font-semibold ${wa.status === 'connected' ? 'bg-emerald-600/15 text-emerald-900' : 'bg-amber-500/15 text-amber-900'}">
          ${wa.status === 'connected' ? `WhatsApp connecté · ${activeCount} discussion(s) surveillée(s)` : 'WhatsApp non connecté (import local & simulation actifs)'}
        </span>
        ${
          wa.status === 'connected'
            ? `<button type="button" onclick="state.draftAllowedChatIds=[...(state.whatsapp.allowedChatIds||[])]; state.waStep='select_chats'; renderWorkspace();" class="rounded-xl border px-3 py-1.5 font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">Changer les discussions</button>
               <button type="button" onclick="disconnectWhatsApp()" class="rounded-xl border px-3 py-1.5 font-medium cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink-muted);">Déconnecter</button>`
            : `<button type="button" onclick="connectWhatsApp()" class="rounded-xl border px-3 py-1.5 font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">Scanner QR WhatsApp</button>`
        }
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button type="button" onclick="document.getElementById('wa-import-input').click()" class="rounded-xl border px-3 py-1.5 font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          ${state.isImportingFile ? 'Extraction en cours…' : '+ Importer PDF / Photo'}
        </button>
        <button type="button" onclick="simulateIncomingWhatsApp()" class="rounded-xl border px-3 py-1.5 font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
          + Simuler réception
        </button>
      </div>
    </div>
  `;

  if (state.waQueue.length === 0 || !item) {
    return `
      <div class="space-y-4">
        ${topControlsHtml}
        <div class="rounded-2xl border border-dashed p-10 text-center space-y-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="text-base font-bold">Aucun bilan en attente de validation</div>
          <p class="text-xs" style="color: var(--ink-muted);">
            Les prochains PDF et photos envoyés dans vos discussions surveillées (ou importés manuellement) apparaîtront ici.
          </p>
          <div class="flex flex-wrap items-center justify-center gap-2">
            <button type="button" onclick="document.getElementById('wa-import-input').click()" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
              + Importer un PDF ou une photo
            </button>
            <button type="button" onclick="simulateIncomingWhatsApp()" class="rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
              + Simuler un bilan WhatsApp
            </button>
          </div>
        </div>
      </div>
    `;
  }

  const matchedSrv = state.services.find((s) => s.id === item.matchedServiceId);
  const matchedPat = matchedSrv ? (matchedSrv.patients || []).find((p) => p.id === item.matchedPatientId) : null;
  const newSrvObj = state.services.find((s) => s.id === item.newServiceId) || state.services[0];

  return `
    <div class="space-y-4">
      ${topControlsHtml}

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- Left column: Incoming Queue List -->
        <div class="lg:col-span-4 space-y-2.5">
          <div class="text-xs font-bold uppercase tracking-wider px-1" style="color: var(--ink-muted);">
            Messages reçus (${state.waQueue.length})
          </div>
          ${state.waQueue.map((qItem) => {
            const active = qItem.id === item.id;
            const isRecognized = Boolean(qItem.matchedPatientId) && !qItem.createNewMode;
            return `
              <button
                type="button"
                onclick="selectQueueItem('${qItem.id}')"
                class="w-full rounded-2xl border p-3.5 text-left cursor-pointer transition-all space-y-2"
                style="background-color: var(--card-bg); border-color: ${active ? 'var(--accent)' : 'var(--card-border)'}; box-shadow: ${active ? '0 0 0 1px var(--accent)' : 'none'};"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="rounded-md px-2 py-0.5 text-xs font-bold" style="background-color: var(--card-subtle);">${escapeHtml(qItem.fileType)}</span>
                  <span class="text-xs tabular-nums" style="color: var(--ink-muted);">${escapeHtml(qItem.receivedAt)}</span>
                </div>
                <div class="font-bold text-xs truncate">${escapeHtml(qItem.filename)}</div>
                <div class="text-xs truncate" style="color: var(--ink-muted);">${escapeHtml(qItem.sender)}</div>
                <div>
                  ${
                    isRecognized
                      ? `<span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold bg-emerald-600/12 text-emerald-800">Malade reconnu · ${escapeHtml(qItem.detectedName)}</span>`
                      : `<span class="inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold bg-amber-500/20 text-amber-900">Nouveau malade · ${escapeHtml(qItem.detectedName)}</span>`
                  }
                </div>
              </button>
            `;
          }).join('')}
        </div>

        <!-- Right column: Assignment & Extracted Parameters -->
        <div class="lg:col-span-8 rounded-2xl border p-5 space-y-5" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="rounded-xl border p-4 space-y-3" style="background-color: var(--card-subtle); border-color: var(--card-border);">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div class="text-xs font-bold uppercase tracking-wider" style="color: var(--ink-muted);">Attribution au dossier malade</div>
                <div class="text-xs mt-0.5">
                  Identité détectée : <strong>${escapeHtml(item.detectedName)}</strong> · Prélèvement : <strong>${escapeHtml(item.sampledLabel)}</strong>
                </div>
              </div>
              ${
                matchedPat && !item.createNewMode
                  ? `<span class="rounded-full px-3 py-1 text-xs font-semibold bg-emerald-600/15 text-emerald-900">Présent dans VENUS (${escapeHtml(matchedSrv.name)} · ${escapeHtml(matchedPat.bed)})</span>`
                  : `<span class="rounded-full px-3 py-1 text-xs font-semibold bg-amber-500/20 text-amber-900">Absent de la base — Choisir ou créer</span>`
              }
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <select
                onchange="setMatchPatient('${item.id}', this.value)"
                class="flex-1 min-w-[220px] rounded-xl border px-3 py-2 text-xs font-medium"
                style="background-color: var(--card-bg); border-color: var(--card-border);"
              >
                <option value="">— Associer à un malade existant —</option>
                ${patientsFlat.map(({ service, patient }) => `
                  <option value="${patient.id}" ${!item.createNewMode && item.matchedPatientId === patient.id ? 'selected' : ''}>
                    ${escapeHtml(service.name)} · ${escapeHtml(patient.bed)} — ${escapeHtml(patient.name)} (${patient.age} ans)
                  </option>
                `).join('')}
                <option value="__new__" ${item.createNewMode ? 'selected' : ''}>+ Ajouter comme nouveau malade…</option>
              </select>

              <button
                type="button"
                onclick="setMatchPatient('${item.id}', '__new__')"
                class="rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer"
                style="background-color: ${item.createNewMode ? 'var(--accent)' : 'var(--card-bg)'}; border-color: ${item.createNewMode ? 'var(--accent)' : 'var(--card-border)'}; color: ${item.createNewMode ? '#FBF8F2' : 'var(--ink)'};"
              >
                + Nouveau malade
              </button>
            </div>

            ${
              item.createNewMode
                ? `
                  <div class="rounded-xl border p-3.5 space-y-3 mt-2" style="background-color: var(--card-bg); border-color: var(--card-border);">
                    <div class="text-xs font-bold">Création rapide du nouveau malade</div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div>
                        <label class="block mb-1" style="color: var(--ink-muted);">Nom *</label>
                        <input type="text" value="${escapeHtml(item.newLastName)}" oninput="updateNewPatientField('${item.id}', 'newLastName', this.value)" class="w-full rounded-lg border px-2.5 py-1.5 uppercase" style="border-color: var(--card-border); background-color: var(--canvas-bg);" />
                      </div>
                      <div>
                        <label class="block mb-1" style="color: var(--ink-muted);">Prénom *</label>
                        <input type="text" value="${escapeHtml(item.newFirstName)}" oninput="updateNewPatientField('${item.id}', 'newFirstName', this.value)" class="w-full rounded-lg border px-2.5 py-1.5" style="border-color: var(--card-border); background-color: var(--canvas-bg);" />
                      </div>
                      <div>
                        <label class="block mb-1" style="color: var(--ink-muted);">Sexe</label>
                        <select onchange="updateNewPatientField('${item.id}', 'newSex', this.value)" class="w-full rounded-lg border px-2.5 py-1.5" style="border-color: var(--card-border); background-color: var(--canvas-bg);">
                          <option value="H" ${item.newSex === 'H' ? 'selected' : ''}>Homme</option>
                          <option value="F" ${item.newSex === 'F' ? 'selected' : ''}>Femme</option>
                        </select>
                      </div>
                      <div>
                        <label class="block mb-1" style="color: var(--ink-muted);">Âge</label>
                        <input type="number" value="${escapeHtml(item.newAge)}" oninput="updateNewPatientField('${item.id}', 'newAge', this.value)" class="w-full rounded-lg border px-2.5 py-1.5 tabular-nums" style="border-color: var(--card-border); background-color: var(--canvas-bg);" />
                      </div>
                      <div class="sm:col-span-2">
                        <label class="block mb-1" style="color: var(--ink-muted);">Service *</label>
                        <select onchange="updateNewPatientField('${item.id}', 'newServiceId', this.value)" class="w-full rounded-lg border px-2.5 py-1.5" style="border-color: var(--card-border); background-color: var(--canvas-bg);">
                          ${state.services.map((s) => `<option value="${s.id}" ${item.newServiceId === s.id ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.subtitle)})</option>`).join('')}
                        </select>
                      </div>
                      <div class="sm:col-span-2">
                        <label class="block mb-1" style="color: var(--ink-muted);">Salle / Box / Chambre *</label>
                        <select onchange="updateNewPatientField('${item.id}', 'newBed', this.value)" class="w-full rounded-lg border px-2.5 py-1.5" style="border-color: var(--card-border); background-color: var(--canvas-bg);">
                          ${(newSrvObj?.rooms || []).map((rm) => `<option value="${escapeHtml(rm)}" ${item.newBed === rm ? 'selected' : ''}>${escapeHtml(rm)}</option>`).join('')}
                        </select>
                      </div>
                      <div class="col-span-2 sm:col-span-4">
                        <label class="block mb-1" style="color: var(--ink-muted);">Diagnostic</label>
                        <input type="text" value="${escapeHtml(item.newDx)}" oninput="updateNewPatientField('${item.id}', 'newDx', this.value)" class="w-full rounded-lg border px-2.5 py-1.5" style="border-color: var(--card-border); background-color: var(--canvas-bg);" />
                      </div>
                    </div>
                  </div>
                `
                : ''
            }
          </div>

          <!-- Extracted Values -->
          <div class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="text-xs font-bold">Paramètres extraits automatiquement (${(item.values || []).length})</div>
              <button type="button" onclick="state.showRawText = !state.showRawText; renderWorkspace();" class="text-xs font-semibold underline cursor-pointer" style="color: var(--ink-muted);">
                ${state.showRawText ? 'Masquer texte source' : `Voir texte extrait (${escapeHtml(item.fileType)})`}
              </button>
            </div>

            ${
              state.showRawText
                ? `<pre class="rounded-xl border p-3 text-xs font-mono whitespace-pre-wrap max-h-48 overflow-y-auto" style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink-muted);">${escapeHtml(item.rawExcerpt)}</pre>`
                : ''
            }

            <div class="rounded-xl border overflow-hidden" style="border-color: var(--card-border);">
              <table class="w-full text-xs border-collapse">
                <thead>
                  <tr class="text-left border-b" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink-muted);">
                    <th class="p-2.5">Paramètre</th>
                    <th class="p-2.5 w-28">Valeur</th>
                    <th class="p-2.5">Unité</th>
                    <th class="p-2.5">Statut</th>
                  </tr>
                </thead>
                <tbody class="divide-y" style="border-color: var(--card-border);">
                  ${
                    (item.values || []).length === 0
                      ? '<tr><td colspan="4" class="p-4 text-center" style="color: var(--ink-muted);">Aucun paramètre numérique reconnu automatiquement.</td></tr>'
                      : item.values.map((v, idx) => `
                          <tr>
                            <td class="p-2.5 font-semibold">${escapeHtml(v.name)}</td>
                            <td class="p-2.5">
                              <input
                                type="text"
                                value="${escapeHtml(v.value)}"
                                oninput="updateQueueValue('${item.id}', ${idx}, this.value)"
                                class="w-20 rounded-md border px-2 py-1 text-xs font-bold tabular-nums"
                                style="background-color: var(--canvas-bg); border-color: var(--card-border);"
                              />
                            </td>
                            <td class="p-2.5">
                              ${escapeHtml(v.unit || '—')}
                              ${v.converted ? '<span class="ml-1 rounded px-1.5 py-0.5 text-[10px] bg-sky-500/15 text-sky-900">converti</span>' : ''}
                            </td>
                            <td class="p-2.5">${flagBadgeHtml(v.flag)}</td>
                          </tr>
                        `).join('')
                  }
                </tbody>
              </table>
            </div>
          </div>

          <div class="pt-3 border-t flex flex-wrap items-center justify-between gap-3" style="border-color: var(--card-border);">
            <button type="button" onclick="rejectQueueItem('${item.id}')" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer text-red-700 hover:bg-red-50" style="border-color: var(--card-border);">
              Ignorer / Supprimer ce message
            </button>
            <button type="button" onclick="validateQueueItem('${item.id}')" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FBF8F2;">
              ${item.createNewMode ? 'Créer le malade et enregistrer le bilan' : 'Valider et enregistrer dans le dossier'}
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

// ---- Fiche Malade (Étape 3 + d5f77db) ----

async function changePatientStatus(newStatus) {
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  try {
    const data = await apiJson(`/api/patients/${ctx.patient.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: newStatus })
    });
    applyServerState(data.state);
    renderSidebar();
    showToast(`Statut clinique mis à jour : ${statusLabel(newStatus)}`);
  } catch (err) {
    showToast(err.message, true);
  }
}

function setTab(tab) {
  state.activeTab = tab;
  renderWorkspace();
  if (tab === 'updates') {
    setTimeout(() => {
      const el = document.getElementById('new-update-editor');
      if (el) el.focus();
    }, 50);
  }
}

function selectImaging(imgId) {
  state.selectedImagingId = imgId;
  renderWorkspace();
}

function saveEditorSelection() {
  const ed = document.getElementById('new-update-editor');
  const sel = window.getSelection();
  if (!ed || !sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  if (ed.contains(range.commonAncestorContainer)) {
    savedEditorRange = range.cloneRange();
  }
}

function restoreEditorSelection() {
  const ed = document.getElementById('new-update-editor');
  if (!ed) return;
  ed.focus();
  if (savedEditorRange) {
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(savedEditorRange);
  }
}

function execRichCmd(cmd, value = null) {
  restoreEditorSelection();
  try { document.execCommand('styleWithCSS', false, true); } catch {}
  document.execCommand(cmd, false, value);
  const ed = document.getElementById('new-update-editor');
  if (ed) state.draftNoteHtml = ed.innerHTML;
  saveEditorSelection();
}

function handleDraftFiles(fileList) {
  if (!fileList || fileList.length === 0) return;
  const ed = document.getElementById('new-update-editor');
  if (ed) state.draftNoteHtml = ed.innerHTML;

  Array.from(fileList).forEach((file) => {
    const lower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lower.endsWith('.pdf');
    const kind = lower.includes('ecg') ? 'ECG' : isPdf ? 'Document PDF' : 'Image clinique';
    const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : '';
    state.draftFiles.push({
      id: 'df-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      file,
      name: file.name,
      kind,
      mime: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
      previewUrl
    });
  });
  renderWorkspace();
}

function removeDraftFile(id) {
  const ed = document.getElementById('new-update-editor');
  if (ed) state.draftNoteHtml = ed.innerHTML;
  state.draftFiles = state.draftFiles.filter((f) => f.id !== id);
  renderWorkspace();
}

function openAttachmentPreview(updateId, attId) {
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  const upd = (ctx.patient.clinicalUpdates || []).find((u) => u.id === updateId);
  const att = upd && upd.attachments ? upd.attachments.find((a) => a.id === attId) : null;
  if (!att) return;
  state.previewAttachment = att;
  state.modal = 'preview_attachment';
  renderModal();
}

async function submitClinicalUpdate(e) {
  e.preventDefault();
  const ctx = getCurrentPatientContext();
  if (!ctx) return;

  const editor = document.getElementById('new-update-editor');
  const note = editor ? editor.innerText.trim() : '';
  const noteHtml = note && editor ? editor.innerHTML : '';

  if (!note && state.draftFiles.length === 0) {
    showToast('Veuillez saisir une note clinique ou joindre un document.', true);
    return;
  }

  try {
    const fd = new FormData();
    fd.append('note', note);
    fd.append('noteHtml', noteHtml);
    state.draftFiles.forEach((df) => fd.append('files', df.file));

    const res = await fetch(`/api/patients/${ctx.patient.id}/notes`, { method: 'POST', body: fd });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Enregistrement impossible.');

    state.draftNoteHtml = '';
    state.draftFiles = [];
    applyServerState(data.state);
    renderSidebar();
    showToast('Note enregistrée dans le journal clinique.');
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderUpdatesTab(patient) {
  const entries = patient.clinicalUpdates || [];

  return `
    <div class="space-y-4">
      <form
        onsubmit="submitClinicalUpdate(event)"
        class="rounded-2xl border p-4 space-y-2.5"
        style="background-color: var(--card-bg); border-color: var(--card-border);"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="text-sm font-bold">Nouvelle note — Journal clinique</h3>
          <span class="text-xs" style="color: var(--ink-muted);">Signée Dr MOUDENE Anas</span>
        </div>

        <!-- Compact Single-Row Rich Text Toolbar (commit d5f77db) -->
        <div class="rounded-xl border overflow-hidden" style="border-color: var(--card-border); background-color: var(--canvas-bg);">
          <div class="px-2 py-1 border-b flex items-center gap-1 text-[11px] overflow-x-auto whitespace-nowrap" style="background-color: var(--card-subtle); border-color: var(--card-border);">
            <select
              title="Police"
              onfocus="saveEditorSelection()"
              onchange="if(this.value){execRichCmd('fontName', this.value);}"
              class="h-6 rounded border px-1.5 text-[11px] outline-none cursor-pointer max-w-[132px] shrink-0"
              style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);"
            >
              <optgroup label="Sans-serif">
                <option value="Segoe UI" style="font-family: 'Segoe UI', sans-serif;" selected>Segoe UI</option>
                <option value="Calibri" style="font-family: Calibri, sans-serif;">Calibri</option>
                <option value="Arial" style="font-family: Arial, sans-serif;">Arial</option>
                <option value="Verdana" style="font-family: Verdana, sans-serif;">Verdana</option>
                <option value="Tahoma" style="font-family: Tahoma, sans-serif;">Tahoma</option>
                <option value="Trebuchet MS" style="font-family: 'Trebuchet MS', sans-serif;">Trebuchet MS</option>
                <option value="Century Gothic" style="font-family: 'Century Gothic', sans-serif;">Century Gothic</option>
                <option value="Candara" style="font-family: Candara, sans-serif;">Candara</option>
              </optgroup>
              <optgroup label="Serif">
                <option value="Georgia" style="font-family: Georgia, serif;">Georgia</option>
                <option value="Times New Roman" style="font-family: 'Times New Roman', serif;">Times New Roman</option>
                <option value="Cambria" style="font-family: Cambria, serif;">Cambria</option>
                <option value="Garamond" style="font-family: Garamond, serif;">Garamond</option>
                <option value="Palatino Linotype" style="font-family: 'Palatino Linotype', serif;">Palatino Linotype</option>
              </optgroup>
              <optgroup label="Monospace">
                <option value="Consolas" style="font-family: Consolas, monospace;">Consolas</option>
                <option value="Courier New" style="font-family: 'Courier New', monospace;">Courier New</option>
                <option value="Lucida Console" style="font-family: 'Lucida Console', monospace;">Lucida Console</option>
              </optgroup>
            </select>

            <select
              title="Taille de police"
              onfocus="saveEditorSelection()"
              onchange="execRichCmd('fontSize', this.value)"
              class="h-6 rounded border px-1 text-[11px] outline-none cursor-pointer shrink-0"
              style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink);"
            >
              <option value="2">Petite</option>
              <option value="3" selected>Normale</option>
              <option value="4">Grande</option>
              <option value="5">Très grande</option>
            </select>

            <span class="h-3.5 w-px mx-0.5 shrink-0" style="background-color: var(--card-border);"></span>

            <button type="button" onmousedown="event.preventDefault()" onclick="execRichCmd('bold')" title="Gras" class="w-6 h-6 rounded border inline-flex items-center justify-center font-bold cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">G</button>
            <button type="button" onmousedown="event.preventDefault()" onclick="execRichCmd('italic')" title="Italique" class="w-6 h-6 rounded border inline-flex items-center justify-center italic cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">I</button>
            <button type="button" onmousedown="event.preventDefault()" onclick="execRichCmd('underline')" title="Souligné" class="w-6 h-6 rounded border inline-flex items-center justify-center underline cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">S</button>

            <span class="h-3.5 w-px mx-0.5 shrink-0" style="background-color: var(--card-border);"></span>

            <div class="flex items-center gap-1 shrink-0" title="Couleur du texte">
              ${[
                { color: '#1C1A17', label: 'Noir' },
                { color: '#3C5C37', label: 'Vert' },
                { color: '#B91C1C', label: 'Rouge' },
                { color: '#1D4ED8', label: 'Bleu' },
                { color: '#B45309', label: 'Ambre' }
              ].map((c) => `
                <button
                  type="button"
                  onmousedown="event.preventDefault()"
                  onclick="execRichCmd('foreColor', '${c.color}')"
                  title="${c.label}"
                  class="w-4 h-4 rounded-full border cursor-pointer hover:scale-110 transition-transform"
                  style="background-color: ${c.color}; border-color: rgba(0,0,0,0.22);"
                ></button>
              `).join('')}
              <label title="Autre couleur" onmousedown="saveEditorSelection()" class="inline-flex items-center cursor-pointer ml-0.5">
                <input
                  type="color"
                  value="#1C1A17"
                  onchange="execRichCmd('foreColor', this.value)"
                  class="w-5 h-5 p-0 border rounded cursor-pointer bg-transparent"
                  style="border-color: var(--card-border);"
                />
              </label>
            </div>

            <span class="h-3.5 w-px mx-0.5 shrink-0" style="background-color: var(--card-border);"></span>

            <button type="button" onmousedown="event.preventDefault()" onclick="execRichCmd('insertUnorderedList')" title="Liste à puces" class="w-6 h-6 rounded border inline-flex items-center justify-center cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/></svg>
            </button>
            <button type="button" onmousedown="event.preventDefault()" onclick="execRichCmd('insertOrderedList')" title="Liste numérotée" class="w-6 h-6 rounded border inline-flex items-center justify-center cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border);">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><line x1="10" y1="6" x2="20" y2="6"/><line x1="10" y1="12" x2="20" y2="12"/><line x1="10" y1="18" x2="20" y2="18"/><path d="M4 6h1v4M4 10h2M4 15h2l-2 3h2" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>
            <button type="button" onmousedown="event.preventDefault()" onclick="execRichCmd('removeFormat')" title="Effacer le style" class="w-6 h-6 rounded border inline-flex items-center justify-center text-[11px] cursor-pointer hover:opacity-80 shrink-0" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink-muted);">Tx</button>
          </div>

          <div
            id="new-update-editor"
            contenteditable="true"
            data-placeholder="Évolution clinique, constantes saisies manuellement, conduite à tenir…"
            oninput="state.draftNoteHtml = this.innerHTML; saveEditorSelection();"
            onkeyup="saveEditorSelection()"
            onmouseup="saveEditorSelection()"
            class="rich-note w-full min-h-[84px] p-2.5 text-xs leading-relaxed outline-none"
          >${state.draftNoteHtml || ''}</div>
        </div>

        ${
          state.draftFiles.length > 0
            ? `
              <div class="flex flex-wrap items-center gap-2">
                ${state.draftFiles.map((df) => `
                  <div class="inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                    ${df.previewUrl ? `<img src="${df.previewUrl}" alt="${escapeHtml(df.name)}" class="w-7 h-7 rounded object-cover border" style="border-color: var(--card-border);" />` : '<span class="rounded px-1.5 py-0.5 text-[10px] font-bold bg-stone-300/70">PDF</span>'}
                    <div class="min-w-0">
                      <div class="font-semibold truncate max-w-[170px]">${escapeHtml(df.name)}</div>
                      <div class="text-[10px]" style="color: var(--ink-muted);">${escapeHtml(df.kind)}</div>
                    </div>
                    <button type="button" onclick="removeDraftFile('${df.id}')" class="text-red-700 font-bold px-1 cursor-pointer" title="Retirer">×</button>
                  </div>
                `).join('')}
              </div>
            `
            : ''
        }

        <input id="upd-file-input" type="file" multiple accept="image/*,.pdf" class="hidden" onchange="handleDraftFiles(this.files)" />

        <div class="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onclick="document.getElementById('upd-file-input').click()"
            class="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 hover:opacity-85"
            style="background-color: var(--canvas-bg); border-color: var(--card-border); color: var(--ink);"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
            </svg>
            Joindre document
          </button>

          <button type="submit" class="rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">
            Enregistrer dans le journal
          </button>
        </div>
      </form>

      <!-- Timeline -->
      <div class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="divide-y" style="border-color: var(--card-border);">
          ${entries.map((u) => `
            <div class="p-5 space-y-2.5">
              <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span class="font-bold tabular-nums">${escapeHtml(u.time)}</span>
                <span style="color: var(--ink-muted);">${escapeHtml(u.author)}</span>
              </div>
              ${
                u.noteHtml
                  ? `<div class="rich-note text-xs leading-relaxed">${u.noteHtml}</div>`
                  : `<p class="text-xs leading-relaxed whitespace-pre-line">${escapeHtml(u.note)}</p>`
              }
              ${
                u.attachments && u.attachments.length > 0
                  ? `
                    <div class="pt-1 flex flex-wrap gap-2.5">
                      ${u.attachments.map((att) => `
                        <button
                          type="button"
                          onclick="openAttachmentPreview('${u.id}', '${att.id}')"
                          class="rounded-xl border p-2 flex items-center gap-2.5 text-left cursor-pointer hover:opacity-85"
                          style="background-color: var(--canvas-bg); border-color: var(--card-border);"
                        >
                          ${
                            att.mime?.startsWith('image/') && att.url
                              ? `<img src="${att.url}" alt="${escapeHtml(att.name)}" class="w-16 h-10 rounded-lg object-cover border shrink-0" style="border-color: var(--card-border);" />`
                              : '<span class="w-10 h-10 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0" style="background-color: var(--card-subtle);">PDF</span>'
                          }
                          <div class="min-w-0 pr-1">
                            <div class="text-xs font-bold truncate max-w-[200px]">${escapeHtml(att.name)}</div>
                            <div class="text-[11px]" style="color: #3C5C37;">${escapeHtml(att.kind)} · Cliquer pour agrandir</div>
                          </div>
                        </button>
                      `).join('')}
                    </div>
                  `
                  : ''
              }
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function getPatientParamCodes(patient) {
  const present = new Set();
  (patient.labs || []).forEach((l) => {
    Object.entries(l.values || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') present.add(k);
    });
  });
  return (state.meta.paramDefs || []).filter((d) => present.has(d.code)).map((d) => d.code);
}

function renderLabsTab(patient) {
  const labs = patient.labs || [];
  const pMap = paramMap();
  const presentCodes = getPatientParamCodes(patient);
  const filteredDefs = presentCodes
    .map((c) => pMap[c])
    .filter((def) => def && (state.labGroupFilter === 'Tous' || def.group === state.labGroupFilter))
    .filter((def) => {
      if (!state.onlyAbnormal) return true;
      return labs.some((l) => l.values[def.code] !== undefined && getValueFlag(def.code, l.values[def.code]) !== 'normal');
    });

  const grouped = [];
  const seen = new Set();
  filteredDefs.forEach((d) => {
    if (!seen.has(d.group)) {
      seen.add(d.group);
      grouped.push({ group: d.group, items: filteredDefs.filter((x) => x.group === d.group) });
    }
  });

  return `
    <div class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
      <div class="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3" style="border-color: var(--card-border);">
        <div class="flex flex-wrap items-center gap-1.5">
          ${(state.meta.labGroups || ['Tous']).map((g) => {
            const active = state.labGroupFilter === g;
            return `
              <button
                type="button"
                onclick="state.labGroupFilter='${g}'; renderWorkspace();"
                class="rounded-full px-3 py-1 text-xs font-semibold cursor-pointer transition-colors border"
                style="background-color: ${active ? 'var(--accent)' : 'var(--canvas-bg)'}; border-color: ${active ? 'var(--accent)' : 'var(--card-border)'}; color: ${active ? '#FCF9F3' : 'var(--ink)'};"
              >
                ${escapeHtml(g)}
              </button>
            `;
          }).join('')}
        </div>

        <label class="flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
          <input type="checkbox" ${state.onlyAbnormal ? 'checked' : ''} onchange="state.onlyAbnormal = this.checked; renderWorkspace();" class="rounded accent-[#3C5C37] cursor-pointer" />
          <span>Anormaux uniquement</span>
        </label>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-xs border-collapse">
          <thead>
            <tr class="text-left border-b" style="background-color: var(--card-subtle); border-color: var(--card-border); color: var(--ink-muted);">
              <th class="py-2.5 px-4"></th>
              ${labs.map((l, i) => {
                const isLast = i === labs.length - 1;
                return `
                  <th class="py-2.5 px-3 text-right tabular-nums ${isLast ? 'bg-[#E7DFCE]/70 text-[#1C1A17]' : ''}">
                    <div class="font-bold">${escapeHtml(l.label)}</div>
                    <div class="mt-0.5 flex items-center justify-end gap-1">
                      <span class="rounded px-1.5 py-0.5 text-[10px] font-semibold ${l.source === 'WhatsApp' ? 'bg-emerald-600/15 text-emerald-900' : 'bg-stone-300/60 text-stone-700'}">
                        ${escapeHtml(l.source)}
                      </span>
                      ${isLast ? '<span class="text-[10px] font-bold opacity-75">Dernier</span>' : ''}
                    </div>
                  </th>
                `;
              }).join('')}
            </tr>
          </thead>
          <tbody>
            ${
              grouped.length === 0
                ? `<tr><td colspan="${labs.length + 1}" class="p-8 text-center" style="color: var(--ink-muted);">Aucun paramètre correspondant aux filtres sélectionnés.</td></tr>`
                : grouped.map((grp) => `
                    <tr class="border-b" style="background-color: rgba(237, 229, 214, 0.45); border-color: var(--card-border);">
                      <td colspan="${labs.length + 1}" class="py-1.5 px-4 text-[11px] font-bold uppercase tracking-wider" style="color: var(--ink-muted);">
                        ${escapeHtml(grp.group)}
                      </td>
                    </tr>
                    ${grp.items.map((def) => `
                      <tr class="border-b transition-colors hover:bg-[#F1EAE0]" style="border-color: var(--card-border);">
                        <td class="py-2.5 px-4">
                          <span class="font-bold">${escapeHtml(def.name)}</span>
                          ${def.unit ? `<span class="ml-1.5 text-[11px]" style="color: var(--ink-muted);">(${escapeHtml(def.unit)})</span>` : ''}
                        </td>
                        ${labs.map((l, i) => {
                          const v = l.values[def.code];
                          const flag = getValueFlag(def.code, v);
                          const isLast = i === labs.length - 1;
                          let cellCls = 'font-medium';
                          let pillStyle = '';
                          if (flag === 'critical_high' || flag === 'critical_low') {
                            cellCls = 'font-bold text-red-700';
                            pillStyle = 'background-color: rgba(220, 38, 38, 0.12);';
                          } else if (flag === 'high' || flag === 'low') {
                            cellCls = 'font-bold text-amber-800';
                            pillStyle = 'background-color: rgba(245, 158, 11, 0.15);';
                          }
                          const arrow = flag === 'critical_high' ? ' ↑↑' : flag === 'critical_low' ? ' ↓↓' : flag === 'high' ? ' ↑' : flag === 'low' ? ' ↓' : '';
                          return `
                            <td class="py-2.5 px-3 text-right tabular-nums ${isLast ? 'bg-[#E7DFCE]/35' : ''}">
                              <span class="inline-block rounded-md px-2 py-0.5 ${cellCls}" style="${pillStyle}">
                                ${formatVal(def.code, v)}${arrow}
                              </span>
                            </td>
                          `;
                        }).join('')}
                      </tr>
                    `).join('')}
                  `).join('')
            }
          </tbody>
        </table>
      </div>
      <div class="px-5 py-2.5 text-[11px] flex justify-end" style="background-color: var(--card-subtle); color: var(--ink-muted);">
        <span>Ambre = hors norme · Rouge = seuil critique</span>
      </div>
    </div>
  `;
}

function renderImagingTab(patient) {
  const allImgs = patient.imaging || [];
  const list = state.imagingModalityFilter === 'Toutes'
    ? allImgs
    : allImgs.filter((im) => im.modality === state.imagingModalityFilter);

  const selected = list.find((im) => im.id === state.selectedImagingId) || list[0] || null;

  return `
    <div class="space-y-4">
      <div class="rounded-2xl border px-5 py-3.5 flex flex-wrap items-center justify-between gap-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="flex flex-wrap items-center gap-1.5">
          ${(state.meta.imagingModalities || ['Toutes']).map((mod) => {
            const active = state.imagingModalityFilter === mod;
            return `
              <button
                type="button"
                onclick="state.imagingModalityFilter='${mod}'; state.selectedImagingId=null; renderWorkspace();"
                class="rounded-full border px-3 py-1 text-xs font-semibold cursor-pointer transition-colors"
                style="background-color: ${active ? 'var(--accent)' : 'var(--canvas-bg)'}; border-color: ${active ? 'var(--accent)' : 'var(--card-border)'}; color: ${active ? '#FCF9F3' : 'var(--ink)'};"
              >
                ${escapeHtml(mod)}
              </button>
            `;
          }).join('')}
        </div>

        <button
          type="button"
          onclick="openModal('new_imaging')"
          class="rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
          style="background-color: #3C5C37; color: #F4EFE6;"
        >
          + Nouveau compte rendu
        </button>
      </div>

      ${
        list.length === 0 || !selected
          ? `
            <div class="rounded-2xl border p-8 text-center space-y-2" style="background-color: var(--card-bg); border-color: var(--card-border); color: var(--ink-muted);">
              <div class="text-sm font-bold" style="color: var(--ink);">Aucun compte rendu d’imagerie</div>
              <p class="text-xs">Cliquez sur « + Nouveau compte rendu » pour ajouter un examen.</p>
            </div>
          `
          : `
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div class="lg:col-span-4 space-y-2.5">
                ${list.map((im) => {
                  const active = im.id === selected.id;
                  return `
                    <button
                      type="button"
                      onclick="selectImaging('${im.id}')"
                      class="w-full rounded-2xl border p-3.5 text-left cursor-pointer transition-all space-y-1.5"
                      style="background-color: var(--card-bg); border-color: ${active ? 'var(--accent)' : 'var(--card-border)'}; box-shadow: ${active ? '0 0 0 1px var(--accent)' : 'none'};"
                    >
                      <div class="flex items-center justify-between gap-2">
                        <span class="rounded-md px-2 py-0.5 text-[11px] font-bold" style="background-color: var(--card-subtle);">${escapeHtml(im.modality)}</span>
                        <span class="text-[11px] tabular-nums" style="color: var(--ink-muted);">${escapeHtml(im.date)}</span>
                      </div>
                      <div class="text-xs font-bold">${escapeHtml(im.title)}</div>
                      <p class="text-[11px] line-clamp-2" style="color: var(--ink-muted);">${escapeHtml(im.conclusion)}</p>
                    </button>
                  `;
                }).join('')}
              </div>

              <div class="lg:col-span-8 rounded-2xl border p-5 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
                <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b" style="border-color: var(--card-border);">
                  <div>
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="rounded-md px-2.5 py-0.5 text-xs font-bold" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(selected.modality)}</span>
                      <h3 class="text-base font-bold">${escapeHtml(selected.title)}</h3>
                    </div>
                    <div class="text-xs mt-1 tabular-nums" style="color: var(--ink-muted);">
                      Réalisé le <strong>${escapeHtml(selected.date)}</strong> · ${escapeHtml(selected.author)}
                    </div>
                  </div>
                  <span class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                    ${escapeHtml(selected.source)}
                  </span>
                </div>

                <div class="rounded-xl border p-4 space-y-1" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                  <div class="text-[11px] font-bold uppercase tracking-wider" style="color: #3C5C37;">Conclusion</div>
                  <p class="text-xs md:text-sm font-semibold leading-relaxed">${escapeHtml(selected.conclusion)}</p>
                </div>

                <div class="space-y-1">
                  <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--ink-muted);">Indication</div>
                  <p class="text-xs leading-relaxed">${escapeHtml(selected.indication || 'Non précisée')}</p>
                </div>

                <div class="space-y-1.5">
                  <div class="text-[11px] font-bold uppercase tracking-wider" style="color: var(--ink-muted);">Compte rendu détaillé</div>
                  <div class="rounded-xl border p-4 text-xs leading-relaxed whitespace-pre-line" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                    ${escapeHtml(selected.findings)}
                  </div>
                </div>
              </div>
            </div>
          `
      }
    </div>
  `;
}

// ---- Modals ----

function openModal(type) {
  state.modal = type;
  renderModal();
}

function closeModal() {
  state.modal = null;
  renderModal();
}

function updateRoomOptions(selectServiceId, targetRoomSelectId) {
  const srv = state.services.find((s) => s.id === selectServiceId);
  const roomSel = document.getElementById(targetRoomSelectId);
  if (!srv || !roomSel) return;
  roomSel.innerHTML = (srv.rooms || []).map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');
}

async function submitNewPatientModal(e) {
  e.preventDefault();
  try {
    const payload = {
      lastName: document.getElementById('np-last').value,
      firstName: document.getElementById('np-first').value,
      sex: document.getElementById('np-sex').value,
      age: document.getElementById('np-age').value,
      serviceId: document.getElementById('np-service').value,
      bed: document.getElementById('np-room').value,
      status: document.getElementById('np-status').value,
      dx: document.getElementById('np-dx').value
    };
    const data = await apiJson('/api/patients', { method: 'POST', body: JSON.stringify(payload) });
    applyServerState(data.state);
    state.modal = null;
    renderModal();
    selectPatient(data.patient.serviceId, data.patient.id, 'updates');
    showToast(`Malade ${data.patient.name} créé.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function submitNewLabModal(e) {
  e.preventDefault();
  const ctx = getCurrentPatientContext();
  if (!ctx) return;

  const label = document.getElementById('mlab-label').value.trim();
  const values = {};
  (state.meta.paramDefs || []).forEach((def) => {
    const el = document.getElementById('mlab-' + def.code);
    if (!el) return;
    const raw = el.value.trim().replace(',', '.');
    if (raw !== '' && !Number.isNaN(Number(raw))) {
      values[def.code] = Number(raw);
    }
  });

  try {
    const data = await apiJson(`/api/patients/${ctx.patient.id}/labs`, {
      method: 'POST',
      body: JSON.stringify({ label, source: 'Manuel', values })
    });
    applyServerState(data.state);
    state.modal = null;
    state.activeTab = 'labs';
    renderSidebar();
    renderModal();
    showToast('Nouveau bilan ajouté au journal biologique.');
  } catch (err) {
    showToast(err.message, true);
  }
}

async function submitTransferModal(e) {
  e.preventDefault();
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  try {
    const serviceId = document.getElementById('tr-service').value;
    const bed = document.getElementById('tr-room').value;
    const data = await apiJson(`/api/patients/${ctx.patient.id}/transfer`, {
      method: 'POST',
      body: JSON.stringify({ serviceId, bed })
    });
    applyServerState(data.state);
    state.selectedServiceId = serviceId;
    state.expandedServices.add(serviceId);
    state.modal = null;
    renderSidebar();
    renderModal();
    showToast(`Malade transféré vers ${bed}.`);
  } catch (err) {
    showToast(err.message, true);
  }
}

async function submitNewImagingModal(e) {
  e.preventDefault();
  const ctx = getCurrentPatientContext();
  if (!ctx) return;
  try {
    const payload = {
      modality: document.getElementById('mimg-mod').value,
      date: document.getElementById('mimg-date').value,
      author: document.getElementById('mimg-author').value,
      title: document.getElementById('mimg-title').value,
      indication: document.getElementById('mimg-indication').value,
      conclusion: document.getElementById('mimg-conclusion').value,
      findings: document.getElementById('mimg-findings').value
    };
    const data = await apiJson(`/api/patients/${ctx.patient.id}/imaging`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    applyServerState(data.state);
    state.modal = null;
    state.activeTab = 'imaging';
    state.imagingModalityFilter = 'Toutes';
    state.selectedImagingId = data.report?.id || null;
    renderModal();
    showToast('Compte rendu d’imagerie enregistré.');
  } catch (err) {
    showToast(err.message, true);
  }
}

function renderModal() {
  const root = document.getElementById('modal-root');
  if (!state.modal) {
    root.innerHTML = '';
    return;
  }

  if (state.modal === 'new_patient') {
    const firstSrv = state.services[0];
    root.innerHTML = `
      <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onclick="if(event.target===this) closeModal()">
        <form onsubmit="submitNewPatientModal(event)" class="w-full max-w-lg rounded-2xl border shadow-2xl p-6 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="flex items-center justify-between">
            <h3 class="text-base font-bold">Ajouter un nouveau malade</h3>
            <button type="button" onclick="closeModal()" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div class="sm:col-span-2">
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Nom *</label>
              <input id="np-last" type="text" required class="w-full rounded-lg border px-2.5 py-2 uppercase" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            </div>
            <div class="sm:col-span-2">
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Prénom *</label>
              <input id="np-first" type="text" required class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            </div>
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Sexe</label>
              <select id="np-sex" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                <option value="H">Homme</option>
                <option value="F">Femme</option>
              </select>
            </div>
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Âge</label>
              <input id="np-age" type="number" value="50" class="w-full rounded-lg border px-2.5 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            </div>
            <div class="sm:col-span-2">
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Statut</label>
              <select id="np-status" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                <option value="stable">Stable</option>
                <option value="vigilance">Vigilance</option>
                <option value="critique">Critique</option>
              </select>
            </div>
            <div class="sm:col-span-2">
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Service *</label>
              <select id="np-service" onchange="updateRoomOptions(this.value, 'np-room')" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                ${state.services.map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.subtitle)})</option>`).join('')}
              </select>
            </div>
            <div class="sm:col-span-2">
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Salle / Box / Chambre *</label>
              <select id="np-room" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                ${(firstSrv?.rooms || []).map((r) => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('')}
              </select>
            </div>
            <div class="col-span-2 sm:col-span-4">
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Diagnostic</label>
              <input id="np-dx" type="text" placeholder="Ex. : Choc septique à point de départ pulmonaire" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
            <button type="button" onclick="closeModal()" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
            <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Créer le malade</button>
          </div>
        </form>
      </div>
    `;
    return;
  }

  if (state.modal === 'preview_attachment' && state.previewAttachment) {
    const att = state.previewAttachment;
    root.innerHTML = `
      <div class="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4" onclick="if(event.target===this) closeModal()">
        <div class="w-full max-w-3xl rounded-2xl border shadow-2xl p-5 space-y-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="flex items-center justify-between gap-2">
            <div>
              <span class="rounded-md px-2 py-0.5 text-[11px] font-bold mr-2" style="background-color: #3C5C37; color: #F4EFE6;">${escapeHtml(att.kind)}</span>
              <span class="text-sm font-bold">${escapeHtml(att.name)}</span>
            </div>
            <button type="button" onclick="closeModal()" class="rounded-lg border px-3 py-1 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Fermer</button>
          </div>
          <div class="rounded-xl border p-3 flex items-center justify-center max-h-[75vh] overflow-auto" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
            ${
              att.mime?.startsWith('image/') && att.url
                ? `<img src="${att.url}" alt="${escapeHtml(att.name)}" class="max-w-full max-h-[68vh] rounded-lg" />`
                : `<div class="p-6 text-center text-xs space-y-2">
                     <div class="font-bold text-sm">Document PDF joint</div>
                     <a href="${att.url}" target="_blank" class="underline font-semibold" style="color: #3C5C37;">Ouvrir le PDF (${escapeHtml(att.name)})</a>
                   </div>`
            }
          </div>
        </div>
      </div>
    `;
    return;
  }

  const ctx = getCurrentPatientContext();
  if (!ctx) {
    root.innerHTML = '';
    return;
  }
  const { service, patient } = ctx;

  if (state.modal === 'new_lab') {
    const d = new Date();
    const defaultLabel = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
    root.innerHTML = `
      <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onclick="if(event.target===this) closeModal()">
        <form onsubmit="submitNewLabModal(event)" class="w-full max-w-2xl rounded-2xl border shadow-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-base font-bold">Saisir un nouveau bilan — ${escapeHtml(patient.name)}</h3>
              <p class="text-xs" style="color: var(--ink-muted);">Ajoute une nouvelle colonne dans le Journal biologique</p>
            </div>
            <button type="button" onclick="closeModal()" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button>
          </div>

          <div class="text-xs">
            <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Date & heure de prélèvement</label>
            <input id="mlab-label" type="text" value="${defaultLabel}" class="w-full rounded-xl border px-3 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
          </div>

          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            ${(state.meta.paramDefs || []).map((def) => `
              <div>
                <label class="block mb-1 font-semibold truncate" style="color: var(--ink-muted);">${escapeHtml(def.short)} ${def.unit ? `(${escapeHtml(def.unit)})` : ''}</label>
                <input id="mlab-${def.code}" type="text" placeholder="—" class="w-full rounded-lg border px-2.5 py-1.5 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
              </div>
            `).join('')}
          </div>

          <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
            <button type="button" onclick="closeModal()" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
            <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Enregistrer le bilan</button>
          </div>
        </form>
      </div>
    `;
    return;
  }

  if (state.modal === 'transfer') {
    root.innerHTML = `
      <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onclick="if(event.target===this) closeModal()">
        <form onsubmit="submitTransferModal(event)" class="w-full max-w-md rounded-2xl border shadow-2xl p-6 space-y-4" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="flex items-center justify-between">
            <h3 class="text-base font-bold">Transférer ${escapeHtml(patient.name)}</h3>
            <button type="button" onclick="closeModal()" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button>
          </div>
          <div class="space-y-3 text-xs">
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Service de destination</label>
              <select id="tr-service" onchange="updateRoomOptions(this.value, 'tr-room')" class="w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                ${state.services.map((s) => `<option value="${s.id}" ${s.id === service.id ? 'selected' : ''}>${escapeHtml(s.name)} (${escapeHtml(s.subtitle)})</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Salle / Box / Chambre</label>
              <select id="tr-room" class="w-full rounded-xl border px-3 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                ${(service.rooms || []).map((rm) => `<option value="${escapeHtml(rm)}" ${rm === patient.bed ? 'selected' : ''}>${escapeHtml(rm)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
            <button type="button" onclick="closeModal()" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
            <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Confirmer le transfert</button>
          </div>
        </form>
      </div>
    `;
    return;
  }

  if (state.modal === 'new_imaging') {
    const d = new Date();
    const defaultDate = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
    root.innerHTML = `
      <div class="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onclick="if(event.target===this) closeModal()">
        <form onsubmit="submitNewImagingModal(event)" class="w-full max-w-xl rounded-2xl border shadow-2xl p-6 space-y-3.5" style="background-color: var(--card-bg); border-color: var(--card-border);">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-base font-bold">Nouveau compte rendu d’imagerie — ${escapeHtml(patient.name)}</h3>
              <p class="text-xs" style="color: var(--ink-muted);">Ajouté dans l’onglet Imagerie</p>
            </div>
            <button type="button" onclick="closeModal()" class="text-xs font-semibold hover:underline cursor-pointer">Fermer</button>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Modalité *</label>
              <select id="mimg-mod" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                <option>TDM / Scanner</option>
                <option>Radiographie</option>
                <option>Échographie / ETT</option>
                <option>IRM</option>
              </select>
            </div>
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Date & heure</label>
              <input id="mimg-date" type="text" value="${defaultDate}" class="w-full rounded-lg border px-2.5 py-2 tabular-nums" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            </div>
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Médecin / Radiologue</label>
              <input id="mimg-author" type="text" value="Dr Berrada (Radiologie)" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            </div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Intitulé de l’examen *</label>
              <input id="mimg-title" type="text" required placeholder="Ex. : TDM cérébrale sans injection" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            </div>
            <div>
              <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Indication</label>
              <input id="mimg-indication" type="text" placeholder="Ex. : Contrôle post-réanimation" class="w-full rounded-lg border px-2.5 py-2" style="background-color: var(--canvas-bg); border-color: var(--card-border);" />
            </div>
          </div>
          <div class="text-xs">
            <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Conclusion *</label>
            <textarea id="mimg-conclusion" rows="2" required placeholder="Synthèse principale…" class="w-full rounded-xl border p-2.5 outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);"></textarea>
          </div>
          <div class="text-xs">
            <label class="block mb-1 font-semibold" style="color: var(--ink-muted);">Compte rendu détaillé</label>
            <textarea id="mimg-findings" rows="3" placeholder="Description complète…" class="w-full rounded-xl border p-2.5 outline-none resize-y" style="background-color: var(--canvas-bg); border-color: var(--card-border);"></textarea>
          </div>
          <div class="flex justify-end gap-2 pt-2 border-t" style="border-color: var(--card-border);">
            <button type="button" onclick="closeModal()" class="rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer" style="border-color: var(--card-border);">Annuler</button>
            <button type="submit" class="rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">Enregistrer</button>
          </div>
        </form>
      </div>
    `;
  }
}

// ---- Main Workspace Render ----

function renderWorkspace() {
  const main = document.getElementById('main-workspace');
  const toastHtml = state.toastMessage
    ? `
      <div class="rounded-xl border px-4 py-2.5 text-xs font-semibold ${state.toastError ? 'bg-red-600/12 border-red-600/30 text-red-800' : 'bg-emerald-600/12 border-emerald-600/30 text-emerald-900'}">
        ${escapeHtml(state.toastMessage)}
      </div>
    `
    : '';

  if (state.view === 'whatsapp') {
    main.innerHTML = `<div class="space-y-4">${renderTopHeaderBar()}${toastHtml}${renderWhatsAppView()}</div>`;
    return;
  }

  if (state.view === 'patient') {
    const ctx = getCurrentPatientContext();
    if (ctx) {
      const { service, patient } = ctx;
      const tabHtml =
        state.activeTab === 'labs'
          ? renderLabsTab(patient)
          : state.activeTab === 'imaging'
            ? renderImagingTab(patient)
            : renderUpdatesTab(patient);

      main.innerHTML = `
        <div class="space-y-4">
          ${toastHtml}

          <!-- Bandeau malade -->
          <section class="rounded-2xl border p-5 space-y-3" style="background-color: var(--card-bg); border-color: var(--card-border);">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <button type="button" onclick="goHome()" class="text-xs font-semibold hover:underline cursor-pointer" style="color: var(--ink-muted);">
                ← Journal clinique
              </button>
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" onclick="openModal('new_lab')" class="rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer" style="background-color: var(--accent); color: #FCF9F3;">
                  + Nouveau bilan
                </button>
                <button type="button" onclick="setTab('updates')" class="rounded-xl border px-3.5 py-1.5 text-xs font-semibold cursor-pointer hover:opacity-85" style="background-color: var(--card-subtle); border-color: var(--card-border);">
                  + Mise à jour d’état
                </button>
                <button type="button" onclick="openModal('transfer')" class="rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer hover:opacity-85" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                  Transférer
                </button>
              </div>
            </div>

            <div class="flex flex-wrap items-start justify-between gap-3">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-2.5">
                  <span class="rounded-lg px-2.5 py-1 text-xs font-bold" style="background-color: #3C5C37; color: #F4EFE6;">
                    ${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}
                  </span>
                  <h1 class="text-xl md:text-2xl font-bold tracking-tight">${escapeHtml(patient.name)}</h1>
                  <span class="text-xs font-semibold tabular-nums rounded-md px-2 py-0.5" style="background-color: var(--card-subtle); color: var(--ink-muted);">
                    ${patient.sex === 'H' ? 'Homme' : 'Femme'}, ${patient.age} ans · ${escapeHtml(patient.stayDay)}
                  </span>
                </div>
                <p class="text-xs md:text-sm" style="color: var(--ink-muted);">${escapeHtml(patient.dx)}</p>
              </div>

              <div class="flex items-center gap-1.5 rounded-xl border p-1" style="background-color: var(--canvas-bg); border-color: var(--card-border);">
                ${['critique', 'vigilance', 'stable'].map((st) => {
                  const active = patient.status === st;
                  const activeBg = st === 'critique' ? '#DC2626' : st === 'vigilance' ? '#D97706' : '#3C5C37';
                  return `
                    <button
                      type="button"
                      onclick="changePatientStatus('${st}')"
                      class="rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors"
                      style="background-color: ${active ? activeBg : 'transparent'}; color: ${active ? '#FFFFFF' : 'var(--ink-muted)'};"
                    >
                      ${statusLabel(st)}
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          </section>

          <!-- 3 Onglets dans l'ordre exact : Journal clinique -> Journal biologique -> Imagerie -->
          <div class="flex flex-wrap items-center gap-2 border-b pb-2.5" style="border-color: var(--card-border);">
            ${[
              { id: 'updates', label: `Journal clinique (${(patient.clinicalUpdates || []).length})` },
              { id: 'labs', label: `Journal biologique (${(patient.labs || []).length})` },
              { id: 'imaging', label: `Imagerie (${(patient.imaging || []).length})` }
            ].map((t) => {
              const active = state.activeTab === t.id;
              return `
                <button
                  type="button"
                  onclick="setTab('${t.id}')"
                  class="rounded-xl px-4 py-2 text-xs font-bold cursor-pointer border transition-colors"
                  style="background-color: ${active ? 'var(--accent)' : 'var(--card-bg)'}; border-color: ${active ? 'var(--accent)' : 'var(--card-border)'}; color: ${active ? '#FCF9F3' : 'var(--ink)'};"
                >
                  ${t.label}
                </button>
              `;
            }).join('')}
          </div>

          ${tabHtml}
        </div>
      `;
      return;
    }
  }

  // Home View: Journal clinique global
  const journalEntries = allPatientsFlat();
  main.innerHTML = `
    <div class="space-y-5">
      ${renderTopHeaderBar()}
      ${toastHtml}

      <section class="rounded-2xl border overflow-hidden" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2" style="border-color: var(--card-border);">
          <div>
            <h2 class="text-base font-bold tracking-tight">Journal clinique</h2>
            <p class="text-xs" style="color: var(--ink-muted);">Mises à jour récentes des malades sur l’ensemble des services</p>
          </div>
          <span class="tabular-nums rounded-full px-2.5 py-1 text-xs font-semibold" style="background-color: var(--card-subtle); color: var(--ink-muted);">
            ${journalEntries.length} entrées
          </span>
        </div>

        <div class="divide-y" style="border-color: var(--card-border);">
          ${journalEntries.map(({ service, patient }) => `
            <button
              type="button"
              onclick="selectPatient('${service.id}', '${patient.id}', 'updates')"
              class="w-full px-5 py-4 text-left cursor-pointer transition-colors hover:bg-[#F3ECE0] space-y-2"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-2 min-w-0">
                  <span class="rounded-md px-2.5 py-0.5 text-xs font-semibold shrink-0" style="background-color: var(--accent-soft); color: var(--accent-ink);">
                    ${escapeHtml(service.name)} · ${escapeHtml(patient.bed)}
                  </span>
                  <span class="font-bold text-sm truncate">${escapeHtml(patient.name)}</span>
                  <span class="text-xs tabular-nums" style="color: var(--ink-muted);">${patient.age} ans</span>
                </div>
                <div class="flex items-center gap-2.5 shrink-0">
                  <span class="text-xs tabular-nums" style="color: var(--ink-muted);">${escapeHtml(patient.time)}</span>
                  <span class="rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusPillClasses(patient.status)}">
                    ${statusLabel(patient.status)}
                  </span>
                </div>
              </div>
              <div class="text-xs font-medium">${escapeHtml(patient.updateNote)}</div>
              <div class="text-xs truncate" style="color: var(--ink-muted);">${escapeHtml(patient.dx)}</div>
            </button>
          `).join('')}
        </div>
      </section>
    </div>
  `;
}

// ---- Bootstrap & Real-time SSE ----

document.addEventListener('click', () => {
  if (state.notifOpen) {
    state.notifOpen = false;
    renderWorkspace();
  }
});

async function bootstrap() {
  try {
    const initial = await apiJson('/api/state');
    applyServerState(initial);
    renderSidebar();
    renderWorkspace();

    const es = new EventSource('/api/events');
    es.addEventListener('wa_status', (ev) => {
      try {
        applyWaStatus(JSON.parse(ev.data), true);
      } catch {}
    });
    es.addEventListener('queue_updated', (ev) => {
      try {
        const q = JSON.parse(ev.data);
        state.waQueue = q;
        if (!state.selectedQueueId && q.length > 0) state.selectedQueueId = q[0].id;
        renderWorkspace();
      } catch {}
    });
    es.addEventListener('state_changed', (ev) => {
      try {
        applyServerState(JSON.parse(ev.data));
        renderSidebar();
        renderWorkspace();
      } catch {}
    });
  } catch (err) {
    document.getElementById('main-workspace').innerHTML = `
      <div class="rounded-2xl border p-8 text-center space-y-2 text-xs text-red-700" style="background-color: var(--card-bg); border-color: var(--card-border);">
        <div class="font-bold text-sm">Impossible de contacter le serveur VENUS</div>
        <div>${escapeHtml(err.message)}</div>
      </div>
    `;
  }
}

bootstrap();
