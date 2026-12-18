import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { AI_PROVIDERS } from '../../shared/providers.js';
import type { AttachmentItem, StaffProviderId } from '../../shared/types.js';
import { getAuthenticatedUser, requireAuth, type AuthenticatedRequest } from '../http.js';
import { runStaffAiTurn } from '../staffAi.js';
import type { VenusStore } from '../store.js';

function handleGetConfig(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;
  res.json({
    config: store.getSafeStaffConfig(user.id),
    defaultPrompt: store.getDefaultPrompt()
  });
}

interface StaffConfigBody {
  provider?: StaffProviderId;
  model?: string;
  customModel?: string;
  apiKey?: string;
  baseUrl?: string;
  anonymize?: boolean;
  systemPrompt?: string;
}

function resolveSavedStaffPayload(
  body: StaffConfigBody,
  existing: ReturnType<VenusStore['getUserStaffConfig']>
): { config: ReturnType<VenusStore['getUserStaffConfig']>['config']; prompt: string } | { error: string } {
  const provider: StaffProviderId = body.provider && body.provider in AI_PROVIDERS ? body.provider : existing.config.provider;
  const meta = AI_PROVIDERS[provider];
  const model = String(body.model ?? existing.config.model ?? meta.defaultModel).trim();
  const finalKey = (typeof body.apiKey === 'string' ? body.apiKey.trim() : '') || existing.config.apiKey;

  if (!model) return { error: 'Veuillez préciser le nom exact du modèle.' };
  if (!finalKey) return { error: 'Veuillez saisir votre clé API avant d’activer Staff Médical.' };

  return {
    config: {
      configured: true,
      provider,
      model,
      customModel: String(body.customModel ?? '').trim(),
      apiKey: finalKey,
      baseUrl: String(body.baseUrl ?? meta.baseUrl).trim(),
      anonymize: body.anonymize !== false
    },
    prompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : existing.systemPrompt
  };
}

function handleSaveConfig(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;
  const existing = store.getUserStaffConfig(user.id);
  const parsed = resolveSavedStaffPayload(req.body as StaffConfigBody, existing);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  store.saveUserStaffConfig(user.id, parsed.config, parsed.prompt);
  res.json({ config: store.getSafeStaffConfig(user.id) });
}

function handleClearKey(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;
  store.clearUserStaffApiKey(user.id);
  res.json({ config: store.getSafeStaffConfig(user.id) });
}

function handleResetPrompt(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;
  const current = store.getUserStaffConfig(user.id);
  store.saveUserStaffConfig(user.id, current.config, store.getDefaultPrompt());
  res.json({ config: store.getSafeStaffConfig(user.id) });
}

async function handleGetChat(store: VenusStore, req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;

  const patientId = String(req.params.patientId ?? 'r1');
  if (!store.getSafeStaffConfig(user.id).configured) {
    res.status(403).json({ error: 'Veuillez d’abord configurer votre clé API.' });
    return;
  }

  const chats = store.getUserStaffChats(user.id);
  if (!chats[patientId] || chats[patientId].length === 0) {
    const full = store.getUserStaffConfig(user.id);
    const ctx = patientId === '__all__' ? null : store.findPatientContext(patientId);
    const aiMsg = await runStaffAiTurn({
      cfg: full.config,
      systemPrompt: full.systemPrompt,
      history: [],
      question: 'Synthèse EBM initiale du dossier et conduite à tenir.',
      attachments: [],
      service: ctx?.service ?? null,
      patient: ctx?.patient ?? null,
      allServices: store.getServices()
    });
    chats[patientId] = [aiMsg];
    store.save();
  }
  res.json({ messages: chats[patientId] });
}

function readChatInput(body: { message?: string; attachments?: AttachmentItem[] }) {
  const attachments = Array.isArray(body.attachments) ? body.attachments : [];
  const raw = String(body.message ?? '').trim();
  const text = raw || (attachments.length > 0 ? 'Pièce(s) jointe(s) envoyée(s) pour analyse' : '');
  return { text, attachments };
}

async function appendAiTurn(
  store: VenusStore,
  userId: string,
  patientId: string,
  thread: ReturnType<VenusStore['getUserStaffChats']>[string],
  question: string,
  attachments: AttachmentItem[]
) {
  const full = store.getUserStaffConfig(userId);
  const ctx = patientId === '__all__' ? null : store.findPatientContext(patientId);
  const aiMsg = await runStaffAiTurn({
    cfg: full.config,
    systemPrompt: full.systemPrompt,
    history: thread.slice(0, -1),
    question,
    attachments,
    service: ctx?.service ?? null,
    patient: ctx?.patient ?? null,
    allServices: store.getServices()
  });
  thread.push(aiMsg);
  store.save();
  return thread;
}

async function handleSendChat(store: VenusStore, req: AuthenticatedRequest, res: Response): Promise<void> {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;
  const patientId = String(req.params.patientId ?? 'r1');
  if (!store.getSafeStaffConfig(user.id).configured) {
    res.status(403).json({ error: 'Veuillez d’abord configurer votre clé API.' });
    return;
  }

  const { text, attachments } = readChatInput(req.body as { message?: string; attachments?: AttachmentItem[] });
  if (!text) {
    res.status(400).json({ error: 'Saisissez un message ou joignez un fichier.' });
    return;
  }

  const chats = store.getUserStaffChats(user.id);
  const thread = chats[patientId] ?? (chats[patientId] = []);
  thread.push({ id: randomUUID(), role: 'user', time: 'À l’instant', text, attachments });

  try {
    const messages = await appendAiTurn(store, user.id, patientId, thread, text, attachments);
    res.json({ messages });
  } catch (err) {
    store.save();
    const message = err instanceof Error ? err.message : 'Erreur lors de l’appel au modèle IA.';
    res.status(502).json({ error: message, messages: thread });
  }
}

function handleCopyToJournal(store: VenusStore, req: AuthenticatedRequest, res: Response): void {
  const user = getAuthenticatedUser(req, res);
  if (!user) return;

  const patientId = String(req.params.patientId ?? '');
  const ctx = store.findPatientContext(patientId);
  if (!ctx) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return;
  }

  const { messageId } = req.body as { messageId?: string };
  const msg = (store.getUserStaffChats(user.id)[patientId] ?? []).find((m) => m.id === messageId && m.role === 'ai');
  if (!msg) {
    res.status(404).json({ error: 'Message IA introuvable.' });
    return;
  }

  const html = msg.text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong class="font-bold">$1</strong>')
    .replace(/\n/g, '<br>');

  ctx.patient.clinicalUpdates.unshift({
    id: `cu-staff-${randomUUID().slice(0, 8)}`,
    time: 'Aujourd’hui · Staff Médical (IA)',
    author: user.name,
    note: msg.text,
    noteHtml: html,
    attachments: []
  });
  store.save();
  res.json({ serviceId: ctx.service.id, patientId: ctx.patient.id });
}

export function createStaffRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/config', auth, (req, res) => handleGetConfig(store, req, res));
  router.put('/config', auth, (req, res) => handleSaveConfig(store, req, res));
  router.delete('/config/key', auth, (req, res) => handleClearKey(store, req, res));
  router.post('/config/reset-prompt', auth, (req, res) => handleResetPrompt(store, req, res));
  router.get('/chat/:patientId', auth, (req, res) => handleGetChat(store, req, res));
  router.post('/chat/:patientId', auth, (req, res) => handleSendChat(store, req, res));
  router.post('/chat/:patientId/copy-to-journal', auth, (req, res) => handleCopyToJournal(store, req, res));

  return router;
}
