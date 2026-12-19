import { randomUUID } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { AuthStateResponse, AuthUserResponse, OkResponse } from '../../shared/types.js';
import { hashPassword, verifyPassword } from '../crypto.js';
import {
  clearSessionCookie,
  parseCookies,
  readBodyRecordOr400,
  SESSION_COOKIE_NAME,
  setSessionCookie
} from '../http.js';
import type { VenusStore } from '../store.js';

function handleGetAuthState(store: VenusStore, req: Request, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  // GET handler: use the pure lookup so a read never prunes persisted state.
  const user = store.peekActiveSessionUser(cookies[SESSION_COOKIE_NAME]);
  const remembered = store.getRememberedUser();
  res.json({
    authenticated: Boolean(user),
    currentUser: user ? store.toSafeUser(user) : null,
    rememberedAccount: remembered ? store.toSafeUser(remembered) : null,
    accounts: user ? store.listSafeUsers() : []
  } satisfies AuthStateResponse);
}

function handleQuickLogin(store: VenusStore, _req: Request, res: Response): void {
  const remembered = store.getRememberedUser();
  if (!remembered) {
    res.status(400).json({ error: 'Aucune session mémorisée sur ce poste.' });
    return;
  }
  const session = store.createSession(remembered.id);
  setSessionCookie(res, session.id);
  res.json({ user: store.toSafeUser(remembered) } satisfies AuthUserResponse);
}

function handleLogin(store: VenusStore, req: Request, res: Response): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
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
  res.json({ user: store.toSafeUser(found) } satisfies AuthUserResponse);
}

function parseRegisterPayload(rawBody: Record<string, unknown>) {
  return {
    name: String(rawBody.name ?? '').trim(),
    role: String(rawBody.role ?? '').trim() || 'Anesthésiste-Réanimateur',
    username: String(rawBody.username ?? '').trim(),
    password: String(rawBody.password ?? '')
  };
}

function handleRegister(store: VenusStore, req: Request, res: Response): void {
  const body = readBodyRecordOr400(req, res);
  if (!body) return;
  const input = parseRegisterPayload(body);
  if (!input.name || !input.username || !input.password) {
    res.status(400).json({ error: 'Veuillez remplir le nom complet, l’identifiant et le mot de passe.' });
    return;
  }

  if (store.findUserByIdentifier(input.username) || store.findUserByIdentifier(input.name)) {
    res.status(409).json({ error: 'Cet identifiant ou ce nom est déjà utilisé par un autre compte.' });
    return;
  }

  const account = {
    id: `doc-${randomUUID().slice(0, 8)}`,
    name: input.name,
    shortGreeting: input.name,
    role: input.role,
    username: input.username,
    passwordHash: hashPassword(input.password)
  };
  store.registerUser(account);
  store.setRememberedUserId(account.id);
  const session = store.createSession(account.id);
  setSessionCookie(res, session.id);
  res.status(201).json({ user: store.toSafeUser(account) } satisfies AuthUserResponse);
}

function handleLock(store: VenusStore, req: Request, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  store.deleteSession(cookies[SESSION_COOKIE_NAME]);
  clearSessionCookie(res);
  res.json({ ok: true } satisfies OkResponse);
}

function handleLogout(store: VenusStore, req: Request, res: Response): void {
  const cookies = parseCookies(req.headers.cookie);
  store.deleteSession(cookies[SESSION_COOKIE_NAME]);
  store.setRememberedUserId(null);
  clearSessionCookie(res);
  res.json({ ok: true } satisfies OkResponse);
}

export function createAuthRouter(store: VenusStore): Router {
  const router = Router();
  router.get('/state', (req, res) => handleGetAuthState(store, req, res));
  router.post('/quick-login', (req, res) => handleQuickLogin(store, req, res));
  router.post('/login', (req, res) => handleLogin(store, req, res));
  router.post('/register', (req, res) => handleRegister(store, req, res));
  router.post('/lock', (req, res) => handleLock(store, req, res));
  router.post('/logout', (req, res) => handleLogout(store, req, res));
  return router;
}
