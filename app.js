import { APP } from './config.js';
import { CATEGORIES } from './data/categories.js';
import {
  isCatalogProduct,
  listProducts,
  productById,
  loadFallbackProducts,
  removeProduct,
  resetProducts,
  setProducts,
  upsertProduct,
} from './lib/catalog.js';
import {
  ADMIN_EMAIL,
  ADMIN_TABS,
  ALT_PLATFORMS,
  PLATFORM_LABEL,
  PRODUCT_LIMITS,
  PRODUCT_UNITS,
  formatItemNo,
  isPublicProduct,
  itemNoQuery,
  matchesProductQuery,
  nextItemNo,
  pendingProducts,
  productToRow,
  rowToProduct,
  slugify,
  validateProductInput,
} from './lib/admin.js';
import {
  SUBMISSION_LIMITS,
  buildSubmissionPayload,
  contributorLabel,
  findCatalogDuplicates,
} from './lib/submission.js';
import { createFontEmbedder } from './lib/font-embed.js';
import { createScrollLock } from './lib/scroll-lock.js';
import {
  BOARD_CATEGORIES,
  COMMENT_LIMITS,
  FEEDBACK_LIMITS,
  categoryEmoji,
  categoryName,
  countChars,
  filterFeedback,
  isBoardCategory,
  relativeTime,
  sortNewestFirst,
  sortOldestFirst,
  statusLabel,
  validateComment,
  validateFeedback,
} from './lib/board.js';
import { BoardError, boardApi, friendlyMessage } from './lib/supabase.js';
import {
  NICKNAME_MAX,
  PROVIDERS,
  cleanCallbackUrl,
  createAuthClient,
  ensureProfile,
  friendlyAuthMessage,
  isValidNickname,
  nicknameFromUser,
  sanitizeNickname,
  sessionToken,
} from './lib/auth.js';
import {
  KCAL_RANGES,
  NUTRI_FILTERS,
  SORTS,
  activeFilterCount,
  applyBrowse,
  brandOptions,
  countKcalRanges,
  countNutriFilters,
  kcalRangeLabel,
  nutriFilter,
  sortChipLabel,
  sortDirLabel,
} from './lib/browse.js';
import {
  COMPARE_MAX,
  basisLabel,
  compareBasis,
  compareIngredients,
  comparePicked,
  compareRows,
  ingredientKey,
  servingLabel,
  toggleCompare,
  unitOf,
} from './lib/compare.js';
import { buildModel } from './lib/model.js';
import {
  FOLDER_COLORS,
  FolderError,
  colorEntry,
  createFolderService,
  createLocalFolderStore,
  createRemoteFolderStore,
  folderProductIds,
  foldersWithProduct,
  nextColor,
  uniqueName,
  validateName,
} from './lib/folders.js';
import { explainIngredients } from './lib/ingredients.js';
import { detectAllergensWithEstimate } from './lib/allergens.js';
import { brandBadge } from './lib/brand-badge.js';
import { cardSVG } from './lib/card-svg.js';
import { fmt, fmtAmount, toCubes, toLadle, toSpoons } from './lib/units.js';
import { lowSugarAlternatives } from './lib/stack.js';
import {
  ACCOUNT_MESSAGES,
  DELETE_WORD,
  AccountError,
  clearLocalAccountData,
  deleteAccountData,
  deletionChecklist,
  deletionSummary,
  isDeleteConfirmed,
} from './lib/account.js';
import { CONTACT_EMAIL, legalDoc, legalPathRoute, otherLegalDoc, updatedLabel } from './lib/legal.js';
import {
  authCallbackFromUrl,
  authRedirectTo,
  closeSystemBrowser,
  isNativeApp,
  launchUrl,
  openInSystemBrowser,
  subscribeAuthCallback,
} from './lib/native.js';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

const state = {
  category: 'all',
  q: '',
  // 목록 필터·정렬(제조사·칼로리 구간, 정렬 기준·방향)
  brand: '',
  kcal: 'all',
  // 영양 조건 빠른 필터(저당·저나트륨 등) 키 목록
  nutri: [],
  sortKey: 'default',
  sortDir: 'asc',
  // 홈에서 고른 내 폴더 (''이면 전체)
  folderId: '',
  custom: null,
  altOpen: false,
  photoDataUrl: null,
};

// 두 제품 비교: 담은 제품 id(최대 2개)와 '비교할 제품 고르기' 상태.
// 이동해도 고른 것이 남도록 화면 상태와 따로 둔다.
const compare = { ids: [], picking: false };

// 제안·제보 화면 상태. 화면을 떠났다 돌아와도 쓰던 글이 남도록 초안도 들고 있는다.
const board = {
  category: 'all',
  items: [],
  loading: false,
  error: '',
  submitting: false,
  formOpen: false,
  loaded: false,
  token: 0,
  draft: { category: 'new_product', title: '', body: '', nickname: '' },
};

// 기명 댓글용 로그인: Supabase GoTrue 소셜 로그인 세션 + 내 프로필(닉네임)
//
// iOS 앱(Capacitor)에서는 로그인 화면을 시스템 브라우저로 열고 `sokboyne://auth-callback`
// 딥링크로 돌아온다(웹뷰 안에서 열면 Google이 403 disallowed_useragent 로 막는다).
const nativeApp = isNativeApp();
const auth = createAuthClient({
  redirectTo: authRedirectTo({ native: nativeApp, origin: location.origin, pathname: location.pathname }),
  navigate: async (url) => {
    if (nativeApp) await openInSystemBrowser(url);
    else globalThis.location.assign(url);
    return url;
  },
});
const authState = { session: null, profile: null, isAdmin: false };
const SESSION_ERROR = '로그인 정보가 만료됐어요. 다시 로그인해 주세요.';

const isSignedIn = () => Boolean(authState.session?.user?.id);

function myName() {
  if (authState.profile?.nickname) return authState.profile.nickname;
  return authState.session ? nicknameFromUser(authState.session.user) : '';
}

/** 세션 만료 직전이면 refresh까지 해서 유효한 세션을 돌려준다 */
async function currentSession() {
  const session = await auth.ensureSession();
  authState.session = session;
  if (!session) authState.profile = null;
  return session;
}

/** 댓글 요청 오류: 토큰 만료는 재로그인으로 안내하고, 나머지는 서버 문구를 쓴다 */
function commentErrorMessage(err) {
  if (err instanceof BoardError && err.kind === 'auth') return SESSION_ERROR;
  return friendlyMessage(err);
}

// 상세 화면을 떠나면 늦게 도착한 댓글 응답을 버리기 위한 번호
let commentsToken = 0;
// 앱 안에서 몇 번 이동했는지 (곧바로 상세 링크로 들어온 경우 뒤로가기는 홈으로)
let navCount = 0;

const has = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));

// 닉네임은 한 번 적으면 다음에도 쓰게 이 기기에만 기억해 둔다.
const NICK_KEY = 'tb-nickname';
function readNickname() {
  try {
    return String(localStorage.getItem(NICK_KEY) ?? '').slice(0, 20);
  } catch {
    return '';
  }
}
function rememberNickname(value) {
  const nick = String(value ?? '').trim();
  if (!nick || nick === '익명') return;
  try {
    localStorage.setItem(NICK_KEY, nick.slice(0, 20));
  } catch {
    /* 저장이 막힌 브라우저면 그냥 넘어간다 */
  }
}

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function showToast(msg) {
  toastEl.textContent = msg;
  // 시트가 열려 있거나 비교 바가 떠 있으면 그 아래 버튼을 가리지 않게 화면 위쪽에 띄운다
  toastEl.classList.toggle(
    'above',
    Boolean(activeSheet) || document.body.classList.contains('cmp-tray-open'),
  );
  toastEl.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

const LOGO = `<svg class="mark" viewBox="0 0 40 40" aria-hidden="true">
  <rect x="1" y="1" width="38" height="38" rx="11" fill="#F3E8D8" stroke="#DCCBB4"/>
  <rect x="10" y="7" width="20" height="27" rx="4.5" fill="#FFFCF7" stroke="#C9B79C"/>
  <path d="M11 12.5h18" stroke="#E4D8C6"/>
  <path d="M12 13v18a2.5 2.5 0 0 0 2.5 2.5h11A2.5 2.5 0 0 0 28 31V13z" fill="#FBF5EA"/>
  <rect x="13" y="20" width="14" height="6.2" fill="#E6B24A" opacity="0.9"/>
  <rect x="13" y="26" width="14" height="5" fill="#EFE2C2"/>
  <rect x="13" y="17" width="14" height="3" fill="#FBFAF5"/>
  <path d="M13 27.2h14" stroke="#FFFFFF" stroke-opacity=".7"/>
</svg>`;

/* ── 로그인·프로필 시트 ────────────────────── */
const PROVIDER_MARKS = {
  kakao: `<svg class="pmark" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4.3c-4.5 0-8.1 2.8-8.1 6.2 0 2.2 1.5 4.2 3.7 5.3l-.9 3.1c-.1.4.3.7.6.5l3.6-2.3c.4.1.7.1 1.1.1 4.5 0 8.1-2.8 8.1-6.2S16.5 4.3 12 4.3z" fill="#241A10"/></svg>`,
  google: `<span class="pmark g" aria-hidden="true">G</span>`,
  apple: `<svg class="pmark" viewBox="0 0 24 24" aria-hidden="true"><path d="M16.6 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.6-2.8-1.8-3.4-1.9-1.5-.1-2.9.9-3.6.9s-1.9-.9-3.1-.8c-1.6 0-3 .9-3.8 2.3-1.6 2.8-.4 7 1.2 9.3.8 1.1 1.7 2.4 2.9 2.3 1.2 0 1.6-.7 3-.7s1.8.7 3.1.7c1.3 0 2.1-1.1 2.8-2.3.9-1.3 1.3-2.6 1.3-2.6-.1 0-2.4-1-2.4-3.7z" fill="#FFF"/><path d="M14.2 5.2c.7-.8 1.1-1.9 1-3-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.2-.6 2.9-1.4z" fill="#FFF"/></svg>`,
};

let activeSheet = null;
// 시트가 열린 동안 뒤 페이지가 스크롤되지 않게 잠근다 (모바일 터치 스크롤 포함)
const backgroundScroll = createScrollLock();

/**
 * @param {{ keepLock?: boolean }} [opts] 시트를 바꿔 열 때처럼 잠금을 유지한 채 닫을지
 */
function closeSheet(opts = {}) {
  const { keepLock = false } = opts;
  if (!activeSheet) {
    if (!keepLock) backgroundScroll.unlock();
    return;
  }
  const { el, onKey, restoreFocus } = activeSheet;
  document.removeEventListener('keydown', onKey);
  el.remove();
  activeSheet = null;
  if (!keepLock) backgroundScroll.unlock();
  if (restoreFocus && document.contains(restoreFocus)) restoreFocus.focus({ preventScroll: true });
}

/** 화면 아래에서 올라오는 시트. 바깥을 누르거나 Escape로 닫힌다. */
function openSheet(fill) {
  closeSheet({ keepLock: !!activeSheet });
  backgroundScroll.lock();
  // 시트 밑에서 토스트가 겹쳐 보이지 않게 지운다
  toastEl.hidden = true;
  clearTimeout(showToast._t);
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  const sheet = document.createElement('section');
  sheet.className = 'sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  backdrop.appendChild(sheet);
  document.body.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('open'));

  const focusables = () =>
    [...sheet.querySelectorAll('button, input, a[href]')].filter((n) => !n.disabled && n.offsetParent !== null);

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSheet();
      return;
    }
    if (event.key !== 'Tab') return;
    const nodes = focusables();
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('mousedown', (event) => {
    // 길게 눌러 시트가 열린 손을 떼면 그 자리로 mousedown이 따라온다 — 시트를 바로 닫지 않는다
    if (event.target === backdrop && !longPressJustFired()) closeSheet();
  });

  activeSheet = { el: backdrop, onKey, restoreFocus: document.activeElement };
  fill(sheet);
  requestAnimationFrame(() => {
    if (activeSheet?.el === backdrop) sheet.querySelector('button, input')?.focus({ preventScroll: true });
  });
  return sheet;
}

/** 카카오·구글·애플 3종 로그인 시트 */
function openLoginSheet(message = '') {
  return openSheet((sheet) => {
    sheet.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <h2 class="sheet-title" id="sheet-title">로그인</h2>
      <p class="sheet-note">기명 댓글과 내 댓글 관리를 위해 로그인해요. 영양정보 조회·저장·비교는 로그인 없이 이용할 수 있어요.</p>
      ${message ? `<p class="sheet-alert" role="alert">${esc(message)}</p>` : ''}
      <div class="provider-list" aria-labelledby="sheet-title">
        ${PROVIDERS.map(
          (p) =>
            `<button type="button" class="provider ${p.key}" data-provider="${p.key}">
              ${PROVIDER_MARKS[p.key]}<span>${p.name}로 계속하기</span></button>`,
        ).join('')}
      </div>
      <p class="sheet-fine">처음이면 자동으로 가입돼요. 댓글에는 내 닉네임이 함께 남습니다.<br />
        <a class="sheet-legal" href="#/privacy">개인정보처리방침</a><span aria-hidden="true"> · </span><a class="sheet-legal" href="#/terms">이용약관</a>
      </p>
      <button type="button" class="sheet-cancel">닫기</button>
    `;
    sheet.querySelectorAll('[data-provider]').forEach((btn) => {
      btn.addEventListener('click', () => startLogin(btn.dataset.provider));
    });
    sheet.querySelector('.sheet-cancel').addEventListener('click', closeSheet);
  });
}

async function startLogin(provider) {
  try {
    // 성공하면 Supabase 로그인 화면으로 이동한다(돌아오면 bootstrap이 이어받는다)
    await auth.signIn(provider);
  } catch (err) {
    closeSheet();
    showToast(friendlyAuthMessage(err));
  }
}

/** 닉네임 변경·로그아웃 시트 */
function openProfileSheet() {
  return openSheet((sheet) => {
    sheet.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <h2 class="sheet-title" id="sheet-title">내 프로필</h2>
      <p class="sheet-note">댓글에 남는 내 이름이에요. 1~20자까지 바꿀 수 있어요.</p>
      <form class="nick-form" id="nick-form" novalidate>
        <label class="sr-only" for="nick-input">닉네임</label>
        <input id="nick-input" type="text" maxlength="${NICKNAME_MAX}" value="${esc(myName())}" autocomplete="nickname" />
        <p class="field-error" id="nick-error" role="alert" hidden></p>
        <button class="btn" type="submit" id="nick-save">닉네임 저장</button>
      </form>
      ${
        isAdminUser()
          ? `<a class="sheet-admin" href="#/admin" id="admin-enter"><span aria-hidden="true">⚙</span> 어드민 관리</a>`
          : ''
      }
      <button type="button" class="sheet-signout" id="signout">로그아웃</button>
      <button type="button" class="sheet-delete" id="delete-account">계정 삭제</button>
      <p class="sheet-fine">
        <a class="sheet-legal" href="#/privacy">개인정보처리방침</a><span aria-hidden="true"> · </span><a class="sheet-legal" href="#/terms">이용약관</a>
      </p>
    `;
    const form = sheet.querySelector('#nick-form');
    const input = sheet.querySelector('#nick-input');
    const error = sheet.querySelector('#nick-error');
    const saveBtn = sheet.querySelector('#nick-save');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const nickname = sanitizeNickname(input.value);
      if (!isValidNickname(nickname)) {
        error.hidden = false;
        error.textContent = '닉네임은 1~20자로 적어 주세요.';
        input.classList.add('invalid');
        input.focus();
        return;
      }
      saveBtn.disabled = true;
      saveBtn.textContent = '저장 중...';
      try {
        const session = await currentSession();
        if (!session) throw new Error('session');
        const row = await auth.updateNickname(session, nickname);
        authState.profile = { ...(authState.profile ?? {}), ...(row ?? {}), nickname };
        rememberNickname(nickname);
        closeSheet();
        showToast('닉네임을 바꿨어요.');
        route();
      } catch (err) {
        error.hidden = false;
        error.textContent = err?.message === 'session' ? SESSION_ERROR : friendlyAuthMessage(err);
        saveBtn.disabled = false;
        saveBtn.textContent = '닉네임 저장';
      }
    });

    sheet.querySelector('#admin-enter')?.addEventListener('click', () => closeSheet());

    sheet.querySelector('#delete-account').addEventListener('click', () => openDeleteAccountSheet());

    sheet.querySelector('#signout').addEventListener('click', async () => {
      const btn = sheet.querySelector('#signout');
      btn.disabled = true;
      btn.textContent = '로그아웃 중...';
      await auth.signOut();
      authState.session = null;
      authState.profile = null;
      await loadFolders();
      closeSheet();
      showToast('로그아웃했어요.');
      route();
    });
  });
}

/**
 * 계정 삭제 확인·실행 시트 — App Store 심사 5.1.1(v).
 *  · 확인 문구 ‘삭제’를 그대로 적어야 버튼이 열린다(한 번 눌러 바로 지워지는 일이 없게).
 *  · 중간에 실패하면 어디까지 지웠는지 알려 주고 로그아웃하지 않는다(다시 시도 가능).
 *  · 실제 삭제는 lib/account.js 의 deleteAccountData() — 화면 없이 테스트한다.
 */
function openDeleteAccountSheet() {
  const steps = deletionChecklist({ folders: folders.list.length, hasProfile: true });
  return openSheet((sheet) => {
    sheet.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <h2 class="sheet-title" id="sheet-title">계정 삭제</h2>
      <p class="sheet-note">속보이네에 저장된 내 정보를 지웁니다. <b>되돌릴 수 없어요.</b></p>
      <ul class="delete-list">
        ${steps.map((step) => `<li>${esc(step)}</li>`).join('')}
      </ul>
      <div class="delete-keep">
        <b>지워지지 않는 것</b>
        <p>로그인 수단(카카오·구글·애플 계정) 자체는 지워지지 않아요. 같은 로그인을 함께 쓰는 반려동물 지도 앱 ‘꼬리핀’의 정보도 그대로 남습니다.</p>
      </div>
      <form class="nick-form delete-form" id="delete-form" novalidate>
        <label for="delete-word">계속하려면 ‘${DELETE_WORD}’라고 입력해 주세요</label>
        <input id="delete-word" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${DELETE_WORD}" />
        <p class="field-error" id="delete-error" role="alert" hidden></p>
        <button class="btn danger" type="submit" id="delete-do" disabled>계정 삭제</button>
      </form>
      <button type="button" class="sheet-cancel" id="delete-cancel">취소</button>
      <p class="sheet-fine">로그인 계정 자체까지 지우려면 ${esc(CONTACT_EMAIL)} 로 알려 주세요.</p>
    `;

    const form = sheet.querySelector('#delete-form');
    const input = sheet.querySelector('#delete-word');
    const error = sheet.querySelector('#delete-error');
    const button = sheet.querySelector('#delete-do');

    input.addEventListener('input', () => {
      button.disabled = !isDeleteConfirmed(input.value);
      error.hidden = true;
    });
    sheet.querySelector('#delete-cancel').addEventListener('click', closeSheet);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!isDeleteConfirmed(input.value)) {
        error.hidden = false;
        error.textContent = ACCOUNT_MESSAGES.word;
        input.focus();
        return;
      }
      input.disabled = true;
      button.disabled = true;
      button.textContent = '지우는 중...';
      try {
        const session = await currentSession();
        const result = await deleteAccountData({
          api: boardApi,
          accessToken: sessionToken(session),
          userId: session?.user?.id,
          onStep: (step) => {
            button.textContent =
              step === 'comments' ? '댓글 지우는 중...' : step === 'folders' ? '폴더 지우는 중...' : '프로필 지우는 중...';
          },
        });
        await auth.signOut();
        clearLocalAccountData();
        authState.session = null;
        authState.profile = null;
        authState.isAdmin = false;
        folders.list = [];
        folders.items = {};
        folders.loaded = false;
        state.folderId = '';
        commentCounts.clear();
        commentCountsLoaded = false;
        closeSheet();
        showToast(`${ACCOUNT_MESSAGES.done} ${deletionSummary(result)}`);
        route();
      } catch (err) {
        const message = err instanceof AccountError ? err.message : ACCOUNT_MESSAGES.server;
        const deleted = err?.deleted ?? null;
        const partial =
          deleted && (deleted.comments || deleted.folders)
            ? ` 댓글 ${deleted.comments}개 · 폴더 ${deleted.folders}개까지 지웠어요. 다시 시도할 수 있어요.`
            : '';
        error.hidden = false;
        error.textContent = `${message}${partial}`;
        input.disabled = false;
        button.disabled = false;
        button.textContent = '계정 삭제';
      }
    });

    requestAnimationFrame(() => input.focus({ preventScroll: true }));
  });
}

/** 상단 바 오른쪽: 로그인 버튼 / 내 닉네임 칩 */
function authChipHtml() {
  if (isSignedIn()) {
    return `<button type="button" class="auth-chip on" id="auth-btn" aria-haspopup="dialog" aria-label="내 프로필 열기"><span>${esc(myName())}</span></button>`;
  }
  return `<button type="button" class="auth-chip" id="auth-btn" aria-haspopup="dialog">로그인</button>`;
}

function bindAuthChip() {
  app.querySelector('#auth-btn')?.addEventListener('click', () => {
    if (isSignedIn()) openProfileSheet();
    else openLoginSheet();
  });
}

function thumbStyle(model) {
  let acc = 0;
  const stops = model.layers.map((l) => {
    const from = acc * 100;
    acc += l.fill;
    return `${l.style.fill} ${from.toFixed(1)}% ${(acc * 100).toFixed(1)}%`;
  });
  return `background:linear-gradient(to top, ${stops.join(', ')});`;
}

function productThumb(product) {
  return thumbStyle(buildModel(product));
}

/* ── 목록 필터·정렬 ─────────────────────────── */
const FILTER_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.5 5.2h17l-6.6 7.6v6.4l-3.8 1.9v-8.3z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>`;
const SORT_ICON = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 4v15M7 19l-3-3M7 19l3-3M17 20V5M17 5l-3 3M17 5l3 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/** 지금 목록에 실제로 있는 제조사만 필터로 인정한다(DB가 바뀌면 저절로 풀린다) */
function currentBrands() {
  return brandOptions(baseProducts());
}

function activeBrand() {
  if (!state.brand) return '';
  return currentBrands().some((b) => b.value === state.brand) ? state.brand : '';
}

// 목록은 한 번에 다 그리지 않고 60개씩 이어 그린다(1,000종 이상에서도 첫 화면이 가볍게).
const FEED_CHUNK = 60;
let feedShown = FEED_CHUNK;
let feedSig = '';

function feedSignature() {
  return [
    state.category,
    state.q,
    activeBrand(),
    state.kcal,
    state.nutri.join(','),
    state.sortKey,
    state.sortDir,
    state.folderId,
    compare.picking ? 'pick' : '',
    compare.ids.join(','),
  ].join('|');
}

function filteredProducts() {
  return applyBrowse(baseProducts(), {
    category: state.category,
    query: state.q,
    brand: activeBrand(),
    kcal: state.kcal,
    nutri: state.nutri,
    sortKey: state.sortKey,
    sortDir: state.sortDir,
  });
}

/** 지금 걸린 필터 개수(검색어는 세지 않는다) */
function filterCount() {
  return activeFilterCount({ brand: activeBrand(), kcal: state.kcal, nutri: state.nutri });
}

/** 검색줄 우측 필터 버튼: 켜진 조건 개수를 배지로 함께 보여 준다 */
function filterButtonHtml() {
  const count = filterCount();
  return `<button type="button" class="search-filter${count ? ' on' : ''}" id="filter-open" aria-haspopup="dialog" aria-label="검색 필터 열기${count ? ` (${count}개 적용 중)` : ''}">${FILTER_ICON}<span>필터</span>${count ? `<b class="tool-badge">${count}</b>` : ''}</button>`;
}

/** 필터 조건이 바뀌면 검색줄의 필터 버튼 배지만 다시 맞춘다(검색 입력·포커스는 건드리지 않는다) */
function syncFilterButton() {
  const btn = app.querySelector('#filter-open');
  if (!btn) return;
  const count = filterCount();
  btn.classList.toggle('on', count > 0);
  btn.setAttribute('aria-label', `검색 필터 열기${count ? ` (${count}개 적용 중)` : ''}`);
  const badge = btn.querySelector('.tool-badge');
  if (!count) {
    badge?.remove();
    return;
  }
  if (badge) {
    badge.textContent = String(count);
  } else {
    const b = document.createElement('b');
    b.className = 'tool-badge';
    b.textContent = String(count);
    btn.append(b);
  }
}

/** 필터 태그 줄: 켜진 조건은 눌러서 바로 풀 수 있게 태그로 보여 준다. 켜진 조건이 없으면 줄 자체를 그리지 않는다 */
function homeToolsHtml() {
  const brand = activeBrand();
  const folder = folderById(state.folderId);
  const tags = [];
  if (folder) tags.push({ drop: 'folder', label: folder.name, dot: folderPalette(folder).dot });
  if (brand) tags.push({ drop: 'brand', label: brand });
  if (state.kcal !== 'all') tags.push({ drop: 'kcal', label: kcalRangeLabel(state.kcal) });
  for (const key of state.nutri) {
    const filter = nutriFilter(key);
    if (filter) tags.push({ drop: `nutri:${key}`, label: filter.label });
  }
  if (!tags.length) return '';
  return `
    ${tags
      .map(
        (t) =>
          `<button type="button" class="tool-tag" data-drop="${t.drop}" aria-label="${esc(t.label)} 필터 해제">${
            t.dot ? `<span class="tag-dot" style="--fc-dot:${t.dot}" aria-hidden="true"></span>` : ''
          }${esc(t.label)}<i aria-hidden="true">✕</i></button>`,
      )
      .join('')}
    <button type="button" class="tool-reset" id="tools-reset" aria-label="필터와 정렬 초기화">초기화</button>
  `;
}

function bindHomeTools() {
  const wrap = app.querySelector('#home-tools');
  if (!wrap) return;
  wrap.querySelector('#tools-reset')?.addEventListener('click', () => {
    state.brand = '';
    state.kcal = 'all';
    state.nutri = [];
    state.sortKey = 'default';
    state.sortDir = 'asc';
    state.folderId = '';
    renderFolderBar();
    renderHomeTools();
    renderHomeFeed();
  });
  wrap.querySelectorAll('[data-drop]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const drop = btn.dataset.drop;
      if (drop === 'brand') state.brand = '';
      else if (drop === 'folder') state.folderId = '';
      else if (drop.startsWith('nutri:')) state.nutri = state.nutri.filter((k) => k !== drop.slice(6));
      else state.kcal = 'all';
      renderFolderBar();
      renderHomeTools();
      renderHomeFeed();
    });
  });
}

function renderHomeTools() {
  syncFilterButton();
  const wrap = app.querySelector('#home-tools');
  if (!wrap) return;
  const html = homeToolsHtml();
  wrap.innerHTML = html;
  // 켜진 필터가 없으면 빈 줄이 자리를 차지하지 않게 통째로 숨긴다
  wrap.hidden = !html;
  bindHomeTools();
}

/** 필터 시트: 제조사·칼로리 구간. 고르면 바로 목록에 걸린다. */
function openFilterSheet() {
  let sheet = null;
  sheet = openSheet((el) => paint(el));
  sheet.classList.add('sheet-filter');
  sheet.setAttribute('aria-label', '검색 필터');

  function paint(el) {
    // 후보별 개수는 다른 쪽 조건을 이미 건 상태로 센다(제조사를 고르면 그 안의 칼로리 개수)
    const base = { category: state.category, query: state.q };
    const brand = activeBrand();
    const rowsForBrand = applyBrowse(baseProducts(), { ...base, kcal: state.kcal });
    const rowsForKcal = applyBrowse(baseProducts(), { ...base, brand });
    const rowsForNutri = applyBrowse(baseProducts(), { ...base, brand, kcal: state.kcal });
    const brands = brandOptions(rowsForBrand);
    const kcalCounts = countKcalRanges(rowsForKcal);
    const nutriCounts = countNutriFilters(rowsForNutri);
    const total = filteredProducts().length;
    // 다시 그려도 보던 위치(제조사 목록 중간 등)를 잃지 않게
    const scrollTop = el.scrollTop;

    el.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <h2 class="sheet-title" id="filter-title">필터</h2>
      <p class="sheet-note">검색어·카테고리와 함께 적용돼요.</p>
      <h3 class="sheet-sub" id="filter-brand-head">제조사</h3>
      <div class="pick-grid" role="group" aria-labelledby="filter-brand-head">
        <button type="button" class="pick" data-brand="" aria-pressed="${!brand}">전체<span class="pick-n">${rowsForBrand.length}</span></button>
        ${brands
          .map(
            (b) =>
              `<button type="button" class="pick" data-brand="${esc(b.value)}" aria-pressed="${brand === b.value}">${esc(b.label)}<span class="pick-n">${b.count}</span></button>`,
          )
          .join('')}
      </div>
      <h3 class="sheet-sub" id="filter-kcal-head">칼로리</h3>
      <div class="pick-grid" role="group" aria-labelledby="filter-kcal-head">
        ${KCAL_RANGES.map(
          (r) =>
            `<button type="button" class="pick" data-kcal="${r.key}" aria-pressed="${state.kcal === r.key}">${esc(r.label)}<span class="pick-n">${kcalCounts[r.key] ?? 0}</span></button>`,
        ).join('')}
      </div>
      <h3 class="sheet-sub" id="filter-nutri-head">영양 조건</h3>
      <div class="nutri-grid" role="group" aria-labelledby="filter-nutri-head">
        ${NUTRI_FILTERS.map((f) => {
          const on = state.nutri.includes(f.key);
          return `<button type="button" class="nutri-pick${on ? ' on' : ''}" data-nutri="${f.key}" aria-pressed="${on}">
            <b>${esc(f.label)}</b><i>${nutriCounts[f.key] ?? 0}</i>
            <span>${esc(f.ruleShort ?? f.rule)}</span>
          </button>`;
        }).join('')}
      </div>
      <p class="sheet-note nutri-note">식약처 「식품등의 표시기준」의 영양강조 기준 수치로 걸러요. 음료는 100ml당(저당 2.5g·저지방 1.5g·저열량 20kcal) 기준이고, 제품이 그 표시를 달았다는 뜻은 아니에요.</p>
      <div class="sheet-actions">
        <button type="button" class="sheet-reset" id="filter-clear">필터 초기화</button>
        <button type="button" class="sheet-done" id="filter-done">${total}개 보기</button>
      </div>
    `;

    el.querySelectorAll('[data-brand]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.brand = btn.dataset.brand;
        afterFilterChange();
      });
    });
    el.querySelectorAll('[data-kcal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.kcal = btn.dataset.kcal;
        afterFilterChange();
      });
    });
    el.querySelectorAll('[data-nutri]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.nutri;
        state.nutri = state.nutri.includes(key)
          ? state.nutri.filter((k) => k !== key)
          : NUTRI_FILTERS.filter((f) => [...state.nutri, key].includes(f.key)).map((f) => f.key);
        afterFilterChange();
      });
    });
    el.querySelector('#filter-clear').addEventListener('click', () => {
      state.brand = '';
      state.kcal = 'all';
      state.nutri = [];
      afterFilterChange();
    });
    el.querySelector('#filter-done').addEventListener('click', () => closeSheet());
    el.scrollTop = scrollTop;
  }

  function afterFilterChange() {
    renderHomeTools();
    renderHomeFeed();
    paint(sheet);
  }
}

/** 정렬 시트: 기준마다 낮은순·높은순을 분명히 고른다. */
function openSortSheet() {
  let sheet = null;
  sheet = openSheet((el) => paint(el));
  sheet.setAttribute('aria-label', '정렬');

  function paint(el) {
    el.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <h2 class="sheet-title" id="sort-title">정렬</h2>
      <p class="sheet-note">값이 없는 제품은 맨 뒤로 가고, 같은 값이면 기본 순서를 지켜요. 그램은 과자의 g·음료의 ml 숫자를 같은 기준으로 비교해요.</p>
      <div class="sort-list" role="group" aria-labelledby="sort-title">
        ${SORTS.map((s) => {
          const active = state.sortKey === s.key;
          if (!s.field) {
            return `<div class="sort-row"><button type="button" class="sort-key" data-sort="default" aria-pressed="${active}">${esc(s.label)}</button><span class="sort-hint">처음 목록 순서</span></div>`;
          }
          return `<div class="sort-row">
            <button type="button" class="sort-key${active ? ' on' : ''}" data-sort="${s.key}">${esc(s.label)}</button>
            <span class="sort-dirs" role="group" aria-label="${esc(s.label)} 정렬 방향">
              <button type="button" class="sort-dir" data-sort="${s.key}" data-dir="asc" aria-pressed="${active && state.sortDir === 'asc'}">${esc(sortDirLabel('asc', s.key))}</button>
              <button type="button" class="sort-dir" data-sort="${s.key}" data-dir="desc" aria-pressed="${active && state.sortDir === 'desc'}">${esc(sortDirLabel('desc', s.key))}</button>
            </span>
          </div>`;
        }).join('')}
      </div>
      <button type="button" class="sheet-cancel" id="sort-close">닫기</button>
    `;

    const choose = (key, dir) => {
      state.sortKey = key;
      state.sortDir = dir;
      renderHomeTools();
      renderHomeFeed();
      paint(el);
    };

    el.querySelectorAll('[data-sort]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.sort;
        const dir = btn.dataset.dir ?? (state.sortKey === key ? state.sortDir : 'asc');
        choose(key, dir);
      });
    });
    el.querySelector('#sort-close').addEventListener('click', () => closeSheet());
  }
}

/* ── 내 폴더 ─────────────────────────────────
   비로그인이면 이 기기(localStorage), 로그인하면 계정(Supabase)에 담는다.
   홈에서는 폴더 칩을 눌러 그 폴더에 담은 제품만 모아 보고,
   상세에서는 '폴더에 담기' 시트로 여러 폴더에 한 번에 담고 뺀다. */
const folderService = createFolderService({
  local: createLocalFolderStore({ storage: globalThis.localStorage }),
  remote: createRemoteFolderStore({
    api: boardApi,
    getToken: async () => sessionToken(await currentSession()),
  }),
  isSignedIn,
});

const folders = { list: [], items: {}, loaded: false, loading: false, error: '' };
const FOLDER_NAME_MAX = 30;

function folderErrorMessage(err) {
  if (err instanceof FolderError) return err.message;
  if (err instanceof BoardError) return friendlyMessage(err);
  return '폴더를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.';
}

/** 폴더 목록·담긴 제품을 저장소(기기/계정)에서 다시 읽는다 */
async function loadFolders() {
  if (folders.loading) return;
  folders.loading = true;
  try {
    const snap = await folderService.snapshot();
    folders.list = snap.folders;
    folders.items = snap.items;
    folders.error = '';
  } catch (err) {
    folders.error = folderErrorMessage(err);
    console.warn('[folders] 폴더를 불러오지 못했어요', err);
  } finally {
    folders.loading = false;
    folders.loaded = true;
    // 지워진 폴더를 고른 채로 남아 있으면 풀어 준다
    if (state.folderId && !folders.list.some((f) => f.id === state.folderId)) state.folderId = '';
  }
}

const folderById = (id) => folders.list.find((f) => f.id === id) ?? null;
const folderIds = (id) => folderProductIds(folders.items, id);
const foldersOfProduct = (productId) => foldersWithProduct(folders.list, folders.items, productId);

/* 폴더 색: 칩·줄·목록 점이 모두 같은 팔레트 한 줄을 쓴다 */
const folderPalette = (folder) => colorEntry(folder?.color) ?? FOLDER_COLORS[0];

/** 칩·줄에 색을 입히는 CSS 변수 */
function folderVars(folder) {
  const c = folderPalette(folder);
  return `--fc-dot:${c.dot};--fc-tint:${c.tint};--fc-deep:${c.deep};--fc-ink:${c.ink}`;
}

/** 목록 카드처럼 따로따로 놓이는 작은 색 점 하나 */
function folderDotHtml(folder, cls = 'fc-dot') {
  const c = folderPalette(folder);
  return `<span class="${cls}" style="--fc-dot:${c.dot}" title="${esc(folder?.name ?? '')}" aria-hidden="true"></span>`;
}

/** 색 고르기 동그라미 8개 (aria-pressed까지) */
function colorSwatchesHtml(selected, label = '폴더 색') {
  return `<div class="swatches" role="group" aria-label="${esc(label)}">${FOLDER_COLORS.map(
    (c) =>
      `<button type="button" class="swatch${c.key === selected ? ' on' : ''}" data-color="${c.key}" style="--fc-dot:${c.dot}" aria-label="${esc(c.label)}" aria-pressed="${c.key === selected}"></button>`,
  ).join('')}</div>`;
}

/** 스와치를 다시 그리지 않고 고른 상태만 바꾼다(입력 중인 이름을 잃지 않게) */
function bindSwatches(root, onPick) {
  const buttons = [...root.querySelectorAll('.swatch')];
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      onPick(btn.dataset.color);
      buttons.forEach((other) => {
        const on = other === btn;
        other.classList.toggle('on', on);
        other.setAttribute('aria-pressed', String(on));
      });
    });
  });
}

/** 목록 기준: 폴더를 고르면 그 폴더에 담긴 제품만 남긴다 */
function baseProducts() {
  const list = listProducts();
  if (!state.folderId) return list;
  const ids = new Set(folderIds(state.folderId));
  return list.filter((p) => ids.has(p.id));
}

/** 폴더 칩: 이미 있는 폴더를 고르고, 새 폴더를 만들고, 관리(이름 변경·삭제)로 들어간다 */
function folderBarHtml() {
  const known = new Set(listProducts().map((p) => p.id));
  const countOf = (id) => folderIds(id).filter((pid) => known.has(pid)).length;
  const chips = folders.list
    .map(
      (f) => `<button type="button" class="folder-chip tint${state.folderId === f.id ? ' on' : ''}" style="${folderVars(f)}" data-folder="${esc(f.id)}" aria-pressed="${state.folderId === f.id}">
        ${folderDotHtml(f)}<span class="fc-name">${esc(f.name)}</span><span class="folder-n">${countOf(f.id)}</span>
      </button>`,
    )
    .join('');
  if (folders.error && !folders.list.length) {
    return `<span class="folder-label">📁 내 폴더</span><button type="button" class="folder-chip retry" id="folder-retry">불러오지 못했어요 · 다시</button>`;
  }
  return `<span class="folder-label">📁 내 폴더</span>
    ${chips}
    <button type="button" class="folder-chip add" id="folder-new" aria-label="새 폴더 만들기"><span aria-hidden="true">＋</span>${folders.list.length ? '' : '<span>새 폴더</span>'}</button>
    ${folders.list.length ? `<button type="button" class="folder-chip manage" id="folder-manage" aria-label="폴더 관리, 이름·색·삭제">⋯</button>` : ''}`;
}

function bindFolderBar() {
  const wrap = app.querySelector('#home-folders');
  if (!wrap) return;
  wrap.querySelector('#folder-new')?.addEventListener('click', () => openNewFolderSheet());
  wrap.querySelector('#folder-manage')?.addEventListener('click', () => openFolderManageSheet());
  wrap.querySelector('#folder-retry')?.addEventListener('click', async () => {
    await loadFolders();
    renderFolderBar();
    renderHomeFeed();
  });
  wrap.querySelectorAll('[data-folder]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.folder;
      state.folderId = state.folderId === id ? '' : id;
      renderFolderBar();
      renderHomeTools();
      renderHomeFeed();
    });
  });
}

/** 홈의 폴더 칩 줄만 다시 그린다 */
function renderFolderBar() {
  const wrap = app.querySelector('#home-folders');
  if (!wrap) return;
  wrap.innerHTML = folderBarHtml();
  bindFolderBar();
}

/** 폴더가 바뀌었을 때 칩 줄과 목록(카드의 색 점)을 함께 맞춘다. 홈이 아니면 칩 줄만 */
function refreshFolderViews() {
  renderFolderBar();
  if (app.querySelector('#home-feed')) {
    renderHomeTools();
    renderHomeFeed();
  }
}

/* ── 목록 카드 길게 누르기 ─────────────────────
   카드를 470ms 누르고 있으면 상세로 가지 않고 그 자리에서 '폴더에 담기' 시트를 연다.
   손가락이 10px 넘게 움직이거나 스크롤·취소가 나면 그냥 탭(상세 이동)으로 돌아간다.
   시트는 손을 뗄 때(touchend) 연다 — 시트가 손가락 밑에서 열리면 그 탭이 배경을 눌러
   시트를 닫아 버리기 때문이다. 터치의 touchend는 preventDefault로 그 탭의 마우스 흉내까지 막는다. */
const LONG_PRESS_MS = 470;
const LONG_PRESS_MOVE_PX = 10;
const longPress = { timer: 0, card: null, id: '', firedAt: 0, ready: false, stale: 0 };

function resetLongPress() {
  if (longPress.timer) clearTimeout(longPress.timer);
  if (longPress.stale) clearTimeout(longPress.stale);
  longPress.timer = 0;
  longPress.stale = 0;
  longPress.card?.classList.remove('pressing', 'lp-ready');
  longPress.card = null;
  longPress.id = '';
  longPress.ready = false;
}

function longPressJustFired() {
  return Date.now() - longPress.firedAt < 600;
}

/** 길게 누르기가 준비된 카드면 시트를 열고 true */
function openLongPressedCard() {
  const ready = longPress.ready;
  const id = longPress.id;
  longPress.firedAt = Date.now();
  resetLongPress();
  if (!ready) return false;
  const product = productById(id);
  if (product) openFolderPickSheet(product);
  return Boolean(product);
}

// 스크롤이 시작되면 롱프레스를 접는다
window.addEventListener('scroll', () => resetLongPress(), { passive: true, capture: true });

function bindFeedLongPress(wrap) {
  wrap.querySelectorAll('a.item[data-product]').forEach((card) => {
    const id = card.dataset.product;
    let startX = 0;
    let startY = 0;
    card.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      resetLongPress();
      startX = event.clientX;
      startY = event.clientY;
      longPress.card = card;
      longPress.id = id;
      card.classList.add('pressing');
      longPress.timer = setTimeout(() => {
        longPress.timer = 0;
        longPress.ready = true;
        longPress.firedAt = Date.now();
        card.classList.remove('pressing');
        card.classList.add('lp-ready');
        navigator.vibrate?.(15);
        // 손을 오래 붙들고 있어도 준비 상태가 새지 않게
        longPress.stale = setTimeout(() => {
          if (longPress.ready) resetLongPress();
        }, 4000);
      }, LONG_PRESS_MS);
    });
    card.addEventListener('pointermove', (event) => {
      if (longPress.card !== card) return;
      if (
        Math.abs(event.clientX - startX) > LONG_PRESS_MOVE_PX ||
        Math.abs(event.clientY - startY) > LONG_PRESS_MOVE_PX
      ) {
        resetLongPress();
      }
    });
    card.addEventListener('pointerup', (event) => {
      if (longPress.card !== card) return;
      if (!longPress.ready) {
        resetLongPress();
        return;
      }
      // 마우스는 touchend가 없으니 여기서 열고, 손가락은 touchend에서 연다
      if (event.pointerType !== 'touch') openLongPressedCard();
    });
    card.addEventListener('pointercancel', () => {
      if (longPress.card === card) resetLongPress();
    });
    card.addEventListener('pointerleave', () => {
      // 다 누른 손가락은 touchend까지 기다린다(mousedown 흉내를 막아야 한다)
      if (longPress.card === card && !longPress.ready) resetLongPress();
    });
    card.addEventListener(
      'touchend',
      (event) => {
        if (longPress.card !== card || !longPress.ready) return;
        // 손을 뗀 그 탭이 시트 배경을 눌러 닫지 않게 마우스 흉내까지 막는다
        event.preventDefault();
        openLongPressedCard();
      },
      { passive: false },
    );
    // 길게 눌러 시트가 열린 뒤 따라오는 탭이 상세로 넘어가지 않게 삼킨다
    card.addEventListener('click', (event) => {
      if (longPressJustFired()) {
        event.preventDefault();
        event.stopPropagation();
      }
    });
    // 누르는 동안 뜨는 '링크 복사'·미리보기 같은 기본 메뉴를 막는다(오른쪽 클릭은 그대로)
    card.addEventListener('contextmenu', (event) => {
      if (longPress.card === card || longPressJustFired()) event.preventDefault();
    });
  });
}

/** 새 폴더 시트. 만들면 그 폴더를 바로 연다. */
function openNewFolderSheet() {
  return openSheet((sheet) => {
    sheet.classList.add('sheet-folders');
    sheet.setAttribute('aria-label', '새 폴더 만들기');
    sheet.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <h2 class="sheet-title" id="folder-new-title">새 폴더</h2>
      <p class="sheet-note">이름은 1~${FOLDER_NAME_MAX}자까지예요. 같은 이름이 있으면 뒤에 번호를 붙여요.</p>
      <form class="folder-form" id="folder-form" novalidate>
        <label class="sr-only" for="folder-name">폴더 이름</label>
        <input id="folder-name" type="text" maxlength="${FOLDER_NAME_MAX}" placeholder="예: 아이 간식" autocomplete="off" />
        <p class="swatch-label" id="folder-color-label">색</p>
        ${colorSwatchesHtml(nextColor(folders.list), '새 폴더 색 고르기')}
        <p class="field-error" id="folder-error" role="alert" hidden></p>
        <button class="btn" type="submit" id="folder-create">만들기</button>
      </form>
      <button type="button" class="sheet-cancel">닫기</button>
    `;
    const form = sheet.querySelector('#folder-form');
    const input = sheet.querySelector('#folder-name');
    const error = sheet.querySelector('#folder-error');
    const btn = sheet.querySelector('#folder-create');
    // 처음 만드는 폴더는 아직 안 쓴 색이 먼저 골라져 있어 바로 알록달록해진다
    let color = nextColor(folders.list);
    bindSwatches(sheet, (key) => {
      color = key;
    });
    input.focus({ preventScroll: true });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      error.hidden = true;
      const checked = validateName(input.value);
      if (!checked.ok) {
        error.hidden = false;
        error.textContent = checked.error;
        input.focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = '만드는 중...';
      try {
        const created = await folderService.createFolder(uniqueName(folders.list, checked.name), { color });
        await loadFolders();
        state.folderId = created.id;
        refreshFolderViews();
        closeSheet();
        showToast(`‘${created.name}’ 폴더를 만들었어요.`);
      } catch (err) {
        error.hidden = false;
        error.textContent = folderErrorMessage(err);
        btn.disabled = false;
        btn.textContent = '만들기';
      }
    });
    sheet.querySelector('.sheet-cancel').addEventListener('click', () => closeSheet());
  });
}

/** 폴더 관리 시트: 이름 바꾸기·삭제 */
function openFolderManageSheet() {
  let sheet = null;
  const edit = { renaming: '', deleting: '', coloring: '', color: '', error: '' };
  sheet = openSheet((el) => paint(el));
  sheet.classList.add('sheet-folders');
  sheet.setAttribute('aria-label', '폴더 관리');

  function countOf(id) {
    const known = new Set(listProducts().map((p) => p.id));
    return folderIds(id).filter((pid) => known.has(pid)).length;
  }

  function swatchLine(f, selected, attrs = '') {
    return `<div class="folder-color-row"${attrs}><span class="swatch-label">색</span>${colorSwatchesHtml(selected, `${f.name} 색 고르기`)}</div>`;
  }

  function rowHtml(f) {
    const vars = folderVars(f);
    const dot = folderDotHtml(f, 'fi-dot');
    if (edit.renaming === f.id) {
      return `<li class="folder-item editing" style="${vars}">
        <form class="folder-rename" data-id="${esc(f.id)}" novalidate>
          <div class="rename-line">
            <label class="sr-only" for="rename-${esc(f.id)}">폴더 이름</label>
            <input id="rename-${esc(f.id)}" type="text" maxlength="${FOLDER_NAME_MAX}" value="${esc(f.name)}" />
            <button type="submit" class="folder-mini save">저장</button>
            <button type="button" class="folder-mini cancel" data-cancel="${esc(f.id)}">취소</button>
          </div>
          ${swatchLine(f, edit.color || f.color)}
        </form>
        ${edit.error ? `<p class="field-error" role="alert">${esc(edit.error)}</p>` : ''}
      </li>`;
    }
    if (edit.deleting === f.id) {
      return `<li class="folder-item confirming" style="${vars}">
        <span class="fi-name">${dot}${esc(f.name)}</span>
        <span class="fi-ask">지울까요?</span>
        <button type="button" class="folder-mini danger" data-confirm="${esc(f.id)}">삭제</button>
        <button type="button" class="folder-mini cancel" data-cancel="${esc(f.id)}">취소</button>
      </li>`;
    }
    const coloring = edit.coloring === f.id;
    return `<li class="folder-item${coloring ? ' coloring' : ''}" style="${vars}">
      <button type="button" class="fi-color" data-color-open="${esc(f.id)}" aria-label="‘${esc(f.name)}’ 폴더 색 바꾸기" aria-expanded="${coloring}">${dot}</button>
      <span class="fi-name">${esc(f.name)}</span><span class="fi-n">${countOf(f.id)}개</span>
      <button type="button" class="folder-mini" data-rename="${esc(f.id)}">이름 변경</button>
      <button type="button" class="folder-mini danger" data-delete="${esc(f.id)}">삭제</button>
      ${coloring ? swatchLine(f, f.color, ` data-color-panel="${esc(f.id)}"`) : ''}
    </li>`;
  }

  function paint(el) {
    el.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="folder-head">
        <div>
          <h2 class="sheet-title" id="folder-manage-title">내 폴더</h2>
          <p class="sheet-note">${folders.list.length}개 · 이름·색을 바꾸거나 지울 수 있어요. 폴더를 지우면 담아 둔 목록도 함께 사라져요.</p>
        </div>
        <button type="button" class="ing-close" id="folder-manage-close" aria-label="닫기">×</button>
      </div>
      ${folders.list.length ? `<ul class="folder-list">${folders.list.map(rowHtml).join('')}</ul>` : '<p class="folder-empty-note">아직 폴더가 없어요.</p>'}
      <button type="button" class="folder-new-row" id="folder-manage-new">＋ 새 폴더 만들기</button>
      <button type="button" class="sheet-cancel" id="folder-manage-done">닫기</button>
    `;

    el.querySelector('#folder-manage-close').addEventListener('click', () => closeSheet());
    el.querySelector('#folder-manage-done').addEventListener('click', () => closeSheet());
    el.querySelector('#folder-manage-new').addEventListener('click', () => {
      closeSheet();
      openNewFolderSheet();
    });

    el.querySelectorAll('[data-rename]').forEach((btn) => {
      btn.addEventListener('click', () => {
        edit.renaming = btn.dataset.rename;
        edit.deleting = '';
        edit.coloring = '';
        edit.color = folderById(btn.dataset.rename)?.color ?? '';
        edit.error = '';
        paint(el);
        el.querySelector(`#rename-${CSS.escape(btn.dataset.rename)}`)?.focus({ preventScroll: true });
      });
    });
    el.querySelectorAll('[data-cancel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        edit.renaming = '';
        edit.deleting = '';
        edit.coloring = '';
        edit.error = '';
        paint(el);
      });
    });
    el.querySelectorAll('[data-delete]').forEach((btn) => {
      btn.addEventListener('click', () => {
        edit.deleting = btn.dataset.delete;
        edit.renaming = '';
        edit.coloring = '';
        edit.error = '';
        paint(el);
      });
    });
    // 색 점을 누르면 그 자리에서 8가지 색이 열리고, 고르면 바로 저장한다
    el.querySelectorAll('[data-color-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.colorOpen;
        edit.coloring = edit.coloring === id ? '' : id;
        edit.renaming = '';
        edit.deleting = '';
        edit.error = '';
        paint(el);
      });
    });
    el.querySelectorAll('[data-color-panel]').forEach((panel) => {
      bindSwatches(panel, async (key) => {
        try {
          await folderService.setFolderColor(panel.dataset.colorPanel, key);
          edit.coloring = '';
          edit.error = '';
          await loadFolders();
          refreshFolderViews();
          paint(el);
          showToast('폴더 색을 바꿨어요.');
        } catch (err) {
          edit.error = folderErrorMessage(err);
          paint(el);
        }
      });
    });
    // 이름을 바꿀 때 고른 색도 함께 저장한다
    el.querySelectorAll('.folder-rename').forEach((form) => {
      bindSwatches(form, (key) => {
        edit.color = key;
      });
    });
    el.querySelectorAll('[data-confirm]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await folderService.deleteFolder(btn.dataset.confirm);
          edit.deleting = '';
          edit.error = '';
          await loadFolders();
          refreshFolderViews();
          paint(el);
          showToast('폴더를 지웠어요.');
        } catch (err) {
          edit.error = folderErrorMessage(err);
          btn.disabled = false;
          paint(el);
        }
      });
    });
    el.querySelectorAll('.folder-rename').forEach((form) => {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const id = form.dataset.id;
        const input = form.querySelector('input');
        const checked = validateName(input.value);
        if (!checked.ok) {
          edit.error = checked.error;
          paint(el);
          return;
        }
        const name = uniqueName(folders.list, checked.name, id);
        try {
          await folderService.renameFolder(id, name);
          const current = folderById(id);
          if (edit.color && current && edit.color !== current.color) {
            await folderService.setFolderColor(id, edit.color);
          }
          edit.renaming = '';
          edit.error = '';
          await loadFolders();
          refreshFolderViews();
          paint(el);
          showToast(`이름을 ‘${name}’(으)로 바꿨어요.`);
        } catch (err) {
          edit.error = folderErrorMessage(err);
          paint(el);
        }
      });
    });
  }
}

/** 상세의 '폴더에 담기' 버튼: 담긴 폴더 개수·이름을 배지로 보여 준다 */
function syncFolderAddButton(productId) {
  const btn = app.querySelector('#folder-add');
  if (!btn) return;
  const picked = foldersOfProduct(productId);
  btn.classList.toggle('on', picked.length > 0);
  btn.style.cssText = picked.length ? folderVars(picked[0]) : '';
  const badge = btn.querySelector('.folder-add-badge');
  if (badge) {
    badge.hidden = picked.length === 0;
    badge.textContent = String(picked.length);
  }
  const label = btn.querySelector('.folder-add-label');
  if (label) label.textContent = picked.length ? '폴더에 담김' : '폴더에 담기';
  btn.setAttribute(
    'aria-label',
    picked.length
      ? `폴더에 담기, 지금 ${picked.length}개 폴더(${picked.map((f) => f.name).join(', ')})에 담김`
      : '폴더에 담기',
  );
  const note = app.querySelector('#folder-add-note');
  if (note) {
    note.hidden = picked.length === 0;
    const shown = picked.slice(0, 3);
    note.innerHTML = picked.length
      ? `${shown
          .map((f) => `<span class="note-folder">${folderDotHtml(f)}${esc(f.name)}</span>`)
          .join(' ')}${picked.length > shown.length ? ` <span class="note-more">외 ${picked.length - shown.length}곳</span>` : ''}에 담겨 있어요.`
      : '';
    // 점으로 나눈 화면과 달리 읽어 주는 쪽에는 이름 사이를 또렷하게
    if (picked.length) note.setAttribute('aria-label', `${picked.map((f) => f.name).join(', ')}에 담겨 있어요.`);
    else note.removeAttribute('aria-label');
  }
}

/** 상세 '폴더에 담기' 시트: 여러 폴더를 체크박스처럼 토글하고, 그 자리에서 새 폴더도 만든다 */
function openFolderPickSheet(product) {
  let sheet = null;
  let creating = false;
  let draft = '';
  let draftColor = nextColor(folders.list);
  let error = '';
  let busy = false;
  sheet = openSheet((el) => paint(el));
  sheet.classList.add('sheet-folders', 'sheet-pick');
  sheet.setAttribute('aria-label', '폴더에 담기');

  function rowsHtml() {
    const known = new Set(listProducts().map((p) => p.id));
    const countOf = (id) => folderIds(id).filter((pid) => known.has(pid)).length;
    return folders.list
      .map((f) => {
        const on = folderIds(f.id).includes(product.id);
        return `<li><button type="button" class="folder-row tint${on ? ' on' : ''}" style="${folderVars(f)}" data-pick="${esc(f.id)}" aria-pressed="${on}">
          <span class="fr-check" aria-hidden="true">${on ? '✓' : ''}</span>
          ${folderDotHtml(f, 'fr-dot')}
          <span class="fr-name">${esc(f.name)}</span>
          <span class="fr-n">${countOf(f.id)}개</span>
        </button></li>`;
      })
      .join('');
  }

  function paint(el) {
    const scrollTop = el.scrollTop;
    el.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="folder-head">
        <div>
          <h2 class="sheet-title" id="folder-pick-title">폴더에 담기</h2>
          <p class="sheet-note">${esc(product.name)} · 여러 폴더에 한 번에 담을 수 있어요.</p>
        </div>
        <button type="button" class="ing-close" id="folder-pick-close" aria-label="닫기">×</button>
      </div>
      ${folders.list.length ? `<ul class="folder-pick-list">${rowsHtml()}</ul>` : '<p class="folder-empty-note">아직 폴더가 없어요. 아래에서 첫 폴더를 만들어 보세요.</p>'}
      ${error ? `<p class="sheet-alert" role="alert">${esc(error)}</p>` : ''}
      ${
        creating
          ? `<form class="folder-form inline" id="pick-new-form" novalidate>
              <label class="sr-only" for="pick-new-name">새 폴더 이름</label>
              <input id="pick-new-name" type="text" maxlength="${FOLDER_NAME_MAX}" placeholder="새 폴더 이름" value="${esc(draft)}" autocomplete="off" />
              <button class="folder-mini save" type="submit">만들기</button>
              <button class="folder-mini cancel" type="button" id="pick-new-cancel">취소</button>
            </form>
            <div class="folder-color-row" id="pick-new-colors"><span class="swatch-label">색</span>${colorSwatchesHtml(draftColor, '새 폴더 색 고르기')}</div>`
          : `<button type="button" class="folder-new-row" id="pick-new">＋ 새 폴더 만들기</button>`
      }
      <button type="button" class="sheet-done" id="folder-pick-done">완료</button>
    `;

    el.querySelector('#folder-pick-close').addEventListener('click', () => closeSheet());
    el.querySelector('#folder-pick-done').addEventListener('click', () => closeSheet());

    el.querySelectorAll('[data-pick]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (busy) return;
        const folder = folderById(btn.dataset.pick);
        if (!folder) return;
        const on = folderIds(folder.id).includes(product.id);
        busy = true;
        btn.disabled = true;
        try {
          if (on) await folderService.removeItem(folder.id, product.id);
          else await folderService.addItem(folder.id, product.id);
          error = '';
          await loadFolders();
          syncFolderAddButton(product.id);
          refreshFolderViews();
          showToast(on ? `‘${folder.name}’에서 뺐어요.` : `‘${folder.name}’에 담았어요.`);
        } catch (err) {
          error = folderErrorMessage(err);
        } finally {
          busy = false;
          paint(el);
        }
      });
    });

    const newBtn = el.querySelector('#pick-new');
    newBtn?.addEventListener('click', () => {
      creating = true;
      draft = '';
      draftColor = nextColor(folders.list);
      error = '';
      paint(el);
      el.querySelector('#pick-new-name')?.focus({ preventScroll: true });
    });
    el.querySelector('#pick-new-cancel')?.addEventListener('click', () => {
      creating = false;
      draft = '';
      error = '';
      paint(el);
      el.querySelector('#pick-new')?.focus({ preventScroll: true });
    });
    const colorRow = el.querySelector('#pick-new-colors');
    if (colorRow) {
      bindSwatches(colorRow, (key) => {
        draftColor = key;
      });
    }
    const input = el.querySelector('#pick-new-name');
    input?.addEventListener('input', () => {
      draft = input.value;
    });
    el.querySelector('#pick-new-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const checked = validateName(input?.value ?? '');
      if (!checked.ok) {
        error = checked.error;
        paint(el);
        return;
      }
      busy = true;
      try {
        const name = uniqueName(folders.list, checked.name);
        const created = await folderService.createFolder(name, { color: draftColor });
        // 새로 만든 폴더에는 보고 있던 제품을 바로 담아 준다
        await folderService.addItem(created.id, product.id);
        creating = false;
        draft = '';
        error = '';
        await loadFolders();
        syncFolderAddButton(product.id);
        refreshFolderViews();
        showToast(`‘${created.name}’ 폴더에 담았어요.`);
      } catch (err) {
        error = folderErrorMessage(err);
      } finally {
        busy = false;
        paint(el);
      }
    });
    el.scrollTop = scrollTop;
  }
}

/* ── 홈 ─────────────────────────────────────── */
const BOARD_ICON = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path d="M4.2 6.2A2.7 2.7 0 0 1 6.9 3.5h10.2a2.7 2.7 0 0 1 2.7 2.7v7.6a2.7 2.7 0 0 1-2.7 2.7h-6.3l-4.4 3.8v-3.8h-.2a2.7 2.7 0 0 1-2-2.7z" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>
  <circle cx="8.6" cy="10" r=".95" fill="currentColor"/><circle cx="12" cy="10" r=".95" fill="currentColor"/><circle cx="15.4" cy="10" r=".95" fill="currentColor"/>
</svg>`;

const GEAR_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.9"/>
  <path d="M12 3.2v2.1M12 18.7v2.1M4.8 12H2.7M21.3 12h-2.1M6.9 6.9 5.4 5.4M18.6 18.6l-1.5-1.5M6.9 17.1l-1.5 1.5M18.6 5.4l-1.5 1.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
</svg>`;

/* ── 홈 목록의 댓글 수 ─────────────────────────
   홈에는 1,133종이 있으므로 댓글 본문은 받지 않고 product_id만 모아 센다.
   댓글이 없는 제품은 아무것도 그리지 않아 카드가 0으로 도배되지 않는다. */
const COMMENT_BUBBLE = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path d="M4.3 6.4A2.9 2.9 0 0 1 7.2 3.5h9.6a2.9 2.9 0 0 1 2.9 2.9v6.4a2.9 2.9 0 0 1-2.9 2.9h-5.5l-4.4 3.7v-3.7h-.6a2 2 0 0 1-2-2.9z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
</svg>`;

const commentCounts = new Map();
let commentCountsLoaded = false;
let commentCountsLoading = false;

function commentCountOf(productId) {
  return commentCounts.get(String(productId ?? '')) ?? 0;
}

/** 목록 카드의 댓글 수 — 1개 이상일 때만 */
function commentBadgeHtml(count) {
  const n = Number(count) || 0;
  if (n <= 0) return '';
  const label = `댓글 ${n.toLocaleString('ko-KR')}개`;
  return `<span class="item-comments" aria-label="${label}" title="${label}">${COMMENT_BUBBLE}<span aria-hidden="true">${n.toLocaleString('ko-KR')}</span></span>`;
}

/** 홈 목록의 댓글 수를 한 번에 불러온다. 실패해도 목록은 그대로 보여 준다. */
async function loadCommentCounts({ force = false } = {}) {
  if (commentCountsLoading) return;
  if (commentCountsLoaded && !force) return;
  commentCountsLoading = true;
  try {
    const counts = await boardApi.listCommentCounts();
    commentCounts.clear();
    for (const [id, n] of counts) commentCounts.set(id, n);
    commentCountsLoaded = true;
    if (app.querySelector('#home-feed')) renderHomeFeed();
  } catch (err) {
    console.warn('[comments] 댓글 수를 불러오지 못했어요', err);
  } finally {
    commentCountsLoading = false;
  }
}

/** 상세에서 댓글을 남기거나 지운 뒤 홈 목록 숫자를 바로 맞춘다 */
function changeCommentCount(productId, delta) {
  if (!commentCountsLoaded) {
    // 아직 개수를 못 읽었으면 다음 조회가 최신 값으로 채우게 한다
    loadCommentCounts({ force: true });
    return;
  }
  const id = String(productId ?? '');
  if (!id) return;
  const next = Math.max(0, commentCountOf(id) + delta);
  if (next > 0) commentCounts.set(id, next);
  else commentCounts.delete(id);
}

/** 홈의 검색 결과 부분만 다시 그린다(입력 중 재렌더로 한글 조합이 끊기지 않게). */
/* ── 두 제품 비교 ─────────────────────────────
   목록에서 '비교'를 누르면 고르기 모드가 되고, 카드를 누를 때 상세로 가지 않고
   2개까지 담긴다. 상세에서는 버튼 하나로 바로 담는다.
   담은 것은 화면 아래 바에 남아 다른 화면으로 가도 이어진다. */
function hideCompareTray() {
  document.getElementById('cmp-tray')?.remove();
  document.body.classList.remove('cmp-tray-open');
}

function renderCompareTray() {
  const picked = comparePicked(compare.ids, productById);
  const show = picked.length > 0 || compare.picking;
  if (!show) return hideCompareTray();
  document.body.classList.add('cmp-tray-open');
  let el = document.getElementById('cmp-tray');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cmp-tray';
    el.className = 'cmp-tray';
    document.body.appendChild(el);
  }
  el.innerHTML = `
    <div class="cmp-tray-main">
      <p class="cmp-tray-title">⚖️ 비교 <b>${picked.length}/${COMPARE_MAX}</b><span>${
        picked.length === 0 ? '목록에서 간식을 골라 주세요' : picked.length === 1 ? '하나 더 고르면 비교할 수 있어요' : '두 제품을 나란히 볼 수 있어요'
      }</span></p>
      <div class="cmp-tray-chips">
        ${picked
          .map(
            (p) => `<span class="cmp-chip"><b>${esc(p.name)}</b><button type="button" data-cmp-remove="${esc(p.id)}" aria-label="${esc(p.name)} 비교에서 빼기">✕</button></span>`,
          )
          .join('')}
        ${picked.length < COMPARE_MAX ? '<button type="button" class="cmp-chip add" id="cmp-add">+ 제품 고르기</button>' : ''}
      </div>
    </div>
    <div class="cmp-tray-acts">
      <button type="button" class="cmp-go" id="cmp-go"${picked.length === COMPARE_MAX ? '' : ' disabled'}>비교하기</button>
      <button type="button" class="cmp-cancel" id="cmp-cancel">그만두기</button>
    </div>
  `;
  el.querySelectorAll('[data-cmp-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      compare.ids = compare.ids.filter((id) => id !== btn.dataset.cmpRemove);
      renderCompareTray();
      renderHomeFeed();
      syncDetailCompareButton();
    });
  });
  el.querySelector('#cmp-add')?.addEventListener('click', () => {
    compare.picking = true;
    if (!location.hash || location.hash === '#/' || location.hash === '#') renderHome();
    else location.hash = '#/';
    renderCompareTray();
  });
  el.querySelector('#cmp-go')?.addEventListener('click', () => openCompareSheet());
  el.querySelector('#cmp-cancel')?.addEventListener('click', () => {
    compare.picking = false;
    compare.ids = [];
    hideCompareTray();
    renderHomeFeed();
    syncDetailCompareButton();
  });
}

/** 상세 화면의 '비교' 버튼 상태를 담은 것과 맞춘다 */
function syncDetailCompareButton() {
  const btn = app.querySelector('#cmp-detail');
  if (!btn) return;
  const on = compare.ids.includes(btn.dataset.cmpProduct);
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-pressed', String(on));
}

/** 목록에서 카드를 눌러 비교에 담거나 뺐다. 두 개가 되면 바로 비교 화면을 연다. */
function pickCompareProduct(id) {
  const { ids, action } = toggleCompare(compare.ids, id);
  compare.ids = ids;
  if (action === 'full') showToast('2개까지 담을 수 있어요. 하나를 빼고 골라 주세요.');
  renderCompareTray();
  renderHomeFeed();
  syncDetailCompareButton();
  if (action === 'added' && ids.length === COMPARE_MAX) openCompareSheet();
}

/** 상세 화면 '비교' 버튼 */
function addDetailToCompare(product) {
  if (compare.ids.includes(product.id)) {
    compare.ids = compare.ids.filter((id) => id !== product.id);
    renderCompareTray();
    syncDetailCompareButton();
    return;
  }
  const { ids, action } = toggleCompare(compare.ids, product.id);
  compare.ids = ids;
  if (action === 'full') {
    showToast('2개까지 담을 수 있어요. 비교 바에서 하나를 빼고 골라 주세요.');
    return;
  }
  renderCompareTray();
  syncDetailCompareButton();
  if (ids.length === COMPARE_MAX) openCompareSheet();
  else showToast('비교에 담았어요. 하나 더 고르면 나란히 볼 수 있어요.');
}

function compareCellHtml(cell, lower, basis) {
  if (!cell.has) {
    return `<div class="cmp-cell none"><b>—</b><i class="cmp-none">값 없음</i></div>`;
  }
  const per = cell.per100 === null ? '' : `${basis} ${String(cell.per100).replace(/\.0$/, '')}${cell.unit === 'kcal' ? 'kcal' : cell.unit}`;
  return `<div class="cmp-cell${lower ? ' low' : ''}">
    <b>${esc(cell.text)}</b>
    ${cell.sub ? `<i>${esc(cell.sub)}</i>` : ''}
    <span class="cmp-bar" aria-hidden="true"><span style="width:${cell.width}%"></span></span>
    ${per ? `<u>${esc(per)}</u>` : ''}
  </div>`;
}

/** 두 제품 비교 화면(시트) */
function openCompareSheet() {
  const picked = comparePicked(compare.ids, productById);
  if (picked.length < COMPARE_MAX) {
    showToast('비교할 간식을 2개 골라 주세요.');
    return;
  }
  const [a, b] = picked;
  compare.picking = false;
  const sheet = openSheet((el) => paintCompareSheet(el, a, b));
  sheet.classList.add('sheet-compare');
  sheet.setAttribute('aria-label', '두 제품 비교');
  renderCompareTray();
  renderHomeFeed();
}

function paintCompareSheet(el, a, b) {
  const rows = compareRows(a, b);
  const basis = compareBasis(a, b);
  const ing = compareIngredients(a, b);
  const commonKeys = new Set(ing.rows.filter((r) => r.a && r.b).map((r) => r.key));
  const ingList = (product) =>
    (product.ingredients ?? [])
      .filter(Boolean)
      .map((name) => `<li class="${commonKeys.has(ingredientKey(name)) ? 'common' : ''}">${esc(name)}</li>`)
      .join('');
  el.innerHTML = `
    <div class="sheet-grab" aria-hidden="true"></div>
    <div class="cmp-sheet-head">
      <h2 class="sheet-title" id="cmp-title">두 제품 비교</h2>
      <button type="button" class="cmp-x" id="cmp-close" aria-label="비교 닫기">✕</button>
    </div>
    <p class="sheet-note">막대와 초록 강조는 <b>${basisLabel(basis)}</b> 기준이에요. 위 숫자는 각 제품의 총 내용량 기준 값이에요.</p>
    <div class="cmp-heads">
      ${[a, b]
        .map(
          (p) => `<div class="cmp-head">
        <span class="cmp-thumb" style="${thumbStyle(buildModel(p))}" aria-hidden="true"></span>
        <span class="cmp-name">${esc(p.name)}</span>
        <span class="cmp-brand">${esc(p.brand)}</span>
        <span class="cmp-serving">${servingLabel(p)} · ${p.kcal ?? '—'} kcal</span>
      </div>`,
        )
        .join('')}
    </div>
    <div class="cmp-table">
      ${rows
        .map(
          (r) => `<div class="cmp-row">
        <span class="cmp-label">${esc(r.label)}</span>
        ${compareCellHtml(r.a, r.lower === 'a', unitOf(a) === 'ml' ? '100ml당' : '100g당')}
        ${compareCellHtml(r.b, r.lower === 'b', unitOf(b) === 'ml' ? '100ml당' : '100g당')}
      </div>`,
        )
        .join('')}
    </div>
    <p class="cmp-legend"><span class="dot"></span>더 적은 쪽을 초록으로 표시했어요. 값이 같거나 한쪽만 있으면 표시하지 않아요.</p>
    <section class="cmp-ing">
      <div class="cmp-ing-head"><h3>원재료</h3><span>공통 ${ing.common}개</span></div>
      <p class="cmp-ing-note">두 제품에 같이 든 원재료는 초록 점으로 표시했어요. 표기 순서는 제품에 적힌 그대로예요.</p>
      <div class="cmp-ing-cols">
        <ol class="cmp-ing-list">${ingList(a)}</ol>
        <ol class="cmp-ing-list">${ingList(b)}</ol>
      </div>
    </section>
    <div class="cmp-sheet-acts">
      <button type="button" class="cmp-btn" id="cmp-repick">다시 고르기</button>
      <button type="button" class="cmp-btn primary" id="cmp-done">닫기</button>
    </div>
  `;
  el.querySelector('#cmp-close').addEventListener('click', () => closeSheet());
  el.querySelector('#cmp-done').addEventListener('click', () => closeSheet());
  el.querySelector('#cmp-repick').addEventListener('click', () => {
    closeSheet();
    compare.picking = true;
    compare.ids = [];
    if (!location.hash || location.hash === '#/' || location.hash === '#') renderHome();
    else location.hash = '#/';
    renderCompareTray();
  });
}

function renderHomeFeed() {
  const wrap = app.querySelector('#home-feed');
  if (!wrap) return;
  const list = filteredProducts();
  const sig = feedSignature();
  if (sig !== feedSig) {
    feedSig = sig;
    feedShown = FEED_CHUNK;
  }
  const q = state.q.trim();
  const activeFolder = folderById(state.folderId);
  const filtersOn = filterCount() > 0;
  const categoryHeading = CATEGORIES.find((c) => c.key === state.category)?.name ?? '간식';
  const headingHtml = activeFolder
    ? `${folderDotHtml(activeFolder, 'head-dot')}${esc(activeFolder.name)}`
    : q
      ? '검색 결과'
      : filtersOn
        ? '필터 결과'
        : state.category === 'all'
          ? '전체 제품'
          : esc(categoryHeading);
  const shown = list.slice(0, feedShown);
  const rows = shown
    .map((p) => {
      const m = buildModel(p);
      const sodium = fmt(toLadle(p.sodium));
      const sugar = fmt(toCubes(p.sugar));
      const inFolders = foldersOfProduct(p.id);
      const folderDots = inFolders.length
        ? `<span class="item-folders" aria-label="담긴 폴더: ${esc(inFolders.map((f) => f.name).join(', '))}">${inFolders
            .slice(0, 3)
            .map((f) => folderDotHtml(f, 'fi-dot'))
            .join('')}${inFolders.length > 3 ? `<span class="if-more">+${inFolders.length - 3}</span>` : ''}</span>`
        : '';
      const commentBadge = commentBadgeHtml(commentCountOf(p.id));
      const meta = folderDots || commentBadge ? `<span class="item-meta">${folderDots}${commentBadge}</span>` : '';
      const picked = compare.ids.includes(p.id);
      const pickAttrs = compare.picking
        ? ` role="checkbox" aria-checked="${picked}" aria-label="${esc(p.name)} 비교에 담기"`
        : '';
      const pickMark = compare.picking
        ? `<span class="cmp-pick${picked ? ' on' : ''}" aria-hidden="true">${picked ? '✓' : ''}</span>`
        : '';
      return `<li><a class="item${picked ? ' cmp-on' : ''}" href="#/p/${p.id}" data-product="${esc(p.id)}"${pickAttrs}>
        ${pickMark}
        <span class="thumb" style="${thumbStyle(m)}"></span>
        <span class="info">
          ${brandBadge(p.brand)}
          <b>${esc(p.name)}</b>
          <em>${fmtAmount(p.weight)}${p.unit} · ${p.kcal} kcal</em>
          ${meta}
        </span>
        <span class="mini">
          <i class="${Number(sodium) >= 2 ? 'hot' : ''}">나트륨 ${sodium}국자</i>
          <i class="${Number(sugar) >= 6 ? 'hot' : ''}">당 ${sugar}개</i>
        </span>
      </a></li>`;
    })
    .join('');
  const emptyHtml =
    q || filtersOn
      ? `<p class="empty">${q ? `‘${esc(q)}’에 맞는 간식이 없어요.` : '이 조건에 맞는 간식이 없어요.'}<br />${filtersOn ? '필터를 바꾸거나 초기화해서' : '다른 이름으로'} 다시 찾아보세요.<br /><button type="button" class="empty-reset" id="empty-reset">필터·검색 초기화</button></p>`
      : activeFolder
        ? `<p class="empty">이 폴더에 담은 간식이 없어요.<br />목록에서 제품 카드를 <b>길게 누르면</b> 이 폴더에 담을 수 있어요.<br />제품 상세의 ‘폴더에 담기’ 버튼도 된답니다.<br /><button type="button" class="empty-reset" id="folder-clear">모든 간식 보기</button></p>`
        : `<p class="empty">이 분류에는 아직 간식이 없어요.</p>`;

  const sortLabel = sortChipLabel(state.sortKey, state.sortDir);
  const sortActive = state.sortKey !== 'default';
  wrap.innerHTML = `
    <div class="section-head">
      <h2>${headingHtml}</h2>
      <div class="section-tools">
        <span class="section-count">${list.length.toLocaleString('ko-KR')}개</span>
        <button type="button" class="cmp-open${compare.picking ? ' on' : ''}" id="cmp-mode" aria-pressed="${compare.picking}" aria-label="두 제품 비교${compare.picking ? ', 고르는 중' : ''}">⚖️ <span>비교</span></button>
        <button type="button" class="sort-open${sortActive ? ' on' : ''}" id="sort-open" aria-haspopup="dialog" aria-label="정렬 바꾸기, 지금 ${esc(sortLabel)}">${SORT_ICON}<span>${esc(sortLabel)}</span></button>
      </div>
    </div>
    ${rows ? `<ul class="feed${compare.picking ? ' picking' : ''}">${rows}</ul>` : emptyHtml}
    ${
      list.length > feedShown
        ? `<button type="button" class="feed-more" id="feed-more">더 보기 <span>${list.length - feedShown}개 남음</span></button>`
        : ''
    }
  `;
  wrap.querySelector('#feed-more')?.addEventListener('click', () => {
    feedShown += FEED_CHUNK;
    renderHomeFeed();
  });
  wrap.querySelector('#sort-open')?.addEventListener('click', openSortSheet);
  wrap.querySelector('#folder-clear')?.addEventListener('click', () => {
    state.folderId = '';
    renderFolderBar();
    renderHomeTools();
    renderHomeFeed();
  });
  wrap.querySelector('#empty-reset')?.addEventListener('click', () => {
    state.q = '';
    state.brand = '';
    state.kcal = 'all';
    state.nutri = [];
    const input = app.querySelector('#q');
    if (input) input.value = '';
    renderHomeTools();
    renderHomeFeed();
  });
  const clear = app.querySelector('#search-clear');
  if (clear) clear.hidden = !state.q;
  bindFeedLongPress(wrap);
  // 고르기 모드에서는 카드를 누르면 상세로 가지 않고 비교에 담는다
  if (compare.picking) {
    wrap.querySelectorAll('a.item[data-product]').forEach((card) => {
      card.addEventListener('click', (event) => {
        if (!compare.picking) return;
        event.preventDefault();
        pickCompareProduct(card.dataset.product);
      });
    });
  }
  wrap.querySelector('#cmp-mode')?.addEventListener('click', () => {
    compare.picking = !compare.picking;
    if (!compare.picking && !compare.ids.length) hideCompareTray();
    renderCompareTray();
    renderHomeFeed();
    showToast(compare.picking ? '비교할 간식을 2개 골라 주세요.' : '비교 고르기를 끝냈어요.');
  });
  renderCompareTray();
}

function renderHome() {
  document.title = `${APP.name} — 과자 성분을 눈으로 보기`;
  const toolsHtml = homeToolsHtml();

  app.innerHTML = `
    <header class="topbar">
      <div class="brand">${LOGO}<div class="brand-text"><h1>${APP.name}</h1><p>${APP.tagline}</p></div></div>
      ${
        isAdminUser()
          ? `<a class="admin-link" href="#/admin" aria-label="어드민 관리" title="어드민 관리">${GEAR_ICON}</a>`
          : ''
      }
      <a class="board-link" href="#/board" aria-label="제안·제보 게시판">${BOARD_ICON}<span>제안·제보</span></a>
      ${authChipHtml()}
    </header>
    <div class="search-wrap">
      <div class="search-row">
        <label class="search">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/>
            <path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <input id="q" type="search" value="${esc(state.q)}" placeholder="제품 이름으로 찾기 (예: 바나나킥)" aria-label="제품 검색" autocomplete="off" />
          <button type="button" class="search-clear" id="search-clear" aria-label="검색어 지우기"${state.q ? '' : ' hidden'}>✕</button>
        </label>
        ${filterButtonHtml()}
      </div>
    </div>
    <nav class="chips" aria-label="카테고리">
      <button class="chip" data-cat="all" aria-pressed="${state.category === 'all'}">전체 ${listProducts().length.toLocaleString('ko-KR')}</button>
      ${CATEGORIES.map(
        (c) =>
          `<button class="chip" data-cat="${c.key}" aria-pressed="${state.category === c.key}">${c.emoji} ${c.short ?? c.name}</button>`,
      ).join('')}
    </nav>
    <div class="folder-bar" id="home-folders">${folderBarHtml()}</div>
    <div class="list-tools" id="home-tools"${toolsHtml ? '' : ' hidden'}>${toolsHtml}</div>
    <button class="cta" id="custom-cta">
      <span class="cta-emoji">📷</span>
      <span><b>직접 입력해서 보기</b><small>성분표 사진을 찍고 숫자만 적으면 카드가 나와요</small></span>
      <span class="arrow">›</span>
    </button>
    <div id="home-feed"></div>
    <p class="foot-note">${esc(APP.dataNote)}<br />${esc(APP.disclaimer)}<br /><a class="foot-link" href="#/privacy">개인정보처리방침</a><span aria-hidden="true"> · </span><a class="foot-link" href="#/terms">이용약관</a></p>
  `;

  const input = app.querySelector('#q');
  input.addEventListener('input', () => {
    state.q = input.value;
    renderHomeFeed();
  });

  app.querySelector('#search-clear').addEventListener('click', () => {
    state.q = '';
    input.value = '';
    renderHomeFeed();
    input.focus();
  });

  app.querySelector('#filter-open')?.addEventListener('click', openFilterSheet);

  app.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.category === btn.dataset.cat) return;
      state.category = btn.dataset.cat;
      app
        .querySelectorAll('[data-cat]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === state.category)));
      renderHomeFeed();
    });
  });

  app.querySelector('#custom-cta').addEventListener('click', () => {
    location.hash = '#/custom';
  });

  bindHomeTools();
  bindFolderBar();
  bindAuthChip();
  renderHomeFeed();
}

/* ── 상세 ───────────────────────────────────── */
/* ── 알레르기 유발 물질 ─────────────────────────
   확정은 원재료명에 실제로 적힌 표기만 근거로 삼고, 간장·고추장 같은 장류는 이름만 보고
   대두·밀이 원료임을 *추정*으로 따로 보여 준다. 둘은 배지 모양(채움/점선)과 '추정' 글자로
   확실히 구분한다 — 정확성이 가장 중요한 화면이라 추정이 확정처럼 보이면 안 된다.
   잡힌 게 없어도 섹션은 숨기지 않는다 — '원재료명에서는 안 보인다'는 사실도 사기 전에
   확인할 거리이고, 제조시설·교차접촉은 원재료명으로 알 수 없으므로 안내를 항상 함께 둔다. */
function allergenSectionHtml(model) {
  const hasIngredients = (model.ingredients ?? []).some((raw) => String(raw ?? '').trim());
  const { confirmed, estimated } = hasIngredients
    ? detectAllergensWithEstimate(model.ingredients)
    : { confirmed: [], estimated: [] };
  const spellSources = (names) => {
    const shown = names.slice(0, 3).join(' · ');
    const rest = names.length - 3;
    return rest > 0 ? `${shown} 외 ${rest}` : shown;
  };
  const rows = confirmed
    .map((hit) => {
      // 배지와 글자가 같은 표기는 한 번만 보여 준다('대두 대두' 대신 '대두')
      const named = hit.sources.filter((source) => source !== hit.label);
      const sources = spellSources(named);
      return `<li class="allergen-item"><span class="allergen-badge">${esc(hit.label)}</span>${
        sources ? `<span class="allergen-src">${esc(sources)}</span>` : ''
      }</li>`;
    })
    .join('');
  // 추정은 근거가 된 장류 이름을 '근거 간장'처럼 붙여, 왜 나왔는지 바로 보이게 한다
  const estimateRows = estimated
    .map(
      (hit) => `<li class="allergen-item estimated">
        <span class="allergen-badge">${esc(hit.label)} · 추정</span>
        <span class="allergen-src">근거 ${esc(spellSources(hit.basisTerms))}</span>
      </li>`,
    )
    .join('');
  const confirmedBody = !hasIngredients
    ? '<p class="allergen-empty">원재료명이 없어 알레르기 유발 물질을 확인할 수 없어요.</p>'
    : rows
      ? `<ul class="allergen-list">${rows}</ul>`
      : '<p class="allergen-empty">원재료명에서 확인된 알레르기 유발 물질이 없어요.</p>';
  // 추정만 있어도 위 '확인된 것이 없어요' 문구는 그대로 두고 추정 줄을 따로 붙인다
  const estimateBlock = estimateRows
    ? `<div class="allergen-estimated-block">
        <p class="allergen-estimated-label">이름으로 추정${rows ? '' : ' (원재료명 표기 없음)'}</p>
        <ul class="allergen-list">${estimateRows}</ul>
      </div>
      <p class="allergen-note jang">간장·고추장 같은 장류는 보통 대두·밀을 원료로 써요. 원재료명에 표기가 없어 '추정'으로 함께 보여 드려요.</p>`
    : '';
  return `<section class="allergens" id="allergens" aria-labelledby="allergen-title">
      <div class="allergen-head">
        <h3 id="allergen-title">알레르기 유발 물질</h3>
        <span class="allergen-source">원재료명 기준</span>
      </div>
      ${confirmedBody}
      ${estimateBlock}
      <p class="allergen-note">제조시설·교차접촉 여부는 원재료명으로 알 수 없어요. 구매 전 포장 표기를 함께 확인해 주세요.</p>
    </section>`;
}

function renderDetail(product) {
  const model = buildModel(product);
  const { svg, width: cardW, height: cardH, anchors } = cardSVG(model);
  const explained = explainIngredients(model.ingredients);
  document.title = `${model.name} — ${APP.name}`;
  const alts = lowSugarAlternatives(product, listProducts(), 3);
  const currentSugar100 = Math.round((product.sugar / Math.max(1, product.weight)) * 1000) / 10;
  const maxSugar = Math.max(currentSugar100, ...alts.map((a) => a.sugar100), 1);
  const maxSodium = Math.max(
    Math.round((product.sodium / Math.max(1, product.weight)) * 100),
    ...alts.map((a) => a.sodium100),
    1,
  );

  const altRows = alts
    .map(
      (a) => `<div class="alt-row">
        <span class="alt-name"><b>${esc(a.name)}</b>${brandBadge(a.brand)}</span>
        <span class="alt-bars">
          <span class="bar"><span style="width:${((a.sugar100 / maxSugar) * 100).toFixed(0)}%"></span></span>
          <span class="bar sodium"><span style="width:${((a.sodium100 / maxSodium) * 100).toFixed(0)}%"></span></span>
        </span>
        <span class="alt-val"><b>당 ${a.sugar100}g</b><em>나트륨 ${a.sodium100}mg</em></span>
      </div>`,
    )
    .join('');
  const isCatalog = isCatalogProduct(product.id);
  const altLinks = Array.isArray(product.altLinks) ? product.altLinks : [];
  // 직접 입력한 제품이면, 같은 제품이 이미 카탈로그에 있는지 함께 보여 준다
  const dupes = isCatalog ? [] : findCatalogDuplicates(product, listProducts());
  const registerLabel = isAdminUser() ? '전체 목록에 바로 등록' : '속보이네에 등록하기';

  app.innerHTML = `
    <header class="topbar">
      <button class="back-btn" id="back" aria-label="뒤로">‹</button>
      <span class="title">${esc(model.name)}</span>
      ${authChipHtml()}
    </header>
    <div class="card-wrap">
      <div class="card-stage" id="card-wrap">${svg}${ingredientSpotsHtml(anchors, cardW, cardH)}</div>
    </div>
    <div class="actions">
      <button class="btn" id="save">이미지 저장</button>
      <button class="btn secondary" id="share">공유하기</button>
    </div>
    <div class="folder-save">
      <div class="save-row">
        <button type="button" class="folder-add" id="folder-add" aria-haspopup="dialog">
          <span class="folder-add-icon" aria-hidden="true">📁</span>
          <span class="folder-add-label">폴더에 담기</span>
          <span class="folder-add-badge" hidden>0</span>
        </button>
        <button type="button" class="cmp-add${compare.ids.includes(product.id) ? ' on' : ''}" id="cmp-detail" data-cmp-product="${esc(product.id)}" aria-pressed="${compare.ids.includes(product.id)}" aria-label="이 간식을 비교에 담기">
          <span aria-hidden="true">⚖️</span><span>비교</span>
        </button>
      </div>
      <p class="folder-add-note" id="folder-add-note" hidden></p>
    </div>
    ${allergenSectionHtml(model)}
    ${
      isCatalog
        ? ''
        : `<div class="register-block detail">
      ${dupes.length ? `${duplicateBannerHtml(dupes)}<p class="dup-note">용량·맛이 다른 별개 제품이라면 아래 버튼으로 새 제품을 등록할 수 있어요.</p>` : ''}
      <button type="button" class="submit register" id="register-detail"${dupes.length ? ' disabled' : ''}>${registerLabel}</button>
      <p class="register-help">${
        isAdminUser()
          ? '관리자로 로그인되어 있어요. 누르면 확인 없이 전체 목록에 바로 공개돼요.'
          : '누르면 어드민 승인을 기다리는 등록 요청으로 들어가요. 확인 후 전체 목록에 공개돼요.'
      }</p>
      ${dupes.length ? '<button type="button" class="dup-force" id="register-force">그래도 새 제품으로 등록하기</button>' : ''}
      <p class="register-status" id="register-detail-status" role="status" aria-live="polite" hidden></p>
    </div>`
    }
    <section class="panel ${state.altOpen ? 'open' : 'panel-body-closed'}" id="alt-panel">
      <button class="panel-head" id="alt-toggle" aria-expanded="${state.altOpen}" aria-controls="alt-body">
        <span>🍃</span><span>저당·대체 간식 보기</span><span class="chev">⌄</span>
      </button>
      <div class="panel-body" id="alt-body">
        <p class="alt-note">같은 카테고리에서 당류가 적은 순서예요. 100g당 기준으로 나란히 비교했습니다.<br />
        이 제품: 당류 ${currentSugar100}g · 나트륨 ${Math.round((product.sodium / Math.max(1, product.weight)) * 100)}mg / 100g</p>
        ${altRows || '<p class="alt-note">비교할 다른 제품이 아직 없어요.</p>'}
        <div class="legend"><span><i style="background:#4f6b48"></i>당류</span><span><i style="background:#c0512a"></i>나트륨</span></div>
        ${altLinksBlock(altLinks, product)}
      </div>
    </section>
    <section class="facts">
      <h3>영양성분 · ${model.serving}</h3>
      <div class="fact-grid">
        <div class="fact"><span>열량</span><b>${model.kcal ?? '-'} kcal</b></div>
        <div class="fact"><span>탄수화물</span><b>${has(product.carbs) ? `${fmtAmount(product.carbs)} g` : '—'}</b></div>
        <div class="fact"><span>단백질</span><b>${has(product.protein) ? `${fmtAmount(product.protein)} g` : '—'}</b></div>
        <div class="fact"><span>당류</span><b>${fmtAmount(product.sugar)} g</b></div>
        <div class="fact"><span>지방</span><b>${fmtAmount(product.fat)} g</b></div>
        <div class="fact"><span>나트륨</span><b>${fmtAmount(product.sodium)} mg</b></div>
      </div>
      <p class="foot-note">${esc(APP.dataNote)}</p>
      ${isCatalog ? '<p class="report-link"><a href="#/board/fix_info">성분 정보가 실제와 다른가요? 제보하기 ›</a></p>' : ''}
    </section>
    ${
      isCatalog
        ? `<section class="comments" id="comments">
      <div class="comments-head">
        <h3>💬 아이템별 댓글</h3>
        <span class="comments-total" id="comments-total"></span>
      </div>
      ${
        isSignedIn()
          ? `<p class="comments-note comment-me">댓글은 <b>${esc(myName())}</b> 이름으로 남아요. <button type="button" class="link-btn" id="nick-edit">닉네임 변경</button></p>
      <form class="comment-form" id="comment-form" novalidate>
        <label class="sr-only" for="cm-body">댓글 내용</label>
        <textarea id="cm-body" maxlength="${COMMENT_LIMITS.bodyMax}" rows="2" placeholder="이 간식, 어떠셨나요?"></textarea>
        <p class="field-error" id="cm-error" role="alert" hidden></p>
        <div class="comment-foot">
          <span class="counter" id="cm-counter">0/${COMMENT_LIMITS.bodyMax}</span>
          <button class="comment-submit" type="submit" id="cm-submit">댓글 남기기</button>
        </div>
      </form>`
          : `<p class="comments-note">댓글은 누구나 읽을 수 있어요. 기명으로 남기려면 로그인해 주세요.</p>
      <div class="comment-gate">
        <p>기명으로 댓글을 남기려면 로그인이 필요해요.<br /><span>카카오·구글·애플 계정으로 바로 시작할 수 있어요.</span></p>
        <button type="button" class="comment-submit gate" id="comment-login">카카오·구글·애플로 로그인</button>
      </div>`
      }
      <ul class="comment-list" id="comment-list"></ul>
    </section>`
        : ''
    }
  `;

  app.querySelector('#back').addEventListener('click', goBack);

  app.querySelector('#alt-toggle').addEventListener('click', () => {
    state.altOpen = !state.altOpen;
    const panel = app.querySelector('#alt-panel');
    panel.classList.toggle('panel-body-closed', !state.altOpen);
    panel.classList.toggle('open', state.altOpen);
    app.querySelector('#alt-toggle').setAttribute('aria-expanded', String(state.altOpen));
  });

  const svgEl = app.querySelector('#card-wrap svg');
  app.querySelector('#save').addEventListener('click', () => exportCard(svgEl, model, 'save'));
  app.querySelector('#share').addEventListener('click', () => exportCard(svgEl, model, 'share'));
  app.querySelector('#folder-add').addEventListener('click', () => openFolderPickSheet(product));
  app.querySelector('#cmp-detail').addEventListener('click', () => addDetailToCompare(product));
  syncFolderAddButton(product.id);
  renderCompareTray();

  if (!isCatalog) setupCustomRegistration(product);

  if (isCatalog) setupComments(product.id);
  bindIngredientSpots(model, explained);
  bindAuthChip();
}

/* ── 원재료 설명 ─────────────────────────────── */
/** 카드 맨 아래 '원재료' 줄 위에 '?' 버튼을 얹는다. 이미지 저장(PNG)에는 들어가지 않는 HTML 버튼이다. */
function ingredientSpotsHtml(anchors, cardW, cardH) {
  if (!anchors) return '';
  const pct = (v, total) => `${((v / total) * 100).toFixed(2)}%`;
  const ing = anchors.ingredients;
  if (!ing) return '';
  return `<button type="button" class="ing-q ing-q-row" data-ing="all" style="left:${pct(ing.x, cardW)};top:${pct(ing.y, cardH)};width:${pct(ing.w, cardW)};height:${pct(ing.h, cardH)}" aria-label="원재료 설명 보기" title="원재료 설명"><span class="ing-q-mark" aria-hidden="true">?</span></button>`;
}

function bindIngredientSpots(model, explained) {
  if (!explained.length) return;
  app.querySelectorAll('.ing-q').forEach((btn) => {
    btn.addEventListener('click', () => openIngredientSheet(model, explained));
  });
}

/** 원재료 설명 시트: 라벨 순서대로 이름·구분·쉬운 설명을 보여 준다 */
function openIngredientSheet(model, explained) {
  let sheet = null;
  sheet = openSheet((el) => paint(el));
  sheet.classList.add('sheet-ings');
  sheet.setAttribute('aria-label', '원재료 설명');

  function rowHtml(item) {
    // 이름만으로 다 담기지 않는 표기(부재료·원산지 괄호)만 원문으로 덧붙인다
    const rawText = String(item.raw ?? '').replace(/\s+/g, ' ').trim();
    const showRaw = rawText && rawText !== item.name && /[([{]/.test(rawText);
    const raw = showRaw ? `<p class="ing-raw">표기: ${esc(rawText)}</p>` : '';
    return `<li class="ing-row" data-key="${esc(item.key)}">
      <span class="ing-no" aria-hidden="true">${item.index}</span>
      <div class="ing-body">
        <p class="ing-name">${esc(item.name)}${item.percent ? `<span class="ing-pct">${esc(item.percent)}%</span>` : ''}<span class="ing-tag tag-${item.tag}">${esc(item.tagLabel)}</span></p>
        <p class="ing-desc">${esc(item.desc)}</p>
        ${raw}
      </div>
    </li>`;
  }

  function paint(el) {
    el.innerHTML = `
      <div class="sheet-grab" aria-hidden="true"></div>
      <div class="ing-head">
        <div>
          <h2 class="sheet-title">원재료 설명</h2>
          <p class="sheet-note">${esc(model.name)} · 원재료 ${explained.length}가지. 라벨에 적힌 순서(많은 양부터) 그대로예요.</p>
        </div>
        <button type="button" class="ing-close" id="ing-close" aria-label="닫기">×</button>
      </div>
      <ul class="ing-list">${explained.map(rowHtml).join('')}</ul>
      <p class="ing-foot">설명은 일반적인 식품 원재료를 기준으로 한 안내예요. 섭취 제한은 제품 포장의 표기를 함께 확인해 주세요.</p>
    `;
    el.querySelector('#ing-close').addEventListener('click', () => closeSheet());
  }
}

/* ── 사진 자동 인식 (Gemini Vision · POST /api/analyze-food) ─────────
   고른 사진을 1280px JPEG로 줄여 서버리스 함수로 보내면, 서버가 Gemini로
   성분표 숫자나 앞면 제품 정보를 읽어 돌려준다. 값은 입력칸에만 채운다. */
const VISION_MAX_PX = 1280;
const VISION_QUALITY = 0.82;
const VISION_MAX_BASE64 = 4 * 1024 * 1024; // 원본 3MB 한도 ≈ base64 4MB

/** 사진 → 최대 1280px JPEG data URL. 투명 PNG가 검게 나오지 않게 흰 바탕을 깐다. */
function canvasJpeg(imgEl, quality) {
  const nw = imgEl.naturalWidth || imgEl.width;
  const nh = imgEl.naturalHeight || imgEl.height;
  if (!nw || !nh) throw new Error('empty-image');
  const scale = Math.min(1, VISION_MAX_PX / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(imgEl, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

/** /api/analyze-food 요청 바디. 너무 크면 품질을 낮춰 한 번 더 줄인다. */
function imagePayload(imgEl) {
  let quality = VISION_QUALITY;
  let dataUrl = canvasJpeg(imgEl, quality);
  while (dataUrl.length > VISION_MAX_BASE64 && quality > 0.5) {
    quality = Math.round((quality - 0.12) * 100) / 100;
    dataUrl = canvasJpeg(imgEl, quality);
  }
  return { mimeType: 'image/jpeg', imageBase64: dataUrl.slice(dataUrl.indexOf(',') + 1) };
}

/* 응답 키 → 입력칸. 값이 있는 칸만 채우고, 손대면 강조를 지운다. */
const AI_FIELDS = {
  name: { id: 'f-name', label: '제품 이름' },
  brand: { id: 'f-brand', label: '브랜드' },
  servingG: { id: 'f-weight', label: '중량' },
  kcal: { id: 'f-kcal', label: '열량' },
  sodiumMg: { id: 'f-sodium', label: '나트륨' },
  sugarG: { id: 'f-sugar', label: '당류' },
  fatG: { id: 'f-fat', label: '지방' },
  carbsG: { id: 'f-carbs', label: '탄수화물' },
  proteinG: { id: 'f-protein', label: '단백질' },
};

/** 서버 오류 → 사용자가 다음에 할 일이 보이는 문장. */
function aiErrorText(status, data) {
  const code = data?.error;
  if (status === 503 || code === 'missing_api_key' || code === 'ai_unavailable') {
    return 'AI 사진 인식을 지금 쓸 수 없어요. 아래에 직접 적어도 카드를 만들 수 있어요.';
  }
  if (status === 429) {
    return data?.message || '잠깐 요청이 많았어요. 조금 뒤에 다시 시도해 주세요.';
  }
  if (status === 413) {
    return '사진이 너무 커요. 다시 찍거나 3MB 이하 사진으로 올려 주세요.';
  }
  if (status === 400) {
    return '사진을 읽지 못했어요. 밝은 곳에서 다시 찍어 주세요.';
  }
  if (status === 504) {
    return 'AI 응답이 늦어지고 있어요. 잠시 뒤 다시 시도하거나 아래에 직접 적어 주세요.';
  }
  return 'AI가 사진을 읽지 못했어요. 다시 시도하거나 아래에 직접 적어 주세요.';
}

/* ── 직접 입력 초안 ─────────────────────────────
   #/custom에서 카드(#/c)를 봤다가 뒤로 오거나, 다른 화면에 다녀와도
   적던 값과 사진이 그대로 남아 있게 브라우저 저장소에 보관한다.
   (등록을 마치거나 '입력 지우기'를 누르면 지운다) */
const CUSTOM_DRAFT_KEY = 'sokboyne.customDraft.v1';
const CUSTOM_DRAFT_FIELDS = ['name', 'brand', 'category', 'weight', 'kcal', 'sodium', 'sugar', 'fat', 'carbs', 'protein', 'ingredients'];

function readCustomDraft() {
  try {
    const raw = globalThis.localStorage?.getItem(CUSTOM_DRAFT_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') return null;
    return saved;
  } catch {
    return null;
  }
}

function writeCustomDraft(draft) {
  try {
    if (!draft) {
      globalThis.localStorage?.removeItem(CUSTOM_DRAFT_KEY);
      return;
    }
    globalThis.localStorage?.setItem(CUSTOM_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* 저장 공간이 부족하거나 막힌 환경이면 초안 없이도 그대로 동작한다 */
  }
}

function customDraftHasContent(draft) {
  if (!draft) return false;
  return CUSTOM_DRAFT_FIELDS.some((key) => String(draft[key] ?? '').trim() !== '') || Boolean(draft.photo);
}

/** 입력한 사진을 초안용으로 줄인다(저장 공간을 적게 쓰고, 미리보기·재인식에 충분한 크기) */
function shrinkPhotoForDraft(imgEl) {
  try {
    const nw = imgEl.naturalWidth || imgEl.width;
    const nh = imgEl.naturalHeight || imgEl.height;
    if (!nw || !nh) return imgEl.src || '';
    const scale = Math.min(1, 720 / Math.max(nw, nh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(nw * scale));
    canvas.height = Math.max(1, Math.round(nh * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(imgEl, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return '';
  }
}

/* ── 직접 입력 ───────────────────────────────── */
function renderCustomForm() {
  document.title = `직접 입력 — ${APP.name}`;
  app.innerHTML = `
    <header class="topbar">
      <button class="back-btn" id="back" aria-label="뒤로">‹</button>
      <span class="title">직접 입력해서 보기</span>
    </header>
    <form class="form" id="custom-form" novalidate>
      <div class="photo-zone">
        <button type="button" class="photo-btn" id="photo-btn">
          <span class="big">📷</span>
          <b>성분표 사진 찍기 / 올리기</b>
          <small>성분표나 제품 앞면을 찍으면 AI가 자동으로 숫자를 채워 드려요</small>
        </button>
        <input type="file" id="photo-input" accept="image/*" capture="environment" class="sr-only" />
        <input type="file" id="album-input" accept="image/*" class="sr-only" />
        <div class="photo-preview" id="photo-preview" hidden>
          <img id="photo-img" alt="성분표 미리보기" />
          <button type="button" class="remove" id="photo-remove" aria-label="사진 지우기">✕</button>
        </div>
        <p class="form-note" id="photo-hint" hidden>사진은 성분을 읽기 위해 AI(Google Gemini)로 전송돼요. 읽은 값은 아래에서 바로 고칠 수 있고, 사진은 저장하지 않아요.</p>
        <div class="ocr-box" id="ocr-box" hidden>
          <button type="button" class="ocr-btn" id="ocr-btn">✨ 사진에서 성분 자동 채우기</button>
          <p class="ocr-status" id="ocr-status" role="status" aria-live="polite" hidden></p>
        </div>
        <div class="ai-banner" id="ai-banner" role="status" aria-live="polite" hidden></div>
        <button type="button" class="chip" id="album-btn" style="margin-top:8px">앨범에서 고르기</button>
      </div>

      <div class="field">
        <label for="f-name">제품 이름</label>
        <input id="f-name" name="name" type="text" placeholder="예: 우리 집 과자" maxlength="40" required />
      </div>
      <div class="row-2">
        <div class="field">
          <label for="f-brand">브랜드 (선택)</label>
          <input id="f-brand" name="brand" type="text" placeholder="예: 농심" maxlength="20" />
        </div>
        <div class="field">
          <label for="f-cat">종류</label>
          <select id="f-cat" name="category">
            ${CATEGORIES.map((c) => `<option value="${c.key}">${c.name}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="dup-banner" id="dup-banner" hidden></div>
      <div class="row-2">
        <div class="field">
          <label for="f-weight">중량 (g 또는 ml)</label>
          <input id="f-weight" name="weight" type="number" inputmode="decimal" placeholder="75" min="1" max="5000" required />
        </div>
        <div class="field">
          <label for="f-kcal">열량 (kcal)</label>
          <input id="f-kcal" name="kcal" type="number" inputmode="numeric" placeholder="355" min="0" max="5000" />
        </div>
      </div>
      <div class="row-2">
        <div class="field">
          <label for="f-sodium">나트륨 (mg)</label>
          <input id="f-sodium" name="sodium" type="number" inputmode="decimal" placeholder="100" min="0" max="30000" required />
        </div>
        <div class="field">
          <label for="f-sugar">당류 (g)</label>
          <input id="f-sugar" name="sugar" type="number" inputmode="decimal" placeholder="12" min="0" max="1000" required />
        </div>
      </div>
      <div class="field">
        <label for="f-fat">지방 (g)</label>
        <input id="f-fat" name="fat" type="number" inputmode="decimal" placeholder="4.6" min="0" max="1000" required />
      </div>
      <div class="row-2">
        <div class="field">
          <label for="f-carbs">탄수화물 (g)</label>
          <input id="f-carbs" name="carbs" type="number" inputmode="decimal" placeholder="50" min="0" max="1000" />
        </div>
        <div class="field">
          <label for="f-protein">단백질 (g)</label>
          <input id="f-protein" name="protein" type="number" inputmode="decimal" placeholder="5" min="0" max="1000" />
        </div>
      </div>
      <div class="field">
        <label for="f-ing">원재료 (선택)</label>
        <textarea id="f-ing" name="ingredients" rows="2" placeholder="예: 옥수수, 설탕, 팜유, 정제소금"></textarea>
        <p class="hint">적지 않으면 종류에 맞는 기본 원재료로 쌓아요.</p>
      </div>
      <input type="hidden" id="ai-unit" name="unit" value="" />
      <button class="submit" type="submit">속보이네로 보기</button>
      <button type="button" class="draft-clear" id="draft-clear" hidden>입력 지우고 새로 쓰기</button>
      <div class="register-block">
        <button type="button" class="submit register" id="register-btn">${
          isAdminUser() ? '전체 목록에 바로 등록' : '속보이네에 등록하기'
        }</button>
        <p class="register-help">${
          isAdminUser()
            ? '관리자로 로그인되어 있어요. 누르면 확인 없이 전체 목록에 바로 공개돼요.'
            : '누르면 어드민 승인을 기다리는 등록 요청으로 들어가요. 확인 후 전체 목록에 공개돼요.'
        }</p>
        <p class="register-status" id="register-status" role="status" aria-live="polite" hidden></p>
      </div>
      <p class="form-note">입력한 값으로만 카드를 만들고, 위 등록 버튼을 누를 때만 저장돼요.</p>
    </form>
  `;

  app.querySelector('#back').addEventListener('click', goBack);

  const photoInput = app.querySelector('#photo-input');
  const albumInput = app.querySelector('#album-input');
  const preview = app.querySelector('#photo-preview');
  const img = app.querySelector('#photo-img');
  const hint = app.querySelector('#photo-hint');
  const ocrBox = app.querySelector('#ocr-box');
  const ocrBtn = app.querySelector('#ocr-btn');
  const ocrStatus = app.querySelector('#ocr-status');
  let ocrBusy = false;

  /* 적던 값을 보관·복원한다(등록을 마치면 지운다) */
  const formEl = app.querySelector('#custom-form');
  const saveDraft = () => {
    // 화면을 떠나며 폼이 사라진 뒤에 늦게 불리면 저장하지 않는다(초안을 지워 버리지 않게)
    if (!app.querySelector('#custom-form')) return;
    const draft = {};
    for (const key of CUSTOM_DRAFT_FIELDS) {
      const el = app.querySelector(`#f-${key === 'ingredients' ? 'ing' : key}`);
      if (el) draft[key] = el.value;
    }
    draft.unit = app.querySelector('#ai-unit')?.value ?? '';
    draft.photo = state.photoDataUrl || '';
    writeCustomDraft(customDraftHasContent(draft) ? draft : null);
    syncDraftClearButton();
  };
  let draftTimer = 0;
  const queueSaveDraft = () => {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(saveDraft, 150);
  };
  formEl.addEventListener('input', queueSaveDraft);
  formEl.addEventListener('change', queueSaveDraft);

  const draftClearBtn = app.querySelector('#draft-clear');
  const syncDraftClearButton = () => {
    if (draftClearBtn) draftClearBtn.hidden = !customDraftHasContent(readCustomDraft());
  };

  const restoreDraft = () => {
    const draft = readCustomDraft();
    if (!draft) return;
    for (const key of CUSTOM_DRAFT_FIELDS) {
      const el = app.querySelector(`#f-${key === 'ingredients' ? 'ing' : key}`);
      if (el && draft[key] != null) el.value = String(draft[key]);
    }
    if (draft.unit === 'ml' || draft.unit === 'g') app.querySelector('#ai-unit').value = draft.unit;
    if (draft.photo) {
      state.photoDataUrl = draft.photo;
      img.src = draft.photo;
      preview.hidden = false;
      hint.hidden = false;
      ocrBox.hidden = false;
      ocrBtn.textContent = '✨ 사진에서 성분 다시 채우기';
    }
    syncDraftClearButton();
    if (draft.name || draft.brand) setTimeout(() => queueDuplicateCheck(), 0);
  };

  restoreDraft();

  draftClearBtn?.addEventListener('click', () => {
    writeCustomDraft(null);
    state.photoDataUrl = null;
    state.custom = null;
    app.querySelector('#custom-form')?.reset?.();
    for (const key of CUSTOM_DRAFT_FIELDS) {
      const el = app.querySelector(`#f-${key === 'ingredients' ? 'ing' : key}`);
      if (el) el.value = '';
    }
    app.querySelector('#ai-unit').value = '';
    img.removeAttribute('src');
    preview.hidden = true;
    hint.hidden = true;
    ocrBox.hidden = true;
    ocrStatus.hidden = true;
    app.querySelector('#ai-banner').hidden = true;
    app.querySelector('#dup-banner').hidden = true;
    photoInput.value = '';
    albumInput.value = '';
    syncDraftClearButton();
    showToast('입력한 값을 지웠어요.');
  });

  /* 한도(429)·과부하(503)에 걸리면 서버가 준 Retry-After만큼 버튼을 잠근다.
     ‘다시 시도’를 연타해 한도를 더 빨리 태우는 일을 막는다. */
  const VISION_COOLDOWN_MIN_S = 30;
  const VISION_COOLDOWN_MAX_S = 60;
  let cooldownUntil = 0;
  let cooldownTimer = null;
  const cooldownLeft = () => Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
  const stopCooldown = () => {
    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = null;
    cooldownUntil = 0;
  };
  const startCooldown = (seconds) => {
    const asked = Math.round(Number(seconds)) || 45;
    const sec = Math.min(VISION_COOLDOWN_MAX_S, Math.max(VISION_COOLDOWN_MIN_S, asked));
    cooldownUntil = Date.now() + sec * 1000;
    if (cooldownTimer) clearInterval(cooldownTimer);
    const tick = () => {
      const left = cooldownLeft();
      if (left <= 0) {
        if (cooldownTimer) clearInterval(cooldownTimer);
        cooldownTimer = null;
        ocrBtn.disabled = false;
        ocrBtn.textContent = '다시 시도';
        return;
      }
      ocrBtn.disabled = true;
      ocrBtn.textContent = `다시 시도 (${left}초)`;
    };
    tick();
    cooldownTimer = setInterval(tick, 1000);
    return sec;
  };

  const setOcrStatus = (msg, kind = 'info') => {
    ocrStatus.hidden = false;
    ocrStatus.textContent = msg;
    ocrStatus.className = `ocr-status${kind === 'error' ? ' error' : kind === 'busy' ? ' busy' : ''}`;
  };

  app.querySelector('#photo-btn').addEventListener('click', () => photoInput.click());
  app.querySelector('#album-btn').addEventListener('click', () => albumInput.click());

  const loadPhoto = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      stopCooldown();
      state.photoDataUrl = reader.result;
      img.src = reader.result;
      // 초안에는 줄인 사진을 저장한다(원본 그대로면 저장 공간을 크게 차지한다)
      if (img.complete) queueSaveDraft();
      else img.addEventListener('load', () => queueSaveDraft(), { once: true });
      preview.hidden = false;
      hint.hidden = false;
      ocrBox.hidden = false;
      ocrStatus.hidden = true;
      app.querySelector('#ai-banner').hidden = true;
      ocrBtn.disabled = false;
      ocrBtn.textContent = '✨ 사진에서 성분 자동 채우기';
      runVision(); // 사진을 고르면 바로 읽는다. 버튼으로 다시 시도할 수 있다.
    };
    reader.readAsDataURL(file);
  };

  photoInput.addEventListener('change', (e) => loadPhoto(e.target.files?.[0]));
  albumInput.addEventListener('change', (e) => loadPhoto(e.target.files?.[0]));
  app.querySelector('#photo-remove').addEventListener('click', () => {
    stopCooldown();
    ocrBtn.disabled = false;
    ocrBtn.textContent = '✨ 사진에서 성분 자동 채우기';
    state.photoDataUrl = null;
    preview.hidden = true;
    hint.hidden = true;
    ocrBox.hidden = true;
    ocrStatus.hidden = true;
    app.querySelector('#ai-banner').hidden = true;
    app.querySelector('#ai-unit').value = '';
    img.removeAttribute('src');
    photoInput.value = '';
    albumInput.value = '';
    saveDraft();
  });

  // 인식된 값은 바로 수정할 수 있게 칸에만 넣고, 손대면 강조를 지운다.
  const fillFromAi = (result) => {
    let filled = 0;
    for (const [key, field] of Object.entries(AI_FIELDS)) {
      const value = result[key];
      if (value == null || value === '') continue;
      const input = app.querySelector(`#${field.id}`);
      if (!input) continue;
      // 사용자가 직접 적어 둔 칸은 건드리지 않는다(AI가 채운 칸은 새 값으로 갱신).
      if (input.value.trim() && !input.classList.contains('ocr-filled')) continue;
      input.value = String(value);
      input.classList.add('ocr-filled');
      input.addEventListener('input', () => input.classList.remove('ocr-filled'), { once: true });
      filled++;
    }

    // ml 제품(음료·키즈 음료)이 g으로 표시되지 않게 단위를 기억해 둔다.
    if (result.unit === 'ml' || result.unit === 'g') {
      const unitInput = app.querySelector('#ai-unit');
      if (unitInput) unitInput.value = result.unit;
    }

    const cat = app.querySelector('#f-cat');
    if (cat && result.category && CATEGORIES.some((c) => c.key === result.category)) {
      cat.value = result.category;
      cat.classList.add('ocr-filled');
      cat.addEventListener('change', () => cat.classList.remove('ocr-filled'), { once: true });
    } else if (cat && result.unit === 'ml' && cat.value === 'snack') {
      cat.value = 'drink';
      cat.classList.add('ocr-filled');
      cat.addEventListener('change', () => cat.classList.remove('ocr-filled'), { once: true });
    }

    const ing = app.querySelector('#f-ing');
    if (ing && Array.isArray(result.ingredients) && result.ingredients.length) {
      if (!ing.value.trim() || ing.classList.contains('ocr-filled')) {
        ing.value = result.ingredients.join(', ');
        ing.classList.add('ocr-filled');
        ing.addEventListener('input', () => ing.classList.remove('ocr-filled'), { once: true });
        filled++;
      }
    }
    // AI가 채운 이름으로 이미 등록된 제품인지 바로 확인
    queueDuplicateCheck();
    return filled;
  };

  // 앞면 제품명으로 찾아 채운 값은 포장지와 다를 수 있어서 따로 알려 준다.
  const showAiBanner = (result) => {
    const banner = app.querySelector('#ai-banner');
    if (!banner) return;
    if (result.mode !== 'product_lookup' && result.estimated !== true) {
      banner.hidden = true;
      return;
    }
    let msg =
      result.mode === 'product_lookup'
        ? '앞면 제품명으로 성분을 찾아 채웠어요. 실제 포장지 숫자와 다른 부분이 있으면 아래에서 바로 수정해 주세요.'
        : '사진만으로 추정해 채운 값이 있어요. 실제 포장지 숫자와 다른 부분이 있으면 아래에서 바로 수정해 주세요.';
    if (result.note) msg += ` 참고: ${result.note}`;
    banner.textContent = msg;
    banner.hidden = false;
  };

  const runVision = async () => {
    if (ocrBusy || !img.src) return;
    if (cooldownLeft() > 0) return; // 한도 대기 중에는 다시 부르지 않는다
    ocrBusy = true;
    ocrBtn.disabled = true;
    ocrBtn.textContent = '사진 읽는 중...';
    app.querySelector('#ai-banner').hidden = true;
    setOcrStatus('AI가 사진에서 성분을 찾는 중이에요... (보통 2~3초)', 'busy');
    const started = Date.now();

    try {
      if (img.decode) {
        try {
          await img.decode();
        } catch {
          /* 이미 로드된 사진이면 그냥 진행 */
        }
      }
      const payload = imagePayload(img);
      let res;
      try {
        res = await fetch('/api/analyze-food', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {
        throw new Error('AI 서버에 연결하지 못했어요. 인터넷 연결을 확인하거나 아래에 직접 적어 주세요.');
      }

      let data = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      if (!res.ok || !data || data.ok === false) {
        const headerRetry = Number(res.headers?.get?.('retry-after')) || 0;
        const err = new Error(aiErrorText(res.status, data));
        err.status = res.status;
        err.retryAfter = Number(data?.retryAfter) || headerRetry || 0;
        throw err;
      }

      const filled = fillFromAi(data);
      showAiBanner(data);
      const sec = ((Date.now() - started) / 1000).toFixed(1);
      if (filled === 0) {
        setOcrStatus(
          '사진에서 성분을 찾지 못했어요. 성분표가 잘 보이게 다시 찍거나, 아래에 직접 적어 주세요.',
          'error',
        );
        ocrBtn.textContent = '다시 인식하기';
      } else {
        let msg = `${sec}초 만에 ${filled}개 항목을 채웠어요. 틀린 숫자가 없는지 확인하고 카드를 만들어 보세요!`;
        const gaps = ['name', 'servingG', 'sodiumMg', 'fatG'].filter((k) => data[k] == null);
        if (gaps.length) msg += ` ${gaps.map((k) => AI_FIELDS[k].label).join('·')}은(는) 직접 채워 주세요.`;
        setOcrStatus(msg, 'ok');
        ocrBtn.textContent = '다시 인식하기';
      }
    } catch (err) {
      console.warn('[analyze-food] failed', err?.message || err);
      const message =
        err?.message || 'AI가 사진을 읽지 못했어요. 다시 시도하거나 아래에 직접 적어 주세요.';
      // 한도(429)·과부하(503)·Retry-After가 있으면 버튼을 잠그고 남은 초를 보여 준다.
      const needsCooldown = err?.status === 429 || err?.status === 503 || Number(err?.retryAfter) > 0;
      if (needsCooldown) {
        const sec = startCooldown(err.retryAfter);
        setOcrStatus(`${message} ${sec}초 뒤에 다시 시도할 수 있어요.`, 'error');
      } else {
        setOcrStatus(message, 'error');
        ocrBtn.textContent = '다시 시도';
      }
    } finally {
      ocrBusy = false;
      ocrBtn.disabled = cooldownLeft() > 0;
    }
  };

  ocrBtn.addEventListener('click', runVision);

  /** 폼에 적힌 값 → 제품 객체 (카드 보기·등록에서 같이 쓴다) */
  const readCustomProduct = () => {
    const f = app.querySelector('#custom-form');
    if (!f) return null;
    const name = f.name.value.trim();
    const weight = parseFloat(f.weight.value);
    const sodium = parseFloat(f.sodium.value);
    const sugar = parseFloat(f.sugar.value);
    const fat = parseFloat(f.fat.value);
    if (!name) throw new Error('제품 이름을 적어 주세요.');
    if (!(weight > 0)) throw new Error('중량을 숫자로 적어 주세요.');
    if ([sodium, sugar, fat].some((v) => !Number.isFinite(v) || v < 0)) {
      throw new Error('나트륨·당류·지방을 숫자로 적어 주세요.');
    }
    const kcalRaw = parseFloat(f.kcal.value);
    const carbsRaw = parseFloat(f.carbs.value);
    const proteinRaw = parseFloat(f.protein.value);
    const optional = (v) => (Number.isFinite(v) && v >= 0 ? v : '');
    return {
      id: 'custom',
      name,
      brand: f.brand.value.trim(),
      category: f.category.value,
      unit: f.unit.value === 'ml' || f.category.value === 'drink' ? 'ml' : 'g',
      weight,
      kcal: Number.isFinite(kcalRaw) ? kcalRaw : null,
      sodium,
      sugar,
      fat,
      carbs: optional(carbsRaw),
      protein: optional(proteinRaw),
      ingredients: f.ingredients.value
        .split(/[,·\n]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, SUBMISSION_LIMITS.ingredientsMax),
      note: '',
    };
  };

  app.querySelector('#custom-form').addEventListener('submit', (e) => {
    e.preventDefault();
    let product;
    try {
      product = readCustomProduct();
    } catch (err) {
      return showToast(err.message);
    }
    state.custom = product;
    state.altOpen = false;
    location.hash = '#/c';
  });

  /* ── 이미 등록된 제품인지 확인 + 등록 ─────────── */
  const dupBanner = app.querySelector('#dup-banner');
  const registerBtn = app.querySelector('#register-btn');
  const registerStatus = app.querySelector('#register-status');
  const dupState = { matches: [], forced: false };

  const renderDupBanner = () => {
    if (!dupBanner) return;
    const matches = dupState.matches;
    if (!matches.length) {
      dupBanner.hidden = true;
      dupBanner.innerHTML = '';
      return;
    }
    dupBanner.innerHTML = `
      ${duplicateBannerHtml(matches)}
      <p class="dup-note">용량·맛이 다른 별개 제품이라면 새 제품으로 등록할 수 있어요.${
        dupState.forced ? ' (새 제품으로 등록할게요)' : ''
      }</p>
      <button type="button" class="dup-force" id="dup-force">${
        dupState.forced ? '기존 제품 먼저 볼까요?' : '그래도 새 제품으로 등록하기'
      }</button>
    `;
    dupBanner.hidden = false;
    bindDuplicateCards(dupBanner);
    dupBanner.querySelector('#dup-force')?.addEventListener('click', () => {
      dupState.forced = !dupState.forced;
      renderDupBanner();
      syncRegisterState();
    });
  };

  const syncRegisterState = () => {
    if (!registerBtn) return;
    registerBtn.disabled = dupState.matches.length > 0 && !dupState.forced;
  };

  const refreshDuplicates = () => {
    const name = app.querySelector('#f-name')?.value ?? '';
    const brand = app.querySelector('#f-brand')?.value ?? '';
    dupState.matches = findCatalogDuplicates({ name, brand }, listProducts());
    dupState.forced = false;
    renderDupBanner();
    syncRegisterState();
  };

  let dupTimer = 0;
  const queueDuplicateCheck = () => {
    clearTimeout(dupTimer);
    dupTimer = setTimeout(refreshDuplicates, 180);
  };
  app.querySelector('#f-name').addEventListener('input', queueDuplicateCheck);
  app.querySelector('#f-brand').addEventListener('input', queueDuplicateCheck);
  // AI가 값을 채우면 input 이벤트가 없으니 직접 한 번 확인한다
  app.querySelector('#ocr-btn').addEventListener('click', () => setTimeout(refreshDuplicates, 4000));

  const submitRegistration = async () => {
    let product;
    try {
      product = readCustomProduct();
    } catch (err) {
      return showToast(err.message);
    }
    const dupes = findCatalogDuplicates(product, listProducts());
    if (dupes.length && !dupState.forced) {
      dupState.matches = dupes;
      renderDupBanner();
      syncRegisterState();
      dupBanner?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return showToast('이미 등록된 제품이 있어요. 아래에서 기존 제품을 확인해 주세요.');
    }

    registerBtn.disabled = true;
    const label = registerBtn.textContent;
    registerBtn.textContent = isAdminUser() ? '등록 중...' : '보내는 중...';
    try {
      const result = await registerProduct(product, { force: true });
      if (result.status === 'invalid') {
        showToast(result.message);
        registerBtn.disabled = false;
        registerBtn.textContent = label;
        return;
      }
      if (result.status === 'approved') {
        writeCustomDraft(null);
        state.photoDataUrl = null;
        showToast('전체 목록에 등록했어요. 상세 화면으로 이동할게요.');
        state.custom = result.product;
        location.hash = `#/p/${encodeURIComponent(result.product.id)}`;
        return;
      }
      writeCustomDraft(null);
      state.photoDataUrl = null;
      if (registerStatus) {
        registerStatus.hidden = false;
        registerStatus.textContent = '어드민 승인 대기 데이터로 등록됐어요! 확인 후 전체 목록에 공개됩니다.';
      }
      showToast('어드민 승인 대기 데이터로 등록됐어요!');
      registerBtn.textContent = '등록 요청 접수됨 ✓';
    } catch (err) {
      showToast(friendlyMessage(err));
      registerBtn.disabled = false;
      registerBtn.textContent = label;
    }
  };

  registerBtn?.addEventListener('click', submitRegistration);
}

/* ── 이미 등록된 제품 안내 ─────────────────── */
/** 같은/비슷한 카탈로그 제품 카드 목록 (누르면 그 제품 상세로) */
function duplicateBannerHtml(matches) {
  const exact = matches.some((m) => m.kind === 'exact');
  const rows = matches
    .map(({ product: item }) => {
      const cat = CATEGORIES.find((c) => c.key === item.category);
      return `<button type="button" class="dup-card" data-dup-id="${esc(item.id)}">
        <span class="dup-card-main">
          <b>${esc(item.name)}</b>
          <em>${esc(item.brand || '제조사 미상')} · ${cat ? esc(cat.name) : esc(item.category)} · ${fmtAmount(item.weight)}${item.unit}</em>
          <span class="dup-vals">${Math.round(item.kcal)} kcal · 당 ${fmtAmount(item.sugar)}g · 나트륨 ${fmtAmount(item.sodium)}mg</span>
        </span>
        <span class="dup-go">보기 ›</span>
      </button>`;
    })
    .join('');
  return `
    <div class="dup-head">${exact ? '이미 속보이네에 등록된 제품이 있어요' : '이미 속보이네에 비슷한 제품이 있어요'}</div>
    <div class="dup-list">${rows}</div>`;
}

/** 배너 안의 카드들을 눌렀을 때 그 제품 상세로 이동하게 붙인다 */
function bindDuplicateCards(root) {
  root.querySelectorAll('[data-dup-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      location.hash = `#/p/${encodeURIComponent(btn.dataset.dupId)}`;
    });
  });
}

/* ── 제품 등록: 관리자는 바로 공개, 일반 유저는 어드민 승인 대기 ─── */
/** 카탈로그에 없는 id(슬러그) 만들기 */
function uniqueCatalogId(name) {
  const base = slugify(name) || `submitted-${Date.now()}`;
  const taken = new Set([...listProducts().map((p) => p.id), ...admin.products.map((p) => p.id)]);
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/**
 * #/custom에서 만든 제품을 카탈로그로 보낸다.
 * @param {object} product
 * @param {{force?:boolean}} [options] 이미 있는 제품이어도 등록할지
 * @returns {Promise<{status:'approved'|'pending'|'duplicate'|'invalid', duplicates?:Array, product?:object, message?:string}>}
 */
async function registerProduct(product, { force = false } = {}) {
  const duplicates = findCatalogDuplicates(product, listProducts());
  if (duplicates.length && !force) return { status: 'duplicate', duplicates };

  const { ok, errors, payload } = buildSubmissionPayload(product, { nickname: myName() });
  if (!ok) return { status: 'invalid', message: Object.values(errors)[0] };

  if (isAdminUser()) {
    const session = await currentSession();
    if (!session?.accessToken) throw new BoardError('login', SESSION_ERROR);
    const id = uniqueCatalogId(payload.name);
    const saved = await boardApi.createProduct(productToRow({ ...payload, id, bulk: [] }), {
      accessToken: session.accessToken,
    });
    const row = rowToProduct(saved);
    upsertProduct(row);
    return { status: 'approved', product: row };
  }

  const submission = await boardApi.submitPendingProduct(payload, {
    accessToken: authState.session?.accessToken,
  });
  return { status: 'pending', submission };
}

/** 직접 입력 카드(#/c) 아래의 등록 버튼 */
function setupCustomRegistration(product) {
  const btn = app.querySelector('#register-detail');
  if (!btn) return;
  const status = app.querySelector('#register-detail-status');
  let forced = false;

  bindDuplicateCards(app);
  app.querySelector('#register-force')?.addEventListener('click', () => {
    forced = true;
    btn.disabled = false;
    app.querySelector('#register-force')?.remove();
    showToast('그래도 새 제품으로 등록할 수 있어요.');
  });

  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = isAdminUser() ? '등록 중...' : '보내는 중...';
    try {
      const result = await registerProduct(product, { force: forced });
      if (result.status === 'invalid') {
        showToast(result.message);
        btn.disabled = false;
        btn.textContent = label;
        return;
      }
      if (result.status === 'duplicate') {
        showToast('이미 등록된 제품이 있어요. 위에서 기존 제품을 확인해 주세요.');
        btn.disabled = false;
        btn.textContent = label;
        return;
      }
      if (result.status === 'approved') {
        writeCustomDraft(null);
        state.photoDataUrl = null;
        showToast('전체 목록에 등록했어요.');
        location.hash = `#/p/${encodeURIComponent(result.product.id)}`;
        return;
      }
      if (status) {
        status.hidden = false;
        status.textContent = '어드민 승인 대기 데이터로 등록됐어요! 확인 후 전체 목록에 공개됩니다.';
      }
      showToast('어드민 승인 대기 데이터로 등록됐어요!');
      btn.textContent = '등록 요청 접수됨 ✓';
    } catch (err) {
      showToast(friendlyMessage(err));
      btn.disabled = false;
      btn.textContent = label;
    }
  });
}

/**
 * 같은 내용이 30초 안에 또 올라오는 것을 막는다(버튼 연타·새로고침 뒤 재전송).
 * 글을 보내기 전에 기록하고, 실패하면 지운다.
 */
const recentPosts = { feedback: { sig: '', at: 0 }, comment: { sig: '', at: 0 } };
function isDuplicatePost(kind, signature) {
  const now = Date.now();
  const last = recentPosts[kind];
  if (last.sig === signature && now - last.at < 30000) return true;
  recentPosts[kind] = { sig: signature, at: now };
  return false;
}
function clearDuplicatePost(kind) {
  recentPosts[kind] = { sig: '', at: 0 };
}

/* ── 제품별 댓글 ─────────────────────────────── */
const isMyComment = (row) => Boolean(row?.user_id && row.user_id === authState.session?.user?.id);

function commentItem(row, { highlight = false, mine = false } = {}) {
  const li = document.createElement('li');
  li.className = `comment${highlight ? ' new' : ''}`;
  if (row.id) li.dataset.id = String(row.id);

  const top = document.createElement('div');
  top.className = 'comment-top';
  const nick = document.createElement('b');
  nick.textContent = row.nickname || '익명';
  const time = document.createElement('time');
  if (row.created_at) {
    time.dateTime = row.created_at;
    time.title = new Date(row.created_at).toLocaleString('ko-KR');
  }
  time.textContent = relativeTime(row.created_at);
  top.append(nick, time);

  if (mine) {
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'comment-del';
    del.dataset.deleteId = String(row.id);
    del.textContent = '삭제';
    del.setAttribute('aria-label', `${row.nickname || '내'} 댓글 삭제`);
    top.appendChild(del);
  }

  const body = document.createElement('p');
  body.className = 'comment-body';
  body.textContent = row.body || '';

  li.append(top, body);
  return li;
}

function setupComments(productId) {
  const form = app.querySelector('#comment-form');
  const bodyInput = app.querySelector('#cm-body');
  const errEl = app.querySelector('#cm-error');
  const listEl = app.querySelector('#comment-list');
  const counter = app.querySelector('#cm-counter');
  const submitBtn = app.querySelector('#cm-submit');
  const totalEl = app.querySelector('#comments-total');
  if (!listEl) return;

  const token = ++commentsToken;
  const alive = () => token === commentsToken;
  let items = [];
  let busy = false;
  let deleting = false;

  // 비로그인 안내의 로그인 버튼 / 로그인한 사람의 '닉네임 변경' 링크
  app.querySelector('#comment-login')?.addEventListener('click', () => openLoginSheet());
  app.querySelector('#nick-edit')?.addEventListener('click', () => openProfileSheet());

  const setEmpty = (text, { retry = false } = {}) => {
    listEl.innerHTML = '';
    const li = document.createElement('li');
    li.className = 'comment-empty';
    const p = document.createElement('p');
    p.textContent = text;
    li.appendChild(p);
    if (retry) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'retry-btn';
      btn.textContent = '다시 불러오기';
      btn.addEventListener('click', () => load());
      li.appendChild(btn);
    }
    listEl.appendChild(li);
  };

  const renderList = (highlightId = '') => {
    if (!alive()) return;
    totalEl.textContent = items.length ? `${items.length}개` : '';
    listEl.innerHTML = '';
    if (!items.length) {
      setEmpty('아직 댓글이 없어요. 첫 번째 한마디를 남겨 보세요.');
      return;
    }
    for (const row of items) {
      listEl.appendChild(commentItem(row, { highlight: String(row.id) === String(highlightId), mine: isMyComment(row) }));
    }
  };

  async function load() {
    if (!alive()) return;
    listEl.innerHTML = '';
    const sk = document.createElement('li');
    sk.className = 'comment-skeleton';
    sk.innerHTML = '<span></span><span></span>';
    listEl.appendChild(sk);
    try {
      const rows = await boardApi.listComments(productId);
      if (!alive()) return;
      items = sortOldestFirst(rows);
      renderList();
    } catch (err) {
      if (!alive()) return;
      totalEl.textContent = '';
      setEmpty(`${friendlyMessage(err)}`, { retry: true });
    }
  }

  // 내 댓글 [삭제] — RLS가 본인 댓글만 지우게 하고, 지워졌는지까지 확인한다
  listEl.addEventListener('click', async (event) => {
    const btn = event.target.closest?.('[data-delete-id]');
    if (!btn || !alive() || deleting) return;
    const id = btn.dataset.deleteId;
    deleting = true;
    btn.disabled = true;
    try {
      const session = await currentSession();
      if (!session?.accessToken) {
        openLoginSheet(SESSION_ERROR);
        return;
      }
      const removed = await boardApi.deleteComment(id, { accessToken: session.accessToken });
      if (!alive()) return;
      if (!removed) {
        showToast('이미 지워졌거나 내 댓글이 아니에요.');
        await load();
        return;
      }
      items = items.filter((row) => String(row.id) !== String(id));
      renderList();
      changeCommentCount(productId, -1);
      showToast('댓글을 지웠어요.');
    } catch (err) {
      if (!alive()) return;
      if (err instanceof BoardError && err.kind === 'auth') {
        openLoginSheet(SESSION_ERROR);
        return;
      }
      if (errEl) {
        errEl.hidden = false;
        errEl.textContent = commentErrorMessage(err);
      }
    } finally {
      deleting = false;
      if (btn.isConnected) btn.disabled = false;
    }
  });

  // 입력 폼은 로그인했을 때만 있다. 비로그인이면 목록만 읽는다.
  if (form && bodyInput && counter && submitBtn && errEl) {
    bodyInput.addEventListener('input', () => {
      counter.textContent = `${countChars(bodyInput.value)}/${COMMENT_LIMITS.bodyMax}`;
      bodyInput.classList.remove('invalid');
      bodyInput.removeAttribute('aria-invalid');
      errEl.hidden = true;
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (busy) return;
      const check = validateComment({ productId, nickname: myName(), body: bodyInput.value });
      if (!check.ok) {
        errEl.hidden = false;
        errEl.textContent = check.errors.body || check.errors.nickname || '내용을 확인해 주세요.';
        bodyInput.classList.add('invalid');
        bodyInput.setAttribute('aria-invalid', 'true');
        bodyInput.focus();
        return;
      }

      busy = true;
      submitBtn.disabled = true;
      submitBtn.textContent = '남기는 중...';
      errEl.hidden = true;
      if (isDuplicatePost('comment', `${check.value.productId}|${check.value.body}`)) {
        busy = false;
        submitBtn.disabled = false;
        submitBtn.textContent = '댓글 남기기';
        errEl.hidden = false;
        errEl.textContent = '방금 같은 댓글을 남겼어요. 잠시 뒤 다시 시도해 주세요.';
        return;
      }
      try {
        const session = await currentSession();
        if (!session?.user?.id) {
          openLoginSheet(SESSION_ERROR);
          return;
        }
        const row = await boardApi.createComment(
          { ...check.value, nickname: myName(), userId: session.user.id },
          { accessToken: session.accessToken },
        );
        if (!alive()) return;
        items = sortOldestFirst([...items, row]);
        renderList(row.id);
        changeCommentCount(productId, 1);
        rememberNickname(myName());
        bodyInput.value = '';
        counter.textContent = `0/${COMMENT_LIMITS.bodyMax}`;
        const created = listEl.querySelector(`[data-id="${row.id}"]`);
        created?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        showToast('댓글을 남겼어요.');
      } catch (err) {
        if (!alive()) return;
        clearDuplicatePost('comment');
        if (err instanceof BoardError && err.kind === 'auth') {
          openLoginSheet(SESSION_ERROR);
          return;
        }
        errEl.hidden = false;
        errEl.textContent = commentErrorMessage(err);
      } finally {
        busy = false;
        if (alive() && submitBtn.isConnected) {
          submitBtn.disabled = false;
          submitBtn.textContent = '댓글 남기기';
        }
      }
    });
  }

  load();
}

/* ── 제안·제보 게시판 ───────────────────────── */
const BOARD_PAGE_SIZE = 50;

function boardTag(row) {
  const tag = document.createElement('span');
  tag.className = `tag tag-${isBoardCategory(row.category) ? row.category : 'etc'}`;
  tag.textContent = `${categoryEmoji(row.category)} ${categoryName(row.category)}`;
  return tag;
}

function boardCard(row) {
  const li = document.createElement('li');
  li.className = 'post';

  const top = document.createElement('div');
  top.className = 'post-top';
  const status = document.createElement('span');
  status.className = `status ${row.status === 'done' ? 'done' : 'open'}`;
  status.textContent = statusLabel(row.status);
  top.append(boardTag(row), status);

  const title = document.createElement('h3');
  title.className = 'post-title';
  title.textContent = row.title || '(제목 없음)';

  const body = document.createElement('p');
  body.className = 'post-body';
  body.textContent = row.body || '';

  const meta = document.createElement('div');
  meta.className = 'post-meta';
  const nick = document.createElement('b');
  nick.textContent = row.nickname || '익명';
  const time = document.createElement('time');
  if (row.created_at) {
    time.dateTime = row.created_at;
    time.title = new Date(row.created_at).toLocaleString('ko-KR');
  }
  time.textContent = relativeTime(row.created_at);
  meta.append(nick, document.createTextNode(' · '), time);

  li.append(top, title, body, meta);
  return li;
}

function boardSkeleton() {
  const li = document.createElement('li');
  li.className = 'post skeleton-card';
  li.innerHTML =
    '<span class="sk sk-tag"></span><span class="sk sk-title"></span><span class="sk sk-line"></span><span class="sk sk-line short"></span>';
  return li;
}

function boardStatePanel({ title, detail, actionLabel, onAction }) {
  const li = document.createElement('li');
  li.className = 'board-state';
  const p = document.createElement('p');
  const strong = document.createElement('b');
  strong.textContent = title;
  p.appendChild(strong);
  if (detail) {
    const span = document.createElement('span');
    span.textContent = detail;
    p.appendChild(span);
  }
  li.appendChild(p);
  if (actionLabel) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'retry-btn';
    btn.textContent = actionLabel;
    btn.addEventListener('click', onAction);
    li.appendChild(btn);
  }
  return li;
}

function renderBoardList() {
  const listEl = app.querySelector('#board-list');
  if (!listEl) return;
  const countEl = app.querySelector('#board-count');
  if (countEl) countEl.textContent = board.items.length ? `${board.items.length}건` : '';
  listEl.innerHTML = '';

  if (board.loading && !board.items.length) {
    for (let i = 0; i < 3; i++) listEl.appendChild(boardSkeleton());
    return;
  }
  if (board.error && !board.items.length) {
    listEl.appendChild(
      boardStatePanel({
        title: '글을 불러오지 못했어요.',
        detail: board.error,
        actionLabel: '다시 불러오기',
        onAction: () => loadBoard(),
      }),
    );
    return;
  }
  if (!board.items.length) {
    listEl.appendChild(
      boardStatePanel({
        title: '아직 남겨진 글이 없어요.',
        detail: '위의 ‘글 남기기’로 첫 번째 제안을 남겨 주시면 이 자리에 보여 드려요.',
      }),
    );
    return;
  }
  if (board.error) {
    // 이미 받아 둔 글이 있으면 목록은 그대로 두고, 새로 고치지 못했다는 것만 알린다
    const banner = document.createElement('li');
    banner.className = 'board-banner';
    const text = document.createElement('span');
    text.textContent = '새 글을 불러오지 못했어요.';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'banner-retry';
    btn.textContent = '다시 불러오기';
    btn.addEventListener('click', () => loadBoard());
    banner.append(text, btn);
    listEl.appendChild(banner);
  }
  for (const row of board.items) listEl.appendChild(boardCard(row));
  if (board.items.length >= BOARD_PAGE_SIZE) {
    const note = document.createElement('li');
    note.className = 'board-note';
    note.textContent = `최근 ${BOARD_PAGE_SIZE}건까지 보여 드려요.`;
    listEl.appendChild(note);
  }
}

async function loadBoard() {
  const token = ++board.token;
  board.loading = true;
  board.error = '';
  renderBoardList();
  try {
    const rows = await boardApi.listFeedback({ category: board.category, limit: BOARD_PAGE_SIZE });
    if (token !== board.token) return;
    board.items = sortNewestFirst(filterFeedback(rows, board.category));
    board.loaded = true;
  } catch (err) {
    if (token !== board.token) return;
    board.error = friendlyMessage(err);
  } finally {
    if (token === board.token) {
      board.loading = false;
      renderBoardList();
    }
  }
}

function replaceBoardHash() {
  const target = board.category === 'all' ? '#/board' : `#/board/${board.category}`;
  if (location.hash !== target) {
    try {
      history.replaceState(null, '', target);
    } catch {
      /* 해시만 바꾸는 replaceState가 막힌 환경이면 주소는 그대로 둔다 */
    }
  }
}

function renderBoard() {
  document.title = `제안·제보 — ${APP.name}`;
  const chipList = [{ key: 'all', name: '전체' }, ...BOARD_CATEGORIES];

  app.innerHTML = `
    <header class="topbar">
      <button class="back-btn" id="back" aria-label="뒤로">‹</button>
      <span class="title">제안·제보</span>
      <span class="topbar-note" id="board-count"></span>
    </header>
    <p class="board-intro">목록에 없는 간식, 성분표가 실제와 다른 점, 있으면 좋겠는 기능을 남겨 주세요. 로그인 없이 익명으로 쓸 수 있어요.</p>
    <nav class="chips board-chips" aria-label="제보 분류">
      ${chipList
        .map(
          (c) =>
            `<button class="chip" data-board-cat="${c.key}" aria-pressed="${board.category === c.key}">${
              c.key === 'all' ? '전체' : `${categoryEmoji(c.key)} ${c.short ?? c.name}`
            }</button>`,
        )
        .join('')}
    </nav>
    <div class="board-tools">
      <button class="write-btn" id="write-toggle" aria-expanded="${board.formOpen}" aria-controls="board-form-wrap">
        <span aria-hidden="true">✍️</span><span>${board.formOpen ? '글쓰기 닫기' : '글 남기기'}</span>
      </button>
    </div>
    <section class="board-form-wrap" id="board-form-wrap" ${board.formOpen ? '' : 'hidden'}>
      <form class="board-form" id="board-form" novalidate>
        <div class="field">
          <label for="b-cat">분류</label>
          <select id="b-cat">
            ${BOARD_CATEGORIES.map((c) => `<option value="${c.key}">${c.emoji} ${c.name}</option>`).join('')}
          </select>
          <p class="field-error" id="e-cat" hidden></p>
        </div>
        <div class="field">
          <label for="b-title">제목 <span class="counter" id="c-title">0/${FEEDBACK_LIMITS.titleMax}</span></label>
          <input id="b-title" type="text" maxlength="${FEEDBACK_LIMITS.titleMax}" placeholder="예: 오리온 초코파이도 추가해 주세요" autocomplete="off" />
          <p class="field-error" id="e-title" hidden></p>
        </div>
        <div class="field">
          <label for="b-body">내용 <span class="counter" id="c-body">0/${FEEDBACK_LIMITS.bodyMax}</span></label>
          <textarea id="b-body" rows="4" maxlength="${FEEDBACK_LIMITS.bodyMax}" placeholder="어떤 제품인지, 어디서 보셨는지 적어 주시면 큰 도움이 돼요."></textarea>
          <p class="field-error" id="e-body" hidden></p>
        </div>
        <div class="field">
          <label for="b-nick">닉네임 (선택)</label>
          <input id="b-nick" type="text" maxlength="${FEEDBACK_LIMITS.nicknameMax}" placeholder="비우면 익명으로 남아요" autocomplete="nickname" />
          <p class="field-error" id="e-nick" hidden></p>
        </div>
        <p class="form-error" id="board-form-error" role="alert" hidden></p>
        <div class="form-actions">
          <button class="btn secondary" type="button" id="form-cancel">취소</button>
          <button class="btn" type="submit" id="form-submit">등록하기</button>
        </div>
      </form>
    </section>
    <ul class="board-list" id="board-list"></ul>
    <p class="foot-note">광고·비방·개인정보가 담긴 글은 따로 알리지 않고 정리될 수 있어요.<br />남겨 주신 글은 서비스 개선에만 씁니다.</p>
  `;

  app.querySelector('#back').addEventListener('click', goBack);

  const formWrap = app.querySelector('#board-form-wrap');
  const toggle = app.querySelector('#write-toggle');
  const catSel = app.querySelector('#b-cat');
  const titleEl = app.querySelector('#b-title');
  const bodyEl = app.querySelector('#b-body');
  const nickEl = app.querySelector('#b-nick');
  const titleCounter = app.querySelector('#c-title');
  const bodyCounter = app.querySelector('#c-body');
  const formError = app.querySelector('#board-form-error');
  const submitBtn = app.querySelector('#form-submit');

  // 쓰던 초안 복원 (화면을 떠났다 돌아와도 날아가지 않게)
  if (isBoardCategory(board.draft.category)) catSel.value = board.draft.category;
  titleEl.value = board.draft.title;
  bodyEl.value = board.draft.body;
  nickEl.value = board.draft.nickname || readNickname() || myName();
  titleCounter.textContent = `${countChars(titleEl.value)}/${FEEDBACK_LIMITS.titleMax}`;
  bodyCounter.textContent = `${countChars(bodyEl.value)}/${FEEDBACK_LIMITS.bodyMax}`;

  const saveDraft = () => {
    board.draft = { category: catSel.value, title: titleEl.value, body: bodyEl.value, nickname: nickEl.value };
  };

  const clearFieldErrors = () => {
    for (const id of ['e-cat', 'e-title', 'e-body', 'e-nick']) {
      const node = app.querySelector(`#${id}`);
      if (node) {
        node.hidden = true;
        node.textContent = '';
      }
    }
    for (const field of [catSel, titleEl, bodyEl, nickEl]) {
      field.classList.remove('invalid');
      field.removeAttribute('aria-invalid');
    }
    formError.hidden = true;
  };

  const showErrors = (errors) => {
    const map = {
      category: ['e-cat', catSel],
      title: ['e-title', titleEl],
      body: ['e-body', bodyEl],
      nickname: ['e-nick', nickEl],
    };
    for (const [key, msg] of Object.entries(errors)) {
      const entry = map[key];
      if (!entry) continue;
      const [id, field] = entry;
      const node = app.querySelector(`#${id}`);
      if (node) {
        node.hidden = false;
        node.textContent = msg;
      }
      field.classList.add('invalid');
      field.setAttribute('aria-invalid', 'true');
    }
  };

  const setFormOpen = (open) => {
    board.formOpen = open;
    formWrap.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.lastElementChild.textContent = open ? '글쓰기 닫기' : '글 남기기';
  };

  const resetForm = () => {
    if (isBoardCategory(board.draft.category)) catSel.value = board.draft.category;
    titleEl.value = '';
    bodyEl.value = '';
    nickEl.value = '';
    titleCounter.textContent = `0/${FEEDBACK_LIMITS.titleMax}`;
    bodyCounter.textContent = `0/${FEEDBACK_LIMITS.bodyMax}`;
    clearFieldErrors();
  };

  toggle.addEventListener('click', () => {
    const open = !board.formOpen;
    setFormOpen(open);
    if (open) {
      titleEl.focus();
      formWrap.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });

  app.querySelector('#form-cancel').addEventListener('click', () => {
    setFormOpen(false);
    saveDraft();
  });

  catSel.addEventListener('change', saveDraft);
  titleEl.addEventListener('input', () => {
    titleCounter.textContent = `${countChars(titleEl.value)}/${FEEDBACK_LIMITS.titleMax}`;
    saveDraft();
  });
  bodyEl.addEventListener('input', () => {
    bodyCounter.textContent = `${countChars(bodyEl.value)}/${FEEDBACK_LIMITS.bodyMax}`;
    saveDraft();
  });
  nickEl.addEventListener('input', saveDraft);

  app.querySelector('#board-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (board.submitting) return;
    clearFieldErrors();
    const check = validateFeedback({
      category: catSel.value,
      title: titleEl.value,
      body: bodyEl.value,
      nickname: nickEl.value,
    });
    if (!check.ok) {
      showErrors(check.errors);
      const firstField = [catSel, titleEl, bodyEl, nickEl].find((f) => f.classList.contains('invalid'));
      firstField?.focus();
      return;
    }

    board.submitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = '등록 중...';
    if (isDuplicatePost('feedback', `${check.value.category}|${check.value.title}|${check.value.body}`)) {
      board.submitting = false;
      submitBtn.disabled = false;
      submitBtn.textContent = '등록하기';
      formError.hidden = false;
      formError.textContent = '방금 같은 글을 올렸어요. 잠시 뒤 다시 시도해 주세요.';
      return;
    }
    try {
      const row = await boardApi.createFeedback(check.value);
      // 올린 글이 항상 보이도록 다른 분류를 보고 있었다면 '전체'로 돌아간다
      if (board.category !== 'all' && board.category !== row.category) {
        board.category = 'all';
        app
          .querySelectorAll('[data-board-cat]')
          .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.boardCat === 'all')));
        replaceBoardHash();
      }
      board.items = sortNewestFirst([row, ...board.items]);
      board.error = '';
      rememberNickname(check.value.nickname);
      board.draft = { category: row.category, title: '', body: '', nickname: check.value.nickname === '익명' ? '' : check.value.nickname };
      setFormOpen(false);
      resetForm();
      renderBoardList();
      showToast('제보를 접수했어요. 살펴보고 반영할게요!');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      clearDuplicatePost('feedback');
      formError.hidden = false;
      formError.textContent = friendlyMessage(err);
    } finally {
      board.submitting = false;
      if (submitBtn.isConnected) {
        submitBtn.disabled = false;
        submitBtn.textContent = '등록하기';
      }
    }
  });

  app.querySelectorAll('[data-board-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.boardCat;
      if (board.category === next) return;
      board.category = next;
      app
        .querySelectorAll('[data-board-cat]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.boardCat === next)));
      replaceBoardHash();
      board.items = [];
      loadBoard();
    });
  });

  loadBoard();
}

/* ── 어드민 (#/admin) ─────────────────────────────
   관리자(ADMIN_EMAIL)로 로그인했을 때만 열린다. 실제 쓰기 권한은 DB의
   tb_is_admin() 정책이 최종으로 판단하고, 이 화면은 쓰기 UI만 담당한다. */
const admin = {
  tab: 'items',
  q: '',
  filter: 'all', // 'all' | 'pending'
  products: [],
  productsLoaded: false,
  productsLoading: false,
  comments: [],
  commentsLoaded: false,
  commentsLoading: false,
  feedback: [],
  feedbackLoaded: false,
  feedbackLoading: false,
  form: null, // { mode:'new'|'edit', originalItemNo, values, altLinks }
  saving: false,
  error: '',
};

function isAdminUser() {
  return Boolean(authState.isAdmin);
}

/** 로그인한 계정이 관리자인지 DB(tb_is_admin)에 물어본다 */
async function refreshAdminFlag() {
  const session = authState.session;
  if (!session?.accessToken) {
    authState.isAdmin = false;
    return false;
  }
  try {
    authState.isAdmin = await boardApi.checkIsAdmin({ accessToken: session.accessToken });
  } catch {
    // 네트워크 문제면 이메일만으로 판단하지 않고 보수적으로 false
    authState.isAdmin = false;
  }
  return authState.isAdmin;
}

/** 관리자 요청에 쓸 유효한 세션 (만료 직전이면 갱신) */
async function adminSession() {
  const session = await currentSession();
  if (!session?.accessToken) throw new BoardError('login', SESSION_ERROR);
  return session;
}

function renderAdminGate() {
  document.title = `어드민 — ${APP.name}`;
  const signedIn = isSignedIn();
  app.innerHTML = `
    <header class="topbar">
      <button class="back-btn" id="back" aria-label="뒤로">‹</button>
      <span class="title" tabindex="-1">관리자 전용</span>
      ${authChipHtml()}
    </header>
    <section class="admin-gate">
      <p class="admin-gate-emoji" aria-hidden="true">🔒</p>
      <h2>관리자 계정으로 로그인해 주세요</h2>
      <p>어드민 화면은 관리자(<b>${esc(ADMIN_EMAIL)}</b>) 계정으로만 열 수 있어요.${
        signedIn && authState.session?.user?.email
          ? `<br />지금은 <b>${esc(authState.session.user.email)}</b> 계정으로 로그인되어 있어요.`
          : ''
      }</p>
      <div class="admin-gate-actions">
        ${
          signedIn
            ? `<button class="btn" id="gate-login">다른 계정으로 로그인</button>
               <button class="btn secondary" id="gate-home">홈으로</button>`
            : `<button class="btn" id="gate-login">구글·카카오·애플로 로그인</button>
               <button class="btn secondary" id="gate-home">홈으로</button>`
        }
      </div>
    </section>
  `;
  app.querySelector('#back').addEventListener('click', goBack);
  app.querySelector('#gate-home').addEventListener('click', () => {
    location.hash = '#/';
  });
  app.querySelector('#gate-login').addEventListener('click', async () => {
    if (signedIn) {
      await auth.signOut();
      authState.session = null;
      authState.profile = null;
      authState.isAdmin = false;
    }
    openLoginSheet('관리자 계정으로 로그인해 주세요.');
  });
  bindAuthChip();
}

function renderAdmin() {
  if (!isSignedIn() || !isAdminUser()) {
    renderAdminGate();
    return;
  }
  document.title = `어드민 — ${APP.name}`;

  app.innerHTML = `
    <header class="topbar">
      <button class="back-btn" id="back" aria-label="뒤로">‹</button>
      <span class="title" tabindex="-1">어드민 관리</span>
      <span class="admin-who" title="관리자 계정">${esc(authState.session?.user?.email || ADMIN_EMAIL)}</span>
      ${authChipHtml()}
    </header>
    <nav class="admin-tabs" role="tablist" aria-label="어드민 탭">
      ${ADMIN_TABS.map(
        (t) =>
          `<button type="button" role="tab" class="admin-tab" data-tab="${t.key}" aria-selected="${admin.tab === t.key}">${t.label}</button>`,
      ).join('')}
    </nav>
    <div class="admin-body" id="admin-body"></div>
  `;

  app.querySelector('#back').addEventListener('click', goBack);
  app.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (admin.tab === btn.dataset.tab) return;
      admin.tab = btn.dataset.tab;
      admin.form = null;
      admin.error = '';
      app.querySelectorAll('.admin-tab').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === admin.tab)));
      renderAdminBody();
      loadAdminTab();
    });
  });
  bindAuthChip();
  renderAdminBody();
  loadAdminTab();
}

/** 지금 탭에 필요한 자료를 처음 한 번 불러온다 */
function loadAdminTab() {
  if (admin.tab === 'items' && !admin.productsLoaded && !admin.productsLoading) loadAdminProducts();
  if (admin.tab === 'comments' && !admin.commentsLoaded && !admin.commentsLoading) loadAdminComments();
  if (admin.tab === 'feedback' && !admin.feedbackLoaded && !admin.feedbackLoading) loadAdminFeedback();
}

function adminStatePanel({ title, detail, actionLabel, onAction }) {
  return `<div class="board-state">
    <b>${esc(title)}</b>
    <p>${esc(detail)}</p>
    ${actionLabel ? `<button type="button" class="retry-btn" id="admin-retry">${esc(actionLabel)}</button>` : ''}
  </div>`;
}

function renderAdminBody() {
  const body = app.querySelector('#admin-body');
  if (!body) return;
  if (admin.tab === 'items') renderAdminItems(body);
  else if (admin.tab === 'comments') renderAdminComments(body);
  else renderAdminFeedback(body);
}

function bindAdminRetry(run) {
  app.querySelector('#admin-retry')?.addEventListener('click', run);
}

/* ── 탭 1: 아이템·성분 ───────────────────────── */
function renderAdminItems(body) {
  if (admin.form) {
    renderAdminForm(body);
    return;
  }
  if (admin.productsLoading) {
    body.innerHTML = adminStatePanel({ title: '아이템을 불러오는 중이에요', detail: '잠시만 기다려 주세요.' });
    return;
  }
  if (admin.error) {
    body.innerHTML = adminStatePanel({
      title: '아이템을 불러오지 못했어요',
      detail: admin.error,
      actionLabel: '다시 불러오기',
    });
    bindAdminRetry(() => loadAdminProducts(true));
    return;
  }

  body.innerHTML = `
    <div class="admin-bar">
      <label class="search admin-search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/>
          <path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
        </svg>
        <input id="admin-q" type="search" value="${esc(admin.q)}" placeholder="번호·이름·제조사 검색" aria-label="아이템 검색" autocomplete="off" />
      </label>
      <button type="button" class="btn small" id="admin-new">+ 새 아이템</button>
    </div>
    <div class="admin-filters" role="group" aria-label="아이템 보기">
      <button type="button" class="chip" data-admin-filter="all" aria-pressed="${admin.filter === 'all'}">전체 ${admin.products.length}</button>
      <button type="button" class="chip pending" data-admin-filter="pending" aria-pressed="${admin.filter === 'pending'}">승인 대기 ${pendingProducts(admin.products).length}</button>
    </div>
    <div id="admin-list"></div>
  `;

  const input = body.querySelector('#admin-q');
  input.addEventListener('input', () => {
    admin.q = input.value;
    renderAdminList();
  });
  body.querySelector('#admin-new').addEventListener('click', () => startAdminForm('new'));
  body.querySelectorAll('[data-admin-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (admin.filter === btn.dataset.adminFilter) return;
      admin.filter = btn.dataset.adminFilter;
      body.querySelectorAll('[data-admin-filter]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.adminFilter === admin.filter));
      });
      renderAdminList();
    });
  });
  renderAdminList();
}

function pendingRowHtml(p, catName) {
  const when = p.submittedAt ? relativeTime(p.submittedAt) : '';
  return `<li class="admin-row pending" data-id="${esc(p.id)}">
    <div class="pending-top">
      <b>${esc(p.name)}</b>
      <span class="admin-pending-badge">승인 대기</span>
    </div>
    <em class="pending-meta">${esc(p.brand || '제조사 없음')} · ${esc(catName)} · ${fmtAmount(p.weight)}${p.unit} · ${Math.round(p.kcal)} kcal</em>
    <em class="pending-meta">당 ${fmtAmount(p.sugar)}g · 나트륨 ${fmtAmount(p.sodium)}mg · 제보 ${esc(contributorLabel(p.contributorName))}${when ? ` · ${esc(when)}` : ''}</em>
    <div class="pending-actions">
      <button type="button" class="btn small" data-approve="${esc(p.id)}">승인(공개)</button>
      <button type="button" class="btn small reject" data-reject="${esc(p.id)}">반려</button>
      <button type="button" class="btn small ghost" data-edit="${esc(p.id)}">수정</button>
    </div>
    <div class="pending-reject" data-reject-form="${esc(p.id)}" hidden>
      <input type="text" maxlength="60" data-reject-reason="${esc(p.id)}" placeholder="반려 사유 (선택, 예: 성분표가 흐려요)" aria-label="반려 사유" />
      <button type="button" class="btn small reject" data-reject-confirm="${esc(p.id)}">반려 확정</button>
      <button type="button" class="btn small ghost" data-reject-cancel="${esc(p.id)}">취소</button>
    </div>
  </li>`;
}

function renderAdminList() {
  const wrap = app.querySelector('#admin-list');
  if (!wrap) return;
  const pending = pendingProducts(admin.products);
  const base = admin.filter === 'pending' ? pending : admin.products;
  const list = base
    .filter((p) => matchesProductQuery(p, admin.q))
    .slice()
    .sort((a, b) => {
      const ap = a.approvalStatus === 'pending' ? 0 : 1;
      const bp = b.approvalStatus === 'pending' ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return (a.itemNo ?? 1e9) - (b.itemNo ?? 1e9);
    });

  if (!list.length) {
    if (admin.filter === 'pending') {
      wrap.innerHTML = `<p class="empty">지금은 승인 대기 중인 제품이 없어요.</p>`;
      return;
    }
    wrap.innerHTML = admin.products.length
      ? `<p class="empty">‘${esc(admin.q)}’에 맞는 아이템이 없어요.</p>`
      : `<p class="empty">아직 아이템이 없어요. <b>+ 새 아이템</b>으로 첫 아이템을 추가해 보세요.</p>`;
    return;
  }

  const countLine =
    admin.filter === 'pending'
      ? `승인 대기 ${list.length}개`
      : `${list.length}개 · 전체 ${admin.products.length}개${pending.length ? ` · 승인 대기 ${pending.length}개` : ''}`;
  wrap.innerHTML = `<p class="admin-count">${countLine}</p>
    <ul class="admin-list">
      ${list
        .map((p) => {
          const cat = CATEGORIES.find((c) => c.key === p.category)?.name ?? p.category;
          if (p.approvalStatus === 'pending') return pendingRowHtml(p, cat);
          return `<li class="admin-row${p.isActive ? '' : ' off'}">
            <span class="item-no">${p.itemNo ? formatItemNo(p.itemNo) : '—'}</span>
            <span class="admin-row-main">
              <b>${esc(p.name)}</b>
              <em>${esc(p.brand || '제조사 없음')} · ${esc(cat)} · ${fmtAmount(p.weight)}${p.unit} · ${p.kcal} kcal${
                Array.isArray(p.altLinks) && p.altLinks.length ? ` · 링크 ${p.altLinks.length}` : ''
              }</em>
            </span>
            ${p.isActive ? '' : '<span class="admin-hidden-badge">숨김</span>'}
            <button type="button" class="btn small ghost" data-edit="${esc(p.id)}">수정</button>
          </li>`;
        })
        .join('')}
    </ul>`;

  wrap.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const product = admin.products.find((p) => p.id === btn.dataset.edit);
      if (product) startAdminForm('edit', product);
    });
  });
  wrap.querySelectorAll('[data-approve]').forEach((btn) => {
    btn.addEventListener('click', () => approveAdminProduct(btn.dataset.approve, btn));
  });
  // 반려: 사유 입력칸을 그 자리에서 열고, 확정하면 큐에서 뺀다(선택 입력)
  wrap.querySelectorAll('[data-reject]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.reject;
      const form = wrap.querySelector(`[data-reject-form="${CSS.escape(id)}"]`);
      if (!form) return;
      form.hidden = !form.hidden;
      if (!form.hidden) wrap.querySelector(`[data-reject-reason="${CSS.escape(id)}"]`)?.focus();
    });
  });
  wrap.querySelectorAll('[data-reject-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const form = wrap.querySelector(`[data-reject-form="${CSS.escape(btn.dataset.rejectCancel)}"]`);
      if (form) form.hidden = true;
    });
  });
  wrap.querySelectorAll('[data-reject-confirm]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.rejectConfirm;
      const reason = wrap.querySelector(`[data-reject-reason="${CSS.escape(id)}"]`)?.value ?? '';
      rejectAdminProduct(id, reason, btn);
    });
  });
}

/** 승인 대기 제품을 반려한다(공개하지 않고 큐에서 뺀다). 사유는 선택. */
async function rejectAdminProduct(id, reason, btn) {
  const item = admin.products.find((p) => p.id === id);
  if (!item) return;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '반려 중...';
  }
  try {
    const session = await adminSession();
    await boardApi.rejectProduct(id, { accessToken: session.accessToken, reason });
    showToast(`‘${item.name}’을(를) 반려했어요. 목록에 공개되지 않아요.`);
    admin.form = null;
    await reloadAdminProducts();
  } catch (err) {
    showToast(friendlyMessage(err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = '반려 확정';
    }
  }
}

/** 승인 대기 제품을 전체 목록에 공개한다 */
async function approveAdminProduct(id, btn) {
  const item = admin.products.find((p) => p.id === id);
  if (!item) return;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '공개 중...';
  }
  try {
    const session = await adminSession();
    await boardApi.approveProduct(id, { accessToken: session.accessToken, itemNo: item.itemNo });
    showToast(`‘${item.name}’을(를) 전체 목록에 공개했어요.`);
    admin.form = null;
    await reloadAdminProducts();
  } catch (err) {
    showToast(friendlyMessage(err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = '승인(공개)';
    }
  }
}

function startAdminForm(mode, product) {
  const base = product ?? {};
  admin.form = {
    mode,
    originalItemNo: product?.itemNo ?? null,
    originalId: product?.id ?? '',
    approvalStatus: product?.approvalStatus ?? 'approved',
    contributorName: product?.contributorName ?? '',
    submittedAt: product?.submittedAt ?? '',
    bulk: Array.isArray(product?.bulk) ? product.bulk : [],
    values: {
      itemNo: mode === 'new' ? nextItemNo(admin.products) : (product?.itemNo ?? ''),
      name: base.name ?? '',
      brand: base.brand ?? '',
      category: base.category ?? 'snack',
      unit: base.unit ?? 'g',
      weight: base.weight ?? '',
      kcal: base.kcal ?? '',
      sodium: base.sodium ?? '',
      sugar: base.sugar ?? '',
      fat: base.fat ?? '',
      carbs: base.carbs ?? 0,
      protein: base.protein ?? 0,
      ingredients: Array.isArray(base.ingredients) ? base.ingredients.join(', ') : '',
      note: base.note ?? '',
      isActive: base.isActive !== false,
    },
    altLinks: Array.isArray(base.altLinks) ? base.altLinks.map((l) => ({ ...l })) : [],
  };
  admin.error = '';
  renderAdminBody();
}

function altLinkRowHtml(link = {}) {
  const platform = ALT_PLATFORMS.some((p) => p.key === link.platform) ? link.platform : 'coupang';
  return `<li class="alt-edit-row">
    <div class="alt-edit-top">
      <label class="sr-only">링크 상품명</label>
      <input class="alt-title" type="text" maxlength="${PRODUCT_LIMITS.altTitleMax}" placeholder="상품명 (예: 무설탕 버터쿠키 200g)" value="${esc(link.title ?? '')}" />
      <button type="button" class="alt-remove" aria-label="이 링크 삭제">✕</button>
    </div>
    <div class="alt-edit-mid">
      <label class="sr-only">플랫폼</label>
      <select class="alt-platform">
        ${ALT_PLATFORMS.map((p) => `<option value="${p.key}"${p.key === platform ? ' selected' : ''}>${p.label}</option>`).join('')}
      </select>
      <label class="sr-only">링크 주소</label>
      <input class="alt-url" type="url" inputmode="url" maxlength="${PRODUCT_LIMITS.urlMax}" placeholder="https://..." value="${esc(link.url ?? '')}" />
    </div>
    <label class="sr-only">짧은 메모</label>
    <input class="alt-note" type="text" maxlength="${PRODUCT_LIMITS.altNoteMax}" placeholder="메모 (선택, 예: 당류 0g)" value="${esc(link.note ?? '')}" />
  </li>`;
}

function renderAdminForm(body) {
  const { mode, values, altLinks } = admin.form;
  const editing = mode === 'edit';
  const isPending = admin.form.approvalStatus === 'pending';
  const err = (key) => `<p class="field-error" data-err="${key}" role="alert" hidden></p>`;

  body.innerHTML = `
    <section class="admin-form-card">
      <div class="admin-form-head">
        <h2>${editing ? `아이템 수정 · ${esc(values.name || admin.form.originalId)}` : '새 아이템 추가'}</h2>
        <button type="button" class="btn small ghost" id="admin-cancel">취소</button>
      </div>
      ${
        isPending
          ? `<p class="pending-notice">일반 유저가 올린 <b>승인 대기</b> 제품이에요. 제보자 ${esc(
              contributorLabel(admin.form.contributorName),
            )}${
              admin.form.submittedAt ? ` · ${esc(relativeTime(admin.form.submittedAt))}` : ''
            }<br />내용과 성분을 확인·수정한 뒤 <b>승인하고 공개</b>를 누르면 전체 목록에 올라가요.</p>`
          : ''
      }
      <form class="form admin-form" id="admin-form" novalidate>
        <p class="form-error" id="admin-form-error" role="alert" hidden></p>
        <div class="row-2">
          <div class="field">
            <label for="f-itemno">아이템 번호</label>
            <input id="f-itemno" type="number" min="1" max="${PRODUCT_LIMITS.itemNoMax}" inputmode="numeric" value="${esc(values.itemNo)}" />
            <p class="hint">${
              isPending
                ? '이 번호 그대로 공개돼요. 바꾸려면 다른 번호를 적어 주세요.'
                : `비우면 새 번호(${nextItemNo(admin.products)}번)로 붙어요`
            }</p>
            ${err('itemNo')}
          </div>
          <div class="field">
            <label for="f-name">제품명 *</label>
            <input id="f-name" type="text" maxlength="${PRODUCT_LIMITS.nameMax}" value="${esc(values.name)}" />
            ${err('name')}
          </div>
        </div>
        <div class="row-2">
          <div class="field">
            <label for="f-brand">제조사</label>
            <input id="f-brand" type="text" maxlength="${PRODUCT_LIMITS.brandMax}" value="${esc(values.brand)}" />
            ${err('brand')}
          </div>
          <div class="field">
            <label for="f-category">카테고리</label>
            <select id="f-category">
              ${CATEGORIES.map((c) => `<option value="${c.key}"${c.key === values.category ? ' selected' : ''}>${c.emoji} ${c.name}</option>`).join('')}
            </select>
            ${err('category')}
          </div>
        </div>
        <div class="row-2">
          <div class="field">
            <label for="f-unit">단위</label>
            <select id="f-unit">
              ${PRODUCT_UNITS.map((u) => `<option value="${u.key}"${u.key === values.unit ? ' selected' : ''}>${u.label}</option>`).join('')}
            </select>
            ${err('unit')}
          </div>
          <div class="field">
            <label for="f-weight">중량 (g/ml)</label>
            <input id="f-weight" type="number" step="0.1" min="0" inputmode="decimal" value="${esc(values.weight)}" />
            ${err('weight')}
          </div>
        </div>
        <div class="admin-grid">
          <div class="field"><label for="f-kcal">열량 (kcal)</label><input id="f-kcal" type="number" step="1" min="0" inputmode="decimal" value="${esc(values.kcal)}" />${err('kcal')}</div>
          <div class="field"><label for="f-sodium">나트륨 (mg)</label><input id="f-sodium" type="number" step="0.1" min="0" inputmode="decimal" value="${esc(values.sodium)}" />${err('sodium')}</div>
          <div class="field"><label for="f-sugar">당류 (g)</label><input id="f-sugar" type="number" step="0.1" min="0" inputmode="decimal" value="${esc(values.sugar)}" />${err('sugar')}</div>
          <div class="field"><label for="f-fat">지방 (g)</label><input id="f-fat" type="number" step="0.1" min="0" inputmode="decimal" value="${esc(values.fat)}" />${err('fat')}</div>
          <div class="field"><label for="f-carbs">탄수화물 (g)</label><input id="f-carbs" type="number" step="0.1" min="0" inputmode="decimal" value="${esc(values.carbs)}" />${err('carbs')}</div>
          <div class="field"><label for="f-protein">단백질 (g)</label><input id="f-protein" type="number" step="0.1" min="0" inputmode="decimal" value="${esc(values.protein)}" />${err('protein')}</div>
        </div>
        <div class="field">
          <label for="f-ingredients">원재료 (쉼표로 구분)</label>
          <textarea id="f-ingredients" rows="2" placeholder="밀가루, 설탕, 팜유">${esc(values.ingredients)}</textarea>
        </div>
        <div class="field">
          <label for="f-note">한줄 설명</label>
          <input id="f-note" type="text" maxlength="${PRODUCT_LIMITS.noteMax}" value="${esc(values.note)}" />
          ${err('note')}
        </div>

        <div class="admin-alt-block">
          <div class="admin-alt-head">
            <b>대체상품 링크</b>
            <span class="hint">상세 화면의 ‘저당·대체 간식’ 아래에 보여요</span>
          </div>
          <ul class="alt-edit-list" id="alt-edit-list">
            ${altLinks.map((l) => altLinkRowHtml(l)).join('')}
          </ul>
          <p class="field-error" data-err="altLinks" role="alert" hidden></p>
          <button type="button" class="btn small secondary" id="alt-add">+ 링크 추가</button>
          <p class="admin-alt-note">쿠팡 파트너스·네이버 쇼핑 등 제휴 링크를 넣을 수 있어요. 주소는 http:// 또는 https://만 저장돼요.</p>
        </div>

        <label class="admin-toggle">
          <input type="checkbox" id="f-active"${values.isActive ? ' checked' : ''} />
          <span>앱에 노출하기 (끄면 관리자만 볼 수 있어요)</span>
        </label>

        <div class="form-actions">
          <button type="submit" class="btn${isPending ? ' secondary' : ''}" id="admin-save">${editing ? '저장' : '추가하기'}</button>
          ${isPending ? '<button type="button" class="btn" id="admin-approve">승인하고 공개</button>' : ''}
          <button type="button" class="btn secondary" id="admin-cancel-2">취소</button>
          ${editing ? '<button type="button" class="btn danger" id="admin-delete">삭제</button>' : ''}
        </div>
      </form>
    </section>
  `;

  const list = body.querySelector('#alt-edit-list');
  body.querySelector('#alt-add').addEventListener('click', () => {
    if (list.children.length >= PRODUCT_LIMITS.altLinksMax) {
      showToast(`링크는 ${PRODUCT_LIMITS.altLinksMax}개까지 넣을 수 있어요.`);
      return;
    }
    list.insertAdjacentHTML('beforeend', altLinkRowHtml({}));
    list.lastElementChild.querySelector('.alt-title')?.focus();
  });
  list.addEventListener('click', (event) => {
    const btn = event.target.closest('.alt-remove');
    if (btn) btn.closest('.alt-edit-row').remove();
  });

  const back = () => {
    admin.form = null;
    renderAdminBody();
  };
  body.querySelector('#admin-cancel').addEventListener('click', back);
  body.querySelector('#admin-cancel-2').addEventListener('click', back);
  body.querySelector('#admin-form').addEventListener('submit', (event) => {
    event.preventDefault();
    saveAdminProduct();
  });
  body.querySelector('#admin-approve')?.addEventListener('click', () => saveAdminProduct({ approve: true }));
  body.querySelector('#admin-delete')?.addEventListener('click', () => deleteAdminProduct());
}

/** 폼에 적힌 값을 그대로 읽는다 (입력 중 다시 그리지 않아 한글 조합이 끊기지 않게) */
function readAdminFormValues() {
  const val = (id) => app.querySelector(`#${id}`)?.value ?? '';
  const altLinks = [...app.querySelectorAll('#alt-edit-list .alt-edit-row')].map((row) => ({
    title: row.querySelector('.alt-title')?.value ?? '',
    url: row.querySelector('.alt-url')?.value ?? '',
    platform: row.querySelector('.alt-platform')?.value ?? 'etc',
    note: row.querySelector('.alt-note')?.value ?? '',
  }));
  return {
    itemNo: val('f-itemno'),
    name: val('f-name'),
    brand: val('f-brand'),
    category: val('f-category'),
    unit: val('f-unit'),
    weight: val('f-weight'),
    kcal: val('f-kcal'),
    sodium: val('f-sodium'),
    sugar: val('f-sugar'),
    fat: val('f-fat'),
    carbs: val('f-carbs'),
    protein: val('f-protein'),
    ingredients: val('f-ingredients'),
    note: val('f-note'),
    isActive: Boolean(app.querySelector('#f-active')?.checked),
    altLinks,
  };
}

function showAdminFormError(message) {
  const box = app.querySelector('#admin-form-error');
  if (!box) return;
  box.hidden = !message;
  box.textContent = message || '';
}

async function saveAdminProduct({ approve = false } = {}) {
  if (!admin.form || admin.saving) return;
  const { ok, errors, value } = validateProductInput(readAdminFormValues());

  app.querySelectorAll('[data-err]').forEach((el) => {
    const key = el.dataset.err;
    el.hidden = !errors[key];
    el.textContent = errors[key] ?? '';
  });
  app.querySelectorAll('.field input, .field select, .field textarea').forEach((el) => el.classList.remove('invalid'));
  if (!ok) {
    showAdminFormError('입력한 값을 다시 확인해 주세요.');
    const first = Object.keys(errors)[0];
    const el = app.querySelector(`[data-err="${first}"]`);
    const field = el?.parentElement?.querySelector('input, select, textarea');
    field?.classList.add('invalid');
    field?.focus();
    return;
  }

  const saveBtn = app.querySelector('#admin-save');
  admin.saving = true;
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = '저장 중...';
  }
  showAdminFormError('');

  try {
    const session = await adminSession();
    const isNew = admin.form.mode === 'new';
    const id = isNew ? uniqueProductId(value.name, value.itemNo) : admin.form.originalId;
    const row = productToRow({ ...value, id, bulk: admin.form.bulk });
    const originalId = admin.form.originalId;
    if (isNew) {
      const saved = await boardApi.createProduct(row, { accessToken: session.accessToken });
      showToast(`${formatItemNo(saved.item_no) || ''} ${saved.name} 추가했어요.`.trim());
    } else {
      delete row.id; // id(슬러그)는 그대로 둔다
      const saved = await boardApi.updateProductById(originalId, row, {
        accessToken: session.accessToken,
      });
      if (approve) {
        await boardApi.approveProduct(originalId, {
          accessToken: session.accessToken,
          itemNo: saved.item_no ?? null,
        });
        showToast(`‘${saved.name}’을(를) 승인하고 전체 목록에 공개했어요.`);
      } else {
        showToast(`${formatItemNo(saved.item_no) || ''} ${saved.name} 수정했어요.`.trim());
      }
    }
    admin.form = null;
    admin.saving = false;
    await reloadAdminProducts();
  } catch (err) {
    showAdminFormError(friendlyMessage(err));
    admin.saving = false;
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = '저장';
    }
  }
}

function uniqueProductId(name, itemNo) {
  const base = slugify(name) || `item-${itemNo || Date.now()}`;
  const taken = new Set(admin.products.map((p) => p.id));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

async function deleteAdminProduct() {
  if (!admin.form || admin.form.mode !== 'edit') return;
  const name = admin.form.values.name || admin.form.originalId;
  const pending = admin.form.approvalStatus === 'pending';
  if (
    !window.confirm(
      pending
        ? `‘${name}’ 등록 요청을 반려하고 지울까요?`
        : `‘${name}’ 아이템을 삭제할까요? 이 아이템의 댓글은 그대로 남아요.`,
    )
  )
    return;
  const btn = app.querySelector('#admin-delete');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '삭제 중...';
  }
  try {
    const session = await adminSession();
    const removed = await boardApi.deleteProductById(admin.form.originalId, {
      accessToken: session.accessToken,
    });
    if (!removed) throw new BoardError('auth', '이 아이템을 지우지 못했어요. 관리자 계정인지 확인해 주세요.');
    showToast(`‘${name}’ 삭제했어요.`);
    admin.form = null;
    await reloadAdminProducts();
  } catch (err) {
    showToast(friendlyMessage(err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = '삭제';
    }
  }
}

/** 아이템 목록을 DB에서 다시 읽어 화면·앱 목록을 함께 갱신한다 */
async function reloadAdminProducts() {
  admin.productsLoaded = false;
  const ok = await loadAdminProducts(true);
  if (ok) {
    const active = admin.products.filter((p) => isPublicProduct(p));
    setProducts(active);
    if (!active.length) resetProducts();
  }
  renderAdminBody();
}

async function loadAdminProducts(force = false) {
  if (admin.productsLoading) return false;
  if (admin.productsLoaded && !force) return true;
  admin.productsLoading = true;
  admin.error = '';
  renderAdminBody();
  try {
    const session = await adminSession();
    const rows = await boardApi.fetchProducts({ includeInactive: true, accessToken: session.accessToken });
    admin.products = rows.map(rowToProduct).filter(Boolean);
    admin.productsLoaded = true;
    admin.productsLoading = false;
    renderAdminBody();
    return true;
  } catch (err) {
    admin.productsLoading = false;
    admin.error = friendlyMessage(err);
    renderAdminBody();
    return false;
  }
}

/* ── 탭 2: 댓글 관리 ─────────────────────────── */
async function loadAdminComments(force = false) {
  if (admin.commentsLoading) return;
  if (admin.commentsLoaded && !force) return;
  admin.commentsLoading = true;
  admin.error = '';
  renderAdminBody();
  try {
    const session = await adminSession();
    admin.comments = await boardApi.fetchAllCommentsForAdmin({ accessToken: session.accessToken });
    admin.commentsLoaded = true;
  } catch (err) {
    admin.error = friendlyMessage(err);
  } finally {
    admin.commentsLoading = false;
    renderAdminBody();
  }
}

function productNameById(id) {
  return admin.products.find((p) => p.id === id)?.name ?? id;
}

function renderAdminComments(body) {
  if (admin.commentsLoading) {
    body.innerHTML = adminStatePanel({ title: '댓글을 불러오는 중이에요', detail: '잠시만 기다려 주세요.' });
    return;
  }
  if (admin.error) {
    body.innerHTML = adminStatePanel({
      title: '댓글을 불러오지 못했어요',
      detail: admin.error,
      actionLabel: '다시 불러오기',
    });
    bindAdminRetry(() => loadAdminComments(true));
    return;
  }
  if (!admin.comments.length) {
    body.innerHTML = `<p class="empty">아직 남겨진 댓글이 없어요.</p>`;
    return;
  }
  body.innerHTML = `
    <p class="admin-count">전체 ${admin.comments.length}개 · 최신순</p>
    <ul class="admin-comments">
      ${admin.comments
        .map(
          (c) => `<li class="admin-comment" data-id="${esc(c.id)}">
        <div class="admin-comment-top">
          <span class="admin-comment-product">${esc(productNameById(c.product_id))}</span>
          <time datetime="${esc(c.created_at)}">${esc(relativeTime(c.created_at))}</time>
        </div>
        <p class="admin-comment-body">${esc(c.body)}</p>
        <div class="admin-comment-foot">
          <span class="admin-comment-nick">${esc(c.nickname || '익명')}</span>
          <button type="button" class="btn small ghost danger" data-del-comment="${esc(c.id)}">삭제</button>
        </div>
      </li>`,
        )
        .join('')}
    </ul>
  `;
  body.querySelectorAll('[data-del-comment]').forEach((btn) => {
    btn.addEventListener('click', () => deleteAdminComment(btn.dataset.delComment, btn));
  });
}

async function deleteAdminComment(id, btn) {
  const row = admin.comments.find((c) => c.id === id);
  if (!row) return;
  if (!window.confirm(`‘${row.nickname || '익명'}’님의 댓글을 삭제할까요?\n\n${row.body.slice(0, 80)}`)) return;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '삭제 중...';
  }
  try {
    const session = await adminSession();
    const removed = await boardApi.deleteCommentByAdmin(id, { accessToken: session.accessToken });
    if (!removed) throw new BoardError('auth', '이 댓글을 지우지 못했어요. 관리자 계정인지 확인해 주세요.');
    admin.comments = admin.comments.filter((c) => c.id !== id);
    showToast('댓글을 삭제했어요.');
    renderAdminBody();
  } catch (err) {
    showToast(friendlyMessage(err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = '삭제';
    }
  }
}

/* ── 탭 3: 제안·제보 관리 ────────────────────── */
async function loadAdminFeedback(force = false) {
  if (admin.feedbackLoading) return;
  if (admin.feedbackLoaded && !force) return;
  admin.feedbackLoading = true;
  admin.error = '';
  renderAdminBody();
  try {
    const session = await adminSession();
    admin.feedback = await boardApi.fetchAllFeedbackForAdmin({ accessToken: session.accessToken });
    admin.feedbackLoaded = true;
  } catch (err) {
    admin.error = friendlyMessage(err);
  } finally {
    admin.feedbackLoading = false;
    renderAdminBody();
  }
}

function renderAdminFeedback(body) {
  if (admin.feedbackLoading) {
    body.innerHTML = adminStatePanel({ title: '제안·제보를 불러오는 중이에요', detail: '잠시만 기다려 주세요.' });
    return;
  }
  if (admin.error) {
    body.innerHTML = adminStatePanel({
      title: '제안·제보를 불러오지 못했어요',
      detail: admin.error,
      actionLabel: '다시 불러오기',
    });
    bindAdminRetry(() => loadAdminFeedback(true));
    return;
  }
  if (!admin.feedback.length) {
    body.innerHTML = `<p class="empty">아직 들어온 제안·제보가 없어요.</p>`;
    return;
  }
  const openCount = admin.feedback.filter((f) => f.status !== 'done').length;
  body.innerHTML = `
    <p class="admin-count">전체 ${admin.feedback.length}개 · 대기 ${openCount}개</p>
    <ul class="admin-feedback">
      ${admin.feedback
        .map((f) => {
          const cat = BOARD_CATEGORIES.find((c) => c.key === f.category);
          const done = f.status === 'done';
          return `<li class="admin-fb" data-id="${esc(f.id)}">
        <div class="admin-fb-top">
          <span class="tag ${esc(f.category)}">${esc(cat?.name ?? f.category)}</span>
          <span class="status ${done ? 'done' : 'open'}">${done ? '완료' : '대기'}</span>
          <time datetime="${esc(f.created_at)}">${esc(relativeTime(f.created_at))}</time>
        </div>
        <b class="admin-fb-title">${esc(f.title)}</b>
        <p class="admin-fb-body">${esc(f.body)}</p>
        <div class="admin-fb-foot">
          <span class="admin-comment-nick">${esc(f.nickname || '익명')}</span>
          <span class="admin-fb-actions">
            <button type="button" class="btn small secondary" data-toggle-fb="${esc(f.id)}">${done ? '대기로' : '완료로'}</button>
            <button type="button" class="btn small ghost danger" data-del-fb="${esc(f.id)}">삭제</button>
          </span>
        </div>
      </li>`;
        })
        .join('')}
    </ul>
  `;
  body.querySelectorAll('[data-toggle-fb]').forEach((btn) => {
    btn.addEventListener('click', () => toggleAdminFeedback(btn.dataset.toggleFb, btn));
  });
  body.querySelectorAll('[data-del-fb]').forEach((btn) => {
    btn.addEventListener('click', () => deleteAdminFeedback(btn.dataset.delFb, btn));
  });
}

async function toggleAdminFeedback(id, btn) {
  const row = admin.feedback.find((f) => f.id === id);
  if (!row) return;
  const next = row.status === 'done' ? 'open' : 'done';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '바꾸는 중...';
  }
  try {
    const session = await adminSession();
    await boardApi.updateFeedbackStatus(id, next, { accessToken: session.accessToken });
    row.status = next;
    showToast(next === 'done' ? '완료로 바꿨어요.' : '대기로 되돌렸어요.');
    renderAdminBody();
  } catch (err) {
    showToast(friendlyMessage(err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = '다시 시도';
    }
  }
}

async function deleteAdminFeedback(id, btn) {
  const row = admin.feedback.find((f) => f.id === id);
  if (!row) return;
  if (!window.confirm(`‘${row.title}’ 글을 삭제할까요?`)) return;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '삭제 중...';
  }
  try {
    const session = await adminSession();
    const removed = await boardApi.deleteFeedbackByAdmin(id, { accessToken: session.accessToken });
    if (!removed) throw new BoardError('auth', '이 글을 지우지 못했어요. 관리자 계정인지 확인해 주세요.');
    admin.feedback = admin.feedback.filter((f) => f.id !== id);
    showToast('글을 삭제했어요.');
    renderAdminBody();
  } catch (err) {
    showToast(friendlyMessage(err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = '삭제';
    }
  }
}

/* ── 상세 화면: 대체상품 링크 ─────────────────── */
function altLinksBlock(links, product) {
  const safe = (links ?? []).filter((l) => l && /^https?:\/\//i.test(String(l.url ?? '')));
  if (!safe.length) {
    return `<div class="affiliate"><span>🛒</span><span>대체 간식 구매 링크(제휴)는 준비 중이에요. 지금은 비교 정보만 보여 드립니다.</span></div>`;
  }
  return `<div class="alt-links">
    <p class="alt-links-head">🛒 ${esc(product.name)} 구매 링크</p>
    <div class="alt-link-list">
      ${safe
        .map(
          (l) => `<a class="alt-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">
        <span class="alt-pf ${esc(l.platform || 'etc')}">${esc(PLATFORM_LABEL[l.platform] ?? '기타')}</span>
        <span class="alt-link-body">
          <b>${esc(l.title)}</b>
          ${l.note ? `<em>${esc(l.note)}</em>` : ''}
        </span>
        <span class="alt-go" aria-hidden="true">›</span>
      </a>`,
        )
        .join('')}
    </div>
    <p class="alt-links-note">제휴 링크가 포함될 수 있어요. 가격·재고는 판매처 기준입니다.</p>
  </div>`;
}

/* ── PNG 내보내기 ────────────────────────────── */
const embedCardFont = createFontEmbedder();

/** 앱 시작: DB 상품 목록을 먼저 받아 오고, 실패하면 내장 목록(data/products.js)을 그때 불러온다 */
const CATALOG_TIMEOUT_MS = 7000;
async function loadCatalog() {
  try {
    // 응답이 늦어지면 기다리지 않고 내장 목록으로 먼저 그린다(첫 화면이 빈 채로 남지 않게)
    const rows = await Promise.race([
      boardApi.fetchProducts(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('catalog-timeout')), CATALOG_TIMEOUT_MS)),
    ]);
    const products = rows.map(rowToProduct).filter((p) => p && p.id);
    if (products.length) setProducts(products);
    else await loadFallbackProducts();
  } catch {
    await loadFallbackProducts();
  }
}

async function svgToBlob(svgEl, targetWidth = 1080) {
  const vb = svgEl.viewBox.baseVal;
  const ratio = targetWidth / vb.width;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vb.width * ratio);
  canvas.height = Math.round(vb.height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFCF7';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const clone = svgEl.cloneNode(true);
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', canvas.width);
  clone.setAttribute('height', canvas.height);
  // 카드 PNG에는 Paperlogy 글꼴을 SVG 안에 심어서 내보낸다(문서 폰트는 <img>에 전달되지 않는다)
  const serialized = new XMLSerializer().serializeToString(clone);
  const xml = await embedCardFont(serialized);
  // 굵기별 폰트가 base64로 들어가 SVG가 커지므로 data: 대신 blob URL로 넘긴다(모바일 Safari의 data URL 길이 제한 회피)
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml;charset=utf-8' }));

  const img = new Image();
  img.decoding = 'sync';
  try {
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('svg-load-failed'));
      img.src = url;
    });
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }

  return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png', 0.95));
}

async function exportCard(svgEl, model, mode) {
  if (!svgEl) return showToast('카드를 찾지 못했어요. 새로고침해 주세요.');
  try {
    const blob = await svgToBlob(svgEl, 1080);
    if (!blob) throw new Error('no-blob');
    const safeName = model.name.replace(/[\\/:*?"<>|]/g, '').slice(0, 30) || '속보이네';
    const filename = `속보이네_${safeName}.png`;
    const file = new File([blob], filename, { type: 'image/png' });

    if (mode === 'share' && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: `${model.name} · ${APP.name}` });
      return;
    }

    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    showToast('이미지를 저장했어요. 안 보이면 길게 눌러 저장해 주세요.');
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    showToast('이미지를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.');
  }
}

/* ── 개인정보처리방침·이용약관 ─────────────────
   App Store 심사는 로그인 없이 열리는 방침 URL을 요구한다. 그래서 이 두 화면은
   로그인·데이터와 무관하게 주소(#/privacy, #/terms)만으로 열린다. */
function renderLegal(kind) {
  const doc = legalDoc(kind);
  if (!doc) {
    location.hash = '#/';
    return;
  }
  const other = otherLegalDoc(kind);
  document.title = `${doc.title} — ${APP.name}`;
  app.innerHTML = `
    <header class="topbar">
      <button class="back-btn" id="back" aria-label="뒤로">‹</button>
      <span class="title">${esc(doc.title)}</span>
    </header>
    <article class="legal" id="legal-${esc(doc.kind)}">
      <p class="legal-meta">${esc(APP.name)} · 시행일 ${esc(updatedLabel(doc.updated))}</p>
      <p class="legal-intro">${esc(doc.intro)}</p>
      ${doc.sections
        .map(
          (section) => `<section class="legal-sec">
            <h2>${esc(section.heading)}</h2>
            ${(section.paragraphs ?? []).map((paragraph) => `<p>${esc(paragraph)}</p>`).join('')}
            ${section.items?.length ? `<ul>${section.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}
          </section>`,
        )
        .join('')}
      <p class="legal-contact">문의: <a href="mailto:${esc(CONTACT_EMAIL)}">${esc(CONTACT_EMAIL)}</a></p>
      <p class="legal-links"><a href="#/${esc(other.kind)}">${esc(other.title)} 보기</a><span aria-hidden="true"> · </span><a href="#/">홈으로</a></p>
    </article>
  `;
  app.querySelector('#back').addEventListener('click', goBack);
}

/* ── 라우터 ─────────────────────────────────── */
function goBack() {
  // 곧바로 상세·게시판 링크로 들어왔으면 앱 밖으로 나가지 않고 홈으로
  if (navCount > 0) history.back();
  else location.hash = '#/';
}

function route() {
  // 화면이 바뀌면 열려 있던 시트를 닫고(스크롤 잠금도 함께 풀림) 항상 맨 위부터
  if (activeSheet) closeSheet();
  // 비교 바는 목록·상세에서만 보인다(다른 화면은 각자 그리면서 다시 붙인다)
  hideCompareTray();
  // 목록에서 스크롤한 상태로 상세에 들어가면 카드 윗부분이 잘린다
  window.scrollTo(0, 0);
  const hash = (location.hash || '#/').replace(/\/+$/, '') || '#/';
  // 어드민은 표가 많아 데스크톱에서 조금 넓게 쓴다
  app.classList.toggle('app-wide', hash.startsWith('#/admin'));

  if (hash === '#/admin' || hash.startsWith('#/admin/')) {
    if (hash !== '#/admin') history.replaceState(null, '', `${location.pathname}${location.search}#/admin`);
    renderAdmin();
    return focusScreenTitle();
  }

  // 개인정보처리방침·이용약관 — 로그인 없이 주소만으로 열린다
  if (hash === '#/privacy' || hash === '#/terms') {
    renderLegal(hash === '#/privacy' ? 'privacy' : 'terms');
    return focusScreenTitle();
  }

  const bm = hash.match(/^#\/board(?:\/([a-z_]+))?$/);
  if (bm) {
    board.category = bm[1] && isBoardCategory(bm[1]) ? bm[1] : 'all';
    renderBoard();
    return focusScreenTitle();
  }

  const m = hash.match(/^#\/p\/([\w-]+)$/);
  if (m) {
    const product = productById(m[1]);
    if (product) {
      renderDetail(product);
      return focusScreenTitle();
    }
    showToast('그 간식을 찾지 못했어요. 목록으로 돌아갔어요.');
    location.hash = '#/';
    return;
  }
  if (hash === '#/c' && state.custom) {
    renderDetail(state.custom);
    return focusScreenTitle();
  }
  if (hash === '#/custom') {
    renderCustomForm();
    return focusScreenTitle();
  }
  renderHome();
}

/** 화면이 바뀌면 제목으로 초점을 옮겨 화면낭독기가 새 화면을 읽게 한다 */
function focusScreenTitle() {
  const title = app.querySelector('.topbar .title');
  if (!title) return;
  title.setAttribute('tabindex', '-1');
  title.focus({ preventScroll: true });
}
window.addEventListener('hashchange', () => {
  navCount += 1;
  route();
});

/** 앱 시작: 소셜 로그인 콜백(있다면) 처리 → 세션·프로필 준비 → 첫 화면 */
/** 로그인 결과를 받아 세션·프로필을 준비한다(웹 콜백·앱 딥링크가 같이 쓴다) */
async function adoptSession(session) {
  authState.session = session ?? (await auth.ensureSession());
  if (!authState.session) return null;
  try {
    authState.profile = await ensureProfile(auth, authState.session);
  } catch (err) {
    console.warn('[auth] 내 프로필을 불러오지 못했어요', err);
    authState.profile = null;
  }
  await refreshAdminFlag();
  return authState.session;
}

/** 로그인했다면 기기에만 있던 폴더를 계정으로 옮긴다(실패하면 기기 사본을 남긴다) */
async function mergeLocalFolders() {
  if (!authState.session) return;
  try {
    const moved = await folderService.mergeLocalIntoAccount();
    if (moved.folders) console.info('[folders] 기기 폴더를 계정으로 옮겼어요', moved);
  } catch (err) {
    console.warn('[folders] 기기 폴더를 계정으로 옮기지 못했어요', err);
  }
}

/** 로그인 콜백 마무리: 주소 정리 → 세션 → 폴더 → 화면 → 안내(웹·앱 공통) */
async function finishLogin(callback) {
  // ?code=... 를 주소창에서 지우고, 로그인 전에 보던 화면으로 돌아간다
  const returnTo = auth.consumeReturnPath() || callback.returnTo || '';
  const base = `${location.pathname}${location.search}`;
  try {
    history.replaceState(null, '', returnTo.startsWith('#') ? `${base}${returnTo}` : cleanCallbackUrl(location.href));
  } catch {
    /* 주소 정리가 막힌 환경이면 해시만 그대로 둔다 */
  }

  await adoptSession(callback.session);
  await mergeLocalFolders();
  await loadFolders();
  route();

  if (callback.status === 'ok') {
    const name = myName();
    showToast(name ? `${name}님, 로그인됐어요.` : '로그인됐어요.');
    if (location.hash.startsWith('#/p/')) {
      app.querySelector('#comments')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  } else if (callback.status === 'error') {
    openLoginSheet(callback.message);
  }
}

/** 앱이 로그인 콜백 딥링크로 새로 열렸는지 — 리스너를 붙이기 전에 온 경우를 놓치지 않는다 */
async function nativeLaunchSearch() {
  if (!nativeApp) return '';
  const url = await launchUrl();
  return authCallbackFromUrl(url)?.search ?? '';
}

async function bootstrap() {
  // App Store 심사에 넣는 해시 없는 주소(/privacy, /terms)도 같은 화면을 연다.
  // (vercel.json 이 두 경로를 index.html 로 넘겨 준다)
  const pathKind = legalPathRoute(location.pathname);
  if (pathKind && !location.hash) {
    try {
      history.replaceState(null, '', `/#/${pathKind}`);
    } catch {
      location.hash = `#/${pathKind}`;
    }
  }

  const callback = await auth.handleCallback((await nativeLaunchSearch()) || location.search);

  // 홈·상세에 쓸 상품 목록: DB → 실패하면 내장 목록
  await loadCatalog();
  // 목록 카드의 댓글 수 — 목록을 먼저 그린 뒤에 조용히 채운다
  loadCommentCounts();

  if (callback.status !== 'none') {
    await finishLogin(callback);
  } else {
    await adoptSession(null);
    await mergeLocalFolders();
    await loadFolders();
    route();
  }

  // 앱: 시스템 브라우저에서 로그인을 마치고 돌아오는 딥링크(sokboyne://auth-callback?code=…)
  if (nativeApp) {
    await closeSystemBrowser();
    let busy = false;
    await subscribeAuthCallback(async (search) => {
      if (busy) return;
      busy = true;
      try {
        await closeSystemBrowser();
        const done = await auth.handleCallback(search);
        if (done.status !== 'none') await finishLogin(done);
      } catch (err) {
        console.warn('[auth] 앱 로그인 복귀를 처리하지 못했어요', err);
        showToast(friendlyAuthMessage(err));
      } finally {
        busy = false;
      }
    });
  }
}

bootstrap();
