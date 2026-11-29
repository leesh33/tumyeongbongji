import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOCK_CLASS, createScrollLock, restoreScroll } from '../lib/scroll-lock.js';

/** body/root/classList/scrollTo만 갖춘 가짜 브라우저 */
function fakeDom({ y = 0, innerWidth = 390, clientWidth = 390, rootOverflow = '', bodyPad = '' } = {}) {
  const rootClasses = new Set();
  const bodyClasses = new Set();
  const calls = [];
  const root = {
    style: { overflow: rootOverflow },
    clientWidth,
    classList: { add: (c) => rootClasses.add(c), remove: (c) => rootClasses.delete(c) },
  };
  const body = {
    style: { position: '', top: '', left: '', right: '', width: '', overflow: '', paddingRight: bodyPad },
    classList: { add: (c) => bodyClasses.add(c), remove: (c) => bodyClasses.delete(c) },
  };
  const win = {
    scrollY: y,
    innerWidth,
    scrollTo(...args) {
      calls.push(args);
      win.scrollY = typeof args[0] === 'object' ? args[0].top : args[1];
    },
  };
  const doc = { documentElement: root, body };
  return { win, doc, root, body, rootClasses, bodyClasses, calls };
}

test('시트가 열리면 뒤 페이지를 제자리에 고정한다', () => {
  const { win, doc, root, body, rootClasses, bodyClasses } = fakeDom({ y: 1240 });
  const lock = createScrollLock(win, doc);

  assert.equal(lock.lock(), true);
  assert.equal(body.style.position, 'fixed');
  assert.equal(body.style.top, '-1240px');
  assert.equal(body.style.left, '0');
  assert.equal(body.style.right, '0');
  assert.equal(body.style.width, '100%');
  assert.equal(body.style.overflow, 'hidden');
  assert.equal(root.style.overflow, 'hidden');
  assert.ok(rootClasses.has(LOCK_CLASS) && bodyClasses.has(LOCK_CLASS));
  assert.equal(lock.isLocked(), true);
  assert.equal(lock.lockedAt(), 1240);
});

test('잠근 채로 다시 잠가도 처음 저장한 위치를 지킨다', () => {
  const { win, doc } = fakeDom({ y: 800 });
  const lock = createScrollLock(win, doc);
  lock.lock();
  win.scrollY = 0; // body를 fixed로 붙이면 브라우저 scrollY는 0이 된다
  assert.equal(lock.lock(), false);
  assert.equal(lock.lockedAt(), 800);
});

test('닫으면 인라인 스타일을 되돌리고 원래 위치로 즉시 복원한다', () => {
  const { win, doc, root, body, rootClasses, bodyClasses, calls } = fakeDom({ y: 1240 });
  const lock = createScrollLock(win, doc);
  lock.lock();
  assert.equal(lock.unlock(), true);

  assert.equal(body.style.position, '');
  assert.equal(body.style.top, '');
  assert.equal(body.style.left, '');
  assert.equal(body.style.right, '');
  assert.equal(body.style.width, '');
  assert.equal(body.style.overflow, '');
  assert.equal(root.style.overflow, '');
  assert.equal(rootClasses.has(LOCK_CLASS), false);
  assert.equal(bodyClasses.has(LOCK_CLASS), false);
  assert.equal(lock.isLocked(), false);
  assert.deepEqual(calls, [[{ top: 1240, left: 0, behavior: 'instant' }]]);
  assert.equal(win.scrollY, 1240);
});

test('처음부터 맨 위였으면 0으로 복원한다', () => {
  const { win, doc, body } = fakeDom({ y: 0 });
  const lock = createScrollLock(win, doc);
  lock.lock();
  assert.equal(body.style.top, '0px');
  lock.unlock();
  assert.equal(win.scrollY, 0);
});

test('잠그지 않은 채 닫아도 화면을 건드리지 않는다', () => {
  const { win, doc, body, calls } = fakeDom({ y: 300 });
  const lock = createScrollLock(win, doc);
  assert.equal(lock.unlock(), false);
  assert.equal(calls.length, 0);
  assert.equal(body.style.position, '');
});

test('데스크톱 스크롤바 폭만큼 자리를 비워 화면이 밀리지 않게 한다', () => {
  const { win, doc, body } = fakeDom({ y: 400, innerWidth: 1280, clientWidth: 1265, bodyPad: '4px' });
  const lock = createScrollLock(win, doc);
  lock.lock();
  assert.equal(body.style.paddingRight, '15px');
  lock.unlock();
  assert.equal(body.style.paddingRight, '4px');
});

test('미리 걸려 있던 html overflow 값은 그대로 돌려놓는다', () => {
  const { win, doc, root } = fakeDom({ y: 120, rootOverflow: 'scroll' });
  const lock = createScrollLock(win, doc);
  lock.lock();
  assert.equal(root.style.overflow, 'hidden');
  lock.unlock();
  assert.equal(root.style.overflow, 'scroll');
});

test("'instant'를 모르는 브라우저는 숫자 인자로 넘어간다", () => {
  const calls = [];
  const win = {
    scrollTo(...args) {
      calls.push(args);
      if (typeof args[0] === 'object') throw new TypeError('invalid enum');
    },
  };
  restoreScroll(win, 900);
  assert.deepEqual(calls, [[{ top: 900, left: 0, behavior: 'instant' }], [0, 900]]);
});

test('앱의 모든 시트(openSheet/closeSheet)가 잠금을 함께 건다', () => {
  const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
  const open = app.slice(app.indexOf('function openSheet('), app.indexOf('/** 카카오·구글·애플 3종 로그인 시트 */'));
  const close = app.slice(app.indexOf('function closeSheet('), app.indexOf('/** 화면 아래에서 올라오는 시트'));

  assert.match(app, /import \{ createScrollLock \} from '\.\/lib\/scroll-lock\.js'/);
  assert.match(open, /backgroundScroll\.lock\(\)/, 'openSheet가 배경을 잠가야 한다');
  assert.match(open, /closeSheet\(\{ keepLock: !!activeSheet \}\)/, '시트를 바꿔 열 때 잠금이 풀렸다 다시 걸리지 않아야 한다');
  assert.match(close, /backgroundScroll\.unlock\(\)/, 'closeSheet가 잠금을 풀어야 한다');
});

test('시트 안쪽 스크롤 영역은 끝에서 뒤 페이지로 스크롤이 새지 않는다', () => {
  const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
  const block = (selector) => {
    const start = css.indexOf(`${selector} {`);
    assert.ok(start >= 0, `${selector} 규칙이 없다`);
    return css.slice(start, css.indexOf('}', start));
  };

  for (const selector of ['.sheet', '.sheet-filter', '.ing-list']) {
    assert.match(block(selector), /overscroll-behavior: contain/, `${selector}에 overscroll-behavior가 없다`);
  }
  assert.match(css, /html\.sheet-locked,\s*body\.sheet-locked\s*\{\s*overscroll-behavior: none;/);
});
