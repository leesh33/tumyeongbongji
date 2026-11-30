"""속보이네 App Store 심사 필수 화면 검증 (390×844).

  python3 tools/verify_legal_account.py [base_url] [tag]                      (기본: 라이브)
  # 배포 전 로컬 파일 확인 (정적 서버를 먼저 띄운다)
  python3 -m http.server 4173 &
  LOCAL_ROOT=/workspace/tumyeongbongji python3 tools/verify_legal_account.py http://127.0.0.1:4173/ local

확인하는 것
  ① #/privacy · #/terms — 로그인 없이 열리고, 항목·문의처가 보인다(가로 넘침 없음)
  ② 홈 하단·로그인 시트·내 프로필 시트에서 두 문서로 갈 수 있다
  ③ 로그인한 상태에서 [계정 삭제] → 확인 문구를 넣어야 버튼이 열리고,
     댓글 → 폴더 → 프로필 순서로 DELETE가 나가고 세션·기기 사본이 지워진다
  ④ 앱(iOS) 환경: 로그인은 시스템 브라우저 + sokboyne://auth-callback 복귀
  ⑤ 콘솔 오류·페이지 예외 0건

Supabase 응답은 전부 가로채서 메모리로 돌려준다 — 실제 DB는 건드리지 않는다.
"""
import json
import os
import sys
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = Path('/workspace/verification/tumyeongbongji')
OUT.mkdir(parents=True, exist_ok=True)
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
IPHONE_UA = (
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
)

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'https://sokboyne.vercel.app/').rstrip('/') + '/'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'live'
LOCAL = os.environ.get('LOCAL_ROOT')
SUPABASE_URL = 'https://nhdzexqkibotubfovbpa.supabase.co'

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

report = {
    'base': BASE,
    'tag': TAG,
    'local': LOCAL or '',
    'checks': [],
    'console': [],
    'pageerrors': [],
    'writes': [],
    'screens': [],
}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


def shot(page, name):
    path = OUT / f'legal-{TAG}-{name}.png'
    page.screenshot(path=str(path))
    report['screens'].append(str(path))
    return str(path)


SESSION = {
    'accessToken': 'test-access-token',
    'refreshToken': 'test-refresh-token',
    'expiresAt': 4102444800,  # 2100-01-01 — refresh 하지 않는다
    'tokenType': 'bearer',
    'provider': 'google',
    'user': {
        'id': '00000000-0000-4000-8000-000000000001',
        'email': 'tester@example.com',
        'app_metadata': {'provider': 'google'},
        'user_metadata': {'nickname': '검증용'},
    },
}


def make_supabase_router(page):
    """Supabase 요청을 메모리 응답으로 바꾼다. 쓰기는 report['writes'] 에 남긴다."""

    def handler(route):
        request = route.request
        url = request.url
        method = request.method
        path = urlparse(url).path
        query = urlparse(url).query

        if path.startswith('/auth/v1/logout'):
            report['writes'].append({'method': method, 'path': path, 'body': ''})
            return route.fulfill(status=204, body='')

        if path.startswith('/auth/v1/token'):
            return route.fulfill(
                status=200,
                content_type='application/json',
                body=json.dumps(
                    {
                        'access_token': 'refreshed-token',
                        'refresh_token': 'refreshed-refresh',
                        'expires_in': 3600,
                        'token_type': 'bearer',
                        'user': SESSION['user'],
                    }
                ),
            )

        if path.startswith('/rest/v1/rpc/'):
            return route.fulfill(status=200, content_type='application/json', body='false')

        table = path.rsplit('/', 1)[-1]
        if method == 'DELETE':
            report['writes'].append({'method': 'DELETE', 'path': path, 'query': query})
            if table == 'tumyeongbongji_profiles':
                return route.fulfill(
                    status=200,
                    content_type='application/json',
                    body=json.dumps([{'user_id': SESSION['user']['id']}]),
                )
            return route.fulfill(status=200, content_type='application/json', body='[{"id":"x"}]')

        if method in ('POST', 'PATCH'):
            report['writes'].append({'method': method, 'path': path, 'query': query})
            return route.fulfill(status=201, content_type='application/json', body='[]')

        # GET
        if table == 'tumyeongbongji_profiles':
            rows = [{'user_id': SESSION['user']['id'], 'nickname': '검증용', 'provider': 'google', 'created_at': '', 'updated_at': ''}]
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
        if table == 'tumyeongbongji_folders':
            rows = [{'id': 'f1', 'name': '아이 간식', 'emoji': '📁', 'color': 'coral', 'sort_order': 0, 'created_at': ''}]
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
        if table == 'tumyeongbongji_folder_items':
            rows = [{'folder_id': 'f1', 'product_id': 'choco-heim', 'created_at': ''}]
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(rows))
        if table == 'tumyeongbongji_comments':
            if 'user_id=eq.' in query:
                return route.fulfill(
                    status=200,
                    content_type='application/json',
                    body=json.dumps([{'id': 'c1', 'product_id': 'choco-heim', 'created_at': ''}, {'id': 'c2', 'product_id': 'choco-heim', 'created_at': ''}]),
                )
            return route.fulfill(status=200, content_type='application/json', body='[]')
        return route.fulfill(status=200, content_type='application/json', body='[]')

    page.route(f'{SUPABASE_URL}/**', handler)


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

    def prepare(target):
        """로컬 파일 서빙 + Supabase 모의 응답을 페이지마다 붙인다(page.route 는 페이지 단위)."""
        if LOCAL:
            target.route(f'{origin}/**', serve_local)
        make_supabase_router(target)

    prepare(page)
    page.on('console', lambda m: report['console'].append({'type': m.type, 'text': m.text}) if m.type in ('error', 'warning') else None)
    page.on('pageerror', lambda e: report['pageerrors'].append(str(e)))

    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.feed > li')

    # ── ① 개인정보처리방침·이용약관 (로그인 없이) ──────────
    page.goto(f'{BASE}#/privacy', wait_until='networkidle')
    page.wait_for_selector('#legal-privacy')
    page.wait_for_timeout(250)
    privacy = page.evaluate(
        """() => ({
      title: document.querySelector('.topbar .title')?.textContent.trim() ?? '',
      meta: document.querySelector('.legal-meta')?.textContent.trim() ?? '',
      sections: [...document.querySelectorAll('.legal-sec h2')].map((h) => h.textContent.trim()),
      contact: document.querySelector('.legal-contact a')?.getAttribute('href') ?? '',
      otherHref: document.querySelector('.legal-links a')?.getAttribute('href') ?? '',
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      docTitle: document.title,
    })"""
    )
    check('개인정보처리방침이 로그인 없이 열린다', '개인정보처리방침' in privacy['title'], privacy['title'])
    check('방침에 항목이 8개 이상 있다', len(privacy['sections']) >= 8, f"{len(privacy['sections'])}개: {privacy['sections'][:3]}")
    check('방침에 시행일 표기', '시행일' in privacy['meta'], privacy['meta'])
    check('방침 문의처가 메일 링크', privacy['contact'].startswith('mailto:'), privacy['contact'])
    check('방침에 가로 넘침 없음(390px)', privacy['overflow'] <= 0, str(privacy['overflow']))
    check('탭 제목에 문서 이름', '개인정보처리방침' in privacy['docTitle'], privacy['docTitle'])
    shot(page, '01-privacy')

    page.click('.legal-links a')
    page.wait_for_selector('#legal-terms')
    page.wait_for_timeout(250)
    terms = page.evaluate(
        """() => ({
      title: document.querySelector('.topbar .title')?.textContent.trim() ?? '',
      sections: [...document.querySelectorAll('.legal-sec h2')].map((h) => h.textContent.trim()),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      body: document.querySelector('.legal').innerText,
    })"""
    )
    check('이용약관으로 이동된다', '이용약관' in terms['title'], terms['title'])
    check('약관에 제휴·책임 안내가 있다', '제휴' in terms['body'] and '책임' in terms['body'])
    check('약관에 가로 넘침 없음(390px)', terms['overflow'] <= 0, str(terms['overflow']))
    shot(page, '02-terms')

    page.click('#back')
    page.wait_for_timeout(300)
    check('뒤로 가면 직전 방침으로 돌아온다', page.locator('#legal-privacy').count() == 1)
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.feed > li')

    # ── ② 홈·로그인 시트에서 두 문서로 가는 길 ─────────────
    check('홈 하단에 방침·약관 링크', page.is_visible('.foot-note a[href="#/privacy"]') and page.is_visible('.foot-note a[href="#/terms"]'))
    page.click('#auth-btn')
    page.wait_for_selector('.provider-list')
    page.wait_for_timeout(250)
    links = page.evaluate("() => [...document.querySelectorAll('.sheet-legal')].map((a) => ({ text: a.textContent.trim(), href: a.getAttribute('href') }))")
    check('로그인 시트에 방침·약관 링크', [x['href'] for x in links] == ['#/privacy', '#/terms'], str(links))
    shot(page, '03-login-sheet')
    page.click('.sheet-legal[href="#/privacy"]')
    page.wait_for_selector('#legal-privacy')
    page.wait_for_timeout(250)
    check('시트의 링크로 방침이 열리고 시트는 닫힌다', page.is_visible('#legal-privacy') and page.locator('.sheet').count() == 0)
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.feed > li')

    # ── ③ 로그인 상태: 계정 삭제 ───────────────────────────
    page.evaluate("(session) => localStorage.setItem('tb-auth-session', JSON.stringify(session))", SESSION)
    page.reload(wait_until='networkidle')
    page.wait_for_selector('#auth-btn')
    page.wait_for_timeout(600)
    check('로그인 상태로 프로필 칩이 보인다', '검증용' in page.inner_text('#auth-btn'), page.inner_text('#auth-btn'))

    page.click('#auth-btn')
    page.wait_for_selector('#nick-form')
    page.wait_for_timeout(250)
    check('내 프로필 시트에 계정 삭제 버튼', page.is_visible('#delete-account'), page.inner_text('#delete-account'))
    shot(page, '04-profile-sheet')

    page.click('#delete-account')
    page.wait_for_selector('#delete-form')
    page.wait_for_timeout(300)
    gate = page.evaluate("() => ({ disabled: document.querySelector('#delete-do').disabled, note: document.querySelector('.sheet-note').innerText })")
    check('확인 문구 없이는 삭제 버튼이 잠겨 있다', gate['disabled'] is True, json.dumps(gate, ensure_ascii=False))
    check('삭제 안내에 되돌릴 수 없음 표시', '되돌릴 수 없' in gate['note'], gate['note'])
    shot(page, '05-delete-sheet')

    page.fill('#delete-word', '삭제')
    page.wait_for_timeout(150)
    check('‘삭제’를 넣으면 버튼이 열린다', page.evaluate("() => document.querySelector('#delete-do').disabled") is False)

    report['writes'].clear()
    page.click('#delete-do')
    page.wait_for_timeout(1200)

    deletes = [w for w in report['writes'] if w['method'] == 'DELETE']
    order = [w['path'].rsplit('/', 1)[-1] + '?' + w.get('query', '')[:24] for w in deletes]
    check('댓글 2건을 먼저 지운다', sum(1 for w in deletes if 'tumyeongbongji_comments' in w['path']) == 2, str(order))
    check('폴더를 지운다', sum(1 for w in deletes if w['path'].endswith('tumyeongbongji_folders')) == 1, str(order))
    check('프로필을 지운다', sum(1 for w in deletes if 'tumyeongbongji_profiles' in w['path']) == 1, str(order))
    check(
        '삭제 순서: 댓글 → 폴더 → 프로필',
        order[0].startswith('tumyeongbongji_comments') and 'tumyeongbongji_folders' in order[-2] and 'profiles' in order[-1],
        str(order),
    )
    check('서버 로그아웃도 함께 한다', any('/auth/v1/logout' in w['path'] for w in report['writes']))

    after = page.evaluate(
        """() => ({
      session: localStorage.getItem('tb-auth-session'),
      nick: localStorage.getItem('tb-nickname'),
      folders: localStorage.getItem('tb-folders-v1'),
      toast: document.getElementById('toast').textContent,
      toastHidden: document.getElementById('toast').hidden,
      sheet: document.querySelectorAll('.sheet').length,
      chip: document.getElementById('auth-btn')?.textContent.trim() ?? '',
      hash: location.hash,
    })"""
    )
    check('기기에서 세션·닉네임·폴더 사본이 지워진다', not after['session'] and not after['nick'] and not after['folders'], json.dumps(after, ensure_ascii=False))
    check('삭제 안내 토스트가 뜬다', '삭제했어요' in after['toast'] and after['toastHidden'] is False, after['toast'])
    check('시트가 닫히고 로그인 버튼으로 돌아간다', after['sheet'] == 0 and after['chip'] == '로그인', json.dumps({k: after[k] for k in ('sheet', 'chip')}, ensure_ascii=False))
    shot(page, '06-after-delete')

    # ── ④ 앱(iOS Capacitor) 안 로그인: 시스템 브라우저 + 딥링크 복귀 ──
    #  window.Capacitor 를 흉내 내 본다. 실제 iOS 가 아니므로
    #  '앱이면 Browser.open 으로 열고, sokboyne://auth-callback 으로 돌아와 세션을 교환하는지'만 본다.
    NATIVE_SHIM = """
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        Browser: {
          open: async (options) => { window.__opened = options.url; },
          close: async () => { window.__closed = (window.__closed || 0) + 1; },
        },
        App: {
          getLaunchUrl: async () => ({ url: '' }),
          addListener: async (event, handler) => { window.__appUrlOpen = handler; return { remove() {} }; },
        },
      },
    };
    """
    native = ctx.new_page()
    prepare(native)
    native.add_init_script(NATIVE_SHIM)
    native_errors = []
    native.on('pageerror', lambda e: native_errors.append(str(e)))
    native.goto(BASE, wait_until='networkidle')
    native.wait_for_selector('.feed > li')
    native.wait_for_timeout(400)
    check('앱 환경을 인식해 딥링크를 구독한다', native.evaluate("() => typeof window.__appUrlOpen === 'function'"))

    native.click('#auth-btn')
    native.wait_for_selector('.provider.google')
    native.click('.provider.google')
    native.wait_for_timeout(600)
    opened = native.evaluate("() => window.__opened || ''")
    check('앱에서는 로그인 화면을 시스템 브라우저로 연다', '/auth/v1/authorize' in opened and 'provider=google' in opened, opened[:110])
    check('복귀 주소가 sokboyne://auth-callback', 'redirect_to=sokboyne%3A%2F%2Fauth-callback' in opened, opened[opened.find('redirect_to') : opened.find('redirect_to') + 56])

    native.evaluate("() => window.__appUrlOpen({ url: 'sokboyne://auth-callback?code=test-code' })")
    native.wait_for_timeout(1500)
    native_state = native.evaluate(
        """() => ({
      session: Boolean(localStorage.getItem('tb-auth-session')),
      chip: document.getElementById('auth-btn')?.textContent.trim() ?? '',
      closed: window.__closed || 0,
      toast: document.getElementById('toast').textContent,
    })"""
    )
    check('딥링크로 돌아오면 세션이 생기고 닉네임이 보인다', native_state['session'] and native_state['chip'] == '검증용', json.dumps(native_state, ensure_ascii=False))
    check('복귀 뒤 시스템 브라우저를 닫는다', native_state['closed'] >= 1, str(native_state['closed']))
    check('로그인 안내 토스트', '로그인됐어요' in native_state['toast'], native_state['toast'])
    check('앱 환경 페이지 예외 0건', len(native_errors) == 0, str(native_errors[:2]))

    # ── ⑤ 콘솔 ─────────────────────────────────────────────
    errors = [c for c in report['console'] if c['type'] == 'error']
    check('콘솔 오류 0건', len(errors) == 0, json.dumps(errors[:3], ensure_ascii=False))
    check('페이지 예외 0건', len(report['pageerrors']) == 0, str(report['pageerrors'][:2]))

    ctx.close()
    browser.close()

report['ok'] = all(c['ok'] for c in report['checks'])
(OUT / f'verify-legal-{TAG}.json').write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding='utf-8')
print()
print(f"{'ALL PASS' if report['ok'] else 'FAILED'} — {sum(1 for c in report['checks'] if c['ok'])}/{len(report['checks'])}")
sys.exit(0 if report['ok'] else 1)
