"""속보이네 정렬 '가나다순' 검증 (390×844).

  python3 tools/verify_sort_name.py [base_url] [tag]     (기본: 라이브)
  LOCAL_ROOT=/workspace/tumyeongbongji python3 tools/verify_sort_name.py [base_url] [tag]   (배포 전 로컬 파일)

확인하는 것
  ① 정렬 시트에 '가나다순'이 기본순 바로 다음에 나오고, 방향 버튼이 가→하 / 하→가로 보인다
  ② 가→하·하→가를 고르면 목록이 실제로 한국어 가나다순(숫자 자연 정렬 포함)이 된다
  ③ 도구 줄 정렬 버튼이 '이름 가→하' / '이름 하→가'로 보인다
  ④ 검색·카테고리와 함께 써도 가나다순이 유지된다
  ⑤ 콘솔 오류·페이지 예외·네트워크 실패 0건, 가로 넘침 없음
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

report = {'base': BASE, 'tag': TAG, 'local': LOCAL or '', 'checks': [], 'console': [], 'pageerrors': [], 'failed': [], 'screens': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


def shot(page, name):
    path = OUT / f'sortname-{TAG}-{name}.png'
    page.screenshot(path=str(path))
    report['screens'].append(str(path))
    return str(path)


def names(page):
    return page.evaluate("() => [...document.querySelectorAll('.feed > li .info b')].map((b) => b.textContent)")


def total_count(page):
    text = page.inner_text('.section-count')
    return int(''.join(ch for ch in text if ch.isdigit()))


def expected_names(page, query=None, category=None):
    """앱의 목록과 같은 필터를 건 뒤 한국어 로케일로 정렬한 기대 이름 순서."""
    return page.evaluate(
        """async ({ query, category }) => {
      const { listProducts } = await import('/lib/catalog.js');
      const { matchesProductQuery } = await import('/lib/admin.js');
      const coll = new Intl.Collator('ko-KR', { numeric: true });
      return listProducts()
        .filter((p) => (category ? p.category === category : true))
        .filter((p) => matchesProductQuery(p, query ?? '', { includeItemNo: false }))
        .map((p) => String(p?.name ?? ''))
        .sort(coll.compare);
    }""",
        {'query': query, 'category': category},
    )


def sorted_names(page):
    """앱이 실제로 들고 있는 목록을 한국어 로케일로 정렬한 기대 순서(모듈에서 직접 받아온다)."""
    return page.evaluate(
        """async () => {
      const { listProducts } = await import('/lib/catalog.js');
      const coll = new Intl.Collator('ko-KR', { numeric: true });
      return listProducts().map((p) => String(p?.name ?? '')).sort(coll.compare);
    }"""
    )


def sheet_rows(page):
    return page.evaluate(
        """() => [...document.querySelectorAll('.sort-row')].map((row) => ({
      key: row.querySelector('.sort-key')?.dataset.sort ?? '',
      label: row.querySelector('.sort-key')?.textContent.trim() ?? '',
      dirs: [...row.querySelectorAll('.sort-dir')].map((b) => b.textContent.trim()),
      hint: row.querySelector('.sort-hint')?.textContent.trim() ?? '',
    }))"""
    )


def open_sort(page):
    page.click('#sort-open')
    page.wait_for_selector('.sort-list')
    page.wait_for_timeout(250)


def choose(page, key, direction):
    open_sort(page)
    if direction is None:
        page.click(f'.sort-key[data-sort="{key}"]')
    else:
        page.click(f'.sort-dir[data-sort="{key}"][data-dir="{direction}"]')
    page.click('#sort-close')
    page.wait_for_timeout(180)


def rank_map(expected):
    """이름 → 기대 순서(같은 이름은 첫 위치). 화면에 보이는 이름들의 순서를 기대 순서와 맞춘다."""
    ranks = {}
    for i, name in enumerate(expected):
        ranks.setdefault(name, i)
    return ranks


def monotone(values, ranks, desc=False):
    for a, b in zip(values, values[1:]):
        ra, rb = ranks.get(a, -1), ranks.get(b, -1)
        if (ra > rb) if not desc else (ra < rb):
            return False, f'{a} → {b}'
    return True, ''


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=IPHONE_UA)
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
    page.wait_for_timeout(400)

    expected = sorted_names(page)
    ranks = rank_map(expected)
    count = total_count(page)
    check('목록 로드', count > 0 and len(expected) == count, f'헤더 {count}개 / 모듈 {len(expected)}종')

    # ── ① 시트: 가나다순 노출 + 방향 이름 ──────────────
    open_sort(page)
    rows = sheet_rows(page)
    labels = [r['label'] for r in rows]
    check('정렬 시트에 가나다순이 기본순 바로 다음', labels[:2] == ['기본순', '가나다순'], ' / '.join(labels))
    name_row = next((r for r in rows if r['key'] == 'name'), {})
    check('가나다순 방향 버튼 = 가→하 / 하→가', name_row.get('dirs') == ['가→하', '하→가'], str(name_row.get('dirs')))
    other_dirs = {r['key']: r['dirs'] for r in rows if r['key'] not in ('default', 'name')}
    check('숫자 정렬은 그대로 낮은순 / 높은순', all(d == ['낮은순', '높은순'] for d in other_dirs.values()), json.dumps(other_dirs, ensure_ascii=False))
    sheet_w = page.evaluate(
        """() => {
      const sheet = document.querySelector('.sheet');
      const rows = [...document.querySelectorAll('.sort-row')];
      return {
        overflow: sheet.scrollWidth - sheet.clientWidth,
        widest: Math.max(...rows.map((r) => r.scrollWidth - r.clientWidth)),
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    }"""
    )
    check('시트 가로 넘침 없음', sheet_w['overflow'] <= 0 and sheet_w['widest'] <= 0 and sheet_w['pageOverflow'] <= 0, str(sheet_w))
    shot(page, '01-sheet')
    page.click('#sort-close')
    page.wait_for_timeout(180)

    # ── ② 가→하 ─────────────────────────────────
    choose(page, 'name', 'asc')
    shown = names(page)
    ok, why = monotone(shown, ranks)
    check('가→하: 화면 목록이 오름차순', ok, why or f'{len(shown)}개 표시')
    check('가→하: 첫 항목이 전체 최솟값', bool(shown) and shown[0] == expected[0], f'첫 항목={shown[0]!r} 기대={expected[0]!r}')
    check('가→하: 화면 60개가 기대 순서와 일치', shown == expected[: len(shown)], f'{len(shown)}개 / 기대 {len(expected)}개')
    chip = page.inner_text('#sort-open')
    check('가→하: 정렬 버튼 이름 = 이름 가→하', '이름 가→하' in chip, chip.replace('\n', ' '))
    check('가→하: 정렬 버튼 켜짐 표시', 'on' in (page.get_attribute('#sort-open', 'class') or ''), page.get_attribute('#sort-open', 'class'))
    shot(page, '02-name-asc')

    # ── ② 하→가 ─────────────────────────────────
    choose(page, 'name', 'desc')
    shown_desc = names(page)
    ok, why = monotone(shown_desc, ranks, desc=True)
    check('하→가: 화면 목록이 내림차순', ok, why or f'{len(shown_desc)}개 표시')
    check('하→가: 첫 항목이 전체 최댓값', bool(shown_desc) and shown_desc[0] == expected[-1], f'첫 항목={shown_desc[0]!r} 기대={expected[-1]!r}')
    check('하→가: 화면 60개가 기대 순서와 일치', shown_desc == list(reversed(expected))[: len(shown_desc)], f'{len(shown_desc)}개')
    chip = page.inner_text('#sort-open')
    check('하→가: 정렬 버튼 이름 = 이름 하→가', '이름 하→가' in chip, chip.replace('\n', ' '))
    shot(page, '03-name-desc')

    # 시트를 다시 열어도 고른 방향이 표시된다
    open_sort(page)
    active = page.evaluate(
        """() => ({
      key: document.querySelector('.sort-key[data-sort="name"]')?.className ?? '',
      pressed: document.querySelector('.sort-dir[data-sort="name"][data-dir="desc"]')?.getAttribute('aria-pressed'),
      asc: document.querySelector('.sort-dir[data-sort="name"][data-dir="asc"]')?.getAttribute('aria-pressed'),
    })"""
    )
    check('시트에 가나다순·하→가 선택 표시', 'on' in active['key'] and active['pressed'] == 'true' and active['asc'] == 'false', str(active))
    shot(page, '04-sheet-active')
    page.click('#sort-close')
    page.wait_for_timeout(180)

    # ── ④ 검색·카테고리와 조합 ────────────────────────
    choose(page, 'name', 'asc')
    page.fill('#q', '초코')
    page.wait_for_timeout(300)
    q = names(page)
    ok, why = monotone(q, ranks)
    expected_q = expected_names(page, query='초코')
    check('검색 + 가나다순', ok and q == expected_q[: len(q)] and len(q) > 0, why or f'{len(q)}/{len(expected_q)}종 {q[:3]}')
    page.fill('#q', '')
    page.wait_for_timeout(250)

    page.click('[data-cat="drink"]')
    page.wait_for_timeout(250)
    drink = names(page)
    ok, why = monotone(drink, rank_map(expected))
    expected_drink = expected_names(page, category='drink')
    check('음료 카테고리 + 가나다순', ok and drink == expected_drink[: len(drink)] and len(drink) > 0, why or f'{len(drink)}/{len(expected_drink)}종')
    shot(page, '05-category-name')

    page.click('[data-cat="all"]')
    page.wait_for_timeout(200)
    before_detail = names(page)

    # ── 상세에 다녀와도 유지 ─────────────────────────
    page.click('.feed > li a.item')
    page.wait_for_selector('#card-wrap svg')
    page.wait_for_timeout(200)
    page.click('#back')
    page.wait_for_selector('.section-head #sort-open')
    page.wait_for_timeout(300)
    back = page.inner_text('#sort-open')
    check('상세 다녀와도 가나다순 유지', '이름 가→하' in back, back.replace('\n', ' '))
    after_detail = names(page)
    check('상세 다녀와도 순서 유지', after_detail == before_detail, f'{len(after_detail)}개')

    # ── 기본순 복귀 ─────────────────────────────────
    choose(page, 'default', None)
    chip = page.inner_text('#sort-open')
    check('기본순으로 되돌리기', chip.strip() == '기본순', chip.replace('\n', ' '))
    shot(page, '06-default')

    # 폭별로 정렬 버튼이 잘리지 않는지(가장 긴 '이름 가→하')
    choose(page, 'name', 'asc')
    for width in (320, 390, 414):
        page.set_viewport_size({'width': width, 'height': 844})
        page.wait_for_timeout(200)
        m = page.evaluate(
            """() => {
          const sort = document.querySelector('#sort-open');
          const sr = sort.getBoundingClientRect();
          return {
            label: sort.textContent.trim(),
            clipped: sort.scrollWidth - sort.clientWidth,
            right: Math.round(sr.right),
            vw: document.documentElement.clientWidth,
            pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        }"""
        )
        check(f'{width}px 정렬 버튼 잘림·넘침 없음', m['clipped'] <= 1 and m['right'] <= m['vw'] - 12 and m['pageOverflow'] <= 0, f"label={m['label']} clipped={m['clipped']} right={m['right']}/{m['vw']}")
        shot(page, f'07-width-{width}')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(200)

    errors = [c for c in report['console'] if c['type'] == 'error']
    check('콘솔 오류 0건', len(errors) == 0, json.dumps(errors[:3], ensure_ascii=False))
    check('페이지 예외 0건', len(report['pageerrors']) == 0, json.dumps(report['pageerrors'][:3], ensure_ascii=False))
    failed = [f for f in report['failed'] if 'favicon' not in f['url']]
    check('네트워크 실패 0건', len(failed) == 0, json.dumps(failed[:3], ensure_ascii=False))

    ctx.close()
    browser.close()

Path(OUT / f'sortname-{TAG}.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
ok = sum(1 for c in report['checks'] if c['ok'])
print(f"\n{ok}/{len(report['checks'])} 통과 — {OUT / f'sortname-{TAG}.json'}")
sys.exit(0 if ok == len(report['checks']) else 1)
