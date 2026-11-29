"""속보이네 '내 폴더' 검증 (390×844).

  python3 tools/verify_folders.py [base_url] [tag]          (기본: 라이브)
  LOCAL_ROOT=/workspace/tumyeongbongji python3 tools/verify_folders.py [base_url] [tag]   (배포 전 로컬 파일)

확인하는 것
  ① 비로그인: 홈 '📁 내 폴더' 줄 → 새 폴더 '아이 간식' 만들기(기기 저장)
  ② 상세: '폴더에 담기' 시트에서 담기·빼기, 시트 안에서 새 폴더 만들기(자동 담기)
  ③ 홈: 폴더 칩으로 그 폴더 제품만 모아보기, 이름 변경·삭제
  ④ 새로고침해도 기기(localStorage)에 남아 있음
  ⑤ 폴더 시트가 열린 동안 뒤 페이지 스크롤 잠금
  ⑥ anon 키로 tumyeongbongji_folders / _folder_items 직접 접근 차단(401 또는 빈 배열)
  ⑦ 콘솔 오류·페이지 예외·네트워크 실패 0건, 가로 넘침 없음
"""
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

OUT = Path('/workspace/verification/tumyeongbongji')
OUT.mkdir(parents=True, exist_ok=True)
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
IPHONE_UA = (
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
)
SUPABASE_URL = 'https://nhdzexqkibotubfovbpa.supabase.co'
SUPABASE_KEY = 'sb_publishable_Q0Uf4DKkuZ2GenyB62j59g_udl3BwfI'

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://sokboyne.vercel.app/').rstrip('/') + '/'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'live'
LOCAL = os.environ.get('LOCAL_ROOT')
TYPES = {
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.html': 'text/html; charset=utf-8',
    '.woff2': 'font/woff2',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json',
    '.json': 'application/json',
}

report = {'base': BASE, 'tag': TAG, 'local': LOCAL or '', 'checks': [], 'console': [], 'pageerrors': [], 'failed': [], 'screens': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


def shot(page, name):
    path = OUT / f'folders-{TAG}-{name}.png'
    page.screenshot(path=str(path))
    report['screens'].append(str(path))
    return str(path)


def rest(method, table, query='', body=None):
    """anon(공개) 키로 테이블에 직접 붙어 본다. 상태 코드와 본문을 돌려준다."""
    url = f'{SUPABASE_URL}/rest/v1/{table}{query}'
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header('apikey', SUPABASE_KEY)
    req.add_header('Authorization', f'Bearer {SUPABASE_KEY}')
    req.add_header('Accept', 'application/json')
    if data is not None:
        req.add_header('Content-Type', 'application/json')
        req.add_header('Prefer', 'return=representation')
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            return res.status, res.read().decode()[:200]
    except urllib.error.HTTPError as err:
        return err.code, err.read().decode()[:200]


def folder_chips(page):
    return page.evaluate(
        """() => [...document.querySelectorAll('#home-folders .folder-chip[data-folder]')].map((b) => ({
      id: b.dataset.folder,
      name: b.querySelector('.fc-name')?.textContent.trim() ?? '',
      count: b.querySelector('.folder-n')?.textContent.trim() ?? '',
      on: b.getAttribute('aria-pressed') === 'true',
    }))"""
    )


def feed_names(page):
    return page.evaluate("() => [...document.querySelectorAll('.feed > li .info b')].map((b) => b.textContent.trim())")


def feed_count(page):
    return page.evaluate("() => { const el = document.querySelector('.section-count'); return el ? Number(el.textContent.replace(/[^0-9]/g, '')) : -1; }")


def local_store(page):
    return page.evaluate("() => { try { return JSON.parse(localStorage.getItem('tb-folders-v1') || 'null'); } catch { return null; } }")


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = browser.new_context(
        viewport={'width': 390, 'height': 844},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        user_agent=IPHONE_UA,
    )
    page = ctx.new_page()

    if LOCAL:
        origin = '/'.join(BASE.split('/')[:3])

        def serve_local(route):
            path = urlparse(route.request.url).path or '/'
            if path == '/':
                path = '/index.html'
            target = Path(LOCAL) / path.lstrip('/')
            if '..' not in path and target.is_file():
                route.fulfill(status=200, path=str(target), content_type=TYPES.get(target.suffix, 'application/octet-stream'))
            else:
                route.continue_()

        page.route(f'{origin}/**', serve_local)

    page.on('console', lambda m: report['console'].append({'type': m.type, 'text': m.text}) if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: report['pageerrors'].append(str(e)))
    page.on('requestfailed', lambda r: report['failed'].append({'url': r.url, 'reason': r.request.failure}))

    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.feed > li')
    page.evaluate("() => localStorage.removeItem('tb-folders-v1')")
    page.reload(wait_until='networkidle')
    page.wait_for_selector('.feed > li')
    page.wait_for_timeout(300)

    # ── ① 홈 폴더 줄 + 첫 폴더 만들기 ─────────────
    check('홈에 📁 내 폴더 줄이 있다', page.is_visible('#home-folders'), page.inner_text('#home-folders').replace('\n', ' '))
    check('처음에는 폴더가 없다', folder_chips(page) == [], str(folder_chips(page)))
    check('폴더가 없을 때 만들기 버튼이 있다', page.is_visible('#folder-new'), page.inner_text('#folder-new'))
    shot(page, '01-home-empty')

    total_before = feed_count(page)
    page.click('#folder-new')
    page.wait_for_selector('#folder-name')
    page.wait_for_timeout(250)
    locked = page.evaluate("() => ({ pos: getComputedStyle(document.body).position, top: document.body.style.top, y: window.scrollY })")
    check('새 폴더 시트가 열리면 뒤 페이지 스크롤 잠금', locked['pos'] == 'fixed', json.dumps(locked, ensure_ascii=False))
    shot(page, '02-new-folder-sheet')
    page.fill('#folder-name', '  아이   간식 ')
    page.click('#folder-create')
    page.wait_for_selector('#home-folders .folder-chip[data-folder]')
    page.wait_for_timeout(500)
    chips = folder_chips(page)
    check('폴더를 만들면 칩이 생긴다(이름 정리·0개)', len(chips) == 1 and chips[0]['name'] == '아이 간식' and chips[0]['count'] == '0', str(chips))
    check('만든 폴더가 바로 선택된다', chips[0]['on'] is True, str(chips))
    check('빈 폴더를 고르면 빈 상태 안내', '이 폴더에 담은 간식이 없어요' in page.inner_text('#home-feed'), page.inner_text('#home-feed')[:80])
    check('빈 폴더 안내에 모든 간식 보기', page.is_visible('#folder-clear'))
    shot(page, '03-home-new-folder')

    store = local_store(page)
    check('기기(localStorage)에 폴더가 저장됨', bool(store and len(store.get('folders', [])) == 1), json.dumps(store, ensure_ascii=False)[:160])

    page.click('#folder-clear')
    page.wait_for_timeout(300)
    check('모든 간식 보기로 전체 목록 복귀', feed_count(page) == total_before and folder_chips(page)[0]['on'] is False, f'{feed_count(page)}/{total_before}')

    # ── ② 상세에서 담기 ───────────────────────────
    first = page.evaluate("() => document.querySelector('.feed > li a').getAttribute('href')")
    page.goto(f'{BASE}#/p/{first.split("/p/")[-1]}')
    page.wait_for_selector('#folder-add')
    page.wait_for_timeout(400)
    product_name = page.inner_text('.topbar .title')
    check('상세에 폴더에 담기 버튼', page.is_visible('#folder-add'), page.inner_text('#folder-add').replace('\n', ' '))
    check('담기 전에는 담긴 개수 배지가 숨겨짐', not page.is_visible('.folder-add-badge'), page.evaluate("() => document.querySelector('.folder-add-badge').hidden"))
    shot(page, '04-detail-button')

    page.click('#folder-add')
    page.wait_for_selector('.folder-pick-list .folder-row')
    page.wait_for_timeout(300)
    locked = page.evaluate("() => getComputedStyle(document.body).position")
    check('담기 시트가 열리면 뒤 페이지 스크롤 잠금', locked == 'fixed', locked)
    rows = page.evaluate("() => [...document.querySelectorAll('.folder-row')].map((b) => ({ name: b.querySelector('.fr-name').textContent.trim(), on: b.getAttribute('aria-pressed') === 'true' }))")
    check('담기 시트에 내 폴더가 나온다', any('아이 간식' in r['name'] for r in rows) and all(r['on'] is False for r in rows), str(rows))
    shot(page, '05-pick-sheet')

    page.click('.folder-row')
    page.wait_for_timeout(700)
    row = page.evaluate("() => { const b = document.querySelector('.folder-row'); return { on: b.getAttribute('aria-pressed') === 'true', check: b.querySelector('.fr-check').textContent.trim(), toast: document.getElementById('toast').textContent, hidden: document.getElementById('toast').hidden }; }")
    check('폴더를 누르면 담긴다(체크·안내)', row['on'] is True and row['check'] == '✓' and '담았어요' in row['toast'], json.dumps(row, ensure_ascii=False))
    badge = page.evaluate("() => { const b = document.querySelector('.folder-add-badge'); return { n: b.textContent, hidden: b.hidden, note: document.getElementById('folder-add-note').textContent, label: document.querySelector('.folder-add-label').textContent }; }")
    check('상세 버튼에 담긴 폴더 개수 배지(1)', badge['n'] == '1' and badge['hidden'] is False and '아이 간식' in badge['note'], json.dumps(badge, ensure_ascii=False))
    overlap = page.evaluate(
        """() => {
      const done = document.querySelector('#folder-pick-done').getBoundingClientRect();
      const toast = document.getElementById('toast').getBoundingClientRect();
      const hit = !(toast.right < done.left || toast.left > done.right || toast.bottom < done.top || toast.top > done.bottom);
      return { hit, doneTop: Math.round(done.top), toastBottom: Math.round(toast.bottom) };
    }"""
    )
    check('담기 안내 토스트가 시트 완료 버튼을 가리지 않음', overlap['hit'] is False, json.dumps(overlap, ensure_ascii=False))
    shot(page, '06-picked')

    # 시트 안에서 새 폴더 + 자동 담기
    page.click('#pick-new')
    page.wait_for_selector('#pick-new-name')
    page.fill('#pick-new-name', '아이 간식')
    page.click('#pick-new-form button[type="submit"]')
    page.wait_for_timeout(700)
    names_after = page.evaluate("() => [...document.querySelectorAll('.folder-row .fr-name')].map((n) => n.textContent.trim())")
    check('같은 이름으로 만들면 번호가 붙는다', any('아이 간식 (2)' in n for n in names_after), str(names_after))
    badge = page.evaluate("() => { const b = document.querySelector('.folder-add-badge'); return { n: b.textContent, note: document.getElementById('folder-add-note').textContent }; }")
    check('새 폴더에 자동으로 담기고 배지 2', badge['n'] == '2' and '아이 간식 (2)' in badge['note'], json.dumps(badge, ensure_ascii=False))
    shot(page, '07-pick-two')
    page.click('#folder-pick-done')
    page.wait_for_timeout(300)

    # ── ③ 홈에서 모아보기 ─────────────────────────
    page.click('#back')
    page.wait_for_selector('#home-folders')
    page.wait_for_timeout(500)
    chips = folder_chips(page)
    check('홈 칩에 폴더별 개수가 보인다', len(chips) == 2 and all(c['count'] == '1' for c in chips), str(chips))
    shot(page, '08-home-chips')

    target = next(c for c in chips if c['name'] == '아이 간식')
    page.click(f'#home-folders .folder-chip[data-folder="{target["id"]}"]')
    page.wait_for_timeout(400)
    names = feed_names(page)
    check('폴더를 고르면 그 폴더 제품만 보인다', names == [product_name] and feed_count(page) == 1, f'{names} / {feed_count(page)}')
    heading = page.inner_text('.section-head h2')
    check('목록 제목이 폴더 이름', '아이 간식' in heading, heading)
    tag = page.inner_text('#home-tools')
    check('도구 줄에 폴더 태그', '아이 간식' in tag, tag.replace('\n', ' '))
    shot(page, '09-folder-filtered')

    # 이름 변경
    page.click('#folder-manage')
    page.wait_for_selector('.folder-list .folder-item')
    page.wait_for_timeout(300)
    locked = page.evaluate("() => getComputedStyle(document.body).position")
    check('폴더 관리 시트도 뒤 페이지 스크롤 잠금', locked == 'fixed', locked)
    shot(page, '10-manage-sheet')
    page.click(f'.folder-item [data-rename="{target["id"]}"]')
    page.wait_for_selector(f'#rename-{target["id"]}')
    page.fill(f'#rename-{target["id"]}', '아이 간식·과자')
    page.click('.folder-rename button[type="submit"]')
    page.wait_for_timeout(800)
    names_now = [c['name'] for c in folder_chips(page)]
    check('이름을 바꾸면 홈 칩에 반영', '아이 간식·과자' in names_now, str(names_now))
    heading = page.inner_text('.section-head h2')
    check('보고 있던 목록 제목도 바뀐 이름', '아이 간식·과자' in heading, heading)
    shot(page, '11-renamed')

    # 삭제
    other = next(c for c in folder_chips(page) if c['name'] == '아이 간식 (2)')
    page.click(f'.folder-item [data-delete="{other["id"]}"]')
    page.wait_for_timeout(250)
    check('삭제 전 한 번 묻는다', '지울까요?' in page.inner_text('.folder-list'), page.inner_text('.folder-list')[:80])
    page.click(f'.folder-item [data-confirm="{other["id"]}"]')
    page.wait_for_timeout(800)
    names_now = [c['name'] for c in folder_chips(page)]
    check('삭제하면 칩이 사라진다', names_now == ['아이 간식·과자'], str(names_now))
    shot(page, '12-deleted')
    page.click('#folder-manage-done')
    page.wait_for_timeout(300)

    # ── ④ 새로고침해도 남는다 ─────────────────────
    page.reload(wait_until='networkidle')
    page.wait_for_selector('#home-folders')
    page.wait_for_timeout(500)
    names_now = [c['name'] for c in folder_chips(page)]
    check('새로고침해도 폴더가 남아 있다', names_now == ['아이 간식·과자'], str(names_now))
    store = local_store(page)
    check('기기 저장소에 폴더·제품이 남아 있다', bool(store and len(store.get('folders', [])) == 1 and any(store.get('items', {}).values())), json.dumps(store, ensure_ascii=False)[:200])

    # ── ⑤ 상세에서 빼기 ───────────────────────────
    page.goto(f'{BASE}#/p/{first.split("/p/")[-1]}')
    page.wait_for_selector('#folder-add')
    page.wait_for_timeout(500)
    badge = page.evaluate("() => document.querySelector('.folder-add-badge').textContent")
    check('상세에 담긴 폴더 수(1)', badge == '1', badge)
    page.click('#folder-add')
    page.wait_for_selector('.folder-row')
    page.wait_for_timeout(300)
    page.click('.folder-row')
    page.wait_for_timeout(700)
    row = page.evaluate("() => { const b = document.querySelector('.folder-row'); return { on: b.getAttribute('aria-pressed') === 'true', toast: document.getElementById('toast').textContent }; }")
    check('다시 누르면 빠진다(안내)', row['on'] is False and '뺐어요' in row['toast'], json.dumps(row, ensure_ascii=False))
    badge = page.evaluate("() => { const b = document.querySelector('.folder-add-badge'); return { hidden: b.hidden, label: document.querySelector('.folder-add-label').textContent }; }")
    check('빼면 배지가 사라지고 라벨 복귀', badge['hidden'] is True and badge['label'] == '폴더에 담기', json.dumps(badge, ensure_ascii=False))
    page.click('#folder-pick-done')
    page.wait_for_timeout(200)

    # ── ⑥ anon 키로 테이블 직접 접근 ──────────────
    nowhere = '00000000-0000-0000-0000-000000000000'
    rows = {
        'tumyeongbongji_folders': ({'name': '해킹 폴더'}, {'name': '바꿈'}),
        'tumyeongbongji_folder_items': ({'folder_id': nowhere, 'product_id': 'x'}, {'product_id': 'y'}),
    }
    for table, (post_body, patch_body) in rows.items():
        status, body = rest('GET', table, '?select=*')
        check(f'anon 직접 조회 차단: {table}', status in (401, 403) or body.strip() == '[]', f'{status} {body[:80]}')
        status, body = rest('POST', table, '', post_body)
        check(f'anon 직접 쓰기 차단: {table}', status in (401, 403), f'{status} {body[:80]}')
        status, body = rest('PATCH', table, f'?id=neq.{nowhere}', patch_body)
        check(f'anon 직접 수정 차단: {table}', status in (401, 403) or body.strip() == '[]', f'{status} {body[:80]}')
        status, body = rest('DELETE', table, f'?id=neq.{nowhere}')
        check(f'anon 직접 삭제 차단: {table}', status in (401, 403) or body.strip() == '[]', f'{status} {body[:80]}')

    # ── ⑦ 폭별 가로 넘침 ─────────────────────────
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('#home-folders')
    page.wait_for_timeout(400)
    for width in (320, 390, 414):
        page.set_viewport_size({'width': width, 'height': 844})
        page.wait_for_timeout(250)
        m = page.evaluate("() => ({ page: document.documentElement.scrollWidth - document.documentElement.clientWidth, bar: document.querySelector('#home-folders').scrollWidth - document.querySelector('#home-folders').clientWidth })")
        check(f'{width}px 가로 넘침 없음', m['page'] <= 0 and m['bar'] <= 0, str(m))
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(250)
    shot(page, '13-home-final')

    errors = [c for c in report['console'] if c['type'] == 'error']
    check('콘솔 오류 0건', len(errors) == 0, json.dumps(errors[:3], ensure_ascii=False))
    check('페이지 예외 0건', len(report['pageerrors']) == 0, json.dumps(report['pageerrors'][:3], ensure_ascii=False))
    failed = [f for f in report['failed'] if 'favicon' not in f['url']]
    check('네트워크 실패 0건', len(failed) == 0, json.dumps(failed[:3], ensure_ascii=False))

    ctx.close()
    browser.close()

Path(OUT / f'folders-{TAG}.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
ok = sum(1 for c in report['checks'] if c['ok'])
print(f"\n{ok}/{len(report['checks'])} 통과 — {OUT / f'folders-{TAG}.json'}")
sys.exit(0 if ok == len(report['checks']) else 1)
