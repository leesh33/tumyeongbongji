import type { CapacitorConfig } from '@capacitor/cli';

/**
 * 속보이네 iOS 앱(Capacitor 8) 설정.
 *
 * 이 앱은 빌드 없는 정적 사이트지만, 네이티브 껍데기는 웹 자산을 넣지 않고
 * WKWebView 로 라이브 주소를 그대로 연다(`server.url`). 그래서:
 *  · 웹을 배포하면 앱 화면도 같이 최신이 된다(심사 기간에는 main 배포를 함부로 바꾸지 않는다).
 *  · Supabase 세션(localStorage)과 OAuth `redirectTo` 가 웹과 같은 오리진에서 그대로 동작한다.
 *  · `webDir`(web/)은 cap sync 가 요구하는 자리 채우기용이다 — 실제 로드에는 쓰이지 않는다.
 *
 * 소셜 로그인은 앱에서만 시스템 브라우저(SFSafariViewController)로 열고
 * `sokboyne://auth-callback` 딥링크로 돌아온다(웹뷰 안에서 열면 Google 이
 * 403 disallowed_useragent 로 막는다). 스킴은 ios/App/App/Info.plist 의 CFBundleURLTypes 와
 * lib/native.js 의 NATIVE_AUTH_CALLBACK 이 같은 값이어야 한다.
 */
const LIVE_URL = 'https://sokboyne.vercel.app';

const config: CapacitorConfig = {
  appId: 'com.sokboyne.app',
  appName: '속보이네',
  webDir: 'web',
  server: {
    url: LIVE_URL,
    cleartext: false,
    // WebView 안에서 이동을 허용할 호스트. 여기 없는 외부 링크는 시스템 브라우저로 연다.
    allowNavigation: ['sokboyne.vercel.app', '*.vercel.app', '*.supabase.co'],
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#EFE4D6',
    // OAuth 는 SFSafariViewController 로 열고 딥링크로 돌아오므로 App-Bound Domains 제한을 쓰지 않는다.
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
