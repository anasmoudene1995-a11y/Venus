import { randomUUID } from 'node:crypto';
import { Router, type Response } from 'express';
import { AI_PROVIDERS } from '../../shared/providers.js';
import type { AttachmentItem, StaffChatMessage, StaffProviderId } from '../../shared/types.js';
import { requireAuth, type AuthenticatedRequest } from '../http.js';
import { runStaffAiTurn } from '../staffAi.js';
import type { VenusStore } from '../store.js';

export function createStaffRouter(store: VenusStore): Router {
  const router = Router();
  const auth = requireAuth(store);

  router.get('/config', auth, (req: AuthenticatedRequest, res: Response) => {
    res.json({
      config: store.getSafeStaffConfig(req.venusUser!.id),
      defaultPrompt: store.getDefaultPrompt()
    });
  });

  router.put('/config', auth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.venusUser!.id;
    const existing = store.getUserStaffConfig(userId);
    const body = req.body as {
      provider?: StaffProviderId;
      model?: string;
      customModel?: string;
      apiKey?: string;
      baseUrl?: string;
      anonymize?: boolean;
      systemPrompt?: string;
    };

    const provider: StaffProviderId = body.provider && body.provider in AI_PROVIDERS
      ? body.provider
      : existing.config.provider;
    const meta = AI_PROVIDERS[provider];
    const model = String(body.model ?? existing.config.model ?? meta.defaultModel).trim();
    const incomingKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    const finalKey = incomingKey || existing.config.apiKey;

    if (!model) {
      res.status(400).json({ error: 'Veuillez préciser le nom exact du modèle.' });
      return;
    }
    if (!finalKey) {
      res.status(400).json({ error: 'Veuillez saisir votre clé API avant d’activer Staff Médical.' });
      return;
    }

    store.saveUserStaffConfig(
      userId,
      {
        configured: true,
        provider,
        model,
        customModel: String(body.customModel ?? '').trim(),
        apiKey: finalKey,
        baseUrl: String(body.baseUrl ?? meta.baseUrl).trim(),
        anonymize: body.anonymize !== false
      },
      typeof body.systemPrompt === 'string' ? body.systemPrompt : existing.systemPrompt
    );

    res.json({ config: store.getSafeStaffConfig(userId) });
  });

  router.delete('/config/key', auth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.venusUser!.id;
    store.clearUserStaffApiKey(userId);
    res.json({ config: store.getSafeStaffConfig(userId) });
  });

  router.post('/config/reset-prompt', auth, (req: AuthenticatedRequest, res: Response) => {
    const userId = req.venusUser!.id;
    const current = store.getUserStaffConfig(userId);
    store.saveUserStaffConfig(userId, current.config, store.getDefaultPrompt());
    res.json({ config: store.getSafeStaffConfig(userId) });
  });

  router.get('/chat/:patientId', auth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.venusUser!;
    const patientId = String(req.params.patientId ?? 'r1');
    const safeCfg = store.getSafeStaffConfig(user.id);
    if (!safeCfg.configured) {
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
  });

  router.post('/chat/:patientId', auth, async (req: AuthenticatedRequest, res: Response) => {
    const user = req.venusUser!;
    const patientId = String(req.params.patientId ?? 'r1');
    const safeCfg = store.getSafeStaffConfig(user.id);
    if (!safeCfg.configured) {
      res.status(403).json({ error: 'Veuillez d’abord configurer votre clé API.' });
      return;
    }

    const body = req.body as { message?: string; attachments?: AttachmentItem[] };
    const attachments = Array.isArray(body.attachments) ? body.attachments : [];
    const text = String(body.message ?? '').trim() || (attachments.length > 0 ? 'Pièce(s) jointe(s) envoyée(s) pour analyse' : '');
    if (!text) {
      res.status(400).json({ error: 'Saisissez un message ou joignez un fichier.' });
      return;
    }

    const chats = store.getUserStaffChats(user.id);
    if (!chats[patientId]) chats[patientId] = [];
    const userMsg: StaffChatMessage = {
      id: randomUUID(),
      role: 'user',
      time: 'À l’instant',
      text,
      attachments
    };
    chats[patientId].push(userMsg);

    try {
      const full = store.getUserStaffConfig(user.id);
      const ctx = patientId === '__all__' ? null : store.findPatientContext(patientId);
      const aiMsg = await runStaffAiTurn({
        cfg: full.config,
        systemPrompt: full.systemPrompt,
        history: chats[patientId].slice(0, -1),
        question: text,
        attachments,
        service: ctx?.service ?? null,
        patient: ctx?.patient ?? null,
        allServices: store.getServices()
      });
      chats[patientId].push(aiMsg);
      store.save();
      res.json({ messages: chats[patientId] });
    } catch (err) {
      store.save();
      const message = err instanceof Error ? err.message : 'Erreur lors de l’appel au modèle IA.';
      res.status(502).json({ error: message, messages: chats[patientId] });
    }
  });

  router.post('/chat/:patientId/copy-to-journal', auth, (req: AuthenticatedRequest, res: Response) => {
    const user = req.venusUser!;
    const patientId = String(req.params.patientId ?? '');
    const ctx = store.findPatientContext(patientId);
    if (!ctx) {
      res.status(404).json({ error: 'Malade introuvable.' });
      return;
    }

    const { messageId } = req.body as { messageId?: string };
    const chats = store.getUserStaffChats(user.id);
    const msg = (chats[patientId] ?? []).find((m) => m.id === messageId && m.role === 'ai');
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
  });

  return router;
}
