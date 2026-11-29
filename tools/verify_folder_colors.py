"""속보이네 내 폴더 — 여러 색 그룹핑·길게 눌러 담기 검증 (390×844).

  python3 tools/verify_folder_colors.py [base_url] [tag]                            (라이브)
  LOCAL_ROOT=/workspace/tumyeongbongji python3 tools/verify_folder_colors.py [base_url] [tag]   (배포 전 로컬 파일)

확인하는 것
  ① 새 폴더 시트의 8가지 색 스와치(aria-pressed), 자동 추천 순서(코랄→앰버→올리브…), 스와치로 고른 색 저장
  ② 홈 칩이 폴더마다 다른 색(틴트 배경 + 색 점), 고른 칩은 그 색 진한 배경 + 흰 글씨
  ③ 새로고침해도 색이 남는다(localStorage)
  ④ 폴더 관리 시트: 색 점 → 8색 열림 → 바로 저장, 이름을 바꿔도 색 유지
  ⑤ 담기 시트 줄의 색 점, 상세 '폴더에 담김' 안내의 색 점
  ⑥ 홈 목록 카드에 담긴 폴더 색 점(최대 3개 + 남은 수)
  ⑦ 카드 길게 누르기 → 상세로 가지 않고 담기 시트, 일반 탭 → 상세 이동, 10px 움직이면 취소
  ⑧ 폴더 시트 배경 스크롤 잠금, 320/390/414px 가로 넘침 없음, 콘솔·페이지·네트워크 오류 0건
"""
import json
import os
import sys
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

# lib/folders.js FOLDER_COLORS 와 같은 값
DOT = {
    'coral': '#e2603c',
    'amber': '#d98a1f',
    'olive': '#7a9a3f',
    'mint': '#2f9a8d',
    'sky': '#3f86c8',
    'lavender': '#7d6ac9',
    'rose': '#cf5c85',
    'slate': '#7a6a5c',
}
DEEP = {
    'coral': '#b8431f',
    'amber': '#a8630c',
    'olive': '#5c7a26',
    'mint': '#1f7a6f',
    'sky': '#2a6499',
    'lavender': '#5f4dab',
    'rose': '#a83f66',
    'slate': '#5b4d42',
}


def hex_rgb(value):
    value = value.lstrip('#')
    return f'rgb({int(value[0:2], 16)}, {int(value[2:4], 16)}, {int(value[4:6], 16)})'


report = {'base': BASE, 'tag': TAG, 'local': LOCAL or '', 'checks': [], 'console': [], 'pageerrors': [], 'failed': [], 'screens': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


def shot(page, name):
    path = OUT / f'foldercolor-{TAG}-{name}.png'
    page.screenshot(path=str(path))
    report['screens'].append(str(path))
    return str(path)


def chips(page):
    return page.evaluate(
        """() => [...document.querySelectorAll('#home-folders .folder-chip[data-folder]')].map((b) => {
      const dot = b.querySelector('.fc-dot');
      return {
        id: b.dataset.folder,
        name: b.querySelector('.fc-name')?.textContent.trim() ?? '',
        count: b.querySelector('.folder-n')?.textContent.trim() ?? '',
        on: b.getAttribute('aria-pressed') === 'true',
        dot: dot ? getComputedStyle(dot).backgroundColor : '',
        bg: getComputedStyle(b).backgroundColor,
        color: getComputedStyle(b).color,
      };
    })"""
    )


def swatches(page, scope=''):
    return page.evaluate(
        """(scope) => [...document.querySelectorAll(scope + ' .swatch')].map((b) => ({
      key: b.dataset.color,
      label: b.getAttribute('aria-label'),
      pressed: b.getAttribute('aria-pressed') === 'true',
      dot: getComputedStyle(b).backgroundColor,
      size: Math.round(b.getBoundingClientRect().width),
    }))""",
        scope,
    )


def local_store(page):
    return page.evaluate("() => { try { return JSON.parse(localStorage.getItem('tb-folders-v1') || 'null'); } catch { return null; } }")


def make_folder(page, name, color_key=''):
    page.click('#folder-new')
    page.wait_for_selector('#folder-name')
    page.wait_for_timeout(200)
    if color_key:
        page.click(f'.sheet .swatch[data-color="{color_key}"]')
    page.fill('#folder-name', name)
    page.click('#folder-create')
    page.wait_for_timeout(650)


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
    cdp = ctx.new_cdp_session(page)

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

    def touch(x, y, hold=0.0):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x, 'y': y}]})
        if hold:
            page.wait_for_timeout(int(hold * 1000))
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

    def card_box(page):
        return page.evaluate(
            """() => {
      const a = document.querySelector('.feed > li a.item');
      const r = a.getBoundingClientRect();
      return { x: r.x + 40, y: r.y + r.height / 2, href: a.getAttribute('href'), name: a.querySelector('.info b').textContent.trim() };
    }"""
        )

    def settle(page, ms=350):
        page.wait_for_timeout(ms)

    page.goto(BASE, wait_until='networkidle')
    page.wait_for_selector('.feed > li')
    page.evaluate("() => localStorage.removeItem('tb-folders-v1')")
    page.reload(wait_until='networkidle')
    page.wait_for_selector('.feed > li')
    settle(page, 400)

    # ── ① 새 폴더 시트의 색 고르기 ────────────────
    page.click('#folder-new')
    page.wait_for_selector('#folder-name')
    settle(page, 250)
    sw = swatches(page, '.sheet')
    check('새 폴더 시트에 색 동그라미 8개', len(sw) == 8, str([s['key'] for s in sw]))
    check('색마다 이름(aria-label)과 크기 26px', all(s['label'] for s in sw) and all(22 <= s['size'] <= 30 for s in sw), str(sw[:2]))
    check('처음 폴더는 코랄이 먼저 골라져 있다', sum(1 for s in sw if s['pressed']) == 1 and sw[0]['pressed'], str([(s['key'], s['pressed']) for s in sw]))
    check('스와치 색이 팔레트와 같다', sw[0]['dot'] == hex_rgb(DOT['coral']), sw[0]['dot'])
    locked = page.evaluate("() => getComputedStyle(document.body).position")
    check('새 폴더 시트가 열리면 배경 스크롤 잠금', locked == 'fixed', locked)
    shot(page, '01-new-sheet-swatches')
    page.fill('#folder-name', '아이 간식')
    page.click('#folder-create')
    page.wait_for_selector('#home-folders .folder-chip[data-folder]')
    settle(page, 500)

    make_folder(page, '음료')
    page.click('#folder-new')
    page.wait_for_selector('#folder-name')
    settle(page, 250)
    sw = swatches(page, '.sheet')
    check('세 번째 폴더는 올리브가 자동 추천', sw[2]['pressed'] and sum(1 for s in sw if s['pressed']) == 1, str([(s['key'], s['pressed']) for s in sw]))
    page.click('.sheet .swatch[data-color="lavender"]')
    settle(page, 150)
    pressed = [s['key'] for s in swatches(page, '.sheet') if s['pressed']]
    check('스와치를 누르면 그 색만 골라진다(라벤더)', pressed == ['lavender'], str(pressed))
    page.fill('#folder-name', '간식함')
    page.click('#folder-create')
    page.wait_for_timeout(650)

    cs = chips(page)
    check('폴더 3개의 칩이 서로 다른 색 점', len(cs) == 3 and len({c['dot'] for c in cs}) == 3, str([(c['name'], c['dot']) for c in cs]))
    check('방금 만든 폴더가 선택된 채 진한 색 배경', cs[2]['on'] and cs[2]['bg'] == hex_rgb(DEEP['lavender']), json.dumps(cs[2], ensure_ascii=False))
    check('선택된 칩 글씨는 흰색 계열', cs[2]['color'].startswith('rgb(255, 253, 248'), cs[2]['color'])

    # 선택을 풀면 칩마다 자기 색 점이 보인다
    page.locator('#home-folders .folder-chip[data-folder]').nth(2).click()
    settle(page, 300)
    cs = chips(page)
    check('칩 색 점이 각 폴더 색(코랄·앰버·라벤더)', [c['dot'] for c in cs] == [hex_rgb(DOT['coral']), hex_rgb(DOT['amber']), hex_rgb(DOT['lavender'])], str([c['dot'] for c in cs]))
    check('칩 배경은 폴더 색의 부드러운 틴트', cs[0]['bg'] == hex_rgb('#fdece5') and cs[2]['bg'] == hex_rgb('#eeebfa'), str([c['bg'] for c in cs]))
    shot(page, '02-home-colored-chips')

    store = local_store(page)
    check('기기에 색이 저장됨(coral·amber·lavender)', [f.get('color') for f in (store or {}).get('folders', [])] == ['coral', 'amber', 'lavender'], json.dumps((store or {}).get('folders', []), ensure_ascii=False)[:200])

    page.reload(wait_until='networkidle')
    page.wait_for_selector('#home-folders .folder-chip[data-folder]')
    settle(page, 450)
    cs = chips(page)
    check('새로고침해도 색이 그대로', [c['dot'] for c in cs] == [hex_rgb(DOT['coral']), hex_rgb(DOT['amber']), hex_rgb(DOT['lavender'])], str([c['dot'] for c in cs]))

    # ── ② 폴더 관리 시트에서 색 바꾸기 ──────────────
    page.click('#folder-manage')
    page.wait_for_selector('.folder-list .folder-item')
    settle(page, 300)
    dots = page.evaluate("() => [...document.querySelectorAll('.folder-list .folder-item')].map((li) => getComputedStyle(li.querySelector('.fi-dot')).backgroundColor)")
    check('관리 시트 줄마다 폴더 색 점', dots == [hex_rgb(DOT['coral']), hex_rgb(DOT['amber']), hex_rgb(DOT['lavender'])], str(dots))
    locked = page.evaluate("() => getComputedStyle(document.body).position")
    check('관리 시트도 배경 스크롤 잠금', locked == 'fixed', locked)
    shot(page, '03-manage-sheet')
    page.click('.folder-list .folder-item:nth-child(2) [data-color-open]')
    page.wait_for_selector('.folder-list [data-color-panel]')
    settle(page, 250)
    sw = swatches(page, '[data-color-panel]')
    check('색 점을 누르면 8색이 그 자리에서 열린다', len(sw) == 8 and any(s['key'] == 'amber' and s['pressed'] for s in sw), str([s['key'] for s in sw]))
    shot(page, '04-manage-swatches')
    page.click('[data-color-panel] .swatch[data-color="rose"]')
    page.wait_for_timeout(800)
    dots = page.evaluate("() => [...document.querySelectorAll('.folder-list .folder-item')].map((li) => getComputedStyle(li.querySelector('.fi-dot')).backgroundColor)")
    check('색을 고르면 바로 저장된다(음료 → 로즈)', dots[1] == hex_rgb(DOT['rose']), str(dots))
    # 이름을 바꿔도 색은 그대로
    page.click('.folder-list .folder-item:nth-child(2) [data-rename]')
    page.wait_for_selector('.folder-list .folder-rename input')
    settle(page, 200)
    inline = swatches(page, '.folder-list .folder-item.editing')
    check('이름 바꾸는 줄에도 색 스와치(로즈 선택)', len(inline) == 8 and any(s['key'] == 'rose' and s['pressed'] for s in inline), str([(s['key'], s['pressed']) for s in inline]))
    page.fill('.folder-list .folder-rename input', '마실 것')
    page.click('.folder-list .folder-rename .save')
    page.wait_for_timeout(800)
    store = local_store(page)
    names = [f.get('name') for f in (store or {}).get('folders', [])]
    colors = [f.get('color') for f in (store or {}).get('folders', [])]
    check('이름을 바꿔도 색은 유지(로즈)', names == ['아이 간식', '마실 것', '간식함'] and colors == ['coral', 'rose', 'lavender'], f'{names} / {colors}')
    page.click('#folder-manage-done')
    settle(page, 400)

    # 네 번째 폴더: 자동 추천은 민트 → 카드 색 점이 '3개 + 남은 수'가 되는지 본다
    make_folder(page, '과자')
    page.locator('#home-folders .folder-chip[data-folder]').nth(3).click()
    settle(page, 300)
    cs = chips(page)
    check('네 번째 폴더는 아직 안 쓴 색(앰버)으로 추천', len(cs) == 4 and cs[3]['dot'] == hex_rgb(DOT['amber']), str([(c['name'], c['dot']) for c in cs]))

    # ── ③ 담기 시트·상세 안내의 색 점 ──────────────
    first = page.evaluate("() => document.querySelector('.feed > li a').getAttribute('href')")
    first_name = page.evaluate("() => document.querySelector('.feed > li .info b').textContent.trim()")
    page.goto(f'{BASE}#/p/{first.split("/p/")[-1]}')
    page.wait_for_selector('#folder-add')
    settle(page, 500)
    page.click('#folder-add')
    page.wait_for_selector('.folder-pick-list .folder-row')
    settle(page, 300)
    rows = page.evaluate(
        """() => [...document.querySelectorAll('.folder-row')].map((b) => ({
      name: b.querySelector('.fr-name').textContent.trim(),
      dot: getComputedStyle(b.querySelector('.fr-dot')).backgroundColor,
      on: b.getAttribute('aria-pressed') === 'true',
      bg: getComputedStyle(b).backgroundColor,
    }))"""
    )
    check('담기 시트 줄마다 폴더 색 점', [r['dot'] for r in rows] == [hex_rgb(DOT['coral']), hex_rgb(DOT['rose']), hex_rgb(DOT['lavender']), hex_rgb(DOT['amber'])], str([(r['name'], r['dot']) for r in rows]))
    shot(page, '05-pick-sheet-colors')
    for idx in range(4):
        page.click(f'.folder-pick-list li:nth-child({idx + 1}) .folder-row')
        page.wait_for_timeout(650)
    rows = page.evaluate(
        """() => [...document.querySelectorAll('.folder-row')].map((b) => ({
      on: b.getAttribute('aria-pressed') === 'true', bg: getComputedStyle(b).backgroundColor, name: b.querySelector('.fr-name').textContent.trim() }))"""
    )
    check('네 폴더 모두 담기고 고른 줄은 그 색 배경', all(r['on'] for r in rows) and rows[1]['bg'] == hex_rgb('#fce8ef'), json.dumps(rows, ensure_ascii=False))
    page.click('#folder-pick-done')
    settle(page, 400)
    note = page.evaluate(
        """() => ({
      text: document.getElementById('folder-add-note').textContent,
      hidden: document.getElementById('folder-add-note').hidden,
      dots: [...document.querySelectorAll('#folder-add-note .fc-dot')].map((d) => getComputedStyle(d).backgroundColor),
      bg: getComputedStyle(document.getElementById('folder-add')).backgroundColor,
    })"""
    )
    check('상세 담김 안내에 폴더 이름·색 점(3개 + 외 1곳)', note['hidden'] is False and '아이 간식' in note['text'] and len(note['dots']) == 3 and '외 1곳' in note['text'], json.dumps(note, ensure_ascii=False))
    check('상세 버튼이 담긴 폴더 색으로 물든다', note['bg'] == hex_rgb('#fdece5'), note['bg'])
    shot(page, '06-detail-dots')

    # ── ④ 홈 카드의 색 점 + 길게 눌러 담기 ─────────
    page.goto(f'{BASE}#/')
    page.wait_for_selector('.feed > li')
    settle(page, 600)
    card = page.evaluate(
        """(name) => {
      const a = [...document.querySelectorAll('.feed > li a.item')].find((x) => x.querySelector('.info b').textContent.trim() === name);
      if (!a) return null;
      const dots = [...a.querySelectorAll('.item-folders .fi-dot')].map((d) => getComputedStyle(d).backgroundColor);
      return { dots, more: a.querySelector('.if-more')?.textContent ?? '', label: a.querySelector('.item-folders')?.getAttribute('aria-label') ?? '' };
    }""",
        first_name,
    )
    check('담긴 간식 카드에 폴더 색 점 3개 + 남은 수', card and card['dots'] == [hex_rgb(DOT['coral']), hex_rgb(DOT['rose']), hex_rgb(DOT['lavender'])] and card['more'] == '+1', json.dumps(card, ensure_ascii=False))
    check('카드 색 점에 폴더 이름 안내(aria-label)', card and '아이 간식' in card['label'], (card or {}).get('label', ''))
    shot(page, '07-home-card-dots')

    box = card_box(page)
    touch(box['x'], box['y'], hold=0.62)
    page.wait_for_timeout(500)
    opened = page.is_visible('#folder-pick-title')
    url_after_hold = page.evaluate("() => location.hash")
    check('카드를 길게 누르면 담기 시트가 열린다', opened, f'visible={opened}')
    check('길게 눌러도 상세로 이동하지 않는다', not url_after_hold.startswith('#/p/'), url_after_hold or '(빈 해시)')
    title = page.inner_text('#folder-pick-title') if opened else ''
    subtitle = page.evaluate("() => document.querySelector('.sheet .sheet-note')?.textContent ?? ''")
    check('시트에 누른 그 제품이 실린다', first_name in subtitle, subtitle)
    shot(page, '08-longpress-sheet')
    page.click('#folder-pick-done')
    settle(page, 500)
    check('시트를 닫아도 상세로 넘어가지 않는다', not page.evaluate("() => location.hash").startswith('#/p/'), page.evaluate("() => location.hash"))

    # 살짝 움직이면(스크롤 의도) 길게 눌러도 열리지 않는다
    box = card_box(page)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': box['x'], 'y': box['y']}]})
    for step in range(1, 5):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': box['x'], 'y': box['y'] - step * 12}]})
        page.wait_for_timeout(60)
    page.wait_for_timeout(450)
    cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    page.wait_for_timeout(400)
    check('손가락이 움직이면 길게 누르기가 취소된다', not page.is_visible('#folder-pick-title'), page.evaluate("() => location.hash"))

    # 일반 탭은 그대로 상세로
    page.goto(f'{BASE}#/')
    page.wait_for_selector('.feed > li')
    settle(page, 500)
    box = card_box(page)
    touch(box['x'], box['y'], hold=0.05)
    page.wait_for_timeout(700)
    hash_now = page.evaluate("() => location.hash")
    check('짧게 탭하면 그대로 상세로 이동', hash_now.startswith('#/p/') and box['href'] == hash_now, f'{hash_now} / {box["href"]}')
    shot(page, '09-tap-detail')

    # ── ⑤ 가로 넘침·오류 ───────────────────────────
    page.goto(f'{BASE}#/')
    page.wait_for_selector('#home-folders .folder-chip[data-folder]')
    settle(page, 450)
    widths = {}
    for w in (320, 390, 414):
        page.set_viewport_size({'width': w, 'height': 844})
        page.wait_for_timeout(300)
        widths[w] = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })")
    check('320/390/414px 가로 넘침 없음', all(v['sw'] <= v['cw'] + 1 for v in widths.values()), json.dumps(widths))
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(250)

    errors = [c for c in report['console'] if c['type'] == 'error']
    warns = [c for c in report['console'] if c['type'] == 'warning']
    check('콘솔 오류 0건', not errors, json.dumps(errors[:3], ensure_ascii=False))
    check('페이지 예외 0건', not report['pageerrors'], json.dumps(report['pageerrors'][:3], ensure_ascii=False))
    check('네트워크 실패 0건', not report['failed'], json.dumps(report['failed'][:3], ensure_ascii=False))
    if warns:
        print('참고: 경고', json.dumps(warns[:5], ensure_ascii=False))

    browser.close()

passed = sum(1 for c in report['checks'] if c['ok'])
total = len(report['checks'])
print(f'\n{passed}/{total} PASS')
Path(OUT / f'foldercolor-{TAG}.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
sys.exit(0 if passed == total else 1)
