# 인수인계 — 속보이네 (2026-11-27)

과자·음료·라면·키즈 간식의 영양성분표를 **국자·각설탕·밥숟가락** 단위와 **투명 봉지 단면**으로 보여주는 정적 웹앱.

- 라이브(프로덕션): https://sokboyne.vercel.app
- 저장소: https://github.com/leesh33/tumyeongbongji (public, `main`)
- Vercel 프로젝트: `tumyeongbongji` (`prj_6JRWVoy7RbyaacGYE4QuUo54vx2Y`, 개인 계정 leesh33)
- 현재 상태: 2026-11-27 Vercel 프로젝트에 GitHub(`leesh33/tumyeongbongji`) 자동 배포를 연결했습니다. 이후 `main`에 머지되는 커밋은 Vercel이 자동 배포합니다. 첫 자동 배포에는 PR #1(23종 성분표 수정)과 PR #2(성분표 OCR)가 함께 들어갑니다.
- 2026-11-30 대표 주소 통일: 대표 주소를 **https://sokboyne.vercel.app** 하나로 확정했습니다. Vercel 프로젝트 `tumyeongbongji` > Settings > Domains에서 `sokboine.vercel.app`을 **`https://sokboyne.vercel.app`으로 308 Permanent Redirect**로 바꿨습니다(경로·쿼리 보존). `sokboyne.vercel.app`은 같은 배포를 직접 서빙(200)하고, `tumyeongbongji.vercel.app`도 기존대로 직접 서빙(200)합니다. 확인: `curl -I 'https://sokboine.vercel.app/app.js?a=1'` → `308`, `location: https://sokboyne.vercel.app/app.js?a=1`. Supabase Redirect URLs의 `https://sokboine.vercel.app/**` 항목은 그대로 두었습니다.
- 2026-11-30 주소 추가: `https://sokboine.vercel.app`를 Vercel 프로젝트 `tumyeongbongji`의 Production 도메인으로 추가했습니다(추가할 때는 같은 배포를 직접 서빙 → 위 '대표 주소 통일'에서 `sokboyne.vercel.app`으로 308 리다이렉트로 변경). Supabase Authentication > URL Configuration > Redirect URLs에 `https://sokboine.vercel.app/**`를 추가했습니다(총 8개, Site URL `https://ggoripin.vercel.app` 그대로). 앱은 로그인 때 자기 주소를 `redirect_to`로 넘기므로 새 주소에서 시작한 로그인도 새 주소로 돌아옵니다. 로그인 동의 화면의 `ggoriPin Web Login` 이름은 꼬리핀과 함께 쓰는 OAuth 앱(Google·카카오·Apple) 이름이라 아직 그대로이며, 속보이네 전용 이름을 쓰려면 공급자별 앱을 따로 만들어야 합니다(HANDOVER '남은 결정' 참고).
- 2026-11-27 이름·도메인·폰트 변경: 앱 이름 **속보이네**(구 투명봉지), 라이브 주소 **https://sokboyne.vercel.app** — Vercel 프로젝트 `tumyeongbongji`의 Production 도메인으로 추가했고 기존 `tumyeongbongji.vercel.app`도 같은 배포를 계속 서빙합니다. 화면·카드 폰트는 **고운돋움(Gowun Dodum)**. Supabase(꼬리핀과 공유하는 ref `nhdzexqkibotubfovbpa`) Authentication > URL Configuration > Redirect URLs에 `https://sokboyne.vercel.app/**`를 추가했습니다(기존 6개 항목과 Site URL `https://ggoripin.vercel.app`은 그대로). 저장소명과 Supabase 테이블명 `tumyeongbongji_*`는 유지합니다.

## 기술 구성

- 빌드 없는 정적 사이트(HTML/CSS/ES 모듈). `index.html` + `app.js` + `lib/*` + `data/products.js`.
- 단위 기준은 `config.js`: 나트륨 220mg = 라면 국물 1국자, 당류 3g = 각설탕 1개, 지방 10g = 밥숟가락 1스푼.- 카드 SVG는 `lib/card-svg.js`, 층 계산은 `lib/stack.js`. 당류·지방은 영양성분표 값을 그대로 층 무게로 쓰고, 나머지 무게를 `bulk` 비중으로 나눕니다. 무거운 층이 아래.
- PNG 내보내기: 카드 SVG → 1080×2076 PNG (`#save`), iOS는 Web Share.
- 직접 입력: `#/custom` + 성분표 사진 촬영/업로드. 사진은 기기 안에서만 처리하고, `성분표 숫자 자동으로 읽기`를 누를 때만 Tesseract.js(`kor+eng`, `4.0.0_fast`)를 CDN에서 lazy-load해 브라우저에서 OCR합니다. 오프스크린 canvas 그레이스케일·대비 강화 전처리, 순수 파서 `lib/nutrition-ocr.js`, 인식값은 입력칸에서 수정 가능.

## 데이터

- `data/products.js` 제품 34종 = 과자 11 · 음료 9 · 라면·간편식 7 · 아기·키즈 7.
- 34종 전부(과자 11 · 음료 9 · 라면·간편식 7 · 아기·키즈 7) 2026-11 **실제 영양성분 표기값(총 내용량 기준)** 으로 대조 완료. 근거 표는 `data/nutrition-sources.md`.
- `weight`는 봉지 전체 중량, 영양값도 전체 기준입니다. 1회 제공량 기준 제품(예: 쵸코하임)은 총 내용량 기준으로 환산해 넣었습니다.

## 검증

- `npm test`(= `node --test`) 58/58 통과. 실제 표기값 34종 회귀 테스트 + 열량-탄단지 정합성 테스트 + 성분표 OCR 파서 테스트 20개 포함.
- 라이브 390×844(iPhone UA) Playwright 점검: 6종 상세 카드 값·환산 문구 일치, 콘솔/페이지 오류 0. 캡처: `downloads/snack-xray/label-check/*.png`, 대표 카드 `downloads/snack-xray/02-detail-card.png`.
- 성분표 OCR 라이브 검증(390×844): 테스트 라벨 `tools/label-kr.png` 업로드 → 자동 인식 → 7개 값 자동 입력 → 카드 생성, 콘솔 오류 0. 캡처는 `verification/tumyeongbongji/`.
- 캡처 스크립트: `tools/final_shots.py`(라이브 전체), `tools/verify.py`(기능 점검), `tools/shots.py`(로컬).
  Chromium 실행에 `LD_LIBRARY_PATH=/workspace/.local/chromelibs/root/usr/lib/x86_64-linux-gnu:/workspace/.local/chromedeps/usr/lib/x86_64-linux-gnu:/workspace/.local/sysroot/usr/lib/x86_64-linux-gnu`가 필요했습니다.

## 다음 단계 후보

1. ~~성분표 사진 OCR로 숫자 자동 채우기~~ (2026-11-27 PR #2로 구현).
2. 저당·대체 간식 자리에 제휴 링크 연결.
3. 제품 추가(저당·대체 간식 등) 및 리뉴얼 시 영양값 재대조.
4. 공유 URL(카드 링크) · PWA 설치 유도.
5. Vercel–GitHub 자동 배포 연결.

## 배포 시 주의

- Vercel 액세스 토큰은 **프로젝트 한정 + 1시간 만료**로 발급해 쓰고, 배포 직후 삭제했습니다(삭제 후 같은 토큰 API 호출 403 `invalidToken: true` 확인). 토큰 값은 어디에도 저장하지 않았습니다.
- `vercel.json`에 cleanUrls·보안 헤더, `.vercelignore`로 `downloads/ tools/ test/ *.md` 배포 제외.

## 2026-11-27 추가 — 제안·제보 게시판 · 제품별 댓글 · 전수 UX 점검

- **게시판(`#/board`)**: 홈 우측 상단 `제안·제보` 버튼. 분류 필터(전체·제품 추가 요청·성분 수정 제보·기능 제안, `#/board/<분류>` 딥링크), 최신순 목록, 상태 배지(접수됨/반영됨), 글쓰기 폼(제목 2~80·내용 2~600·닉네임 1~20 또는 익명), 글자 수 카운터, 중복 제출 방지(30초), 실패 시 한국어 안내, 빈 상태·오류 상태 + 다시 불러오기.
- **제품별 댓글**: 제품 상세(`#/p/:id`) 하단. 오래된 순, 댓글 1~300자, 등록 즉시 반영, 빈 상태("첫 번째 한마디를 남겨 보세요"), 오류 시 재시도. 직접 입력 카드(`#/c`)에는 붙지 않음.
- **저장소**: Supabase `public.tumyeongbongji_feedback` / `public.tumyeongbongji_comments`. `anon`에 **SELECT·INSERT만** GRANT(2026-11-27 추가), UPDATE·DELETE는 42501로 차단 확인. 접속 값은 `config.js`의 `SUPABASE`.
  - 주의: 이 프로젝트(ref `nhdzexqkibotubfovbpa`)는 대시보드상 이름이 **꼬리핀**입니다. 꼬리핀과 같은 Supabase 프로젝트 안에 속보이네용 테이블 두 개가 따로 들어 있습니다.
  - 공개 키는 새 방식 `sb_publishable_…`입니다. 예전에 브리프에 적혀 있던 `anon` JWT는 ref가 `…ovbpia`로 잘못 적혀 있어 서버가 `Invalid API key`로 거절했습니다.
- **UX 전수 점검에서 고친 것**
  - 카드 SVG 긴 층 이름이 카드 오른쪽으로 잘리던 문제(이름/값 두 줄 배치 + 라벨 간격 자동 확대)
  - 카드의 `*47g 기준` 앞 별표 제거
  - 홈 검색이 글자마다 화면을 다시 그려 한글 조합이 끊기던 문제 → 목록 부분만 갱신, 검색어 지우기 버튼 추가
  - 상세·게시판·직접 입력에서 뒤로가기가 앱 밖으로 나가던 문제(곧바로 링크로 들어온 경우 홈으로)
  - 종류(select) 칸에 드롭다운 화살표가 없던 문제
  - 대체 간식 비교에서 숫자만 보이던 값 → `당 xg / 나 ymg`로 명확히
  - 게시판 분류 칩이 390px에서 잘리던 문제(짧은 라벨)
  - 게시판 목록을 이미 받아 둔 상태에서 새로 고침이 실패하면 아무 안내가 없던 문제 → 상단 배너 + 다시 불러오기
  - 빈 게시판에서 같은 버튼이 두 번 보이던 문제
  - 제보 링크·터치 영역 확대, 화면 전환 시 제목으로 초점 이동(화면낭독기)
- **테스트**: `node --test` **79/79 통과**(board 15개, supabase 10개 추가).
- **점검 스크립트**: `tools/audit_ux.py` — 390×844(+데스크톱)에서 홈·검색·상세·댓글·게시판·직접 입력·PNG 저장을 실제로 눌러 보고, Supabase는 메모리 목으로 가로챕니다. XSS 주입·오류 상태·빈 상태·가로 넘침·터치 영역까지 확인합니다.

## 2026-11-27 추가 — 카카오·구글·애플 로그인 · 기명 댓글

- **로그인**: 외부 SDK 없이 `lib/auth.js`가 Supabase GoTrue OAuth(**PKCE, flow_type=pkce**)를 직접 다룹니다.
  - `code_verifier`(48바이트 난수, base64url) → `localStorage` → `S256 code_challenge` → `/auth/v1/authorize?provider={kakao|google|apple}`
  - 돌아올 화면 해시(`#/p/choco-heim` 등)도 저장해 두고, 콜백 `?code=`를 `POST /auth/v1/token?grant_type=pkce`(`auth_code`+`code_verifier`)로 교환한 뒤 원래 화면으로 복원하면서 주소창의 `?code=`를 지웁니다.
  - 만료 60초 전부터 `refresh_token` 자동 갱신, 로그아웃은 `/auth/v1/logout` 후 기기 세션 삭제.
- **프로필**: `public.tumyeongbongji_profiles`(user_id PK, nickname 1~20자, provider). OAuth `user_metadata`(nickname·name·full_name·preferred_username·이메일 앞부분)에서 첫 닉네임을 만들고, 처음 로그인하면 upsert(merge-duplicates)로 한 줄 만듭니다. 상단 닉네임 칩 → 닉네임 변경·로그아웃 시트.
- **기명 댓글**: 목록은 누구나 읽고, 작성·삭제는 로그인한 본인만.
  - `tumyeongbongji_comments.user_id` 추가, `anon`의 INSERT/UPDATE/DELETE 회수, `authenticated`에 INSERT·DELETE만 GRANT.
  - 정책: INSERT `with check (auth.uid() = user_id)`, DELETE `using (auth.uid() = user_id)`, UPDATE 정책 없음(차단 유지).
  - 앱은 `Authorization: Bearer <user_access_token>`으로 보내고, 내 댓글에만 `[삭제]` 버튼이 붙습니다(RLS가 최종 판단).
  - 비로그인 화면은 입력 폼 대신 "기명으로 댓글을 남기려면 로그인이 필요해요." + 카카오·구글·애플 로그인 버튼.
- **게시판(제안·제보)** 은 그대로 익명 작성 가능하며, 로그인했으면 닉네임 칸이 내 닉네임으로 미리 채워집니다.
- **적용한 SQL**: `tools/migrations/2026-11-27-auth-comments.sql` (Supabase 프로젝트 `nhdzexqkibotubfovbpa`, 꼬리핀과 공유 — `tumyeongbongji_*`만 변경).
- **테스트**: `node --test` **127/127 통과**(`test/auth.test.js` 27개 추가: PKCE·콜백·세션 갱신·닉네임·프로필 upsert, `test/supabase.test.js`에 기명 등록·삭제·비로그인 차단 5개 추가).
- **검증 스크립트**: `tools/verify_auth.py [base_url] [tag]` — 390×844·데스크톱에서 로그인 시트(3종 버튼·색), 실제 authorize URL(PKCE), 비로그인 댓글 가드, 로그인 상태(세션 주입+응답 목)에서 기명 등록 헤더·user_id·삭제, 프로필 시트, 가로 넘침·콘솔 오류를 확인합니다. 스크린샷은 `verification/tumyeongbongji/auth-*.png`.
- **남은 확인**: 실제 카카오·구글·애플 계정으로 로그인해 댓글을 남기는 실측은 사용자 계정이 필요해 직접 확인해야 합니다(Supabase 쪽 프로바이더 3종은 302로 각 provider authorize 페이지까지 넘어가는 것 확인).

## 2026-11-27 추가 — 어드민(#/admin) · 아이템 번호 · 성분/대체상품 링크 · 댓글·제보 관리

- **DB(라이브 적용 완료, `nhdzexqkibotubfovbpa` 공유 프로젝트, `tumyeongbongji_*`만 변경)**
  - `tumyeongbongji_admins(email PK)` + 초기 행 `andy.leesh33@gmail.com`, RLS·anon 권한 회수.
  - `tb_is_admin()` — JWT email이 관리자 명단에 있으면 true (`security definer`, `stable`).
  - `tumyeongbongji_products` 신규: `item_no` identity(1~34)·`id`(슬러그)·이름·제조사·카테고리·단위·중량·열량·나트륨·당류·지방·탄수화물·단백질·`ingredients`·`bulk`·`note`·**`alt_links`**·`is_active`·created_at·updated_at.
    - SELECT는 `anon,authenticated`(`is_active or tb_is_admin()`), INSERT/UPDATE/DELETE는 `tb_is_admin()`만.
    - 34종 시드(파일 순서 = item_no 1~34), 시퀀스를 34로 setval.
  - 댓글 `tb_comments_delete_admin`, 제보 `tb_feedback_update_admin`·`tb_feedback_delete_admin` 정책 추가 + authenticated UPDATE/DELETE grant.
  - 마이그레이션 파일 `tools/migrations/2026-11-27-admin-products.sql` (반복 실행 안전).
- **앱**
  - `lib/catalog.js` — DB 목록을 쓰고 실패하면 `data/products.js` 34종 fallback. 앱 시작 시 `fetchProducts()`로 로드.
  - `lib/admin.js` — 아이템 번호 표기(`#004`), `http(s)`만 허용하는 링크 검증(`javascript:`·`data:`·제어문자 거부), 입력 검증, DB 행↔상품 변환, 슬러그·다음 번호.
  - `lib/supabase.js` — `fetchProducts/createProduct/updateProduct/deleteProduct/checkIsAdmin/fetchAllCommentsForAdmin/deleteCommentByAdmin/fetchAllFeedbackForAdmin/updateFeedbackStatus/deleteFeedbackByAdmin`.
  - 홈·검색: 목록에 `#001` 번호 칩, 검색창에서 번호로도 찾기. 상세: 상단에 아이템 번호, `저당·대체 간식` 아래에 대체상품 링크 카드 + "제휴 링크가 포함될 수 있어요" 안내(링크가 없으면 기존 준비 중 문구).
  - `#/admin`: 3탭(아이템·성분 / 댓글 / 제안·제보). 아이템 폼에서 번호·성분·원재료·노출 여부·대체상품 링크(행 추가/삭제, 플랫폼 선택, URL, 메모)를 고치고 저장하면 DB 반영 + 앱 목록 즉시 갱신. 관리자가 아니면 관리자 이메일 안내 + 로그인/홈 버튼.
  - 헤더 기어 버튼·프로필 시트의 `어드민 관리`는 `tb_is_admin()`이 true일 때만 보인다.
- **폰트**: 페이퍼로지(Paperlogy) 적용 — `fonts/`에 둔 woff2 5굵기(400·500·600·700·800)를 `styles.css`의 `@font-face`로 서빙하고 `body`는 `'Paperlogy'` 먼저(구글 폰트 링크 없음, `index.html`은 400 preload). 카드 SVG도 Paperlogy, PNG 내보내기는 카드가 쓴 굵기의 woff2를 그대로 base64 `@font-face`로 심는다(`lib/font-embed.js`) — SVG를 `<img>`로 그리면 문서 폰트가 전달되지 않기 때문. 글리프 확인은 `tools/check_glyphs.py`(한글 11,172자 전부 + `·`·`%`·`kcal`·`mg`·`g`).
- **테스트**: `node --test` **210/210 통과**(admin 20, catalog 5, font-embed 10, supabase 13 포함).
- **검증**: `tools/verify_font.py [base_url] [tag]` — 390×844로 화면 글꼴·굵기별 로드·구글 폰트 요청 0·글리프 샘플·카드 SVG 글꼴·PNG 내보내기(저장소 폰트 요청 + 폰트 심은/안 심은 렌더 픽셀 비교). 전체 검증은 `tools/verify_admin.py [base_url] [tag]` — 실제 DB 34종 로드·번호 미노출·이름 검색, 비관리자 차단, 관리자(세션 주입+응답 목) 3탭·폼 검증(잘못된 URL 거부·정상 URL 저장)·댓글 삭제·제보 상태 변경·삭제, 상세 링크 카드, Paperlogy 적용·저장소 폰트 요청, 가로 넘침·콘솔 오류 0. 스크린샷 `verification/tumyeongbongji/admin-*.png`.
- **남은 확인**: 실제 관리자 구글 계정으로 로그인해 라이브에서 저장·삭제를 눌러 보는 실측(현재는 응답 목으로 검증). 로컬 검증 55/55 통과.

## 2026-11-28 추가 — 사진 자동 인식을 Gemini Vision(`/api/analyze-food`)으로 교체

- **왜**: Tesseract.js 기기 내 OCR은 첫 실행에 엔진+언어 모델 약 7MB를 CDN에서 받아야 하고, 앞면 제품 사진(예: "파파 ZOOS 배도라지")에서는 숫자를 못 읽어 "사진에서 숫자를 찾지 못했어요"만 떴습니다. 앞면 사진도 처리하려고 서버리스 + Vision AI로 바꿨습니다.
- **백엔드** `api/analyze-food.js` (Vercel Node 함수, ESM 기본 export, `vercel.json`에서 `maxDuration: 30`)
  - `POST /api/analyze-food` ← `{ imageBase64, mimeType }` (data URL로 와도 됨). 응답 `{ ok:true, mode, estimated, name, brand, category, servingG, unit, kcal, sodiumMg, sugarG, fatG, carbsG, proteinG, ingredients[], note, sources[] }`.
  - 모델 `gemini-3.5-flash-lite` (환경변수 `GEMINI_MODEL`로 교체 가능, 다음 후보는 `GEMINI_FALLBACK_MODELS` 기본 `gemini-3.1-flash-lite,gemini-3.6-flash`). 2026-11-28 실측: `gemini-2.5-flash`는 신규 키에 404 "no longer available to new users", `gemini-3.8-flash`·`3.7-flash`는 무료 등급에서 503(high demand)이 잦고 20~55초 응답 없이 매달렸습니다. `gemini-3.5-flash`는 같은 사진을 1~3초에 정확히 읽었습니다.
  - **2026-12-03 모델 교체·보강**: `gemini-3.5-flash` 무료 등급이 분당 5회·하루 20회뿐이라 사진 인식이 곧 429로 막혔습니다. 같은 일을 하는 `gemini-3.5-flash-lite`는 분당 15회·하루 500회라 기본을 내렸습니다. 과부하(500/503)나 없는 모델(404)이면 **0.3초 뒤 같은 모델을 다시 부르지 않고 바로 다음 후보 모델로** 넘어가고, 429(한도)는 재시도하지 않고 `Retry-After`·`retryAfter`(초)를 그대로 돌려줍니다. 화면은 그 초(30~60초로 맞춤) 동안 `다시 시도 (N초)`로 버튼을 잠급니다.
  - `generationConfig.thinkingConfig.thinkingLevel = "low"` — 기본 medium은 사진 한 장에도 오래 걸립니다. Gemini 3는 `temperature`를 무시합니다. 도구를 쓰지 않을 때는 `responseMimeType: "application/json"`으로 JSON을 강제합니다.
  - **Google Search grounding은 Gemini 무료 등급에서 제공되지 않습니다**(유료 전용, 호출하면 429 `RESOURCE_EXHAUSTED`). 그래서 기본은 도구 없이 모델 지식으로 채우고, 유료 등급이면 `GEMINI_SEARCH_GROUNDING=1`로 켭니다. 켠 상태에서 429/도구 거절이 오면 그 인스턴스에서는 자동으로 도구를 빼고 다시 호출합니다.
  - 무료 등급 한도는 모델에 따라 다릅니다(`gemini-3.5-flash` 분당 5회·하루 20회 → `gemini-3.5-flash-lite` 분당 15회·하루 500회). 초과 시 앱은 "요청 한도" 안내 + 직접 입력 유도. **`responseMimeType: "application/json"`은 grounding과 함께 쓰면 Gemini가 거절**해서 쓰지 않고, 프롬프트로 JSON만 출력하게 한 뒤 코드에서 `{...}`를 추출합니다(코드펜스·앞뒤 설명·끝 쉼표 허용). JSON이 아니면 같은 사진으로 한 번만 더 요청합니다.
  - 환경변수 `GEMINI_API_KEY`(Vercel Production에 등록됨, Google AI Studio 무료 등급 `Sokboyne`). 없으면 503 `{error:"missing_api_key"}`.
  - 원본 3MB 초과 413(Vercel 요청 본문 4.5MB 한도 때문 — base64가 아니라 원본 기준), 잘못된 형식 400, IP당 분당 8회·하루 60회 429(메모리 Map, 인스턴스별 best-effort), Gemini 429는 429 `upstream_quota`, JSON 실패 502 `bad_model_output`, 25초 타임아웃 504.
  - CORS(`*`)·OPTIONS 204, 모든 응답 `Cache-Control: no-store`.
- **순수 로직** `lib/analyze-food-core.js`: 요청 검증(base64 패딩 계산·파일 앞머리로 형식 확인), 프롬프트, Gemini 응답 파싱, 별칭 키·단위·범위 정규화(카테고리는 앱 키 `snack/drink/noodle/kids`로 매핑 — 모델이 "ramen"이라고 답해도 `noodle`), "100ml" 같은 용량 표기에서 unit 추론, IP 요청 제한, 본문 읽기.
- **프론트** `app.js` `#/custom`
  - Tesseract CDN lazy-load·전처리 코드 삭제. 사진을 고르면 **바로** 실행: canvas에서 최대 1280px·JPEG 0.82(실측 0.1~0.12MB)로 줄여 POST → 1~3초.
  - name·brand·category·중량·열량·나트륨·당류·지방·탄수화물·단백질·원재료를 채움. AI가 알려 준 단위(ml/g)는 숨은 입력 `#ai-unit`에 두어, 100ml 키즈 음료가 카드에서 "100g"으로 나오지 않게 했습니다. 사용자가 직접 적어 둔 칸은 덮어쓰지 않고, AI가 채운 칸(`.ocr-filled`)은 다시 인식하면 갱신.
  - `mode === "product_lookup"` 또는 `estimated === true`면 `.ai-banner`에 "앞면 제품명으로 성분을 찾아 채웠어요…" + `note`(출처) 표시.
  - 문구: 사진 버튼 "성분표나 제품 앞면을 찍으면 AI가 자동으로 숫자를 채워 드려요", 사진 아래 "사진은 성분을 읽기 위해 AI(Google Gemini)로 전송돼요…" — 옛 "기기 안에서만/어디에도 보내지 않습니다" 문구는 제거(사실과 달라짐).
  - `lib/nutrition-ocr.js`와 그 테스트는 남겨 두었지만 화면에는 더 이상 연결되어 있지 않습니다(예비 파서).
- **배포 설정**: `.vercelignore`에서 `package.json` 제외를 뺐습니다(빼면 `api/*.js`가 CJS로 해석되어 ESM import가 깨짐). `vercel.json`에 `functions["api/analyze-food.js"].maxDuration=30` 추가.
- **테스트**: `node --test` **207/207 통과**(`test/analyze-food.test.js` 35개: 요청 검증·프롬프트·JSON 추출·정규화·요청 제한·핸들러 200/400/413/429/502/503/504, Gemini fetch 모킹).
- **검증**: `tools/verify_vision.py` — 로컬(목 응답) 29/29, 390×844. 앞면 사진 → 제품명·용량·음료·원재료 + 배너, 성분표 `label-kr.png` → 75·320·100·37·4.6, 503 → 안내·다시 시도·직접 입력으로 카드 생성, Tesseract/CDN 요청 0, 가로 넘침 0, 콘솔 오류 0. 스크린샷 `verification/tumyeongbongji/vision-*.png`.

### 라이브 E2E 결과 (2026-11-28, 390×844, 실제 Gemini 호출)

- **앞면 "파파 ZOOS 배도라지" 사진** (`attachments/2026-11-28/1000000035-…jpg`) → **2.0초**에 `name "파파 ZOOS 배도라지"`, `category kids`, `servingG 100 / unit ml`, `kcal 45`, 포장에 보이는 원재료(배혼합농축액·도라지혼합농축액·모과농축액)를 채우고 추정 안내 배너에 note("포장 앞면 표기 확인(45kcal, 100ml) 및 AI가 아는 정보")를 표시. 나트륨·당류·지방은 추측하지 않고 비워 두어 "직접 채워 주세요"로 안내.
- **뒷면 성분표** (`tools/label-kr.png`) → **3.0초**에 75g·320kcal·나트륨 100mg·당류 37g·지방 4.6g·탄수화물 66g·단백질 3.2g 을 정확히 채우고 추정 배너는 숨김.
- 그 밖에 문구·가로 넘침 0·콘솔 오류 0·Tesseract/CDN 요청 0 확인. 캡처 `verification/tumyeongbongji/vision-live-*.png`, 기록 `vision-live.json`(22개 중 21개 PASS — 남은 1개는 검증 스크립트가 종류를 `drink`로만 기대했는데 실제 응답은 `kids`였던 것. 키즈 음료라 `kids`가 맞아 스크립트를 `drink|kids`로 고쳤습니다).
- **한도 주의**: 무료 등급 키라 분당 5회·하루 20회 수준입니다. 앱 서버 제한(IP당 분당 8·하루 60)보다 Gemini 쪽 한도가 먼저 걸리면 429 `upstream_quota` → "지금은 AI 사진 인식을 쓸 수 없어요(요청 한도)" 안내와 함께 직접 입력으로 넘어갑니다. 공개 앱으로 오래 쓰려면 결제 연결이 필요합니다.
- Google Search grounding은 무료 등급에서 안 되므로(429) 기본은 모델 지식으로 채우고 추정 배너로 알립니다. 유료 등급이면 `GEMINI_SEARCH_GROUNDING=1`.

## 2026-11-28 추가 — 폰트를 페이퍼로지(Paperlogy)로 교체

- **왜**: 화면·카드 글꼴을 고운돋움에서 **페이퍼로지**로 바꿔 달라는 요청. 고운돋움은 굵기가 400 하나뿐이라 700·800 제목이 브라우저 합성 굵기였는데, 페이퍼로지는 9굵기(OFL)라 400·500·600·700·800이 실제 굵기로 나옵니다.
- **서빙**: `fonts/Paperlogy-{4Regular,5Medium,6SemiBold,7Bold,8ExtraBold}.woff2`(각 159~165KB, 한글 11,172자)를 저장소에 두고 `styles.css`의 `@font-face` 5개로 직접 서빙. `index.html`의 구글 폰트 링크·preconnect는 지우고 400만 `preload`합니다(굵기는 화면에 쓰인 것만 내려받음). 라이선스 전문은 `fonts/OFL.txt`, 출처는 `fonts/README.md`.
- **카드 PNG**: `lib/card-svg.js`의 FONT가 `'Paperlogy'` 먼저. `lib/font-embed.js`는 카드 SVG의 `<text font-weight>`를 읽어 **쓰인 굵기의 `fonts/*.woff2`만** base64 `@font-face`로 심습니다(외부 CDN 요청 없음, 굵기 하나 약 160KB). 없는 굵기(900 등)는 가장 가까운 파일로 붙습니다. `app.js`는 커진 SVG를 `data:` 대신 **blob URL**로 `<img>`에 넘깁니다(모바일 Safari의 data URL 길이 제한 회피).
- **글리프**: `python3 tools/check_glyphs.py` — 앱 코드·데이터의 803자(한글·영문·숫자·`·`·`%`·`kcal`·`mg`·`g`·`㎎` 등)가 5굵기 모두에 있고 누락 0. 이모지·그림문자 24자만 대체 글꼴.
- **테스트**: `node --test` **210/210 통과**. `test/font-embed.test.js`는 굵기 수집·가장 가까운 파일 선택·굵기별 @font-face·캐시·부분 실패 시 나머지 유지·실패 시 원본 반환을 확인.
- **검증**: `tools/verify_font.py [base_url] [tag]` 16/16 — 390×844에서 body·400/700/800 로드, 구글 폰트 요청 0, 글리프 샘플, 카드 SVG 폰트·폭 넘침 0, 카드 렌더 픽셀 비교(폰트 심은 그림 vs 안 심은 그림 15,271px 차이 = 실제로 글꼴이 그려짐), PNG 내보내기에서 저장소 폰트 요청 + 파일 저장. 스크린샷 `verification/tumyeongbongji/*paperlogy*.png`.

## 2026-11-28 추가 — 인기 제품 31종 2차 수집(총 92종) · 라면·음료·키즈 보강

- **왜**: 기존 61종이 과자(34)에 몰려 있고 라면·음료·키즈가 적어, 공식 출처로 확인되는 인기 제품을 카테고리별로 고르게 채웠습니다.
- **무엇을 넣었나**: `item_no 62~92`, 라면·간편식 10 · 음료 8 · 아기·키즈 6 · 과자 7 = **31종**(총 92종).
  - 라면: 진라면 매운맛·순한맛, 삼양라면, 안성탕면, 오징어짬뽕, 육개장 사발면, 왕뚜껑, 틈새라면 빨계떡, 너구리 큰사발면, 짜왕
  - 음료: 칠성사이다, 펩시콜라, 펩시 제로슈거, 스프라이트, 환타 오렌지, 파워에이드 퍼플스톰, 비타500, 레쓰비 마일드
  - 키즈: 뽀로로 짜장, 뽀로로 망고, 요미요미 야채와과일 노랑, 앙팡 우유, 상하치즈 유기농 첫치즈, 짜요짜요 딸기
  - 과자: 카스타드, 죠리퐁, 마이쮸 딸기, 몽쉘 오리지널, 꼬깔콘 고소한맛, 산도 밀크팝, 스윙칩 간장치킨맛
- **값의 출처**: 식약처 품목제조보고·영양성분 공공데이터를 100g당 값 × 총 내용량으로 환산했습니다. 라면 5종(진라면 2종·삼양라면·안성탕면·오징어짬뽕)과 짜요짜요는 식약처 값과 포장 표기가 달라 **제조사 포장 표기값**을 넣었습니다. 원재료는 식약처 신고 원재료, 복합 구성품(`유탕면`·`복합조미식품`)으로만 신고된 제품은 제조사 상품정보 고시 원재료명으로 보완했습니다. 제품별 품목제조보고번호와 주의사항은 `data/nutrition-sources.md`의 "2026-11-28 2차 추가 31종" 절에 있습니다.
- **DB**: `tools/migrations/2026-11-28-products-31.sql` (item_no 62~92, `on conflict (id) do nothing`, 시퀀스 setval). Supabase 프로젝트 `nhdzexqkibotubfovbpa`의 `tumyeongbongji_products`에 적용하며, 다른 테이블(꼬리핀 포함)은 건드리지 않습니다.
- **제조사 심볼**: 새로 들어온 `광동제약`·`서흥` 두 곳의 미니 심볼을 `lib/brand-badge.js`에 추가했습니다(브랜드 색 21종). `삼양식품`·`롯데칠성음료`·`롯데웰푸드`·`코카콜라음료`는 기존 표기(`삼양`·`롯데`·`코카콜라`)로 맞췄습니다.
- **테스트**: `node --test` **212/212 통과**(31종 회귀 테스트, 아이템 번호 62~92 연속성 테스트 추가).
- **라이브 반영·검증**: PR #19·#20·#21 머지 → Vercel 자동배포. Supabase DB 92종 적용(62~92, 다른 테이블 무접촉).
  `tools/verify_products31.py https://sokboyne.vercel.app/ live` → **27/27 PASS** (홈 92개, 카테고리 41·20·17·14, 새 제품 상세 8종의 열량·나트륨 표기, 가로 넘침 0, 콘솔·페이지 오류 0). 캡처 `verification/tumyeongbongji/products31-*.png`, 기록 `products31-live.json`.

## 2026-11-29 추가 — 홈 검색 필터(제조사·칼로리 구간) · 정렬(칼로리·그램·당·나트륨)

- **왜**: "검색에 필터를 만들자 / 제조사명, 칼로리 구간" + "리스트에서 정렬도 만들어줘 / 칼로리, 그램, 당, 나트륨".
- **필터**: `lib/browse.js`의 `KCAL_RANGES`(전체·100 이하·100~300·300 초과, min 미포함/max 포함)와 `brandOptions()`(지금 목록의 실제 `brand`만 가나다순·개수). 시트에서 고르면 즉시 적용(카테고리·검색어와 AND), 후보 개수는 반대쪽 조건을 건 상태로 셉니다. 고른 제조사가 목록에서 사라지면 `activeBrand()`가 빈 값으로 떨어져 자동으로 풀립니다.
- **정렬**: `sortProducts()` — `kcal·weight·sugar·sodium` 오름/내림, `default`는 들어온 순서. 값이 없거나 숫자가 아니면 방향과 무관하게 뒤로, 같은 값은 안정 정렬로 기본 순서 유지. **그램**은 `weight`(과자 `g`·음료 `ml`)를 같은 숫자로 비교하고 목록엔 각자 단위를 표기합니다.
- **화면**: 검색 → 카테고리 칩 → `#home-tools`(필터·정렬 한 줄, 40px) → CTA → 목록. 켜진 조건은 `해태 ✕` 태그로, `필터 N` 배지·`초기화` 표시. 시트는 기존 `openSheet()` 재사용(필터만 `max-height:88vh` 스크롤). 결과 0이면 `필터·검색 초기화` 버튼. 필터·정렬은 `state`에 있어 상세에 다녀와도 유지됩니다.
- **테스트**: `node --test` **226/226**(`test/browse.test.js` 13개 신규).
- **검증**: `tools/verify_filtersort.py [base_url] [tag]` — `LOCAL_ROOT=<repo>`를 주면 라이브 도메인에 그 폴더 파일을 얹어 배포 전에 같은 조건으로 확인합니다(타이틀 인증 때문에 프리뷰 URL을 못 쓰므로). 390×844에서 **46/46 PASS**: 제조사 26후보/해태 27종, 해태+300초과 15종, 4종 정렬×낮은/높은순 8가지 단조, 초기화·검색어+필터+정렬·빈 결과·음료+제조사, 콘솔·페이지·네트워크 오류 0. 320/360/414px 가로 넘침 0. 캡처 `verification/tumyeongbongji/filtersort-{local,live}-*.png`.
- **배포**: PR #23 → `main` 머지(merge commit) → Vercel 프로덕션 자동배포. 라이브 `https://sokboyne.vercel.app` 재검증 46/46.

## 2026-11-29 추가 — `필터` 버튼을 검색줄 우측으로

- **왜**: "속보이네 필터 버튼은 검색 텍스트박스 우측에 넣어줘".
- **화면**: 검색줄을 `.search-row`(flex)로 묶어 `.search`가 `flex: 1; min-width: 0`으로 줄고, `#filter-open`이 `.search-filter`(높이·모서리를 검색창과 같게)로 입력창 바로 오른쪽에 붙습니다. 켜진 개수는 버튼 안 배지(`필터 2`), 켜지면 버튼이 먹색. `#home-tools` 줄에는 `정렬`·활성 태그(`해태 ✕`)·`초기화`만 남습니다.
- **동작**: 필터가 바뀌면 `syncFilterButton()`이 배지·`on`·`aria-label`만 제자리에서 갱신합니다(검색 입력을 다시 그리지 않아 한글 조합·`×`가 그대로). `bindHomeTools()`는 정렬·태그·초기화만 묶고, 필터 버튼은 `renderHome()`에서 한 번 묶습니다.
- **테스트**: `node --test` **226/226**.
- **검증**: `tools/verify_filtersort.py`에 배치 검증 5개 추가(검색줄 안/검색창 우측/높이 일치/입력창 오른쪽/도구 줄에 필터 없음) → 라이브 390×844 **52/52 PASS**(콘솔·페이지·네트워크 오류 0). 320/390/414px 페이지 가로 넘침 0, 배지 1→2·태그·초기화·검색어 지우기 동작 확인. 캡처 `verification/tumyeongbongji/searchfilter-{320,390,414}-*.png`, 기록 `filtersort-{local,live}.json`.
- **배포**: PR #26 → `main` 머지(merge commit) → Vercel 프로덕션 자동배포. 참고로 원격 브랜치 삭제는 GitHub 권한(403) 때문에 남아 있습니다.

## 2026-11-29 추가 — `정렬` 버튼을 목록 개수(`92개`) 옆으로

- **왜**: "속보이네 정렬 버튼은 92개 옆에 두자". 필터가 검색줄로 올라간 뒤 `정렬` 버튼만 따로 한 줄(`#home-tools`)을 차지해 목록이 그만큼 내려가 있었습니다.
- **화면**: `renderHomeFeed()`의 목록 헤더가 `.section-head`(제목 · 오른쪽 `.section-tools`)로 바뀌고, 오른쪽에 `.section-count`(`N개`) → `.sort-open`(27px 알약, `↑↓ 기본순`) 순서로 붙습니다. 정렬이 기본순이 아니면 알약이 먹색(`.on`), 라벨은 `나트륨 높은순`처럼 지금 기준을 그대로 적습니다. 320/390/414px에서 제목·개수·버튼이 한 줄에 들어가고 넘침·잘림 0.
- **동작**: 정렬 버튼은 헤더를 다시 그리는 `renderHomeFeed()`에서 함께 그려지고 클릭도 거기서 묶입니다(검색 입력 중 재렌더에도 그대로). 정렬을 고르면 시트의 `choose()`가 `renderHomeFeed()`로 라벨을 갱신합니다.
- **도구 줄 정리**: `#home-tools`에는 활성 필터 태그(`해태 ✕`)와 `초기화`만 남고, 켜진 필터가 없으면 `homeToolsHtml()`이 빈 문자열을 내 `hidden`으로 통째로 숨습니다(`.list-tools[hidden]{display:none}`). 필터가 켜지면 다시 나타납니다.
- **테스트**: `node --test` **226/226**.
- **검증**: `tools/verify_filtersort.py`에 배치 검증 추가(정렬이 헤더 안 / `N개` 바로 옆 gap 8px·같은 줄 / 도구 줄에 없음 / 필터 없을 때 태그 줄 `display:none`·높이 0 / 필터 켜면 태그 줄 보임 / 초기화하면 다시 숨김 / 상세에 다녀와도 태그·정렬·개수 유지) + 320·390·414px 헤더 한 줄·제목·개수·버튼 잘림 없음·가로 넘침 0. `LOCAL_ROOT=<repo>`로 배포 전 **72/72 PASS**, 라이브 390×844 재검증 **72/72 PASS**(콘솔·페이지·네트워크 오류 0). 캡처 `verification/tumyeongbongji/filtersort-{local,live}-*.png`(`01-home`, `03-brand-filter`, `05-sorted`, `07-combo`, `07b-after-detail`, `10-width-*`), 기록 `filtersort-{local,live}.json`.
- **배포**: PR #28 → `main` 머지(merge commit) → Vercel 프로덕션 자동배포. 참고로 원격 브랜치 삭제는 GitHub 권한(403) 때문에 남아 있습니다.

## 2026-11-29 추가 — 상세 원재료 설명 `?` 레이어팝업

- **왜**: "각 원재료들 설명을 달아보는게 어떨까?? 우측의 물음표 작은 아이콘 누르면 커피추출물, 정제수를 설명하는 레이어팝업이 뜨는거지".
- **화면**: 상세 카드(`#/p/:id`) 맨 아래 **`원재료` 줄 오른쪽 `?` 버튼 하나**만 둡니다(줄 전체가 눌림). 누르면 기존 `openSheet()` 바텀시트(`.sheet-ings`)가 열려 라벨 순서대로 번호 · 이름(+비율 %) · 구분 태그 · 쉬운 설명(1~2줄)을 보여 주고, `×`·배경 탭·Escape로 닫힙니다. (처음에는 투시도 우측 층 라벨마다 `?`를 붙였지만 "맨 밑에 하나만 둬야겠다"로 2026-11-29 정리했습니다.)
- **PNG**: `?`는 카드 위에 얹는 HTML 버튼이라 이미지 저장본에는 들어가지 않습니다. 카드 SVG는 원재료 줄 오른쪽에 버튼 자리만 살짝 비워 두고(`ingLines` 폭 −16), `cardSVG()`가 `anchors`(원재료 줄 사각형)를 함께 돌려줍니다.
- **데이터**: `data/ingredients.js` — 사전 **389개 이름**(태그 12종 + 두 줄 설명), 맛 이름 90개, 꼴 규칙 18개(분말·베이스·시즈닝·추출물·농축액·퓨레·시럽·향료·색소 등). `lib/ingredients.js` — 표기 정규화(퍼센트·괄호·원산지·`2종`·앞번호·꼬리 번호·`면:` 접두 제거), 사전 → 꼴 → 폴백 순서의 `describeIngredient`, 비율 추출, `explainIngredients`(순서·중복 표기), `ingredientsForLayer`(층 라벨 → 원재료 매칭).
- **커버리지**: 카탈로그 92종 · 원재료 표기 1,183개가 **전부 사전/꼴 설명으로 채워집니다(폴백 0)**. 직접 입력·Vision AI로 들어온 처음 보는 이름도 `~시즈닝`·`~농축액`·`~향` 같은 접미사로 설명이 나오고, 그래도 모르면 포장 표기를 확인하라는 안내가 나옵니다(빈칸 없음).
- **테스트**: `node --test` **237/237**(`test/ingredients.test.js` 9개 신규 — 정규화 20개 표기·사전 형식·꼴 규칙·92종 커버리지·폴백·순서·층 매칭, `test/card.test.js` 2개 — `anchors` 좌표·SVG에 `?` 없음).
- **검증**: `tools/verify_ingredients.py [BASE_URL] [tag]` — 라이브 390×844 **29/29 PASS**(상세 진입 → 카드 위 `?` 버튼이 원재료 줄 하나뿐·층 라벨 `?` 없음 → 팝업 7항목 순서·비율·태그·설명 → `×`/배경/Escape 닫기 → PNG 저장에 `?` 없음 → 42항목 제품 → 콘솔·페이지·네트워크 오류 0). `tools/verify_ingredients_extra.py` — 안드로이드 크롬 UA + 직접 입력 제품. 캡처 `verification/tumyeongbongji/ing-{local,live,live-android}-*.png`, 기록 `ing-*.json`.
- **배포**: PR #30(본체) · #31(시럽·퓨레 꼴) · #32(검증 기준) · #33(인수인계 문서) → `main` 머지(merge commit) → Vercel 프로덕션 자동배포. 2026-11-29 층 라벨 `?` 제거는 PR #34. 참고로 원격 브랜치 삭제는 GitHub 권한(403) 때문에 남아 있습니다.

## 2026-11-29 추가 — 직접 입력 제품을 카탈로그로 (관리자 바로 등록 · 일반 유저 승인 대기 · 중복 안내)

- **왜**: "카메라로 찍은 제품을 전체 카탈로그 DB에 등록" — 관리자는 바로 공개, 일반 유저는 `#/custom`에서 보내면 어드민 승인 전 데이터로 들어가고, 이미 있는 제품이면 안내를 띄운다.
- **DB**(`tools/migrations/2026-11-29-pending-product-submissions.sql`, 프로젝트 `nhdzexqkibotubfovbpa`, `tumyeongbongji_*`만):
  - `tumyeongbongji_products`에 `approval_status`(`approved|pending|rejected`, 기본 `approved`) · `submitted_by` · `contributor_name` · `submitted_at` 추가. 기존 92종은 `approved`.
  - 공개 SELECT 정책: `(is_active and approval_status='approved') or tb_is_admin()` — 대기·숨김 행은 일반에 안 보이고 관리자만 전체를 본다. INSERT/UPDATE/DELETE는 기존대로 `tb_is_admin()`만.
  - `tb_submit_pending_product(payload jsonb)` (security definer, anon·authenticated 실행): 이름 1~40자·제조사 20자·카테고리·단위·성분 범위·원재료 30개×40자 검증, `approval_status='pending'`·`is_active=false` 고정, `id`는 `sub-YYMMDDHHMMSS-xxxxxx`. 10분 내 대기 25건·같은 이름/제조사 24시간 중복 요청은 거절. 로그인했으면 `auth.uid()`와 프로필 닉네임을 제보자로 붙인다.
  - `tb_approve_product(p_id, p_item_no)` (authenticated, `tb_is_admin()` 확인): `approved`+`is_active=true`로 바꾸고 `item_no`가 비어 있으면 다음 번호를 채번한다. 공개된 뒤에는 제보자 정보(`contributor_name`·`submitted_by`)를 지운다 — 상품 SELECT가 공개라 닉네임이 REST로 새지 않게.
- **`#/custom`**: 일반 유저에게는 `속보이네에 등록하기`(→ pending, "어드민 승인 대기 데이터로 등록됐어요! 확인 후 전체 목록에 공개됩니다"), 관리자에게는 `전체 목록에 바로 등록`(→ approved, 상세로 이동). 등록은 카드 보기와 별개 버튼이며, 등록 시 열량(kcal)이 꼭 있어야 한다(카드 보기는 그대로 선택).
- **중복 안내**(`lib/submission.js`): 이름·제조사를 공백·괄호·특수문자 제거 후 비교해 같으면 `exact`, 한쪽이 다른 쪽을 포함(짧은 쪽 3자 이상·절반 이상)하거나 제조사가 같고 앞부분을 공유하면 `similar`. 입력·AI 채움 직후 확인해 배너(`이미 속보이네에 등록된 제품이 있어요`)와 기존 제품 카드(이름·제조사·중량·열량·당·나트륨)를 띄우고, 카드를 누르면 `#/p/:id`로 이동한다. 배너가 뜨면 등록 버튼은 잠기고, `그래도 새 제품으로 등록하기`를 누르면 열린다(이름을 고치면 다시 확인).
- **`#/admin`**: 아이템·성분 탭 위에 `전체 N`·`승인 대기 N` 필터. 대기 행은 주황 카드로 맨 위에 오고 제보자·시각·성분 요약과 `승인(공개)`·`수정` 버튼이 붙는다. 수정 화면에는 승인 안내와 `승인하고 공개` 버튼이 있고, 저장·삭제는 `item_no` 대신 `id` 기준(`updateProductById`/`deleteProductById`)이라 번호가 바뀌어도 안전하다. 승인하면 목록·공개 카탈로그가 바로 갱신된다.
- **테스트**: `node --test` **269/269**(`test/submission.test.js` 13개 — 정규화·exact/similar·limit·페이로드 검증, `test/supabase.test.js` +7 — RPC·id 기준 수정/삭제·한국어 오류, `test/admin.test.js` +2 — 승인 상태 매핑·공개 여부).
- **검증**: `tools/verify_pending_submissions.py [base_url] [tag]` — 390×844에서 등록 버튼·중복 배너(새우깡)·기존 제품 상세 이동·새 제품 pending 등록·열량 누락 거절·어드민 비로그인 차단, 콘솔·페이지 오류 0. `tools/verify_admin_pending.py [base_url]` — 관리자 로그인 대신 Supabase 응답만 모의해 대기 필터·카드·승인·수정 후 승인 화면을 확인한다(실제 계정 로그인 확인은 남아 있음).
- **RLS 확인**(anon 공개 키): 대기 INSERT RPC 200, `tumyeongbongji_products` 직접 INSERT 401, 승인 RPC 401, 공개 목록 92종(대기 미노출). 승인 경로는 DB 세션에 `request.jwt.claims`(관리자 이메일)를 넣어 `tb_approve_product()`를 직접 호출해 확인했다 — pending→approved·`item_no` 93 유지·`contributor_name`/`submitted_by` 비움·공개 목록 93종에 닉네임 없음. 검증용 행은 모두 지우고 `item_no` 시퀀스를 92로 되돌렸다.

## 2026-11-29 추가 — 정렬 기준 `가나다순`(이름)

- **왜**: "속보이네에서 정렬기준에 가나다 순도 넣어야겠당".
- **데이터**(`lib/browse.js`): `SORTS`에 `{ key: 'name', label: '가나다순', field: 'name', text: true, chip: '이름', dirs: { asc: '가→하', desc: '하→가' } }`를 `기본순` 바로 다음에 추가. `sortProducts()`가 `text` 기준이면 `Intl.Collator('ko-KR', { numeric: true })`로 비교합니다 — 한글은 ㄱ·가부터, 이름 속 숫자는 `2` < `10`처럼 자릿수대로, 한국어 로케일이라 한글이 영문보다 앞섭니다(`ZERO 비타500 A.C.E`가 하→가 첫 항목). 이름이 비어 있으면 숫자 정렬과 똑같이 방향과 무관하게 뒤로 밀고, 같은 이름은 안정 정렬로 기본 순서 유지.
- **화면**(`app.js`): 정렬 시트의 방향 버튼 이름을 기준별로 읽습니다(`sortDirLabel('asc', 'name')` → `가→하`). 숫자 기준은 그대로 `낮은순`/`높은순`. 목록 헤더의 정렬 알약은 `이름 가→하` / `이름 하→가`로 표시(`sortChipLabel()`의 `chip` 이름 사용, 기본순은 `기본순`).
- **테스트**: `node --test` **275/275**(`test/browse.test.js` +3 — 한글 ㄱ·나·다 오름/내림, 숫자·영문·한글 혼합과 빈 이름 뒤로, 1,144종 전체 단조 + `SORTS`·칩·방향 라벨 확인).
- **검증**: `tools/verify_sort_name.py [base_url] [tag]`(`LOCAL_ROOT=<repo>`로 배포 전 확인) — 390×844에서 **26/26 PASS**: 시트에 `가나다순`이 기본순 다음·방향 `가→하`/`하→가`·숫자 기준은 `낮은순`/`높은순`·시트 가로 넘침 0, 가→하/하→가 첫 항목이 전체 최솟·최댓값이고 화면 60개가 앱 목록(`lib/catalog.js`)을 같은 로케일로 정렬한 기대 순서와 일치, 정렬 알약 이름, 시트 재선택 표시, 검색어 `초코`·음료 카테고리와 조합, 상세에 다녀와도 유지, 기본순 복귀, 320/390/414px 알약 잘림·넘침 0, 콘솔·페이지·네트워크 오류 0. 캡처 `verification/tumyeongbongji/sortname-{local,live}-*.png`, 기록 `sortname-{local,live}.json`.
- **배포**: PR #41 → `main` 머지(merge commit) → Vercel 프로덕션 자동배포.

## 2026-11-29 추가 — 내 폴더 (제품을 폴더로 모아 보기)

- **왜**: "내 폴더 분류 기능" — 제품 상세에서 '폴더에 담기', 홈에서 '📁 내 폴더'로 모아보기. 비로그인은 기기 저장, 로그인하면 계정 저장(선택).
- **저장소(하이브리드)**
  - **비로그인**: `localStorage` 키 `tb-folders-v1` — `{version, folders:[{id,name,emoji,sortOrder,createdAt}], items:{folderId:[productId]}}`. 깨진 값은 버린다(`parseState`).
  - **로그인**: Supabase `tumyeongbongji_folders` / `tumyeongbongji_folder_items` (프로젝트 `nhdzexqkibotubfovbpa`, `tumyeongbongji_*`만). `user_id`는 DB 기본값 `auth.uid()`가 채우고 앱은 보내지 않는다.
  - **로그인하면** 기기에만 있던 폴더·제품을 계정으로 옮긴다(`mergeLocalIntoAccount`) — 계정에 같은 이름이 있으면 합치고, 다 옮긴 뒤에야 기기 사본을 지운다. 실패하면 기기 사본 유지. 로그아웃하면 다시 기기 저장소.
  - DB 마이그레이션 `tools/migrations/2026-11-29-folders.sql` (반복 실행 안전, 라이브 적용 완료):
    `folders(id uuid, user_id, name 1~30자, emoji, sort_order, created_at, updated_at)` + `unique(user_id, lower(btrim(name)))`,
    `folder_items(id, folder_id FK on delete cascade, user_id, product_id, unique(folder_id, product_id))`.
    RLS: `auth.uid() = user_id` 본인 행만(항목 INSERT는 담는 폴더도 내 것이어야 함). **anon은 권한 자체를 회수**해 401.
- **로직** `lib/folders.js` (DOM 없음): 이름 정규화·1~30자 검증, 같은 이름 판정(대소문자·공백 무시), `uniqueName()`이 '이름 (2)'로 비켜 가며 30자를 넘지 않게 자름, 기기 저장소/계정 저장소 어댑터, 로그인 병합. 폴더 50개·폴더당 500개 한도.
- **화면**
  - 홈: 카테고리 칩 아래 `📁 내 폴더` 줄 — 폴더 칩(이름+개수), `＋`(새 폴더), `⋯`(관리: 이름 변경·삭제). 폴더를 누르면 목록·개수·제목이 그 폴더 기준으로 바뀌고 검색·카테고리·제조사·칼로리·정렬이 그대로 겹쳐 걸린다. 도구 줄에 `📁 폴더 ✕` 태그, 빈 폴더에는 `모든 간식 보기`.
  - 상세(`#/p/:id`): 저장·공유 아래 `📁 폴더에 담기` 버튼(담긴 폴더가 있으면 `폴더에 담김` + 개수 배지 + `아이 간식 · 음료에 담겨 있어요`). 누르면 시트에서 폴더를 체크박스처럼 토글(여러 폴더 동시 담기/빼기)하고 그 자리에서 `＋ 새 폴더 만들기`(만들면 보던 제품을 자동으로 담는다).
  - 모든 폴더 시트는 기존 `openSheet()`를 그대로 써서 배경 스크롤 잠금(`createScrollLock`)이 함께 걸린다.
- **테스트**: `node --test` **303/303**(`test/folders.test.js` 20개 — 이름 검증·중복 번호·정렬·기기 CRUD·담기/빼기·한도·저장 실패·깨진 저장값·계정 어댑터·토큰 없음·로그인 병합/실패 시 보존, `test/supabase.test.js` +8 — 폴더 목록/만들기/이름/삭제/담기(409 중복=null)/빼기/토큰 가드).
- **검증**: `tools/verify_folders.py [base_url] [tag]`(LOCAL_ROOT로 배포 전 동일 확인) — 라이브 390×844 **46/46 PASS**: 비로그인 폴더 만들기 → 상세 담기·빼기·시트 안 새 폴더 → 홈 모아보기·이름 변경·삭제 → 새로고침 유지 → 시트 스크롤 잠금 → anon 키 REST 두 테이블 조회·쓰기·수정·삭제 전부 401(`42501`) → 320/390/414px 가로 넘침 0 → 콘솔·페이지·네트워크 오류 0. 캡처 `verification/tumyeongbongji/folders-{local,live}-*.png`, 기록 `folders-{local,live}.json`.
- **DB 적용**: Supabase 대시보드에서 **꼬리핀 프로젝트 한정·Database read-write·24시간** PAT 발급 → Management API로 마이그레이션 실행(`folders`/`folder_items`, RLS 4정책씩) → **즉시 토큰 삭제 → 401 `Invalid access token` 확인**. 꼬리핀 테이블 무접촉.
- **남은 확인**: 실제 카카오·구글·애플 계정으로 로그인한 상태의 계정 저장은 이 환경에서 로그인 세션이 없어 REST·모의 검증까지만 했습니다. 폰에서 로그인 후 폴더를 만들고 새로고침해 보면 확인됩니다.

## 2026-11-29 추가 — 멀티팩 라면 1봉지 기준 교정 · 중복·비간식 정리 (1,144 → 1,133종)

- **왜**: 사용자가 `맵고시원한라면` 상세의 `480g · 2,002kcal · 나트륨 7,920mg`을 보며 "나트륨 7920은 잘못된거 아니야??"라고 제보. 120g×4입 묶음의 총 내용량으로 값이 들어가 1봉지의 4배로 표시되고 있었습니다.
- **라면 6종 교정**(1봉지·1컵 기준): 맵고시원한라면 120g·500kcal·1,980mg, 칼칼닭면 120g·505kcal·1,590mg, 너구리컵 62g·280kcal·940mg, 무파마탕면 122g·510kcal·1,720mg, 카구리면 125g·530kcal·1,600mg, 후루룩칼국수 97g·335kcal·1,540mg. 식약처 품목보고 100g당 값 × 1봉지 중량을 제조사 1봉지 표기와 대조했습니다(근거 표는 `data/nutrition-sources.md`의 "2026-11-29 정리" 절).
- **중복 10종 제거**(남긴 쪽 유지): 매울신라면=신라면, 오리온카스타드=카스타드, 롯데 초코파이 480g(12입)=초코파이 35g, 해태사브레=사브레, 칸츄리콘(콘버터맛), 롤리폴리초코, 오즈치킨진짬뽕죽=오즈키친 진짬뽕죽, 맛있는햄버그덮밥소스=맛있는컵밥햄버그덮밥, 팔도 틈새라면 빨계떡=틈새라면 빨계떡, 캐치!티니핑 복숭아맛(중문)=복숭아맛.
- **비간식 1종 제거**: 청정원우리밀튀김가루 450g. 나머지 1,133종은 이름 키워드(밀가루·부침가루·전분·조미료·소스·식용유 등)와 식품 유형으로 전수 확인했고 다른 조리용 식재료는 없었습니다.
- **결과**: 1,133종 — 과자 434 · 음료 399 · 라면·간편식 233 · 아기·키즈 67. 아이템 번호는 기존 번호를 그대로 두고 뺀 11개(187·268·383·544·552·575·738·765·821·1018·1132)만 비어 있습니다.
- **DB**: `tools/migrations/2026-11-29-products-cleanup.sql`(idempotent, update 6 + delete 11) — Supabase 대시보드에서 **꼬리핀 프로젝트 한정·Database read-write·24시간** PAT 발급 → Management API 실행 → **즉시 삭제·401 확인**. 라이브 `tumyeongbongji_products` 1,133행 전부 active, 꼬리핀 테이블 무접촉.
- **테스트**: `node --test` **305/305**(`test/data.test.js` +3 — 멀티팩 1봉지 기준·중복/식재료 부재·번호 공백 11개).
- **검증**: `tools/verify_catalog_1133.py [base_url] [tag]` — 라이브 390×844 **19/19 PASS**: 총 1,133개·과자 434개·튀김가루 검색 0개·맵고시원한라면 카드 `120g 기준 · 500 kcal`·나트륨 `1980 mg`·`480g`/`2,002`/`7920` 없음·콘솔/페이지/네트워크 오류 0. 캡처 `verification/tumyeongbongji/cleanup-live-*.png`, 기록 `downloads/verify-live.json`.
- **배포**: PR #45 → `main` 머지(merge commit) → Vercel 프로덕션 자동배포.

## 2026-11-30 추가 — 폴더 로그인 오류 수정 · 여러 색으로 그룹핑 · 길게 눌러 담기

- **왜**: "내 폴더"에서 로그인하면 폴더를 만들지 못하던 오류(원인 100% 확인) + "그리고 저렇게 딱 그냥 내 폴더 말고 여러 색상을 이용해서 그룹핑 하는 형태로 부탁해" + "리스트에서 길게 누르면 담을 수도 있게 해줘".
- **로그인 오류**: `app.js`의 `getToken`이 세션의 `access_token`을 읽었지만 `lib/auth.js`의 세션 키는 `accessToken`(camelCase)이라 항상 빈 토큰 → 계정 저장이 늘 `auth` 오류. `lib/auth.js`에 `sessionToken(session)`을 두고 `getToken: async () => sessionToken(await currentSession())`로 바꿨습니다. 앱 전체에서 `access_token`을 잘못 읽는 곳이 더 없는지 확인(남은 곳은 토큰 응답 파싱 `sessionFromTokenResponse` 한 곳뿐, 그건 맞는 사용).
- **회귀 테스트**: `test/folders.test.js` — 실제 `createAuthClient` 세션(`{accessToken}`)에서 `ensureSession() → sessionToken() → folderService`로 토큰이 요청에 실리는지, snake_case만 있는 값은 빈 토큰인지 확인.
- **색 팔레트**(`lib/folders.js`): `FOLDER_COLORS` 8가지 — 코랄·앰버·올리브·민트·하늘·라벤더·로즈·슬레이트. 색마다 `dot`(점·테두리)·`tint`(부드러운 배경)·`deep`(선택 시 배경, 흰 글씨)·`ink`(틴트 위 글씨). `nextColor(folders)`가 **가장 적게 쓴 색**을 골라 새 폴더가 코랄→앰버→올리브… 순서로 채워집니다(지운 색은 다시 쓰임). `parseState`·계정 스냅샷은 색이 없는 예전 폴더를 같은 규칙으로 채웁니다.
- **저장**: 기기(localStorage)는 `folders[].color`, 계정은 `tumyeongbongji_folders.color`(마이그레이션 `tools/migrations/2026-11-30-folder-colors.sql`, idempotent: `add column if not exists color text` + 8개 키 check). 로그인 병합(`mergeLocalIntoAccount`)도 색을 함께 올립니다. `folderService.setFolderColor(id, key)` 추가(기기: localStorage, 계정: `PATCH { color }`).
- **화면**
  - 홈 칩: 폴더 색 틴트 배경 + 색 점 + 이름 + 개수, 고른 칩은 그 색 진한 배경 + 흰 글씨. 목록 제목·필터 태그에도 색 점.
  - 홈 목록 카드: 담긴 폴더의 색 점 최대 3개 + `+N`, `aria-label`에 폴더 이름.
  - 새 폴더 시트: 8색 스와치(`aria-label`·`aria-pressed`), 기본은 자동 추천 색.
  - 폴더 관리 시트: 줄 앞 색 점을 누르면 그 자리에서 8색이 열리고 고르면 바로 저장, 이름 변경 폼에도 스와치(이름과 색을 함께 저장). 줄 배경도 폴더 색 틴트.
  - 담기 시트: 줄마다 색 점, 담긴 줄은 그 색 틴트 배경. 새 폴더 만들기 폼에도 스와치.
  - 상세 `폴더에 담기` 버튼: 담긴 폴더 색으로 물들고, 안내(`아이 간식 · 마실 것 · 간식함 외 1곳에 담겨 있어요`)에 색 점.
- **길게 눌러 담기**: 홈 목록 카드를 470ms 누르면 상세로 가지 않고 그 제품의 '폴더에 담기' 시트가 열립니다. 10px 넘게 움직이거나 `pointercancel`·스크롤이면 취소, 누르는 동안 살짝 눌린 표시(`.pressing`), 준비되면 `navigator.vibrate?.(15)`와 `.lp-ready`. 시트는 **손을 뗄 때(touchend)** 엽니다 — 시트가 손가락 밑에서 열리면 그 탭이 배경을 눌러 닫아 버리기 때문이고, touchend에서 `preventDefault()`로 그 탭의 마우스 흉내(mousedown·click)까지 막습니다. 마우스는 `pointerup`에서 열고, 카드의 `click`은 600ms 동안 삼켜 상세로 넘어가지 않게 합니다. 시트 배경 닫기도 이 직후 한 번은 무시합니다. 일반 탭은 그대로 상세로 이동합니다.
- **DB 적용**: Supabase 대시보드(leesh33 계정, 이미 로그인된 세션)에서 **꼬리핀 프로젝트 한정·Database read-write·24시간** PAT 발급 → Management API로 마이그레이션 실행 → `color` 칼럼·check 제약·RLS 4정책·권한 그대로 확인 → **즉시 토큰 삭제 후 401 "Invalid access token" 확인**. 꼬리핀 테이블 무접촉.
- **테스트**: `node --test` **312/312**(폴더 색 팔레트·자동 추천·색만 바꾸기·색 병합·계정 색 PATCH·토큰 회귀 +7).
- **검증**: `tools/verify_folder_colors.py [base_url] [tag]` (`LOCAL_ROOT`로 배포 전 확인) — 390×844 **37/37 PASS**: 스와치 8색·자동 추천·칩 색/틴트/선택 강조·새로고침 유지·관리 시트 색 변경·이름 변경 시 색 유지·담기 시트·상세 안내·카드 색 점 3개+`+1`·길게 눌러 담기(상세 이동 없음)·짧은 탭 상세 이동·움직이면 취소·시트 스크롤 잠금·320/390/414px 넘침 0·콘솔/페이지/네트워크 오류 0. 기존 `tools/verify_folders.py`도 47/47 유지. 캡처 `verification/tumyeongbongji/foldercolor-{local,live}-*.png`.
- **남은 확인**: 실제 카카오·구글·애플 계정으로 로그인한 상태의 계정 저장·색 동기화는 이 환경에 로그인 세션이 없어 REST·모의 검증까지만 했습니다(칼럼·제약·토큰 배선은 확인).

## 2026-11-30 추가 — 목록 카드 댓글 수 표시 · 폴더 시트 완료 버튼 높이/여백

- **왜**: "그리고 리스트에서 댓글이 몇개인지 표시되게끔도 부탁해" + 실제 Android(삼성 인터넷) 스크린샷과 함께 "완료버튼이 너무 밑에 작고, 여백도 없네".
- **댓글 수**(`lib/supabase.js` `listCommentCounts()`): 홈에 1,133종이 있어도 댓글 본문은 받지 않고 `select=product_id`만 1,000행씩 끊어(offset 페이지) 읽어 `product_id → 개수` Map을 만든다. PostgREST 집계(`count()`)는 이 프로젝트에서 400으로 막혀 있어(서버에서 aggregates 꺼짐) 쓰지 않았고, 기존 anon SELECT 정책 그대로라 DB 마이그레이션은 없습니다.
- **화면**(`app.js`): 카드의 `75g · 320 kcal` 아래 줄에 담긴 폴더 점과 댓글 수를 함께 놓는 `.item-meta`를 두고, **댓글이 1개 이상일 때만** 말풍선 아이콘 + 숫자(`aria-label="댓글 N개"`). 0건이면 그리지 않고, 폴더 점도 댓글도 없으면 줄 자체가 없다. 홈을 그린 뒤 댓글 수를 조용히 한 번 불러오고(실패해도 목록은 그대로), 상세에서 댓글을 남기거나 지우면 `changeCommentCount()`로 숫자를 즉시 맞춰 홈으로 돌아왔을 때 바로 반영된다.
- **완료 버튼**: `.sheet-folders`가 세로 flex라 `.sheet-done`(`flex: 1 1 0%`)이 완료 버튼을 눌러 얇게 만들던 것이 원인. 폴더 시트의 직계 자식(폴더 목록만 스크롤)을 `flex: 0 0 auto`로 고정하고, `완료`는 `min-height: 48px` + `margin-top: 10px`, 시트 하단 여백은 `20px + safe-area`로 늘렸습니다. `＋ 새 폴더 만들기`도 46px로 맞췄고, 같은 시트를 쓰는 새 폴더·폴더 관리 시트도 함께 확인했습니다.
- **테스트**: `node --test` **314/314**(`test/supabase.test.js` +2 — 1,000행 페이지 집계·빈 값/응답 없음).
- **검증**: `tools/verify_list_comments.py [base_url]` — 로컬·라이브 390×844에서 0건 숨김, 가짜 응답 3건/1건 표시(`aria-label` 포함), 상세에서 쓰면 3→4·지우면 4→3, 폴더 점과 같은 줄(줄 높이 15px, 넘침 0), `완료` 높이 48px·위 간격 10px·아래 여백 20px, 새 폴더/폴더 관리 시트도 44~46px·10px·20px, 320/390/414px 가로 넘침 0, 콘솔·페이지·네트워크 오류 0.
- **남은 확인**: 라이브 댓글 테이블이 0행이라 "N건 표시"는 Supabase 응답을 가로챈 모의 값으로 확인했습니다. 실제 댓글이 달리면 그대로 보입니다.

## 2026-11-30 추가 — App Store 심사 필수 화면(방침·약관·계정 삭제) · iOS 앱 래퍼 · 클라우드 빌드

속보이네를 Apple App Store에 올리기 위한 준비를 마쳤습니다. (상세: `docs/ios-release.md`, `README.md`의 "iOS 앱")

- **개인정보처리방침 `#/privacy` · 이용약관 `#/terms`** — 해시 없는 주소 **`/privacy`·`/terms`** 도 열립니다(`vercel.json` rewrite + 앱 시작 시 해시로 맞춤). App Store Connect 에는 `https://sokboyne.vercel.app/privacy` 를 넣습니다. `lib/legal.js`에 문서 본문(항목·시행일 2026-11-30·문의처 `andy.leesh33@gmail.com`)을 두고 `app.js`의 `renderLegal()`이 그립니다. 로그인 없이 주소만으로 열리고, 홈 하단·로그인 시트·내 프로필 시트에서 갈 수 있습니다. 방침에는 앱이 실제로 하는 일만 적었습니다: 로그인 정보(카카오·구글·애플), 닉네임·댓글·폴더, 익명 제보, 사진은 기기에서 처리하되 **'성분 자동 인식(Vision AI)'을 누를 때만 Google Gemini로 전송**, Supabase(서울 리전)·Vercel 저장, 계정 삭제 시 파기.
- **계정 삭제(심사 5.1.1(v))** — 내 프로필 → **계정 삭제** → 안내 확인 → `삭제` 입력 → 실행. `lib/account.js`의 `deleteAccountData()`가 **댓글 → 폴더(담긴 제품 cascade) → 프로필** 순서로 지우고, 서버 로그아웃 + 기기 사본(`tb-folders-v1`, `tb-nickname`, 세션) 삭제까지 합니다. 중간에 실패하면 그 단계에서 멈추고 "댓글 N개까지 지웠어요, 다시 시도할 수 있어요"처럼 알려 주며 로그아웃하지 않습니다.
  - **지우지 않는 것**: `auth.users` 행(= 카카오·구글·애플 로그인 계정). 속보이네와 꼬리핀(반려동물 지도 앱)이 같은 Supabase Auth 프로젝트를 함께 쓰기 때문에, auth 행을 지우면 그 사람의 꼬리핀 계정·데이터까지 사라집니다. 그래서 앱은 '속보이네 계정'만 지우고, 화면 안내문·방침에 이 사실과 완전 삭제 문의처를 적었습니다.
  - DB: `tools/migrations/2026-11-30-account-deletion.sql` — `tumyeongbongji_profiles`에 DELETE 권한·정책(`tb_profiles_delete_own`) 추가. **2026-11-30 Supabase SQL Editor에서 실행 완료**(`pg_policies`로 댓글·폴더·폴더항목·프로필 DELETE 정책 4개 확인). 꼬리핀 테이블 무접촉.
- **iOS 앱 래퍼(Capacitor 8, SPM)** — `capacitor.config.ts`(`appId com.sokboyne.app`, `appName 속보이네`, `server.url https://sokboyne.vercel.app`, `allowNavigation`), `ios/` 프로젝트 생성(`npx cap add ios --packagemanager SPM`, Capacitor 8.6.3, iOS 15+). 플러그인은 `@capacitor/core·ios·browser·app`. `capacitor.config.ts`를 읽으려면 TypeScript가 필요해 `typescript@5.9`를 devDependency로 고정(TS 7은 Capacitor CLI가 쓰는 컴파일러 API가 없음). `web/index.html`은 `webDir` 자리 채우기용(실제 로드에는 쓰이지 않음).
- **앱 안 로그인(시스템 브라우저 + 딥링크)** — `lib/native.js`. 앱(`window.Capacitor.isNativePlatform()`)에서는 `Browser.open`으로 시스템 브라우저에서 Supabase authorize를 열고 `sokboyne://auth-callback?code=…`로 복귀 → `appUrlOpen`/`getLaunchUrl` → `handleCallback`으로 세션 교환(PKCE verifier는 WebView localStorage). Capacitor 플러그인은 번들러가 없어 전역(`window.Capacitor.Plugins`)으로만 접근합니다. **Supabase Authentication → URL Configuration → Redirect URLs에 `sokboyne://auth-callback` 추가 완료**(2026-11-30, 총 9개).
- **Info.plist** — `CFBundleDisplayName 속보이네`, `CFBundleDevelopmentRegion ko`, `CFBundleURLTypes`(sokboyne), `ITSAppUsesNonExemptEncryption=false`, `NSCameraUsageDescription`·`NSPhotoLibraryUsageDescription`·`NSPhotoLibraryAddUsageDescription`.
- **앱 아이콘** — `tools/make_ios_icon.py`로 1024×1024 **알파 없음** PNG 생성해 `AppIcon-512@2x.png` 교체(원본의 둥근 모서리 대신 배경을 꽉 채움 — iOS가 알아서 마스킹).
- **클라우드 빌드** — `.github/workflows/ios-testflight.yml`(`workflow_dispatch`, `macos-latest`): Secrets 점검 → `npm ci` → `node --test` → `npx cap sync ios` → Info.plist·아이콘(1024·알파 없음) 사전 점검 → App Store Connect API 키 임포트 → `xcodebuild archive`(자동 서명·`-allowProvisioningUpdates`) → `xcodebuild -exportArchive`(Xcode 버전에 따라 `app-store-connect`/`app-store`, `destination=upload`). 입력: `marketing_version`·`build_number`·`upload`. Secrets: `APP_STORE_CONNECT_API_KEY_ID`·`APP_STORE_CONNECT_ISSUER_ID`·`APP_STORE_CONNECT_API_PRIVATE_KEY`·`APPLE_TEAM_ID`(=`LH82P8DQ96`).
- **테스트** — `node --test` **362/362**(`test/legal.test.js` 8 · `test/account.test.js` 11 · `test/native.test.js` 10 추가). 390×844 검증 스크립트 `tools/verify_legal_account.py` **28/28 PASS**(로컬: 방침·약관·링크·계정 삭제 흐름, Supabase 응답은 가로채 모의 — 실제 DB 무접촉).
- **남은 일(사람)**: GitHub Secrets 4개 등록 → Actions 실행 → App Store Connect 앱 레코드·스크린샷·심사 노트 입력(문서 3장). iOS 빌드 자체는 이 환경에 Xcode가 없어 워크플로 실행으로만 확인됩니다.
