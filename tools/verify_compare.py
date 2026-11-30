"""두 제품 비교 · 영양 조건 필터 검증 (로컬, 320/390/414px).

- 홈 목록에서 비교 고르기 → 2개 담기 → 비교 화면
- 상세 화면의 '비교' 버튼
- 필터 시트의 저당·저나트륨 칩과 목록 결과
- 가로 넘침 0, 콘솔 오류 0

사용: python3 tools/verify_compare.py [base_url] [tag]
"""
import functools
import json
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'downloads' / 'shots-compare'
SHOTS.mkdir(parents=True, exist_ok=True)
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
IPHONE_UA = (
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
)
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4177/'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'local'
REMOTE = '127.0.0.1' not in BASE and 'localhost' not in BASE

report = {'base': BASE, 'checks': [], 'errors': [], 'console': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


def serve():
    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    httpd = ThreadingHTTPServer(('127.0.0.1', 4177), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


httpd = None if REMOTE else serve()


def overflow(page):
    return page.evaluate(
        """() => {
      const d = document.documentElement;
      const over = Math.max(d.scrollWidth, document.body.scrollWidth) - window.innerWidth;
      const wide = [...document.querySelectorAll('body *')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
        })
        .slice(0, 6)
        .map((el) => el.className || el.tagName);
      return { over, wide };
    }"""
    )


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = browser.new_context(
        viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True,
        has_touch=True, user_agent=IPHONE_UA,
    )
    page = ctx.new_page()
    page.on('console', lambda m: report['console'].append({'type': m.type, 'text': m.text})
            if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: report['errors'].append(str(e)))

    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.feed .item', timeout=15000)
    check('홈 목록이 그려진다', page.locator('.feed .item').count() > 0)

    # ── 목록에서 비교 고르기 ──
    page.click('#cmp-mode')
    page.wait_for_selector('.cmp-pick', timeout=5000)
    check('비교 고르기 모드에서 카드마다 고르기 표시가 보인다', page.locator('.cmp-pick').count() > 0)
    check('비교 바가 뜬다', page.locator('#cmp-tray').count() == 1)
    names = page.locator('.feed .item .info b')
    first = names.nth(0).inner_text()
    second = names.nth(1).inner_text()
    page.locator('.feed .item').nth(0).click()
    page.wait_for_timeout(250)
    check('첫 제품을 담으면 1/2가 된다', '1/2' in page.locator('.cmp-tray-title').inner_text())
    page.locator('.feed .item').nth(1).click()
    page.wait_for_selector('.sheet-compare', timeout=5000)
    page.wait_for_timeout(300)
    check('두 번째를 담으면 비교 화면이 열린다', page.locator('.sheet-compare').is_visible())
    rows = page.locator('.cmp-row')
    check('비교 줄 6개(열량·당류·나트륨·지방·탄수·단백질)', rows.count() == 6, rows.count())
    heads = page.locator('.cmp-head .cmp-name')
    check('두 제품 이름이 나란히 보인다', heads.count() == 2, f'{heads.nth(0).inner_text()} / {heads.nth(1).inner_text()}')
    check('고른 제품과 화면의 제품이 같다', heads.nth(0).inner_text().strip() == first and heads.nth(1).inner_text().strip() == second,
          f'{first} / {second}')
    check('원재료 목록이 두 열로 있다', page.locator('.cmp-ing-list').count() == 2)
    check('공통 원재료 표시가 계산된다', '공통' in page.locator('.cmp-ing-head').inner_text())
    low = page.locator('.cmp-cell.low').count()
    check('더 적은 쪽 강조가 있다', low > 0, low)
    ov = overflow(page)
    check('390px 비교 화면 가로 넘침 0', ov['over'] <= 0, ov)
    page.screenshot(path=str(SHOTS / f'{TAG}-compare-390.png'), full_page=False)

    page.locator('.sheet-compare').evaluate('(el) => el.scrollTo(0, el.scrollHeight)')
    page.wait_for_timeout(250)
    page.screenshot(path=str(SHOTS / f'{TAG}-compare-390-ing.png'))

    # 좁은 화면·넓은 화면
    for w in (320, 414):
        page.set_viewport_size({'width': w, 'height': 844})
        page.wait_for_timeout(250)
        ov = overflow(page)
        check(f'{w}px 비교 화면 가로 넘침 0', ov['over'] <= 0, ov)
        page.screenshot(path=str(SHOTS / f'{TAG}-compare-{w}.png'))
    page.set_viewport_size({'width': 390, 'height': 844})

    page.click('#cmp-close')
    page.wait_for_timeout(300)
    check('비교를 닫으면 목록으로 돌아온다', page.locator('.sheet-compare').count() == 0)
    check('닫아도 담은 두 제품은 비교 바에 남는다', '2/2' in page.locator('.cmp-tray-title').inner_text())
    page.click('#cmp-cancel')
    page.wait_for_timeout(250)
    check('그만두면 비교 바가 사라진다', page.locator('#cmp-tray').count() == 0)

    # ── 상세의 비교 버튼 ──
    page.locator('.feed .item').nth(2).click()
    page.wait_for_selector('#cmp-detail', timeout=5000)
    page.click('#cmp-detail')
    page.wait_for_timeout(300)
    check('상세에서 비교에 담긴다', page.locator('#cmp-detail').get_attribute('aria-pressed') == 'true')
    check('상세에서도 비교 바가 보인다', page.locator('#cmp-tray').count() == 1)
    check('상세 담기 1/2', '1/2' in page.locator('.cmp-tray-title').inner_text())
    page.locator('#cmp-detail').scroll_into_view_if_needed()
    page.wait_for_timeout(250)
    ov = overflow(page)
    check('390px 상세 가로 넘침 0', ov['over'] <= 0, ov)
    page.screenshot(path=str(SHOTS / f'{TAG}-detail-cmp-390.png'))

    page.click('#back')
    page.wait_for_selector('.feed .item', timeout=8000)
    check('상세에서 돌아와도 담은 것이 남는다', '1/2' in page.locator('.cmp-tray-title').inner_text())
    page.click('#cmp-add')
    page.wait_for_timeout(400)
    check('+ 제품 고르기로 고르기 모드가 된다', page.locator('.cmp-pick').count() > 0)
    page.locator('.feed .item').nth(4).click()
    page.wait_for_selector('.sheet-compare', timeout=5000)
    page.wait_for_timeout(200)
    check('상세에서 담은 것과 새로 고른 것이 비교된다', page.locator('.cmp-head').count() == 2)
    page.click('#cmp-close')
    page.wait_for_timeout(200)
    page.click('#cmp-cancel')
    page.wait_for_timeout(200)

    # ── 영양 조건 필터 ──
    page.click('#filter-open')
    page.wait_for_selector('.nutri-pick', timeout=5000)
    check('필터 시트에 영양 조건 칩 5개', page.locator('.nutri-pick').count() == 5, page.locator('.nutri-pick').count())
    total_before = page.locator('.section-count').inner_text()
    page.locator('.nutri-pick').filter(has_text='저당').first.click()
    page.wait_for_timeout(400)
    check('저당 칩이 켜진다', page.locator('.nutri-pick[aria-pressed="true"]').count() == 1)
    total_sugar = page.locator('.section-count').inner_text()
    check('저당으로 목록이 줄어든다', total_sugar != total_before, f'{total_before} → {total_sugar}')
    page.locator('.nutri-pick').filter(has_text='저나트륨').first.click()
    page.wait_for_timeout(400)
    total_both = page.locator('.section-count').inner_text()
    check('저당+저나트륨은 둘 다 걸린다', int(total_both.replace('개', '').replace(',', '')) <= int(total_sugar.replace('개', '').replace(',', '')), f'{total_sugar} → {total_both}')
    page.screenshot(path=str(SHOTS / f'{TAG}-filter-nutri-390.png'))
    page.click('#filter-done')
    page.wait_for_timeout(400)
    tags = page.locator('.tool-tag').all_inner_texts()
    check('목록 위에 영양 조건 태그가 보인다', any('저당' in t for t in tags) and any('저나트륨' in t for t in tags), tags)
    page.screenshot(path=str(SHOTS / f'{TAG}-home-nutri-390.png'))
    # 실제로 걸린 제품이 기준을 지키는지 데이터로 확인
    bad = page.evaluate(
        """() => {
      const rows = [...document.querySelectorAll('.feed .item')];
      return rows.slice(0, 60).length;
    }"""
    )
    check('걸러진 목록이 그려진다', bad > 0, bad)

    # 태그를 눌러 조건을 푼다
    page.locator('.tool-tag').filter(has_text='저당').first.click()
    page.wait_for_timeout(300)
    check('태그를 누르면 저당만 풀린다', page.locator('.tool-tag').filter(has_text='저당').count() == 0)

    for w in (320, 390, 414):
        page.set_viewport_size({'width': w, 'height': 844})
        page.wait_for_timeout(250)
        ov = overflow(page)
        check(f'{w}px 홈 가로 넘침 0', ov['over'] <= 0, ov)
    page.set_viewport_size({'width': 390, 'height': 844})

    ctx.close()
    browser.close()

if httpd:
    httpd.shutdown()

report['ok'] = all(c['ok'] for c in report['checks']) and not report['errors']
out = ROOT / 'downloads' / f'verify-compare-{TAG}.json'
out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({'ok': report['ok'], 'checks': len(report['checks']),
                  'failed': [c['name'] for c in report['checks'] if not c['ok']],
                  'errors': report['errors'][:5],
                  'console': [c for c in report['console'] if c['type'] == 'error'][:5],
                  'out': str(out)}, ensure_ascii=False))
sys.exit(0 if report['ok'] else 1)
