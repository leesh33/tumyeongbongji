"""1,133종 카탈로그 검증 (390×844 · iPhone UA).
홈 총 개수 · 60개 청크 렌더 · 검색 · 카테고리/제조사 필터 · 정렬 · 새 제품 상세 · 원재료 ? 팝업 · 콘솔/네트워크 오류 0
"""
import functools, json, sys, threading, re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'downloads'
SHOTS = OUT / 'shots1133'
SHOTS.mkdir(parents=True, exist_ok=True)
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
             '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4177/'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'local'

report = {'base': BASE, 'checks': [], 'errors': [], 'console': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


if '127.0.0.1' in BASE:
    handler = functools.partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    httpd = ThreadingHTTPServer(('127.0.0.1', 4177), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 390, 'height': 844}, user_agent=IPHONE_UA,
                            device_scale_factor=2, is_mobile=True, has_touch=True)
    console = []
    page.on('console', lambda m: console.append((m.type, m.text)))
    page.on('pageerror', lambda e: report['errors'].append(str(e)))
    failed = []
    page.on('requestfailed', lambda r: failed.append((r.url, r.failure)))

    page.goto(f'{BASE}#/', wait_until='networkidle')
    page.wait_for_selector('.feed .item', timeout=20000)

    count_text = page.inner_text('.section-count')
    check('홈 총 개수 표시 1,133개', count_text.replace(',', '') == '1133개', count_text)
    items = page.locator('.feed .item')
    n0 = items.count()
    check('첫 화면은 60개만 그린다', n0 == 60, n0)
    more = page.locator('#feed-more')
    check('더 보기 버튼', more.count() == 1, more.inner_text() if more.count() else '없음')
    page.screenshot(path=str(SHOTS / f'{TAG}-home.png'))
    more.click()
    page.wait_for_timeout(300)
    n1 = page.locator('.feed .item').count()
    check('더 보기 → 120개', n1 == 120, n1)

    # 검색
    page.fill('#q', '새우깡')
    page.wait_for_timeout(400)
    search_count = page.inner_text('.section-count')
    names = page.locator('.feed .item b').all_inner_texts()
    check('검색 "새우깡" 결과', len(names) >= 3 and all('새우깡' in n for n in names), f'{search_count} · {names[:4]}')
    page.screenshot(path=str(SHOTS / f'{TAG}-search.png'))
    page.fill('#q', '')
    page.wait_for_timeout(300)

    # 카테고리
    page.click('.chip[data-cat="snack"]')
    page.wait_for_timeout(400)
    cat_count = page.inner_text('.section-count')
    check('과자 카테고리 434개', cat_count.replace(',', '') == '434개', cat_count)

    # 정렬: 칼로리 낮은순
    page.click('#sort-open')
    page.wait_for_timeout(300)
    page.get_by_text('칼로리', exact=True).first.click()
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / f'{TAG}-sortsheet.png'))
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    kcals = page.locator('.feed .item em').all_inner_texts()[:8]
    nums = [int(re.search(r'(\d[\d,]*) kcal', t).group(1).replace(',', '')) for t in kcals if re.search(r'(\d[\d,]*) kcal', t)]
    check('칼로리 낮은순 정렬', nums == sorted(nums) and len(nums) >= 5, nums)

    # 제조사 필터
    page.click('#filter-open')
    page.wait_for_timeout(400)
    page.screenshot(path=str(SHOTS / f'{TAG}-filter.png'))
    brand_btn = page.locator('.pick[data-brand="농심"]').first
    if brand_btn.count():
        brand_btn.click()
        page.wait_for_timeout(400)
        page.click('#filter-done')
        page.wait_for_timeout(500)
        bcount = page.inner_text('.section-count')
        bnames = page.locator('.feed .item .brand-badge .bname').all_inner_texts()
        check('제조사 필터(농심) 적용', '농심' in bnames and len(set(bnames)) == 1, f'{bcount} · {set(bnames)}')
    else:
        check('제조사 필터(농심) 적용', False, '농심 버튼 없음')
    page.screenshot(path=str(SHOTS / f'{TAG}-brandfilter.png'))

    # 정리 확인: 튀김가루(비간식)는 검색에 없다
    page.fill('#q', '튀김가루')
    page.wait_for_timeout(400)
    zero_text = page.inner_text('.section-count')
    check('비간식(튀김가루) 제거', zero_text.replace(',', '') == '0개', zero_text)
    page.fill('#q', '')
    page.wait_for_timeout(300)

    # 새 제품 상세 (신라면컵 · item_no 93)
    page.goto(f'{BASE}#/p/r1972015400180', wait_until='networkidle')
    page.wait_for_timeout(800)
    title = page.title()
    check('새 제품 상세 열림', '신라면컵' in title, title)
    page.screenshot(path=str(SHOTS / f'{TAG}-detail.png'), full_page=False)

    # 사용자 제보 제품: 멀티팩 4입 → 1봉지(120g) 기준으로 보이는지
    page.goto(f'{BASE}#/p/r19830358021158', wait_until='networkidle')
    page.wait_for_timeout(900)
    check('맵고시원한라면 상세 열림', '맵고시원한라면' in page.title(), page.title())
    card = page.inner_text('.card-stage')
    facts = page.inner_text('.facts')
    check('카드가 120g·500kcal 기준', '120g' in card and '500 kcal' in card, card.replace('\n', ' ')[-90:])
    check('멀티팩 전체 중량(480g·2,002kcal)이 사라짐', '480g' not in card and '2,002' not in card, card.replace('\n', ' ')[-90:])
    check('나트륨 1980mg 표시', '1980 mg' in facts and '7920' not in facts, facts.replace('\n', ' ')[:120])
    check('상세 제목 = 120g 기준', '120g' in facts, facts.replace('\n', ' ')[:60])
    page.screenshot(path=str(SHOTS / f'{TAG}-mapgo.png'), full_page=False)

    # 원재료 ? 팝업
    q = page.locator('.ing-q, .ing button, [data-ing]')
    if q.count():
        q.first.click()
        page.wait_for_timeout(400)
        popup = page.inner_text('.sheet, .ing-pop, [role=dialog]') if page.locator('.sheet, .ing-pop, [role=dialog]').count() else ''
        check('원재료 ? 팝업 열림', len(popup) > 20, popup[:60].replace('\n', ' '))
        page.screenshot(path=str(SHOTS / f'{TAG}-ingpopup.png'))
        page.keyboard.press('Escape')
    else:
        check('원재료 ? 팝업 열림', False, '? 버튼을 못 찾음')

    # 콘솔·네트워크
    errs = [c for c in console if c[0] in ('error',)]
    check('콘솔 오류 0', not errs, errs[:3])
    check('페이지 예외 0', not report['errors'], report['errors'][:2])
    check('실패한 요청 0', not failed, failed[:3])

    browser.close()

report['console'] = console[-10:]
Path(OUT / f'verify-{TAG}.json').write_text(json.dumps(report, ensure_ascii=False, indent=1))
bad = [c for c in report['checks'] if not c['ok']]
print(f'\n{len(report["checks"]) - len(bad)}/{len(report["checks"])} 통과')
sys.exit(1 if bad else 0)
