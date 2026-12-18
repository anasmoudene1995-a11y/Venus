import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { NextFunction, Response } from 'express';
import {
  clearSessionCookie,
  getAuthenticatedUser,
  parseCookies,
  requireAuth,
  sanitizeBasicHtml,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  type AuthenticatedRequest
} from '../src/server/http';
import { VenusStore } from '../src/server/store';

function createMockRes() {
  const state: { statusCode: number; body: unknown; cookies: Array<{ name: string; value?: string }> } = {
    statusCode: 200,
    body: null,
    cookies: []
  };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
    cookie(name: string, value: string) {
      state.cookies.push({ name, value });
      return res;
    },
    clearCookie(name: string) {
      state.cookies.push({ name });
      return res;
    }
  } as unknown as Response;
  return { res, state };
}

test('parseCookies decodes valid pairs and ignores empty entries', () => {
  assert.deepEqual(parseCookies(undefined), {});
  assert.deepEqual(parseCookies('venus_sid=abc%20123; theme=olive; invalid'), {
    venus_sid: 'abc 123',
    theme: 'olive'
  });
});

test('sanitizeBasicHtml strips scripts, styles, iframes, and inline event handlers', () => {
  const dirty = '<p onclick="alert(1)">Note</p><script>evil()</script><style>body{}</style><iframe src="x"></iframe>';
  const clean = sanitizeBasicHtml(dirty);
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('<style'), false);
  assert.equal(clean.includes('<iframe'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('Note'), true);
});

test('requireAuth, cookies helpers, and getAuthenticatedUser enforce authentication', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'venus-http-'));
  try {
    const store = new VenusStore(tmpDir);
    const middleware = requireAuth(store);
    const { res, state } = createMockRes();
    let nextCalled = false;
    const next: NextFunction = () => {
      nextCalled = true;
    };

    const unauthReq = { headers: {} } as AuthenticatedRequest;
    middleware(unauthReq, res, next);
    assert.equal(state.statusCode, 401);
    assert.equal(nextCalled, false);
    assert.equal(getAuthenticatedUser(unauthReq, res), null);

    const session = store.createSession('doc-anas');
    const authReq = { headers: { cookie: `${SESSION_COOKIE_NAME}=${session.id}` } } as AuthenticatedRequest;
    const { res: res2, state: state2 } = createMockRes();
    middleware(authReq, res2, next);
    assert.equal(nextCalled, true);
    assert.equal(authReq.venusUser?.id, 'doc-anas');
    assert.equal(getAuthenticatedUser(authReq, res2)?.id, 'doc-anas');

    setSessionCookie(res2, session.id);
    clearSessionCookie(res2);
    assert.equal(state2.cookies[0]?.name, SESSION_COOKIE_NAME);
    assert.equal(state2.cookies[0]?.value, session.id);
    assert.equal(state2.cookies[1]?.name, SESSION_COOKIE_NAME);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
