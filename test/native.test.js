import test from 'node:test';
import assert from 'node:assert/strict';

import {
  APP_URL_SCHEME,
  NATIVE_AUTH_CALLBACK,
  authCallbackFromUrl,
  authRedirectTo,
  closeSystemBrowser,
  isNativeApp,
  launchUrl,
  openInSystemBrowser,
  subscribeAuthCallback,
} from '../lib/native.js';

const nativeCap = (browser, app) => ({
  isNativePlatform: () => true,
  Plugins: { ...(browser ? { Browser: browser } : {}), ...(app ? { App: app } : {}) },
});

test('앱 안에서 도는지 판별한다', () => {
  assert.equal(isNativeApp(undefined), false);
  assert.equal(isNativeApp({}), false);
  assert.equal(isNativeApp({ isNativePlatform: () => false }), false);
  assert.equal(isNativeApp({ isNativePlatform: () => true }), true);
  // 구형 주입 방식(불리언)도 받아 준다
  assert.equal(isNativeApp({ isNative: true }), true);
});

test('로그인 복귀 주소: 앱은 딥링크, 웹은 지금 주소', () => {
  assert.equal(APP_URL_SCHEME, 'sokboyne');
  assert.equal(NATIVE_AUTH_CALLBACK, 'sokboyne://auth-callback');
  assert.equal(
    authRedirectTo({ native: true, origin: 'https://sokboyne.vercel.app', pathname: '/' }),
    'sokboyne://auth-callback',
  );
  assert.equal(
    authRedirectTo({ native: false, origin: 'https://sokboyne.vercel.app', pathname: '/' }),
    'https://sokboyne.vercel.app/',
  );
  assert.equal(authRedirectTo({ native: false }), '/');
});

test('딥링크에서 로그인 콜백만 골라 낸다', () => {
  assert.deepEqual(authCallbackFromUrl('sokboyne://auth-callback?code=abc&state=xyz'), {
    search: '?code=abc&state=xyz',
  });
  assert.deepEqual(authCallbackFromUrl('sokboyne://auth-callback'), { search: '' });
  // 끝 슬래시·대소문자 차이는 같은 주소로 본다
  assert.deepEqual(authCallbackFromUrl('SOKBOYNE://Auth-Callback/?code=1'), { search: '?code=1' });
  // 다른 딥링크·웹 콜백·빈 값은 우리 것이 아니다
  assert.equal(authCallbackFromUrl('sokboyne://other?code=1'), null);
  assert.equal(authCallbackFromUrl('ggoripin://auth-callback?code=1'), null);
  assert.equal(authCallbackFromUrl('https://sokboyne.vercel.app/?code=abc'), null);
  assert.equal(authCallbackFromUrl(''), null);
  assert.equal(authCallbackFromUrl(null), null);
});

test('앱에서는 로그인 화면을 시스템 브라우저로 연다', async () => {
  const opened = [];
  const cap = nativeCap({ open: async (options) => opened.push(options) });
  const via = await openInSystemBrowser('https://nhdzexqkibotubfovbpa.supabase.co/auth/v1/authorize?provider=google', cap);
  assert.equal(via, 'browser');
  assert.equal(opened.length, 1);
  assert.match(opened[0].url, /provider=google/);
});

test('브라우저 플러그인이 없는 환경(웹)에서는 주소 이동으로 대신한다', async () => {
  const previous = globalThis.location;
  const assigned = [];
  try {
    // node 에는 window.location 이 없으므로 최소한의 가짜 객체를 끼운다
    globalThis.location = { assign: (url) => assigned.push(url) };
    const via = await openInSystemBrowser('https://example.com/login', nativeCap(null));
    assert.equal(via, 'location');
    assert.deepEqual(assigned, ['https://example.com/login']);
  } finally {
    if (previous === undefined) delete globalThis.location;
    else globalThis.location = previous;
  }
});

test('시스템 브라우저 닫기: 성공·실패 모두 조용히 지나간다', async () => {
  assert.equal(await closeSystemBrowser(nativeCap({ close: async () => {} })), true);
  assert.equal(
    await closeSystemBrowser(
      nativeCap({
        close: async () => {
          throw new Error('already closed');
        },
      }),
    ),
    false,
  );
  assert.equal(await closeSystemBrowser(nativeCap(null)), false);
});

test('앱이 딥링크로 열렸다면 launch URL 을 읽는다', async () => {
  const cap = nativeCap(null, { getLaunchUrl: async () => ({ url: 'sokboyne://auth-callback?code=1' }) });
  assert.equal(await launchUrl(cap), 'sokboyne://auth-callback?code=1');
  assert.equal(await launchUrl(nativeCap(null)), '');
  assert.equal(
    await launchUrl(
      nativeCap(null, {
        getLaunchUrl: async () => {
          throw new Error('no launch url');
        },
      }),
    ),
    '',
  );
});

test('앱 딥링크를 구독해 로그인 콜백만 넘긴다', async () => {
  let listener = null;
  let removed = false;
  const cap = nativeCap(null, {
    addListener: async (event, handler) => {
      assert.equal(event, 'appUrlOpen');
      listener = handler;
      return { remove: () => (removed = true) };
    },
  });

  const seen = [];
  const unsubscribe = await subscribeAuthCallback((search) => seen.push(search), cap);
  assert.equal(typeof unsubscribe, 'function');

  listener({ url: 'https://sokboyne.vercel.app/' }); // 앱 내부 이동은 무시
  listener({ url: 'sokboyne://auth-callback?code=abc' });
  listener({ url: 'sokboyne://auth-callback?error=access_denied' });

  assert.deepEqual(seen, ['?code=abc', '?error=access_denied']);
  unsubscribe();
  assert.equal(removed, true);
});

test('App 플러그인이 없으면 구독하지 않는다(웹)', async () => {
  assert.equal(await subscribeAuthCallback(() => {}, nativeCap(null)), null);
  assert.equal(await subscribeAuthCallback(() => {}, undefined), null);
});
