"""속보이네 홈 검색 필터(제조사·칼로리)와 정렬(칼로리·그램·당·나트륨) 검증 (390×844).

  python3 tools/verify_filtersort.py [base_url] [tag]
  (기본: https://sokboyne.vercel.app/ 실서비스)
"""
import json
import os
import re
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
# LOCAL_ROOT를 주면 그 폴더의 파일을 라이브 도메인 위에서 그대로 서빙한다(배포 전 확인용)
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

report = {'base': BASE, 'tag': TAG, 'checks': [], 'console': [], 'pageerrors': [], 'failed': [], 'screens': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


def shot(page, name):
    path = OUT / f'filtersort-{TAG}-{name}.png'
    page.screenshot(path=str(path))
    report['screens'].append(str(path))
    return str(path)


def rows(page):
    return page.evaluate(
        """() => [...document.querySelectorAll('.feed > li')].map((li) => {
      const a = li.querySelector('a.item');
      const em = li.querySelector('.info em')?.textContent ?? '';
      const mini = [...li.querySelectorAll('.mini i')].map((i) => i.textContent);
      return {
        id: a.getAttribute('href').replace('#/p/', ''),
        name: li.querySelector('.info b')?.textContent ?? '',
        brand: li.querySelector('.info .bname')?.textContent ?? '',
        em,
        mini,
      };
    })"""
    )


def parse_em(em):
    m = re.search(r'([\d.]+)\s*(g|ml)\s*·\s*([\d]+)\s*kcal', em)
    return (float(m.group(1)), m.group(2), int(m.group(3))) if m else (None, None, None)


def parse_mini(mini):
    sodium = sugar = None
    for text in mini:
        m = re.search(r'나트륨\s*([\d.]+)', text)
        if m:
            sodium = float(m.group(1))
        m = re.search(r'당\s*([\d.]+)', text)
        if m:
            sugar = float(m.group(1))
    return sodium, sugar


def monotone(values, desc=False):
    clean = [v for v in values if v is not None]
    for a, b in zip(clean, clean[1:]):
        if (b < a) if not desc else (b > a):
            return False
    return True


def open_filter(page):
    page.click('#filter-open')
    page.wait_for_selector('.sheet-filter')
    page.wait_for_timeout(250)


def open_sort(page):
    page.click('#sort-open')
    page.wait_for_selector('.sort-list')
    page.wait_for_timeout(250)


def choose_sort(page, key, direction):
    open_sort(page)
    if key == 'default':
        page.click('.sort-key[data-sort="default"]')
    else:
        page.click(f'.sort-dir[data-sort="{key}"][data-dir="{direction}"]')
    page.click('#sort-close')
    page.wait_for_timeout(120)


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

    total = len(rows(page))
    check('처음 목록 92종', total == 92, f'{total}종')

    # 목록 헤더: 정렬 버튼은 결과 개수(92개) 바로 옆에, 도구 줄은 필터가 없으면 숨는다
    metrics = page.evaluate(
        """() => {
      const tools = document.querySelector('#home-tools');
      const toolsRect = tools.getBoundingClientRect();
      const chips = document.querySelector('.chips').getBoundingClientRect();
      const search = document.querySelector('.search').getBoundingClientRect();
      const filterRect = document.querySelector('#filter-open').getBoundingClientRect();
      const input = document.querySelector('#q').getBoundingClientRect();
      const head = document.querySelector('.section-head').getBoundingClientRect();
      const h2 = document.querySelector('.section-head h2').getBoundingClientRect();
      const count = document.querySelector('.section-count').getBoundingClientRect();
      const sort = document.querySelector('#sort-open').getBoundingClientRect();
      return {
        toolsHidden: getComputedStyle(tools).display === 'none',
        toolsH: Math.round(toolsRect.height),
        toolsTop: Math.round(toolsRect.top),
        toolsBottom: Math.round(toolsRect.bottom),
        feedTop: Math.round(document.querySelector('#home-feed').getBoundingClientRect().top),
        scrollW: document.documentElement.scrollWidth,
        bodyW: document.documentElement.clientWidth,
        filterBtn: filterRect.width,
        sortInSectionHead: !!document.querySelector('.section-head #sort-open'),
        sortAfterCount: Math.round(sort.left - count.right),
        sortSameRowAsCount: Math.round(Math.abs((sort.top + sort.height / 2) - (count.top + count.height / 2))),
        sortRight: Math.round(sort.right),
        sortCy: Math.round((sort.top + sort.height / 2) * 10) / 10,
        h2Cy: Math.round((h2.top + h2.height / 2) * 10) / 10,
        headOneLine: Math.round(head.height),
        sortH: Math.round(sort.height),
        filterInSearchRow: !!document.querySelector('.search-row #filter-open'),
        filterRightOfSearch: filterRect.left - search.right,
        filterSameRow: Math.abs(filterRect.top - search.top),
        filterMatchesSearchH: Math.abs(filterRect.height - search.height),
        filterAfterInput: input.right - filterRect.left,
        toolsHasFilter: !!document.querySelector('#home-tools #filter-open'),
        toolsHasSort: !!document.querySelector('#home-tools #sort-open'),
      };
    }"""
    )
    check('페이지 가로 스크롤 없음', metrics['scrollW'] <= metrics['bodyW'], f"{metrics['scrollW']}<={metrics['bodyW']}")
    check('필터 버튼은 검색줄 안', metrics['filterInSearchRow'], str(metrics['filterInSearchRow']))
    check('필터 버튼이 검색창 우측(같은 줄)', metrics['filterRightOfSearch'] >= 0 and metrics['filterSameRow'] <= 1, f"gap={metrics['filterRightOfSearch']}px topdiff={metrics['filterSameRow']}px")
    check('필터 버튼 높이 = 검색창 높이', metrics['filterMatchesSearchH'] <= 1, f"diff={metrics['filterMatchesSearchH']}px")
    check('필터 버튼이 입력창 오른쪽', metrics['filterAfterInput'] <= 0, f"{metrics['filterAfterInput']}px")
    check('도구 줄에 필터 버튼 없음', not metrics['toolsHasFilter'])
    check('정렬 버튼은 목록 헤더 안', metrics['sortInSectionHead'], str(metrics['sortInSectionHead']))
    check('정렬 버튼은 92개 바로 옆', 0 <= metrics['sortAfterCount'] <= 12 and metrics['sortSameRowAsCount'] <= 2, f"gap={metrics['sortAfterCount']}px rowdiff={metrics['sortSameRowAsCount']}px")
    check('정렬 버튼은 도구 줄에 없음', not metrics['toolsHasSort'])
    check('필터 없을 때 태그 줄 숨김', metrics['toolsHidden'] and metrics['toolsH'] == 0, f"display:none={metrics['toolsHidden']} h={metrics['toolsH']}")
    check('목록 헤더는 한 줄', metrics['headOneLine'] <= metrics['sortH'] + 26, f"head={metrics['headOneLine']}px sort={metrics['sortH']}px")
    check('목록 시작점이 340px 이하', metrics['feedTop'] <= 340, f"feedTop={metrics['feedTop']}")
    shot(page, '01-home')

    # 정렬 시트 모양
    open_sort(page)
    shot(page, '01b-sort-sheet')
    page.keyboard.press('Escape')
    page.wait_for_timeout(200)
    check('정렬 시트 닫힘', page.query_selector('.sort-list') is None)

    # ── 제조사 필터 ───────────────────────────────
    open_filter(page)
    brand_chips = page.eval_on_selector_all('.pick[data-brand]', 'els => els.map(e => e.textContent)')
    check('제조사 후보 = 전체 1 + 실제 제조사 25', len(brand_chips) == 26, f'{len(brand_chips)}개')
    shot(page, '02-filter-sheet')
    page.click('.pick[data-brand="해태"]')
    page.wait_for_timeout(150)
    haetae_count = page.evaluate("() => document.querySelectorAll('.feed > li').length")
    check('해태 필터 → 목록이 해태만', haetae_count > 0 and all('해태' in (r['brand'] or '') for r in rows(page)), f'{haetae_count}종')
    check('시트에 결과 개수 표시', f'{haetae_count}개 보기' in page.inner_text('#filter-done'), page.inner_text('#filter-done'))
    page.click('#filter-done')
    page.wait_for_timeout(150)
    check('도구 줄에 해태 태그', '해태' in page.inner_text('#home-tools'), page.inner_text('#home-tools').replace('\n', ' '))
    check('필터 켜면 태그 줄 보임', page.is_visible('#home-tools'))
    check('필터 배지 1', page.inner_text('#filter-open .tool-badge') == '1')
    check('필터 시 정렬 버튼은 그대로 헤더에', page.evaluate("() => !!document.querySelector('.section-head #sort-open')"))
    shot(page, '03-brand-filter')

    # ── 칼로리 구간 (해태 AND 300kcal 초과) ─────────
    open_filter(page)
    kcal_chips = page.eval_on_selector_all('.pick[data-kcal]', 'els => els.map(e => e.textContent)')
    check('칼로리 구간 4개', len(kcal_chips) == 4, ' / '.join(kcal_chips))
    page.click('.pick[data-kcal="gt300"]')
    page.wait_for_timeout(150)
    combo = rows(page)
    check('해태 + 300kcal 초과 AND', len(combo) > 0 and all('해태' in (r['brand'] or '') and parse_em(r['em'])[2] > 300 for r in combo), f'{len(combo)}종')
    check('필터 배지 2', page.inner_text('#filter-open .tool-badge') == '2', page.inner_text('#filter-open .tool-badge'))
    shot(page, '04-brand-kcal')
    page.click('#filter-done')
    page.wait_for_timeout(150)
    tags = page.inner_text('#home-tools')
    check('도구 줄에 두 조건 태그', '해태' in tags and '300kcal 초과' in tags, tags.replace('\n', ' '))
    check('초기화 버튼 표시', page.is_visible('#tools-reset'))

    # ── 정렬 4종 × 오름/내림 (필터 유지) ─────────────
    keys = {'kcal': lambda r: parse_em(r['em'])[2], 'weight': lambda r: parse_em(r['em'])[0], 'sugar': lambda r: parse_mini(r['mini'])[1], 'sodium': lambda r: parse_mini(r['mini'])[0]}
    for key, getter in keys.items():
        for direction in ('asc', 'desc'):
            choose_sort(page, key, direction)
            data = rows(page)
            values = [getter(r) for r in data]
            check(f'{key} {direction} 정렬', monotone(values, desc=(direction == 'desc')) and len(data) >= 3, f'{len(data)}종 {values[:5]}…')
            label = page.inner_text('#sort-open')
            expect = {'asc': '낮은순', 'desc': '높은순'}[direction]
            check(f'{key} {direction} 버튼 이름', expect in label, label.replace('\n', ' '))
    shot(page, '05-sorted')

    # ── 정렬은 필터와 독립, 초기화 ───────────────────
    choose_sort(page, 'default', 'asc')
    page.click('#tools-reset')
    page.wait_for_timeout(200)
    check('초기화 → 전체 92종', len(rows(page)) == 92, f"{len(rows(page))}종")
    check('초기화 → 필터 배지 없음', page.query_selector('#filter-open .tool-badge') is None)
    check('초기화 → 기본순', '기본순' in page.inner_text('#sort-open'))
    check('초기화 → 태그 없음', page.query_selector('.tool-tag') is None)
    check('초기화 → 태그 줄 다시 숨김', not page.is_visible('#home-tools'))
    shot(page, '06-reset')

    # ── 검색어 + 필터 + 정렬 조합 ────────────────────
    page.fill('#q', '초코')
    page.wait_for_timeout(250)
    q_count = len(rows(page))
    check('검색어 초코', q_count > 0, f'{q_count}종')
    open_filter(page)
    page.click('.pick[data-kcal="le100"]')
    page.wait_for_timeout(150)
    qk = rows(page)
    check('검색어 + 칼로리 구간 AND', all(parse_em(r['em'])[2] <= 100 for r in qk), f'{len(qk)}종')
    page.click('#filter-done')
    page.wait_for_timeout(150)
    choose_sort(page, 'sodium', 'desc')
    page.fill('#q', '')
    page.wait_for_timeout(200)
    comb = rows(page)
    check('정렬 유지 + 필터 유지', len(comb) > 0 and all(parse_em(r['em'])[2] <= 100 for r in comb) and monotone([parse_mini(r['mini'])[0] for r in comb], desc=True), f'{len(comb)}종')
    shot(page, '07-combo')

    # ── 상세에 다녀와도 필터·정렬이 그대로 ─────────────
    page.click('.feed > li a.item')
    page.wait_for_selector('#card-wrap svg')
    page.wait_for_timeout(200)
    page.click('#back')
    page.wait_for_selector('.section-head #sort-open')
    page.wait_for_timeout(250)
    keep = page.evaluate(
        """() => ({
      tags: [...document.querySelectorAll('.tool-tag')].map((t) => t.textContent.trim()),
      sort: document.querySelector('#sort-open')?.textContent.trim() ?? '',
      count: document.querySelector('.section-count')?.textContent.trim() ?? '',
      rows: document.querySelectorAll('.feed > li').length,
      toolsVisible: getComputedStyle(document.querySelector('#home-tools')).display !== 'none',
      badge: document.querySelector('#filter-open .tool-badge')?.textContent ?? '',
    })"""
    )
    check('상세 다녀와도 필터 태그 유지', keep['toolsVisible'] and len(keep['tags']) == 1 and keep['badge'] == '1', f"tags={keep['tags']} badge={keep['badge']}")
    check('상세 다녀와도 정렬 유지', '나트륨 높은순' in keep['sort'] and keep['rows'] == len(comb) and keep['count'] == f"{len(comb)}개", f"sort={keep['sort']} rows={keep['rows']} count={keep['count']}")
    shot(page, '07b-after-detail')

    # ── 빈 결과 ────────────────────────────────────
    page.fill('#q', '없는과자이름')
    page.wait_for_timeout(250)
    empty = page.inner_text('.empty')
    check('빈 결과 안내 + 초기화 버튼', '없어요' in empty and page.is_visible('#empty-reset'), empty.replace('\n', ' '))
    shot(page, '08-empty')
    page.click('#empty-reset')
    page.wait_for_timeout(250)
    check('빈 결과 초기화 → 전체', len(rows(page)) == 92 and page.input_value('#q') == '', f"{len(rows(page))}종")

    # ── 카테고리 + 필터, 시트 스크롤 ──────────────────
    page.click('[data-cat="drink"]')
    page.wait_for_timeout(200)
    drink_total = len(rows(page))
    open_filter(page)
    page.click('.pick[data-brand="롯데칠성음료"]')
    page.wait_for_timeout(150)
    page.click('#filter-done')
    page.wait_for_timeout(150)
    drink = rows(page)
    check('음료 카테고리 + 제조사 AND', all('롯데칠성음료' in (r['brand'] or '') for r in drink) and 0 < len(drink) <= drink_total, f'{len(drink)}/{drink_total}종')
    shot(page, '09-category-brand')

    # 작은 화면(390×568)에서 시트가 스크롤되고, 다시 그려도 보던 위치를 지키는지
    page.click('[data-cat="all"]')
    page.wait_for_timeout(150)
    page.click('#tools-reset')
    page.wait_for_timeout(200)
    page.set_viewport_size({'width': 390, 'height': 568})
    page.wait_for_timeout(200)
    open_filter(page)
    scroll = page.evaluate(
        """() => {
      const s = document.querySelector('.sheet');
      s.scrollTop = 260;
      const before = s.scrollTop;
      s.querySelector('.pick[data-brand=\"코카콜라음료\"]').click();
      return { before, after: s.scrollTop, brand: document.querySelector('.tool-tag')?.textContent ?? '' };
    }"""
    )
    page.wait_for_timeout(150)
    check('시트 다시 그려도 스크롤 위치 유지', scroll['before'] > 0 and abs(scroll['before'] - scroll['after']) <= 2 and '코카콜라음료' in scroll['brand'], str(scroll))
    page.click('#filter-clear')
    page.wait_for_timeout(150)
    page.click('#filter-done')
    page.wait_for_timeout(150)
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(200)

    # 키보드 Escape로 시트 닫기
    open_sort(page)
    page.keyboard.press('Escape')
    page.wait_for_timeout(150)
    check('Escape로 시트 닫힘', page.query_selector('.sort-list') is None)

    # ── 폭별 목록 헤더(320·390·414): 92개 + 정렬 버튼이 한 줄에, 잘리지 않게 ──────
    choose_sort(page, 'sodium', 'desc')  # 가장 긴 라벨 '나트륨 높은순'
    for width in (320, 390, 414):
        page.set_viewport_size({'width': width, 'height': 844})
        page.wait_for_timeout(200)
        m = page.evaluate(
            """() => {
          const head = document.querySelector('.section-head');
          const lh = document.querySelector('.section-head h2');
          const count = document.querySelector('.section-count');
          const sort = document.querySelector('#sort-open');
          const sr = sort.getBoundingClientRect();
          const cr = count.getBoundingClientRect();
          return {
            headH: Math.round(head.getBoundingClientRect().height),
            sortH: Math.round(sr.height),
            h2Clipped: lh.scrollWidth - lh.clientWidth,
            countClipped: count.scrollWidth - count.clientWidth,
            sortW: Math.round(sr.width),
            sortRight: Math.round(sr.right),
            gap: Math.round(sr.left - cr.right),
            sameRow: Math.round(Math.abs((sr.top + sr.height / 2) - (cr.top + cr.height / 2))),
            headOverflow: head.scrollWidth - head.clientWidth,
            pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
            vw: document.documentElement.clientWidth,
            sortLabel: sort.textContent.trim(),
          };
        }"""
        )
        check(f'{width}px 헤더 한 줄', m['headH'] <= m['sortH'] + 26, f"head={m['headH']}px sort={m['sortH']}px")
        check(f'{width}px 제목·개수 잘림 없음', m['h2Clipped'] <= 1 and m['countClipped'] <= 1, f"h2={m['h2Clipped']} count={m['countClipped']}")
        check(f'{width}px 정렬 버튼 한줄·잘림 없음', m['sameRow'] <= 2 and 0 <= m['gap'] <= 14 and m['sortRight'] <= m['vw'] - 12, f"gap={m['gap']} right={m['sortRight']}/{m['vw']} label={m['sortLabel']}")
        check(f'{width}px 헤더 가로 넘침 없음', m['headOverflow'] <= 0 and m['pageOverflow'] <= 0, f"head={m['headOverflow']} page={m['pageOverflow']}")
        shot(page, f'10-width-{width}')
    choose_sort(page, 'default', 'asc')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(200)

    report['console'] = [c for c in report['console']]
    errors = [c for c in report['console'] if c['type'] == 'error']
    check('콘솔 오류 0건', len(errors) == 0, json.dumps(errors[:3], ensure_ascii=False))
    check('페이지 예외 0건', len(report['pageerrors']) == 0, json.dumps(report['pageerrors'][:3], ensure_ascii=False))
    failed = [f for f in report['failed'] if 'favicon' not in f['url']]
    check('네트워크 실패 0건', len(failed) == 0, json.dumps(failed[:3], ensure_ascii=False))

    ctx.close()
    browser.close()

Path(OUT / f'filtersort-{TAG}.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
ok = sum(1 for c in report['checks'] if c['ok'])
print(f"\n{ok}/{len(report['checks'])} 통과 — {OUT / f'filtersort-{TAG}.json'}")
sys.exit(0 if ok == len(report['checks']) else 1)
