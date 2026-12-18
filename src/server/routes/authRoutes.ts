import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { hashPassword, verifyPassword } from '../crypto.js';
import {
  clearSessionCookie,
  parseCookies,
  SESSION_COOKIE_NAME,
  setSessionCookie
} from '../http.js';
import type { VenusStore } from '../store.js';

export function createAuthRouter(store: VenusStore): Router {
  const router = Router();

  router.get('/state', (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    const user = store.getSessionUser(cookies[SESSION_COOKIE_NAME]);
    const remembered = store.getRememberedUser();
    res.json({
      authenticated: Boolean(user),
      currentUser: user ? store.toSafeUser(user) : null,
      rememberedAccount: remembered ? store.toSafeUser(remembered) : null,
      accounts: store.listSafeUsers()
    });
  });

  router.post('/quick-login', (_req: Request, res: Response) => {
    const remembered = store.getRememberedUser();
    if (!remembered) {
      res.status(400).json({ error: 'Aucune session mémorisée sur ce poste.' });
      return;
    }
    const session = store.createSession(remembered.id);
    setSessionCookie(res, session.id);
    res.json({ user: store.toSafeUser(remembered) });
  });

  router.post('/login', (req: Request, res: Response) => {
    const body = req.body as { identifier?: string; password?: string; remember?: boolean };
    const identifier = String(body.identifier ?? '').trim();
    const password = String(body.password ?? '');
    const remember = body.remember !== false;

    if (!identifier || !password) {
      res.status(400).json({ error: 'Veuillez renseigner votre identifiant et votre mot de passe.' });
      return;
    }

    const found = store.findUserByIdentifier(identifier);
    if (!found || !verifyPassword(password, found.passwordHash)) {
      res.status(401).json({ error: 'Identifiant ou mot de passe incorrect.' });
      return;
    }

    store.setRememberedUserId(remember ? found.id : null);
    const session = store.createSession(found.id);
    setSessionCookie(res, session.id);
    res.json({ user: store.toSafeUser(found) });
  });

  router.post('/register', (req: Request, res: Response) => {
    const body = req.body as { name?: string; role?: string; username?: string; password?: string };
    const name = String(body.name ?? '').trim();
    const role = String(body.role ?? '').trim() || 'Anesthésiste-Réanimateur';
    const username = String(body.username ?? '').trim();
    const password = String(body.password ?? '');

    if (!name || !username || !password) {
      res.status(400).json({ error: 'Veuillez remplir le nom complet, l’identifiant et le mot de passe.' });
      return;
    }

    const existing = store.findUserByIdentifier(username);
    const account = {
      id: existing ? existing.id : `doc-${randomUUID().slice(0, 8)}`,
      name,
      shortGreeting: name,
      role,
      username,
      passwordHash: hashPassword(password)
    };
    store.addOrUpdateUser(account);
    store.setRememberedUserId(account.id);
    const session = store.createSession(account.id);
    setSessionCookie(res, session.id);
    res.status(201).json({ user: store.toSafeUser(account) });
  });

  router.post('/lock', (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    store.deleteSession(cookies[SESSION_COOKIE_NAME]);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.post('/logout', (req: Request, res: Response) => {
    const cookies = parseCookies(req.headers.cookie);
    store.deleteSession(cookies[SESSION_COOKIE_NAME]);
    store.setRememberedUserId(null);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  return router;
}
