import type { NextFunction, Request, Response } from 'express';
import { sanitizeHtmlFallback } from '../shared/html.js';
import type { AttachmentItem, UserAccount } from '../shared/types.js';
import type { VenusStore } from './store.js';

export const SESSION_COOKIE_NAME = 'venus_sid';
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1e3;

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
    maxAge: SESSION_MAX_AGE_MS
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

/** Returns the authenticated request user or writes HTTP 401 when missing. */
export function getAuthenticatedUser(req: AuthenticatedRequest, res: Response): UserAccount | null {
  if (!req.venusUser) {
    res.status(401).json({ error: 'Authentification requise.' });
    return null;
  }
  return req.venusUser;
}

/** Wraps an Express handler to enforce req.venusUser availability with zero per-route boilerplate. */
export function withAuth(
  handler: (req: AuthenticatedRequest, res: Response, user: UserAccount) => void | Promise<void>
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = getAuthenticatedUser(req, res);
    if (!user) return;
    Promise.resolve(handler(req, res, user)).catch(next);
  };
}

/** Validates that a parsed JSON request body is a non-null plain object. */
export function asRecord(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

/** Validates nested AttachmentItem entries before persisting or passing to views/AI. */
export function sanitizeAttachmentsInput(raw: unknown): AttachmentItem[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const valid: AttachmentItem[] = [];
  for (const item of raw) {
    const rec = asRecord(item);
    if (!rec) continue;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const kind = typeof rec.kind === 'string' ? rec.kind.trim() : '';
    const mime = typeof rec.mime === 'string' ? rec.mime.trim() : '';
    const dataUrl = typeof rec.dataUrl === 'string' ? rec.dataUrl : '';
    if (!id || !name || !kind || !mime) return null;
    valid.push({ id, name, kind, mime, dataUrl });
  }
  return valid;
}

/** Parses a plain record of lab parameter numbers, rejecting empty/non-finite entries. */
export function parseNumericLabMap(raw: unknown): Record<string, number> | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const out: Record<string, number> = {};
  for (const [code, val] of Object.entries(rec)) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      out[code] = val;
    } else if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val.trim().replace(',', '.'));
      if (Number.isFinite(parsed)) out[code] = parsed;
    }
  }
  return out;
}

export function formatCurrentTimestamp(): string {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}h${min}`;
}

export const sanitizeBasicHtml = sanitizeHtmlFallback;
