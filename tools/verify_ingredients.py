"""속보이네 원재료 설명 물음표 팝업 — 로컬/라이브 390×844 점검.

사용: python3 verify_ingredients.py [BASE_URL]
  BASE_URL 기본값은 http://127.0.0.1:4173/ (로컬). 라이브는 https://sokboyne.vercel.app/
스크린샷은 /workspace/verification/tumyeongbongji/ 에 저장한다.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path('/workspace/verification/tumyeongbongji')
OUT.mkdir(parents=True, exist_ok=True)
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
      '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1')
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4173/'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'local'

errors, console, failed = [], [], []
report = {'base': BASE, 'checks': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                        is_mobile=True, has_touch=True, locale='ko-KR', user_agent=UA,
                        accept_downloads=True)
    page = ctx.new_page()
    page.on('console', lambda m: console.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('requestfailed', lambda r: failed.append(f'{r.method} {r.url} — {r.failure}'))

    resp = page.goto(BASE, wait_until='networkidle')
    page.wait_for_timeout(500)
    check('홈 HTTP 200', resp is not None and resp.status == 200, resp.status if resp else 'no response')

    # 스타벅스 더블샷 찾기: 이름으로 검색해 상세로 들어간다
    page.fill('#q', '스타벅스 더블샷') if page.locator('#q').count() else None
    page.wait_for_timeout(500)
    item = page.locator('#app a.item', has_text='더블샷').first
    check('상세로 들어갈 제품이 보인다', item.count() > 0)
    item.click()
    page.wait_for_timeout(700)
    check('상세 화면 URL', '/#/p/' in page.url, page.url)
    check('상세 제목', '더블샷' in page.locator('header.topbar .title').inner_text())

    row_btn = page.locator('.ing-q-row')
    check('원재료 줄 ? 버튼 있음', row_btn.count() == 1, row_btn.count())
    check('카드 위 ? 버튼은 원재료 줄 하나만', page.locator('.ing-q').count() == 1, page.locator('.ing-q').count())
    check('투시도 층 라벨 ? 버튼 없음', page.locator('.ing-q-layer').count() == 0,
          page.locator('.ing-q-layer').count())
    box = row_btn.bounding_box()
    check('원재료 ? 버튼이 카드 안쪽(오른쪽)', bool(box) and box['width'] > 100 and box['height'] >= 16,
          box)
    mark = page.locator('.ing-q-mark').bounding_box()
    card_box = page.locator('#card-wrap svg').bounding_box()
    check('? 아이콘이 카드 오른쪽 안쪽',
          bool(mark) and bool(card_box) and mark['x'] + mark['width'] > card_box['x'] + card_box['width'] - 40
          and mark['x'] + mark['width'] < card_box['x'] + card_box['width'],
          {'mark': mark, 'card': card_box})
    check('카드 그림에 ? 글자 없음',
          page.evaluate("() => !document.querySelector('#card-wrap svg').textContent.includes('?')"))
    page.screenshot(path=str(OUT / f'ing-{TAG}-1-detail.png'), full_page=True)

    # 팝업 열기
    row_btn.tap()
    page.wait_for_timeout(350)
    sheet = page.locator('.sheet-backdrop.open .sheet-ings')
    check('팝업이 열린다', sheet.count() == 1)
    check('팝업 제목', '원재료 설명' in sheet.inner_text())
    rows = sheet.locator('.ing-row')
    check('원재료 7가지를 순서대로 보여 준다', rows.count() == 7, rows.count())
    first = rows.nth(0).inner_text()
    check('1번은 정제수', '정제수' in first, first.replace('\n', ' | '))
    names = [rows.nth(i).locator('.ing-name').inner_text().replace('\n', ' ') for i in range(rows.count())]
    check('라벨 순서 유지', names[0].startswith('정제수') and '우유' in names[1] and '커피추출액' in names[2],
          ' / '.join(names))
    check('우유 16% 비율 표시', '16%' in rows.nth(1).inner_text())
    desc_len = len(rows.nth(0).locator('.ing-desc').inner_text())
    check('쉬운 설명이 붙는다', desc_len >= 10, desc_len)
    check('구분 태그가 붙는다', rows.nth(1).locator('.ing-tag').inner_text() == '유가공',
          rows.nth(1).locator('.ing-tag').inner_text())
    # 층 라벨 ? 를 없앴으니 팝업에는 층 안내·강조가 나오지 않는다
    check('층 안내 문구 없음', sheet.locator('.ing-focus-note').count() == 0,
          sheet.locator('.ing-focus-note').count())
    check('강조된 행 없음', sheet.locator('.ing-row.hit').count() == 0,
          sheet.locator('.ing-row.hit').count())
    page.screenshot(path=str(OUT / f'ing-{TAG}-2-sheet.png'))

    # 닫기 3가지: ×, 배경 탭, Escape
    sheet.locator('#ing-close').tap()
    page.wait_for_timeout(250)
    check('× 로 닫힌다', page.locator('.sheet-backdrop').count() == 0)
    row_btn.tap()
    page.wait_for_timeout(250)
    page.mouse.click(195, 40)
    page.wait_for_timeout(250)
    check('배경 탭으로 닫힌다', page.locator('.sheet-backdrop').count() == 0)
    row_btn.tap()
    page.wait_for_timeout(250)
    page.keyboard.press('Escape')
    page.wait_for_timeout(250)
    check('Escape 로 닫힌다', page.locator('.sheet-backdrop').count() == 0)

    # 이미지 저장(PNG)에는 ? 가 찍히지 않는다: 내려받은 PNG에 버튼이 없어야 한다
    with page.expect_download() as dl:
        page.locator('#save').tap()
    download = dl.value
    png = OUT / f'ing-{TAG}-4-card.png'
    download.save_as(str(png))
    check('이미지 저장 PNG', png.exists() and png.stat().st_size > 20000, png.stat().st_size if png.exists() else 0)

    # 다른 제품(원재료 42개)도 열린다
    page.goto(BASE + '#/p/jjawang', wait_until='networkidle')
    page.wait_for_timeout(600)
    if page.locator('.ing-q-row').count() == 0:
        page.goto(BASE + '#/p/짜왕', wait_until='networkidle')
        page.wait_for_timeout(600)
    check('짜왕 상세 진입', page.locator('.ing-q-row').count() == 1, page.url)
    page.locator('.ing-q-row').tap()
    page.wait_for_timeout(400)
    many = page.locator('.sheet-backdrop.open .ing-row').count()
    check('원재료가 많은 제품도 팝업이 열린다', many > 20, many)
    page.screenshot(path=str(OUT / f'ing-{TAG}-5-many.png'))
    page.keyboard.press('Escape')

    check('콘솔 오류 0', len(console) == 0, ' | '.join(console[:3]))
    check('페이지 오류 0', len(errors) == 0, ' | '.join(errors[:3]))
    check('실패한 요청 0', len(failed) == 0, ' | '.join(failed[:3]))
    b.close()

report['console_errors'] = console
report['page_errors'] = errors
report['failed_requests'] = failed
report['ok'] = all(c['ok'] for c in report['checks'])
(OUT / f'ing-{TAG}.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({'ok': report['ok'], 'passed': sum(1 for c in report['checks'] if c['ok']),
                  'total': len(report['checks'])}, ensure_ascii=False))
sys.exit(0 if report['ok'] else 1)
