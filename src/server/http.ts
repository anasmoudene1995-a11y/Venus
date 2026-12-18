import type { NextFunction, Request, Response } from 'express';
import type { AttachmentItem, UserAccount } from '../shared/types.js';
import { SESSION_MAX_AGE_MS, type VenusStore } from './store.js';

export const SESSION_COOKIE_NAME = 'venus_sid';

/** Error carrying an explicit HTTP status; used to keep route error mapping consistent. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly publicMessage = message
  ) {
    super(message);
  }
}

/** Provider/upstream failure — mapped to 502 without leaking local stack details. */
export class ProviderError extends ApiError {
  constructor(message: string, public readonly cause?: unknown) {
    super(502, message, message);
  }
}

export function sendApiError(res: Response, status: number, message: string): void {
  res.status(status).json({ error: message });
}

/** Logs the real failure server-side and returns a generic 500 payload to clients. */
export function sendInternalError(res: Response, err: unknown, context: string): void {
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`VENUS ${context}: ${detail}`);
  res.status(500).json({ error: 'Erreur interne du serveur VENUS.' });
}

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
    const user = store.resolveActiveSessionUser(sid);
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
export function requireAuthenticatedUserOr401(req: AuthenticatedRequest, res: Response): UserAccount | null {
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
    const user = requireAuthenticatedUserOr401(req, res);
    if (!user) return;
    Promise.resolve(handler(req, res, user)).catch(next);
  };
}

/** Validates that a parsed JSON request body is a non-null plain object. */
export function asRecord(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

/** Reads a plain object JSON body or sends HTTP 400 and returns null. */
export function readBodyRecordOr400(req: Request, res: Response): Record<string, unknown> | null {
  const body = asRecord(req.body);
  if (!body) {
    res.status(400).json({ error: 'Requête JSON invalide.' });
    return null;
  }
  return body;
}

export function normalizeText(value: unknown, fallback = ''): string {
  const trimmed = String(value ?? '').trim();
  return trimmed || fallback;
}

export function resolveAge(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

const SAFE_ATTACHMENT_DATA_URL_RE = /^data:(?:image\/(?:png|jpe?g|gif|webp|bmp)|application\/pdf);/i;

function isSafeAttachmentDataUrl(dataUrl: string): boolean {
  if (!dataUrl) return true;
  if (/["'<>]/.test(dataUrl)) return false;
  return SAFE_ATTACHMENT_DATA_URL_RE.test(dataUrl);
}

/** Validates nested AttachmentItem entries before persisting or passing to views/AI. */
export function sanitizeAttachmentsInput(raw: unknown): AttachmentItem[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const valid: AttachmentItem[] = [];
  for (const item of raw) {
    const rec = asRecord(item);
    if (!rec) return null;
    const id = typeof rec.id === 'string' ? rec.id.trim() : '';
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const kind = typeof rec.kind === 'string' ? rec.kind.trim() : '';
    const mime = typeof rec.mime === 'string' ? rec.mime.trim() : '';
    const dataUrl = typeof rec.dataUrl === 'string' ? rec.dataUrl.trim() : '';
    if (!id || !name || !kind || !mime || !isSafeAttachmentDataUrl(dataUrl)) return null;
    valid.push({ id, name, kind, mime, dataUrl });
  }
  return valid;
}

/** Parses a plain record of lab parameter numbers, rejecting invalid or non-finite entries. */
export function parseNumericLabMap(raw: unknown): Record<string, number> | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  const out: Record<string, number> = {};
  for (const [code, val] of Object.entries(rec)) {
    if (typeof val === 'number') {
      if (!Number.isFinite(val)) return null;
      out[code] = val;
    } else if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) continue;
      const parsed = Number(trimmed.replace(',', '.'));
      if (!Number.isFinite(parsed)) return null;
      out[code] = parsed;
    } else if (val !== null && val !== undefined) {
      return null;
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
