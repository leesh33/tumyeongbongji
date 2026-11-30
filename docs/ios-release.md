# iOS App Store 출시 가이드 (속보이네)

맥 없이 **GitHub Actions 의 macOS 러너**에서 빌드해 TestFlight/App Store Connect 로 올리는 방법과,
App Store Connect 에 사람이 직접 넣어야 하는 항목을 정리했습니다.
(꼬리핀의 `docs/ios-apple-setup.md` 경험을 속보이네에 맞춰 다시 쓴 문서입니다.)

- 라이브(앱이 여는 주소): <https://sokboyne.vercel.app>
- 번들 ID: `com.sokboyne.app` · 앱 이름: `속보이네` · 딥링크 스킴: `sokboyne`
- 빌드 워크플로: `.github/workflows/ios-testflight.yml` (같은 내용을 `docs/ios-testflight.yml` 에도 두었습니다 — 아래 2장의 '워크플로 파일 넣기' 참고)

---

## 0. 지금 저장소에 들어 있는 것

| 항목 | 상태 |
| --- | --- |
| `capacitor.config.ts` | ✅ `appId com.sokboyne.app`, `appName 속보이네`, `server.url` = 라이브 주소, `allowNavigation` 웹/서브도메인/Supabase |
| `ios/` Xcode 프로젝트(SPM) | ✅ `npx cap add ios --packagemanager SPM` (Capacitor 8.6.3, iOS 15+). CocoaPods 없음 |
| 딥링크 `sokboyne://auth-callback` | ✅ `ios/App/App/Info.plist` `CFBundleURLTypes` + `lib/native.js` (같은 값이어야 함) |
| 앱 안 로그인(시스템 브라우저) | ✅ `lib/native.js` + `app.js` — 앱에서만 `Browser.open` → 딥링크 복귀 → 세션 교환 |
| 권한 문구 3종 · 수출 규정 면제 | ✅ 카메라 / 사진첩 / 사진첩 저장, `ITSAppUsesNonExemptEncryption=false` |
| 앱 아이콘 | ✅ 1024×1024 **알파 없음** — `tools/make_ios_icon.py` 로 다시 만들 수 있음 |
| 개인정보처리방침 · 이용약관 | ✅ 앱 안 `#/privacy` · `#/terms`(로그인 없이 열림) + 해시 없는 정적 페이지 **`/privacy` · `/terms`** (`node tools/build_legal_pages.js` 가 `lib/legal.js` 로 생성) |
| 계정 삭제 | ✅ 내 프로필 → 계정 삭제 (확인 문구 입력 → 댓글·폴더·프로필 삭제) |
| Supabase Redirect URL `sokboyne://auth-callback` | ✅ 2026-11-30 대시보드에 추가(총 9개) |
| 프로필 본인 행 DELETE 정책 | ✅ `tools/migrations/2026-11-30-account-deletion.sql` 실행 완료(`tb_profiles_delete_own`) |
| App Store Connect 앱 레코드(`속보이네`, ID 6840892319)·앱 정보·가격·개인정보·스크린샷 5장 | ✅ 2026-11-30 등록 완료 |
| GitHub Secrets 4개 | ✅ 2026-11-30 등록 완료 |
| `.github/workflows/ios-testflight.yml` | ✅ 2026-11-30 main 에 추가(GitHub 웹 업로드 경로) |

### 웹을 그대로 여는 앱이라서 중요한 점

`server.url` 로 라이브 주소를 열기 때문에 **웹 배포가 곧 앱 화면 배포**입니다.
그래서 네이티브 설정·플러그인·권한 문구·아이콘을 바꿀 때만 다시 빌드하면 되고,
화면 문구·기능은 Vercel 배포만으로 앱에도 반영됩니다.
다만 **심사 기간에는 `main` 배포를 함부로 바꾸지 마세요**(심사에 낸 화면과 실제 화면이 달라지면 반려 사유가 됩니다).

---

## 1. 앱 안 로그인이 앱에서만 다른 이유

WKWebView 안에서 Google OAuth 를 열면 Google 이 `403 disallowed_useragent` 로 막습니다.
그래서 앱에서는:

1. 로그인 버튼 → `Browser.open()` 으로 **시스템 브라우저(SFSafariViewController)** 에서 Supabase authorize 화면을 연다.
2. 로그인을 마치면 Supabase 가 `sokboyne://auth-callback?code=…` 로 돌려보내고, iOS 가 앱을 연다.
3. 앱이 `appUrlOpen`(또는 `getLaunchUrl`)으로 받아 `handleCallback` 으로 세션을 교환한다(PKCE verifier 는 WebView 의 localStorage 에 남아 있다).

이 흐름이 동작하려면 **Supabase Authentication → URL Configuration → Redirect URLs** 에
`sokboyne://auth-callback` 이 있어야 합니다(2026-11-30 추가됨).
빠지면 로그인 후 `redirect_to is not allowed` 로 끊깁니다.

---

## 2. GitHub Secrets (한 번만)

### 2-0. 워크플로 파일 넣기

이 저장소에 연결된 자동화 앱(GitHub App)에는 **workflows 권한이 없어서** `.github/workflows/` 파일을
대신 push 할 수 없습니다. 그래서 같은 내용을 **`docs/ios-testflight.yml`** 에도 두었습니다. 아래 둘 중 하나로 넣어 주세요.

1. (권장) GitHub App 권한에 **Workflows: Read and write** 를 켜 달라고 한 뒤, 그 자동화에 파일 추가를 맡긴다.
2. github.com 에서 **Add file → Create new file** → 이름 `.github/workflows/ios-testflight.yml` →
   `docs/ios-testflight.yml` 내용을 그대로 붙여넣고 Commit.

넣은 뒤 Actions 탭에 **iOS TestFlight** 가 보이면 성공입니다.

> 2026-11-30 실제로는 **GitHub 웹(Upload files → `.github/workflows/` 경로)으로 커밋**해 넣었습니다(자동화 앱의 workflows 권한 거부 확인 후).

### 2-1. Secrets

GitHub 저장소 → **Settings → Secrets and variables → Actions → New repository secret**

| Secret | 값 | 어디서 |
| --- | --- | --- |
| `APP_STORE_CONNECT_API_KEY_ID` | 키 ID 10자 (예: `2X9ABCD3EF`) | App Store Connect → Users and Access → Integrations → **App Store Connect API** → Team Keys → `+` |
| `APP_STORE_CONNECT_ISSUER_ID` | Issuer ID(UUID) | 같은 화면 위쪽 Issuer ID |
| `APP_STORE_CONNECT_API_PRIVATE_KEY` | `AuthKey_XXXXXXXXXX.p8` **파일 내용 전체** | 키를 만들 때 **딱 한 번** 내려받을 수 있음 |
| `APPLE_TEAM_ID` | 팀 ID 10자 (속보이네: `LH82P8DQ96`) | Apple Developer 계정 우측 상단 / Membership |

- 키 권한(Role)은 **Admin** 이어야 합니다. App Manager 키는 아카이브까지는 되지만 업로드 단계에서
  `error: exportArchive Cloud signing permission error` / `No signing certificate "iOS Distribution" found` 로 실패합니다
  (2026-11-30 실측. Apple 포럼에도 같은 제한이 보고되어 있습니다 — 클라우드 관리 배포 인증서는 Admin 키만 사용).
- `.p8` 은 잃어버리면 폐기(Revoke)하고 새로 만들어야 합니다. 저장소에는 절대 커밋하지 마세요.

### 실행

Actions → **iOS TestFlight** → Run workflow

| 입력 | 설명 |
| --- | --- |
| `marketing_version` | App Store 에 보이는 버전(예: `1.0.0`) |
| `build_number` | 비우면 실행 번호(`github.run_number`). **업로드마다 반드시 커야** 합니다 |
| `upload` | 켜면 App Store Connect 로 업로드, 끄면 `.ipa` 만 Artifacts 에 남김 |

워크플로가 하는 일: `npm ci` → `npm test` → `npx cap sync ios` → Info.plist·아이콘 사전 점검 →
`xcodebuild archive` → `xcodebuild -exportArchive`(`destination=upload`).
서명은 **App Store Connect API 키 + 자동 서명**(`-allowProvisioningUpdates`)이라 맥에 로그인해 둔 인증서가 필요 없습니다.
첫 실행에서 `com.sokboyne.app` App ID 와 프로비저닝 프로파일이 자동으로 만들어집니다(안 되면 3-1 참고).

**러너** — `runs-on: macos-26-intel`(인텔, macOS 26 · Xcode 26.6 · iOS 26.5 SDK).
App Store Connect 는 **iOS 26 SDK 이상**으로 빌드한 앱만 받으므로 Xcode 16 인 `macos-15-intel` 로는 업로드가
`SDK version issue` 로 거절되고, `macos-latest`·`macos-26`(arm64)은 러너 용량 대기로 **15분 뒤 자동 취소**되는 일이 잦습니다
(2026-11-30 에 5연속). 인텔 러너는 배정이 빠릅니다(2026-12-01 05:16 실행은 37초 만에 배정).

**서명 순서** — 아카이브는 **서명 없이**(`CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""`),
서명은 `-exportArchive` 의 클라우드 서명 단계에서만 합니다. 아카이브까지 자동 서명을 켜면 임시 러너마다
**Apple Development 인증서를 새로 발급**해 팀의 개발 인증서 한도(3개)가 차고, 다음 실행이
`Your account already has an Apple Development signing certificate ... private key is not installed` 로 실패합니다
(2026-11-30~12-01 실제 발생). 배포 인증서와 App Store 프로파일은 Admin 등급 API 키로 export 단계에서 자동 생성됩니다.
2026-12-01 기준 팀에 남아 있는 무용한 **Development 인증서 3개**(모두 `Created via API`, 개인키 소실)는
개발자 포털 <https://developer.apple.com/account/resources/certificates/list> 에서 폐기하는 것이 좋습니다.

---

## 3. App Store Connect 등록 체크리스트

### 3-1. 앱 레코드 만들기

1. <https://appstoreconnect.apple.com> → **My Apps → + → New App**
2. Platform **iOS**, Name `속보이네`, Primary Language **한국어**, Bundle ID **`com.sokboyne.app`**, SKU `sokboyne-ios`
3. (자동 서명이 실패하면) <https://developer.apple.com/account/resources/identifiers/list/bundleId> 에서
   `com.sokboyne.app` App ID 를 직접 만들고 Capabilities 는 비워 둡니다(Apple 로그인은 웹 OAuth 라 별도 capability 불필요).

### 3-2. 앱 정보

| 항목 | 값 |
| --- | --- |
| 카테고리 | 기본: **음식 및 음료**, 보조: **라이프스타일** |
| 개인정보처리방침 URL | `https://sokboyne.vercel.app/privacy` (해시 없는 정적 페이지, 200) |
| 지원 URL | `https://sokboyne.vercel.app/` |
| 연령 등급 | 4+ (폭력·성·도박·약물 없음, 사용자 제작 콘텐츠 = 댓글·제보 → '예'로 표시하고 **필터링·신고·차단 안내** 기재) |
| 가격 | 무료 |
| 앱 심사 연락처 | `andy.leesh33@gmail.com` |

### 3-3. 스크린샷(필수)

- 2026-11-30 현재 App Store Connect UI 에는 **"Dynamic Island 지원 iPhone(중형 디스플레이)" 한 칸**만 필수이고,
  허용 픽셀은 **1179×2556 / 1206×2622**(세로)**뿐입니다(6.9" 슬롯 없음 — 3개 크기 자동 축소).
- 캡처 스크립트: **`tools/appstore_shots_1206.py`**(뷰포트 402×874 · DPR 3 = **1206×2622**) → `downloads/appstore-1206/`
  (홈 목록, 제품 상세, 두 제품 비교, 직접 입력, 원재료 설명 5장). 6.9" 규격(1320×2868)이 필요할 때는 `tools/appstore_shots_69.py`.

### 3-4. 개인정보 수집 항목(Privacy Nutrition Label)

| 항목 | 수집 | 연결 | 추적 | 쓰임 |
| --- | --- | --- | --- | --- |
| 이메일 | 예 | 예(로그인 시) | 아니요 | 계정 |
| 이름(닉네임) | 예 | 예 | 아니요 | 댓글 표시 |
| 사용자 콘텐츠(댓글·제보) | 예 | 예 | 아니요 | 앱 기능 |
| 사진 | 예(자동 인식을 누를 때만 서버 전송) | 아니요 | 아니요 | 앱 기능 |
| 식별자(계정 ID) | 예 | 예 | 아니요 | 계정 |
| 사용 데이터 | 아니요(자체 분석 도구 없음) | — | — | — |

'추적(App Tracking)'은 **모두 아니요**입니다 — 광고 SDK·분석 SDK 가 없습니다.

> 방침 문구를 고치면 `node tools/build_legal_pages.js` 로 정적 페이지를 다시 만들어 주세요(`node --test` 가 어긋남을 잡습니다).

### 3-5. 심사 노트(그대로 붙여도 됩니다)

> 속보이네는 과자·음료 봉지의 영양성분표를 국자·각설탕·밥숟가락 단위로 환산해 보여 주는 정보 앱입니다.
> 웹 서비스(https://sokboyne.vercel.app)와 같은 코드를 WKWebView 로 열며, 아래 기능은 네이티브에서 동작합니다.
> 1) 소셜 로그인(카카오·구글·애플)은 웹뷰가 아닌 **시스템 브라우저(SFSafariViewController)** 로 열고
>    `sokboyne://auth-callback` 딥링크로 앱에 돌아옵니다(웹뷰에서 Google 로그인이 차단되기 때문).
> 2) 카메라·사진첩은 성분표 사진을 읽는 데만 쓰고, 사진은 기기에서 처리합니다.
>    '성분 자동 인식'을 누를 때만 사진 한 장이 Google Gemini API 로 전송됩니다.
> 3) 계정 삭제: 앱 → 우측 상단 닉네임 → **계정 삭제** → '삭제' 입력 → 실행.
>    속보이네에 저장된 프로필·댓글·폴더가 즉시 삭제됩니다. 로그인 수단(카카오/구글/애플 계정)과
>    같은 로그인을 함께 쓰는 자매 앱(꼬리핀)의 데이터는 삭제되지 않으며, 화면에 이 사실을 안내합니다.
> 4) 개인정보처리방침·이용약관은 로그인 없이 앱 안에서 열립니다(홈 하단 및 로그인 화면 링크).
> 심사용 계정: (카카오/구글/애플 중 하나로 로그인해 주세요 — 별도 계정 발급이 필요하면 알려 주세요.)

### 3-6. 제출 전 확인(실기기)

- 앱 실행 → 라이브 화면이 뜨는지(네트워크 필요), 노치/홈 인디케이터에 가려지지 않는지
- 로그인 3종: 시스템 브라우저가 열리고 → 동의 → 앱으로 복귀 → 상단에 닉네임 표시
- 카메라·사진첩 권한 문구가 한국어로 뜨는지
- `#/custom` 에서 사진 → 카드 생성 → PNG 저장(사진첩 저장 권한)
- 내 프로필 → 계정 삭제 → 실제로 지워지는지(테스트 계정으로 1회)
- 딥링크 단독 확인: 실기기 Safari 주소창에 `sokboyne://auth-callback?code=test` → 앱이 열림

---

## 4. 업데이트할 때

```bash
git pull
npm ci
npm run cap:sync        # capacitor.config.ts·플러그인 변경을 iOS 프로젝트에 반영
```

- **웹 화면만 바뀐 경우**: Vercel 배포만 하면 끝(앱 재빌드 불필요).
- **네이티브(설정·플러그인·권한 문구·아이콘)가 바뀐 경우**: `BUILD_NUMBER` 를 올려 워크플로를 다시 실행.
- 빌드 번호(`CURRENT_PROJECT_VERSION`)는 업로드마다 커야 합니다(같은 번호는 거절).

---

## 5. 자주 막히는 곳

| 증상 | 원인 / 해결 |
| --- | --- |
| 앱에서 로그인 후 흰 화면 | Supabase Redirect URLs 에 `sokboyne://auth-callback` 누락, 또는 Info.plist `CFBundleURLSchemes` 불일치 |
| `redirect_to is not allowed` | 같은 원인. Authentication → URL Configuration 확인 |
| 로그인 후 앱으로 안 돌아옴 | 실기기에서 `sokboyne://auth-callback?code=test` 로 딥링크 자체를 먼저 확인 |
| `403 disallowed_useragent` | 앱이 웹뷰에서 로그인을 연 경우 — `lib/native.js` 경로(시스템 브라우저)인지 확인 |
| Archive 서명 실패(`No profiles for 'com.sokboyne.app'`) | API 키 Role 이 App Manager 미만이거나, App Store Connect 에 앱 레코드가 없음 → 3-1 |
| Archive 서명 실패(`Your account already has an Apple Development signing certificate ... private key is not installed`) | 임시 러너가 개발 인증서를 계속 발급해 한도 소진. 아카이브는 서명 없이 하고 export 에서만 서명(위 '서명 순서'), 남은 Development 인증서는 포털에서 폐기 |
| 업로드 거절(`SDK version issue`) | iOS 26 SDK 미만(Xcode 16 이하)으로 빌드. `runs-on` 이 `macos-26-intel` 인지 확인 |
| 업로드 거절: 아이콘 알파 | `python3 tools/make_ios_icon.py` 로 다시 만들고 재실행 |
| 업로드 거절: 같은 빌드 번호 | `build_number` 를 올림 |
| 심사 반려 5.1.1(v) | 계정 삭제 경로가 동작하는지 실기기로 1회 확인(앱 → 계정 삭제 → '삭제') |
| 심사 반려 4.2(최소 기능) | 웹뷰만 있는 앱으로 보일 수 있음 → 심사 노트에 네이티브 기능(시스템 브라우저 로그인·딥링크·카메라) 근거 기재 |
| 앱 화면이 예전 그대로 | `server.url` 이 라이브 주소라 Vercel 배포를 확인(캐시면 앱 재실행) |

---

## 6. 이 컨테이너(Linux)에서 확인한 것

- `npx cap add ios --packagemanager SPM` 성공(Capacitor 8.6.3). 이 샌드박스는 `/etc/passwd` 에 uid 항목이 없어
  `os.userInfo()` 가 실패하므로 `--require` 로 그 호출만 감싼 shim 을 써서 실행했습니다(**macOS 에서는 불필요**).
- `capacitor.config.ts` 는 TypeScript 로 읽히므로 `typescript@5.9` 를 devDependency 로 고정했습니다
  (TypeScript 7 은 Capacitor CLI 가 쓰는 컴파일러 API 가 없어 실패).
- iOS 빌드 자체(Xcode)는 이 환경에 없어 **워크플로 실행으로만 검증**됩니다. 워크플로의 셸 단계는 `bash -n` 으로 문법을 확인했고,
  Info.plist 값·아이콘 규격은 스크립트로 검사했습니다.
