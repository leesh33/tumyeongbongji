# 소셜 로그인 구성 — 꼬리핀과의 분리 상태 (2026-12-01)

속보이네는 꼬리핀(`pawprints-and-places`)과 **같은 Supabase 프로젝트(`nhdzexqkibotubfovbpa`)**를 쓴다.
같은 프로젝트의 기본 프로바이더를 그대로 쓰면, 속보이네 로그인 동의 화면에 꼬리핀 쪽 앱 이름이 뜬다.
그래서 **프로바이더별로 속보이네 전용 OAuth 클라이언트**를 따로 등록해 나눈다(Supabase 커스텀 OIDC 프로바이더).

| 버튼 | Supabase 프로바이더 | 클라이언트 | 동의 화면에 뜨는 이름 |
| --- | --- | --- | --- |
| 구글 | `custom:google-sokboyne` (OIDC) | Google Cloud 프로젝트 `sokboyne`, 클라이언트 `742335813728-c8tmlctfmbhn1ma10eh6pid78h9efejc.apps.googleusercontent.com` | **속보이네** |
| 카카오 | `kakao` (공용) — 아직 꼬리핀과 공유 | 꼬리핀 Kakao 앱 | 꼬리핀 (남은 작업) |
| 애플 | `apple` (공용) — 아직 꼬리핀과 공유 | Services ID `com.ggoripin.app.web` | 꼬리핀 (남은 작업) |

## 왜 이렇게 했나

- **계정이 끊기지 않는다.** Supabase는 **같은 이메일이면 기존 계정에 identity를 자동으로 연결**한다(공식 문서).
  구글을 새 클라이언트로 바꿔도 지금 쓰던 계정·내 폴더·댓글·프로필이 그대로다.
  반대로 속보이네를 별도 Supabase 프로젝트로 옮기면 auth 사용자(UUID)가 달라져 기존 저장이 끊긴다.
- **꼬리핀은 건드리지 않는다.** 꼬리핀의 `google`·`kakao`·`apple` 프로바이더 설정, 테이블, iOS 빌드는 그대로다.
  이 프로젝트에 커스텀 프로바이더를 "추가"만 하므로 꼬리핀 로그인 경로에 변화가 없다.
- Supabase Free 플랜은 **활성 프로젝트 2개**까지라(현재 `꼬리핀` + `reelpin`) 지금은 프로젝트를 새로 만들 수 없다.
  커스텀 프로바이더는 Free에서도 3개까지 쓸 수 있어 이 방식이 가능했다.

## 구글 (완료)

1. Google Cloud 프로젝트 `sokboyne` 생성 → Google 인증 플랫폼 브랜딩: 앱 이름 **속보이네**,
   홈페이지 `https://sokboyne.vercel.app`, 개인정보처리방침 `/privacy`, 약관 `/terms`, 승인된 도메인 `sokboyne.vercel.app`,
   **게시 상태: 프로덕션**(테스트 상태면 테스트 사용자만 로그인할 수 있다).
2. 웹 OAuth 클라이언트 `속보이네 웹` — 승인된 리디렉션 URI `https://nhdzexqkibotubfovbpa.supabase.co/auth/v1/callback`.
3. Supabase → Authentication → Sign In / Providers → Custom Providers:
   `custom:google-sokboyne` (OIDC, issuer `https://accounts.google.com`, scopes `openid email profile`).
4. 앱 코드: `lib/auth.js`의 `OAUTH_PROVIDER_IDS`가 구글 버튼만 `custom:google-sokboyne`로 보낸다(PR #61).

⚠️ 구글 동의 화면에 이름·로고를 "공식"으로 표시하려면 브랜딩 인증(Search Console 도메인 확인)이 필요하지만,
민감하지 않은 scope(openid·email·profile)만 쓰므로 인증 전에도 앱 이름이 그대로 표시된다(꼬리핀 쪽도 같은 상태였다).

## 애플 (막힘 — 방법 확인 필요)

- Services ID `com.sokboyne.app.web`을 만들어 두었다(Apple 내부 ID `65HCQA4YNF`, Primary App ID `com.sokboyne.app`,
  Return URL `https://nhdzexqkibotubfovbpa.supabase.co/auth/v1/callback`, secret JWT 만료 2027-06-01).
- 그러나 **Supabase 커스텀 OIDC 프로바이더로는 Apple 로그인이 완성되지 않는다.** Apple은 `name`/`email` scope를 요청하면
  `response_mode=form_post`를 요구하는데, Supabase 커스텀 프로바이더는 이 파라미터를 붙이지도, POST 콜백을 받지도 못한다.
  실제로 `invalid_request — response_mode must be form_post when name or email scope is requested`를 확인했다.
- 그래서 Supabase의 `custom:apple-sokboyne`은 **비활성(Disabled)** 상태로 남겨 두었다(삭제하지 않음).
- 애플까지 분리하는 길:
  1. **속보이네 전용 Supabase 프로젝트** — 내장 Apple 프로바이더가 form_post를 처리한다. 대신 Free 슬롯(2/2 사용 중)을
     비우거나 Pro로 올려야 하고, auth 사용자 이관(폴더·댓글 UUID)까지 해야 한다.
  2. **iOS 네이티브 Apple 로그인** — 앱 안에서 `ASAuthorization` → `signInWithIdToken`(`audience = com.sokboyne.app`).
     이러면 iOS 앱에서는 Apple 시트에 **속보이네**가 뜬다(웹은 여전히 꼬리핀). 내장 Apple 프로바이더의 Client IDs에
     `com.sokboyne.app`을 추가하면 되고(kakao·google은 그대로), 네이티브 플러그인·재빌드가 필요하다.
- 참고: 새 Services ID의 시험 로그인 화면에는 아직 `Sokboyne Web Login`(서비스 ID 이름)이 뜬다.
  앱 이름 표시는 App Store에 공개된 뒤 따라오는 것으로 보인다(확인 필요).

## 카카오 (남은 작업)

- Kakao Developers 앱 이름이 동의 화면에 그대로 뜬다. 꼬리핀과 공유 중이라 아직 "꼬리핀"으로 보인다.
- 분리하려면 Kakao Developers에 속보이네 전용 앱을 만들고(카카오 계정 로그인 필요) Redirect URI
  `https://nhdzexqkibotubfovbpa.supabase.co/auth/v1/callback`을 등록한 뒤 `custom:kakao-sokboyne` 프로바이더를 추가한다.
  Kakao 로그인은 카카오 계정으로 로그인해야 이름·이메일 동의 항목을 설정할 수 있다.
