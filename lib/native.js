// iOS 앱(Capacitor) 안에서의 로그인·딥링크 처리.
//
// 배경
//   앱은 WKWebView 로 라이브 사이트(server.url)를 그대로 연다. 그래서 화면 코드는 웹과 똑같다.
//   다만 소셜 로그인은 WebView 안에서 열면 Google 이 `403 disallowed_useragent` 로 막는다.
//   그래서 앱에서는 로그인 화면만 시스템 브라우저(SFSafariViewController)로 열고,
//   `sokboyne://auth-callback?code=...` 딥링크로 앱에 돌아와 세션을 교환한다.
//
// 주의
//   이 저장소는 빌드 없는 정적 사이트라 번들러가 없다. `@capacitor/*` 패키지를 import 하면
//   브라우저가 맨 이름(bare specifier)을 못 읽으므로, 네이티브 플러그인은 Capacitor 가 넣어 주는
//   전역(`window.Capacitor.Plugins`)으로만 접근한다.
//   패키지(@capacitor/core·ios·browser·app)는 네이티브 프로젝트에 넣기 위해 설치만 해 둔다.

export const APP_URL_SCHEME = 'sokboyne';
export const NATIVE_AUTH_CALLBACK = `${APP_URL_SCHEME}://auth-callback`;
/** 앱에서 로그인을 마치고 돌아온 뒤 열 화면을 기억해 두는 저장소 키(웹의 tb-auth-return 과 같은 역할) */
export const NATIVE_RETURN_KEY = 'tb-native-return';

/** Capacitor 안에서 돌고 있는가 (웹 브라우저에서는 항상 false) */
export function isNativeApp(cap = globalThis.Capacitor) {
  try {
    if (!cap) return false;
    if (typeof cap.isNativePlatform === 'function') return Boolean(cap.isNativePlatform());
    return Boolean(cap.isNative);
  } catch {
    return false;
  }
}

function plugin(name, cap) {
  try {
    return cap?.Plugins?.[name] ?? null;
  } catch {
    return null;
  }
}

export function browserPlugin(cap = globalThis.Capacitor) {
  return plugin('Browser', cap);
}

export function appPlugin(cap = globalThis.Capacitor) {
  return plugin('App', cap);
}

/**
 * 로그인을 마친 뒤 Supabase 가 돌려보낼 주소.
 *   웹  → 지금 보고 있는 주소(예: https://sokboyne.vercel.app/)
 *   앱  → sokboyne://auth-callback  (Supabase Redirect URLs 에 등록돼 있어야 한다)
 */
export function authRedirectTo({ native, origin = '', pathname = '/' } = {}) {
  if (native) return NATIVE_AUTH_CALLBACK;
  return `${String(origin ?? '')}${String(pathname ?? '/')}`;
}

/**
 * 딥링크 주소가 우리 로그인 콜백인지 보고, 쿼리 문자열만 꺼낸다.
 *   sokboyne://auth-callback?code=abc&state=  →  { search: '?code=abc&state=' }
 *   sokboyne://auth-callback                 →  { search: '' }
 *   https://sokboyne.vercel.app/?code=abc    →  null (웹 콜백은 기존 경로가 처리한다)
 * @returns {{search:string}|null}
 */
export function authCallbackFromUrl(url) {
  const raw = String(url ?? '').trim();
  if (!raw) return null;
  const queryIndex = raw.indexOf('?');
  const base = (queryIndex >= 0 ? raw.slice(0, queryIndex) : raw).replace(/\/+$/, '').toLowerCase();
  const hashIndex = base.indexOf('#');
  const head = hashIndex >= 0 ? base.slice(0, hashIndex) : base;
  if (head !== NATIVE_AUTH_CALLBACK.toLowerCase()) return null;
  const search = queryIndex >= 0 ? raw.slice(queryIndex) : '';
  return { search };
}

/** 앱 안에서 로그인 화면을 시스템 브라우저로 연다. 플러그인이 없으면(웹) 그냥 이동한다. */
export async function openInSystemBrowser(url, cap = globalThis.Capacitor) {
  const browser = browserPlugin(cap);
  if (browser && typeof browser.open === 'function') {
    await browser.open({ url: String(url ?? ''), presentationStyle: 'fullscreen' });
    return 'browser';
  }
  globalThis.location?.assign?.(String(url ?? ''));
  return 'location';
}

/** 시스템 브라우저를 닫는다(로그인을 마쳤거나 취소했을 때) */
export async function closeSystemBrowser(cap = globalThis.Capacitor) {
  const browser = browserPlugin(cap);
  if (browser && typeof browser.close === 'function') {
    try {
      await browser.close();
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/** 앱이 딥링크로 새로 열렸다면 그 주소(없으면 '') — 리스너를 붙이기 전에 온 콜백을 놓치지 않기 위해 */
export async function launchUrl(cap = globalThis.Capacitor) {
  const app = appPlugin(cap);
  if (!app || typeof app.getLaunchUrl !== 'function') return '';
  try {
    const result = await app.getLaunchUrl();
    return String(result?.url ?? '');
  } catch {
    return '';
  }
}

/**
 * 앱으로 들어오는 딥링크를 구독한다.
 * @param {(search:string, url:string)=>void} handler 로그인 콜백일 때만 불린다
 * @param {object} [cap]
 * @returns {Promise<Function|null>} 구독 해제 함수
 */
export async function subscribeAuthCallback(handler, cap = globalThis.Capacitor) {
  const app = appPlugin(cap);
  if (!app || typeof app.addListener !== 'function') return null;
  try {
    const handle = await app.addListener('appUrlOpen', (event) => {
      const url = String(event?.url ?? '');
      const parsed = authCallbackFromUrl(url);
      if (parsed) handler(parsed.search, url);
    });
    return () => {
      try {
        handle?.remove?.();
      } catch {
        /* 이미 사라진 리스너면 무시 */
      }
    };
  } catch {
    return null;
  }
}

/** 앱인지에 따라 로그인 이동 방법을 정한다(테스트에서 그대로 확인) */
export function openLoginUrl(url, cap = globalThis.Capacitor) {
  return isNativeApp(cap) ? openInSystemBrowser(url, cap) : globalThis.location?.assign?.(url);
}
