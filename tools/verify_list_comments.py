"""390×844 로컬 화면에서 확인한다.

1) 홈 목록 카드의 댓글 수 표시 (0건 숨김 / N건 표시, 상세에서 쓰고 지운 뒤 즉시 반영)
2) '폴더에 담기'·'새 폴더'·'폴더 관리' 시트의 완료/닫기 버튼 높이와 시트 하단 여백

댓글은 실제 DB에 쓰지 않고 Supabase REST 요청을 가로채 가짜 응답으로 확인한다.
사용: LD_LIBRARY_PATH=/workspace/.local/chromelibs/root/usr/lib/x86_64-linux-gnu python3 tools/verify_list_comments.py [url]
"""
import functools
import json
import os
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = Path('/workspace/verification/tumyeongbongji/list-comments')
OUT.mkdir(parents=True, exist_ok=True)
W, H = 390, 844
IPHONE_UA = (
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
)
API = 'https://nhdzexqkibotubfovbpa.supabase.co/rest/v1'


def serve(port=4183):
    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *args, **kwargs: None
    httpd = ThreadingHTTPServer(('127.0.0.1', port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def new_page(browser, errors):
    ctx = browser.new_context(
        viewport={'width': W, 'height': H},
        device_scale_factor=2,
        is_mobile=True,
        has_touch=True,
        locale='ko-KR',
        user_agent=IPHONE_UA,
    )
    page = ctx.new_page()
    page.on('console', lambda m: errors.append(f'console {m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    page.on('requestfailed', lambda r: errors.append(f'failed: {r.url} {r.failure}'))
    return ctx, page


def measure_sheet(page, done_selector):
    return page.evaluate(
        """(sel) => {
            const sheet = document.querySelector('.sheet');
            const done = document.querySelector(sel);
            if (!sheet || !done) return null;
            const s = sheet.getBoundingClientRect();
            const d = done.getBoundingClientRect();
            const prev = done.previousElementSibling ? done.previousElementSibling.getBoundingClientRect() : null;
            const cs = getComputedStyle(sheet);
            return {
              doneHeight: Math.round(d.height * 10) / 10,
              doneWidth: Math.round(d.width * 10) / 10,
              gapAbove: prev ? Math.round((d.top - prev.bottom) * 10) / 10 : null,
              gapBelow: Math.round((s.bottom - d.bottom) * 10) / 10,
              sheetPadBottom: cs.paddingBottom,
              sheetBottom: Math.round(s.bottom * 10) / 10,
              viewportH: window.innerHeight,
              overflowX: document.documentElement.scrollWidth - window.innerWidth,
            };
          }""",
        done_selector,
    )


def feed_info(page):
    return page.evaluate(
        """() => {
            const rows = [...document.querySelectorAll('#home-feed .feed .item')];
            const badges = [...document.querySelectorAll('#home-feed .item-comments')].map((el) => ({
              name: el.closest('.item').querySelector('.info b').textContent.trim(),
              text: el.textContent.trim(),
              label: el.getAttribute('aria-label'),
              x: Math.round(el.getBoundingClientRect().left),
              right: Math.round(el.getBoundingClientRect().right),
              height: Math.round(el.getBoundingClientRect().height),
            }));
            const cards = rows.map((el) => {
              const info = el.querySelector('.info').getBoundingClientRect();
              const mini = el.querySelector('.mini').getBoundingClientRect();
              const name = el.querySelector('.info b');
              const meta = el.querySelector('.item-meta');
              return {
                name: name.textContent.trim(),
                nameClipped: name.scrollWidth - name.clientWidth,
                infoRight: Math.round(info.right),
                miniLeft: Math.round(mini.left),
                metaHeight: meta ? Math.round(meta.getBoundingClientRect().height) : 0,
                metaParts: meta ? meta.children.length : 0,
                cardHeight: Math.round(el.getBoundingClientRect().height),
              };
            });
            return {
              cards: cards.length,
              badges,
              pageOverflowX: document.documentElement.scrollWidth - window.innerWidth,
              first: cards[0],
            };
          }"""
    )


def main():
    base = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4183/'
    tag = sys.argv[2] if len(sys.argv) > 2 else ('live' if '127.0.0.1' not in base else 'local')
    global OUT
    OUT = OUT / tag
    OUT.mkdir(parents=True, exist_ok=True)
    httpd = None if '127.0.0.1' not in base else serve()
    report = {}

    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--no-sandbox'])

        # ── 1. 비로그인: 댓글 0건 숨김 + 폴더 시트 ────────────────────────
        errors = []
        ctx, page = new_page(browser, errors)
        page.goto(base, wait_until='networkidle')
        page.wait_for_timeout(500)
        first_id = page.evaluate("document.querySelector('#home-feed a.item')?.dataset.product")
        two_id = page.evaluate("document.querySelectorAll('#home-feed a.item')[1]?.dataset.product")
        page.evaluate(
            """([id]) => localStorage.setItem('tb-folders-v1', JSON.stringify({
                version: 1,
                folders: [{ id: 'f_test', name: '꼬야', emoji: '📁', color: 'rose', sortOrder: 0, createdAt: '2026-11-30T00:00:00.000Z' }],
                items: { f_test: [id] },
              }))""",
            [first_id],
        )
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        report['home_0'] = feed_info(page)
        page.screenshot(path=str(OUT / '01-home-no-comments-390x844.png'))

        # 폴더에 담기 시트
        page.click('a.item')
        page.wait_for_timeout(500)
        page.click('#folder-add')
        page.wait_for_timeout(400)
        report['pick_sheet'] = measure_sheet(page, '#folder-pick-done')
        page.screenshot(path=str(OUT / '02-pick-sheet-390x844.png'))
        page.click('#folder-pick-close')
        page.wait_for_timeout(300)
        page.go_back()
        page.wait_for_timeout(500)

        # 새 폴더 시트
        page.click('#folder-new')
        page.wait_for_timeout(400)
        report['new_sheet'] = page.evaluate(
            """() => {
                const sheet = document.querySelector('.sheet');
                const create = document.querySelector('#folder-create').getBoundingClientRect();
                const close = document.querySelector('.sheet-cancel').getBoundingClientRect();
                const s = sheet.getBoundingClientRect();
                return { createH: Math.round(create.height), closeH: Math.round(close.height),
                         gapAboveClose: Math.round(close.top - create.bottom),
                         gapBelow: Math.round(s.bottom - close.bottom),
                         padBottom: getComputedStyle(sheet).paddingBottom,
                         overflowX: document.documentElement.scrollWidth - window.innerWidth };
              }"""
        )
        page.screenshot(path=str(OUT / '03-new-folder-sheet-390x844.png'))
        page.click('.sheet-cancel')
        page.wait_for_timeout(300)

        # 폴더 관리 시트
        page.click('#folder-manage')
        page.wait_for_timeout(400)
        report['manage_sheet'] = page.evaluate(
            """() => {
                const sheet = document.querySelector('.sheet');
                const s = sheet.getBoundingClientRect();
                const close = document.querySelector('#folder-manage-done').getBoundingClientRect();
                const newRow = document.querySelector('#folder-manage-new').getBoundingClientRect();
                return { closeH: Math.round(close.height), newRowH: Math.round(newRow.height),
                         gapAboveClose: Math.round(close.top - newRow.bottom),
                         gapBelow: Math.round(s.bottom - close.bottom),
                         padBottom: getComputedStyle(sheet).paddingBottom,
                         overflowX: document.documentElement.scrollWidth - window.innerWidth };
              }"""
        )
        page.screenshot(path=str(OUT / '04-manage-sheet-390x844.png'))
        page.click('#folder-manage-close')
        page.wait_for_timeout(200)

        # 320 / 414 폭에서 가로 넘침
        report['widths'] = {}
        for width in (320, 414):
            page.set_viewport_size({'width': width, 'height': 844})
            page.wait_for_timeout(400)
            report['widths'][width] = page.evaluate(
                "() => document.documentElement.scrollWidth - window.innerWidth"
            )
            page.screenshot(path=str(OUT / f'05-home-{width}.png'))
        page.set_viewport_size({'width': W, 'height': H})
        report['errors_signedout'] = errors
        ctx.close()

        # ── 2. 댓글 수 가짜 응답으로 N건 표시 ──────────────────────────────
        errors = []
        ctx, page = new_page(browser, errors)
        counts = {}

        def comments_route(route):
            url = route.request.url
            if 'select=product_id' in url and 'order=product_id' in url:
                rows = [{'product_id': first_id}] * 3 + [{'product_id': two_id}]
                route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
                return
            rows = counts.get(route.request.url, [])
            route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))

        page.route('**/rest/v1/tumyeongbongji_comments*', comments_route)
        page.goto(base, wait_until='networkidle')
        page.wait_for_timeout(600)
        # 폴더 점과 댓글 수가 같은 줄에 놓이는지도 본다
        page.evaluate(
            """([id]) => localStorage.setItem('tb-folders-v1', JSON.stringify({
                version: 1,
                folders: [{ id: 'f_test', name: '꼬야', emoji: '📁', color: 'rose', sortOrder: 0, createdAt: '2026-11-30T00:00:00.000Z' }],
                items: { f_test: [id] },
              }))""",
            [first_id],
        )
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(800)
        report['home_3'] = feed_info(page)
        page.screenshot(path=str(OUT / '06-home-comments-390x844.png'))
        page.locator('#home-feed .feed .item').first.screenshot(path=str(OUT / '07-card-comment-badge.png'))
        # 상세에 다녀와도 그대로인지
        page.click('a.item')
        page.wait_for_timeout(500)
        page.go_back()
        page.wait_for_timeout(500)
        report['home_after_detail'] = feed_info(page)
        report['errors_counts'] = errors
        ctx.close()

        # ── 3. 로그인 상태: 상세에서 댓글 쓰고 지우면 홈 숫자가 바로 바뀌는지 ──
        errors = []
        ctx, page = new_page(browser, errors)
        state = {'rows': []}

        def detail_route(route):
            req = route.request
            if req.method == 'GET':
                if 'select=product_id' in req.url:
                    rows = [{'product_id': first_id}] * 3
                    route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
                    return
                route.fulfill(status=200, content_type='application/json', body=json.dumps(state['rows']))
                return
            if req.method == 'POST':
                body = json.loads(req.post_data or '{}')
                row = {
                    'id': 'c_new',
                    'product_id': body.get('product_id'),
                    'nickname': body.get('nickname'),
                    'body': body.get('body'),
                    'user_id': body.get('user_id'),
                    'created_at': '2026-11-30T00:10:00.000Z',
                }
                state['rows'] = state['rows'] + [row]
                route.fulfill(status=201, content_type='application/json', body=json.dumps([row]))
                return
            if req.method == 'DELETE':
                state['rows'] = []
                route.fulfill(status=200, content_type='application/json', body=json.dumps([{'id': 'c_new'}]))
                return
            route.fulfill(status=200, content_type='application/json', body='[]')

        page.route('**/rest/v1/tumyeongbongji_comments*', detail_route)
        page.route('**/rest/v1/tumyeongbongji_profiles*', lambda r: r.fulfill(
            status=200, content_type='application/json',
            body=json.dumps([{'user_id': 'u_test', 'nickname': '테스터', 'provider': 'google'}])))
        page.route('**/rest/v1/rpc/tb_is_admin', lambda r: r.fulfill(
            status=200, content_type='application/json', body='false'))
        page.route('**/rest/v1/tumyeongbongji_folders*', lambda r: r.fulfill(
            status=200, content_type='application/json', body='[]'))
        page.route('**/rest/v1/tumyeongbongji_folder_items*', lambda r: r.fulfill(
            status=200, content_type='application/json', body='[]'))
        page.goto(base, wait_until='networkidle')
        page.evaluate(
            """() => localStorage.setItem('tb-auth-session', JSON.stringify({
                accessToken: 'test-token', refreshToken: '', expiresAt: 4102444800, tokenType: 'bearer',
                user: { id: 'u_test', email: 'tester@example.com', user_metadata: { nickname: '테스터' },
                        app_metadata: { provider: 'google' } }, provider: 'google',
              }))"""
        )
        page.reload(wait_until='networkidle')
        page.wait_for_timeout(700)
        report['home_signedin_before'] = feed_info(page)
        page.click('a.item')
        page.wait_for_timeout(700)
        page.fill('#cm-body', '라이브 확인용 테스트 댓글')
        page.click('#cm-submit')
        page.wait_for_timeout(900)
        report['after_post'] = {
            'comments_total': page.inner_text('#comments-total'),
            'list': page.locator('#comment-list .comment').count(),
        }
        page.screenshot(path=str(OUT / '08-detail-just-commented-390x844.png'))
        page.go_back()
        page.wait_for_timeout(700)
        report['home_after_post'] = feed_info(page)
        page.screenshot(path=str(OUT / '09-home-after-post-390x844.png'))
        # 이어서 지우고 다시 홈으로
        page.click('a.item')
        page.wait_for_timeout(700)
        page.click('#comment-list .comment-del')
        page.wait_for_timeout(800)
        report['after_delete'] = {'comments_total': page.inner_text('#comments-total')}
        page.go_back()
        page.wait_for_timeout(700)
        report['home_after_delete'] = feed_info(page)
        page.screenshot(path=str(OUT / '10-home-after-delete-390x844.png'))
        report['errors_signedin'] = errors
        ctx.close()
        browser.close()

    if httpd:
        httpd.shutdown()
    (OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
