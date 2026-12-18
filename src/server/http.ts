import type { NextFunction, Request, Response } from 'express';
import type { UserAccount } from '../shared/types.js';
import type { VenusStore } from './store.js';

export const SESSION_COOKIE_NAME = 'venus_sid';

export interface AuthenticatedRequest extends Request {
  venusUser?: UserAccount;
  venusSessionId?: string;
}

/** Parses HTTP Cookie header into a key/value map. */
export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function setSessionCookie(res: Response, sessionId: string): void {
  res.cookie(SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 30 * 24 * 60 * 60 * 1000
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function requireAuth(store: VenusStore) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const cookies = parseCookies(req.headers.cookie);
    const sid = cookies[SESSION_COOKIE_NAME];
    const user = store.getSessionUser(sid);
    if (!user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    req.venusUser = user;
    req.venusSessionId = sid;
    next();
  };
}

export function sanitizeBasicHtml(rawHtml: string): string {
  return rawHtml
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}
