/**
 * 레이어팝업(바텀시트)이 열린 동안 뒤 페이지 스크롤을 잠근다.
 *
 * body { overflow: hidden } 만 걸면 모바일 Chrome·iOS Safari에서 터치 스크롤이
 * 그대로 새어 뒤 페이지가 움직인다. 그래서 열 때 현재 scrollY를 저장하고 body를
 * position: fixed + top: -scrollY로 붙여 두고, 닫을 때 저장한 위치로 즉시
 * (behavior: 'instant') 되돌려 화면이 튀지 않게 한다. 시트 안쪽 목록 스크롤은
 * body가 아니라 시트 자신의 스크롤 영역이라 그대로 동작한다.
 */

export const LOCK_CLASS = 'sheet-locked';

const px = (v) => `${v}px`;

/**
 * @param {Window} win 브라우저 창
 * @param {Document} doc 문서
 */
export function createScrollLock(win = globalThis.window, doc = globalThis.document) {
  let state = null;

  function currentY() {
    const y = Number(win?.scrollY ?? win?.pageYOffset ?? 0);
    return Number.isFinite(y) && y > 0 ? Math.round(y) : 0;
  }

  function lock() {
    if (state || !doc?.body) return false;
    const root = doc.documentElement;
    const body = doc.body;
    const y = currentY();
    // 데스크톱 스크롤바 폭만큼 자리를 비워 두어 고정할 때 화면이 옆으로 밀리지 않게 한다
    const gutter = Math.max(0, (Number(win?.innerWidth) || 0) - (Number(root?.clientWidth) || 0));

    state = { y, rootOverflow: root?.style.overflow ?? '', bodyPad: body.style.paddingRight ?? '' };

    if (root) root.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = y ? `-${px(y)}` : '0px';
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    if (gutter > 0) body.style.paddingRight = px(gutter);
    root?.classList?.add(LOCK_CLASS);
    body.classList?.add(LOCK_CLASS);
    return true;
  }

  function unlock() {
    if (!state || !doc?.body) return false;
    const { y, rootOverflow, bodyPad } = state;
    state = null;
    const root = doc.documentElement;
    const body = doc.body;

    body.style.position = '';
    body.style.top = '';
    body.style.left = '';
    body.style.right = '';
    body.style.width = '';
    body.style.overflow = '';
    body.style.paddingRight = bodyPad;
    if (root) root.style.overflow = rootOverflow;
    root?.classList?.remove(LOCK_CLASS);
    body.classList?.remove(LOCK_CLASS);
    restoreScroll(win, y);
    return true;
  }

  return {
    lock,
    unlock,
    isLocked: () => state !== null,
    /** 잠글 때 저장한 스크롤 위치(잠겨 있지 않으면 null) */
    lockedAt: () => (state ? state.y : null),
  };
}

/** 저장해 둔 위치로 즉시 되돌린다. 'instant'를 모르는 브라우저는 숫자 인자로 넘어간다. */
export function restoreScroll(win, y) {
  if (!win || typeof win.scrollTo !== 'function') return;
  try {
    win.scrollTo({ top: y, left: 0, behavior: 'instant' });
  } catch {
    win.scrollTo(0, y);
  }
}
