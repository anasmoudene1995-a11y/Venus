import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { NextFunction, Response } from 'express';

test('sendInternalError logs the real failure but returns a generic 500 payload', () => {
  let status = 0;
  let body: unknown = null;
  const res = {
    status(code: number) {
      status = code;
      return this;
    },
    json(payload: unknown) {
      body = payload;
      return this;
    }
  } as unknown as Response;
  const originalError = console.error;
  console.error = () => undefined;
  try {
    sendInternalError(res, new Error('mot-de-passe-secret'), 'test');
  } finally {
    console.error = originalError;
  }
  assert.equal(status, 500);
  assert.deepEqual(body, { error: 'Erreur interne du serveur VENUS.' });
  assert.equal(JSON.stringify(body).includes('mot-de-passe-secret'), false);
});
import {
  clearSessionCookie,
  parseCookies,
  parseNumericLabMap,
  readBodyRecordOr400,
  requireAuth,
  requireAuthenticatedUserOr401,
  resolveAge,
  sanitizeAttachmentsInput,
  sendInternalError,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  type AuthenticatedRequest
} from '../src/server/http';
import {
  escapeHtml,
  formatStaffJournalHtml,
  formatStaffRichMessage,
  sanitizeHtmlFallback
} from '../src/shared/html';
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
  const clean = sanitizeHtmlFallback(dirty);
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
    assert.equal(requireAuthenticatedUserOr401(unauthReq, res), null);

    const session = store.createSession('doc-anas');
    const authReq = { headers: { cookie: `${SESSION_COOKIE_NAME}=${session.id}` } } as AuthenticatedRequest;
    const { res: res2, state: state2 } = createMockRes();
    middleware(authReq, res2, next);
    assert.equal(nextCalled, true);
    assert.equal(authReq.venusUser?.id, 'doc-anas');
    assert.equal(requireAuthenticatedUserOr401(authReq, res2)?.id, 'doc-anas');

    setSessionCookie(res2, session.id);
    clearSessionCookie(res2);
    assert.equal(state2.cookies[0]?.name, SESSION_COOKIE_NAME);
    assert.equal(state2.cookies[0]?.value, session.id);
    assert.equal(state2.cookies[1]?.name, SESSION_COOKIE_NAME);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('shared html helpers escape markup, format bold/breaks, and strip dangerous URIs', () => {
  assert.equal(escapeHtml('<div title="a&b">'), '&lt;div title=&quot;a&amp;b&quot;&gt;');
  assert.equal(formatStaffRichMessage('**Urgent** <tag>'), '<strong class="font-bold">Urgent</strong> &lt;tag&gt;');
  assert.equal(formatStaffJournalHtml('**Line1**\nLine2'), '<strong class="font-bold">Line1</strong><br>Line2');
  const unsafe = '<a href="javascript:alert(1)" onclick="x()">Link</a><object data="x"></object><embed src="y">';
  const clean = sanitizeHtmlFallback(unsafe);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('onclick='), false);
  assert.equal(clean.includes('<object'), false);
  assert.equal(clean.includes('<embed'), false);
});

test('http validators enforce strict attachment dataUrls, finite lab maps, JSON body records, and age 0', () => {
  assert.equal(sanitizeAttachmentsInput('bad'), null);
  assert.equal(sanitizeAttachmentsInput([null]), null);
  assert.equal(sanitizeAttachmentsInput([{ id: '1', name: 'x', kind: 'ECG', mime: 'image/png', dataUrl: 'javascript:alert(1)' }]), null);
  assert.equal(sanitizeAttachmentsInput([{ id: '1', name: 'x', kind: 'ECG', mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA"' }]), null);
  const okAtt = sanitizeAttachmentsInput([{ id: '1', name: 'ecg.png', kind: 'ECG', mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA' }]);
  assert.equal(okAtt?.length, 1);

  assert.equal(parseNumericLabMap({ hb: 12.5, k: 'bad' }), null);
  assert.deepEqual(parseNumericLabMap({ hb: '12,5', empty: '' }), { hb: 12.5 });
  assert.equal(resolveAge(0, 45), 0);
  assert.equal(resolveAge('bad', 45), 45);

  const { res, state } = createMockRes();
  assert.equal(readBodyRecordOr400({ body: [] } as unknown as AuthenticatedRequest, res), null);
  assert.equal(state.statusCode, 400);
});
