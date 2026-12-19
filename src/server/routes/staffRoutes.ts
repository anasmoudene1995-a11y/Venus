import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { formatStaffJournalHtml } from '../../shared/html.js';
import { AI_PROVIDERS, isStaffProviderId } from '../../shared/providers.js';
import type {
  ApiErrorResponse,
  AttachmentItem,
  PatientRecord,
  ServiceDef,
  StaffChatMessage,
  StaffChatResponse,
  StaffConfigQueryResponse,
  StaffConfigResponse,
  StaffJournalCopyResponse,
  StaffProviderId,
  UserAccount
} from '../../shared/types.js';
import {
  ProviderError,
  readBodyRecordOr400,
  requireAuth,
  sanitizeAttachmentsInput,
  sendInternalError,
  withAuth,
  type AuthenticatedRequest
} from '../http.js';
import { runStaffAiTurn } from '../staffAi.js';
import type { VenusStore } from '../store.js';

function resolveSavedStaffPayload(
  body: Record<string, unknown>,
  existing: ReturnType<VenusStore['getStaffAiSettings']>
): { config: ReturnType<VenusStore['getStaffAiSettings']>['config']; prompt: string } | { error: string } {
  const rawProv = body.provider;
  const provider: StaffProviderId = isStaffProviderId(rawProv) ? rawProv : existing.config.provider;
  const meta = AI_PROVIDERS[provider];
  const model = String(body.model ?? existing.config.model ?? meta.defaultModel).trim();
  const finalKey = (typeof body.apiKey === 'string' ? body.apiKey.trim() : '') || existing.config.apiKey;

  if (!model) return { error: 'Veuillez prÃ©ciser le nom exact du modÃ¨le.' };
  if (!finalKey) return { error: 'Veuillez saisir votre clÃ© API avant dâ€™activer Staff MÃ©dical.' };

  if (typeof body.systemPrompt === 'string' && !body.systemPrompt.trim()) {
    return { error: 'Les instructions systÃ¨me ne peuvent pas Ãªtre vides.' };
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
  } satisfies StaffConfigQueryResponse);
}

function handleSaveConfig(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const existing = store.getStaffAiSettings(user.id);
  const parsed = resolveSavedStaffPayload(body, existing);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  store.saveStaffAiSettings(user.id, parsed.config, parsed.prompt);
  res.json({ config: store.getSafeStaffConfig(user.id) } satisfies StaffConfigResponse);
}

function handleClearKey(store: VenusStore, res: Response, user: UserAccount): void {
  store.clearUserStaffApiKey(user.id);
  res.json({ config: store.getSafeStaffConfig(user.id) } satisfies StaffConfigResponse);
}

function handleResetPrompt(store: VenusStore, res: Response, user: UserAccount): void {
  const current = store.getStaffAiSettings(user.id);
  store.saveStaffAiSettings(user.id, current.config, store.getDefaultPrompt());
  res.json({ config: store.getSafeStaffConfig(user.id) } satisfies StaffConfigResponse);
}

function findChatContextOr404(
  store: VenusStore,
  patientId: string,
  res: Response
): { service: ServiceDef | null; patient: PatientRecord | null } | null {
  if (patientId === '__all__') return { service: null, patient: null };
  const ctx = store.findPatientContext(patientId);
  if (!ctx) {
    res.status(404).json({ error: 'Malade introuvable pour cette discussion.' });
    return null;
  }
  return ctx;
}

/** Read-only: GET returns the persisted thread (or empty). Initial synthesis happens on POST. */
function handleGetChat(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const patientId = String(req.params.patientId ?? 'r1');
  if (!store.getSafeStaffConfig(user.id).configured) {
    res.status(403).json({ error: 'Veuillez dâ€™abord configurer votre clÃ© API.' });
    return;
  }
  if (patientId !== '__all__' && !store.findPatientContext(patientId)) {
    res.status(404).json({ error: 'Malade introuvable pour cette discussion.' });
    return;
  }
  res.json({ messages: store.getUserStaffChats(user.id)[patientId] ?? [] } satisfies StaffChatResponse);
}

function respondStaffError(res: Response, err: unknown, context: string, messages?: StaffChatMessage[]): void {
  if (err instanceof ProviderError) {
    res.status(502).json({ error: err.publicMessage, ...(messages ? { messages } : {}) } satisfies ApiErrorResponse);
    return;
  }
  sendInternalError(res, err, context);
}

function validateChatTurnOrError(
  store: VenusStore,
  req: AuthenticatedRequest,
  res: Response,
  user: UserAccount
) {
  const body = readBodyRecordOr400(req, res);
  if (!body) return null;
  const patientId = String(req.params.patientId ?? 'r1');
  if (!store.getSafeStaffConfig(user.id).configured) {
    res.status(403).json({ error: 'Veuillez dâ€™abord configurer votre clÃ© API.' });
    return null;
  }
  const ctx = findChatContextOr404(store, patientId, res);
  if (!ctx) return null;

  const attachments = sanitizeAttachmentsInput(body.attachments);
  if (!attachments) {
    res.status(400).json({ error: 'Format de piÃ¨ce jointe invalide.' });
    return null;
  }
  const rawMsg = String(body.message ?? '').trim();
  const text = rawMsg || (attachments.length > 0 ? 'PiÃ¨ce(s) jointe(s) envoyÃ©e(s) pour analyse' : '');
  if (!text) {
    res.status(400).json({ error: 'Saisissez un message ou joignez un fichier.' });
    return null;
  }
  return { patientId, ctx, attachments, text };
}

async function handleSendChat(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): Promise<void> {
  const parsed = validateChatTurnOrError(store, req, res, user);
  if (!parsed) return;
  const { patientId, ctx, attachments, text } = parsed;

  const priorHistory = store.getUserStaffChats(user.id)[patientId] ?? [];
  try {
    const full = store.getStaffAiSettings(user.id);
    const aiMsg = await runStaffAiTurn({
      cfg: full.config,
      systemPrompt: full.systemPrompt,
      history: priorHistory,
      question: text,
      attachments,
      service: ctx.service,
      patient: ctx.patient,
      allServices: store.getServices()
    });
    const thread = store.ensureUserStaffChatThread(user.id, patientId);
    thread.push({ id: randomUUID(), role: 'user', time: 'Ã€ lâ€™instant', text, attachments });
    thread.push(aiMsg);
    store.save();
    res.json({ messages: thread } satisfies StaffChatResponse);
  } catch (err) {
    respondStaffError(res, err, 'staff-chat', priorHistory);
  }
}

function handleCopyToJournal(store: VenusStore, req: AuthenticatedRequest, res: Response, user: UserAccount): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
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

  store.addClinicalUpdate(ctx.patient.id, {
    id: `cu-staff-${randomUUID().slice(0, 8)}`,
    time: 'Aujourdâ€™hui Â· Staff MÃ©dical (IA)',
    author: user.name,
    authorId: user.id,
    note: msg.text,
    noteHtml: formatStaffJournalHtml(msg.text),
    attachments: [] as AttachmentItem[]
  });
  res.json({ serviceId: ctx.service.id, patientId: ctx.patient.id } satisfies StaffJournalCopyResponse);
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
