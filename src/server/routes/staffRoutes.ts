import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { formatStaffJournalHtml } from '../../shared/html.js';
import { AI_PROVIDERS } from '../../shared/providers.js';
import type { AttachmentItem, StaffProviderId, UserAccount } from '../../shared/types.js';
import { asRecord, requireAuth, sanitizeAttachmentsInput, withAuth, type AuthenticatedRequest } from '../http.js';
import { runStaffAiTurn } from '../staffAi.js';
import { prependClinicalUpdate, type VenusStore } from '../store.js';

function resolveSavedStaffPayload(
  body: Record<string, unknown>,
  existing: ReturnType<VenusStore['getUserStaffConfig']>
): { config: ReturnType<VenusStore['getUserStaffConfig']>['config']; prompt: string } | { error: string } {
  const rawProv = body.provider;
  const provider: StaffProviderId = typeof rawProv === 'string' && rawProv in AI_PROVIDERS
    ? (rawProv as StaffProviderId)
    : existing.config.provider;
  const meta = AI_PROVIDERS[provider];
  const model = String(body.model ?? existing.config.model ?? meta.defaultModel).trim();
  const finalKey = (typeof body.apiKey === 'string' ? body.apiKey.trim() : '') || existing.config.apiKey;

  if (!model) return { error: 'Veuillez préciser le nom exact du modèle.' };
  if (!finalKey) return { error: 'Veuillez saisir votre clé API avant d’activer Staff Médical.' };

  if (typeof body.systemPrompt === 'string' && !body.systemPrompt.trim()) {
    return { error: 'Les instructions système ne peuvent pas être vides.' };
  }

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

function handleGetConfig(store: VenusStore, res: Response, user: UserAccount): void {
  res.json({
    config: store.getSafeStaffConfig(user.id),
    defaultPrompt: store.getDefaultPrompt()
  });
}

function handleSaveConfig(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const existing = store.getUserStaffConfig(user.id);
  const parsed = resolveSavedStaffPayload(body, existing);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  store.saveUserStaffConfig(user.id, parsed.config, parsed.prompt);
  res.json({ config: store.getSafeStaffConfig(user.id) });
}

function handleClearKey(store: VenusStore, res: Response, user: UserAccount): void {
  store.clearUserStaffApiKey(user.id);
  res.json({ config: store.getSafeStaffConfig(user.id) });
}

function handleResetPrompt(store: VenusStore, res: Response, user: UserAccount): void {
  const current = store.getUserStaffConfig(user.id);
  store.saveUserStaffConfig(user.id, current.config, store.getDefaultPrompt());
  res.json({ config: store.getSafeStaffConfig(user.id) });
}

function resolveChatPatientContext(store: VenusStore, patientId: string, res: Response) {
  if (patientId === '__all__') return null;
  const ctx = store.findPatientContext(patientId);
  if (!ctx) {
    res.status(404).json({ error: 'Malade introuvable pour cette discussion.' });
    return undefined;
  }
  return ctx;
}

async function handleGetChat(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): Promise<void> {
  const patientId = String(req.params.patientId ?? 'r1');
  if (!store.getSafeStaffConfig(user.id).configured) {
    res.status(403).json({ error: 'Veuillez d’abord configurer votre clé API.' });
    return;
  }
  const ctx = resolveChatPatientContext(store, patientId, res);
  if (ctx === undefined) return;

  const existingThread = store.getUserStaffChats(user.id)[patientId];
  if (existingThread && existingThread.length > 0) {
    res.json({ messages: existingThread });
    return;
  }

  try {
    const full = store.getUserStaffConfig(user.id);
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
    const thread = store.ensureUserStaffChatThread(user.id, patientId);
    thread.push(aiMsg);
    store.save();
    res.json({ messages: thread });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur lors de l’initialisation Staff Médical.';
    res.status(502).json({ error: message });
  }
}

function parseChatTurnRequest(
  store: VenusStore,
  req: AuthenticatedRequest,
  res: Response,
  user: UserAccount
) {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return null;
  }
  const patientId = String(req.params.patientId ?? 'r1');
  if (!store.getSafeStaffConfig(user.id).configured) {
    res.status(403).json({ error: 'Veuillez d’abord configurer votre clé API.' });
    return null;
  }
  const ctx = resolveChatPatientContext(store, patientId, res);
  if (ctx === undefined) return null;

  const attachments = sanitizeAttachmentsInput(body.attachments);
  if (!attachments) {
    res.status(400).json({ error: 'Format de pièce jointe invalide.' });
    return null;
  }
  const rawMsg = String(body.message ?? '').trim();
  const text = rawMsg || (attachments.length > 0 ? 'Pièce(s) jointe(s) envoyée(s) pour analyse' : '');
  if (!text) {
    res.status(400).json({ error: 'Saisissez un message ou joignez un fichier.' });
    return null;
  }
  return { patientId, ctx, attachments, text };
}

async function handleSendChat(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): Promise<void> {
  const parsed = parseChatTurnRequest(store, req, res, user);
  if (!parsed) return;
  const { patientId, ctx, attachments, text } = parsed;

  const priorHistory = store.getUserStaffChats(user.id)[patientId] ?? [];
  try {
    const full = store.getUserStaffConfig(user.id);
    const aiMsg = await runStaffAiTurn({
      cfg: full.config,
      systemPrompt: full.systemPrompt,
      history: priorHistory,
      question: text,
      attachments,
      service: ctx?.service ?? null,
      patient: ctx?.patient ?? null,
      allServices: store.getServices()
    });
    const thread = store.ensureUserStaffChatThread(user.id, patientId);
    thread.push({ id: randomUUID(), role: 'user', time: 'À l’instant', text, attachments });
    thread.push(aiMsg);
    store.save();
    res.json({ messages: thread });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur lors de l’appel au modèle IA.';
    res.status(502).json({ error: message, messages: priorHistory });
  }
}

function handleCopyToJournal(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return;
  }
  const patientId = String(req.params.patientId ?? '');
  const ctx = store.findPatientContext(patientId);
  if (!ctx) {
    res.status(404).json({ error: 'Malade introuvable.' });
    return;
  }

  const messageId = typeof body.messageId === 'string' ? body.messageId : '';
  const msg = (store.getUserStaffChats(user.id)[patientId] ?? []).find((m) => m.id === messageId && m.role === 'ai');
  if (!msg) {
    res.status(404).json({ error: 'Message IA introuvable.' });
    return;
  }

  prependClinicalUpdate(ctx.patient, {
    id: `cu-staff-${randomUUID().slice(0, 8)}`,
    time: 'Aujourd’hui · Staff Médical (IA)',
    author: user.name,
    note: msg.text,
    noteHtml: formatStaffJournalHtml(msg.text),
    attachments: [] as AttachmentItem[]
  });
  store.save();
  res.json({ serviceId: ctx.service.id, patientId: ctx.patient.id });
}

export function createStaffRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/config', auth, withAuth((_req, res, user) => handleGetConfig(store, res, user)));
  router.put('/config', auth, withAuth((req, res, user) => handleSaveConfig(store, req, res, user)));
  router.delete('/config/key', auth, withAuth((_req, res, user) => handleClearKey(store, res, user)));
  router.post('/config/reset-prompt', auth, withAuth((_req, res, user) => handleResetPrompt(store, res, user)));
  router.get('/chat/:patientId', auth, withAuth((req, res, user) => handleGetChat(store, req, res, user)));
  router.post('/chat/:patientId', auth, withAuth((req, res, user) => handleSendChat(store, req, res, user)));
  router.post('/chat/:patientId/copy-to-journal', auth, withAuth((req, res, user) => handleCopyToJournal(store, req, res, user)));

  return router;
}
