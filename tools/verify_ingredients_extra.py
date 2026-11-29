"""속보이네 원재료 팝업 — 안드로이드 크롬 + 직접 입력(낯선 원재료) 추가 점검.

사용: python3 verify_ingredients_extra.py [BASE_URL] [tag]
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path('/workspace/verification/tumyeongbongji')
OUT.mkdir(parents=True, exist_ok=True)
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
UA = ('Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) '
      'Chrome/131.0.0.0 Mobile Safari/537.36')
BASE = sys.argv[1] if len(sys.argv) > 1 else 'https://sokboyne.vercel.app/'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'live-android'

errors, console, failed = [], [], []
report = {'base': BASE, 'checks': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3,
                        is_mobile=True, has_touch=True, locale='ko-KR', user_agent=UA)
    page = ctx.new_page()
    page.on('console', lambda m: console.append(f'{m.type}: {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('requestfailed', lambda r: failed.append(f'{r.method} {r.url} — {r.failure}'))

    # 1) 여러 제품의 상세에서 팝업이 열리고 닫히는지
    for pid in ['banana-kick', 'jjawang', 'choco-heim']:
        page.goto(f'{BASE}#/p/{pid}', wait_until='networkidle')
        page.wait_for_timeout(600)
        btn = page.locator('.ing-q-row')
        if btn.count() != 1:
            check(f'{pid} ? 버튼', False, btn.count())
            continue
        btn.tap()
        page.wait_for_timeout(350)
        rows = page.locator('.sheet-backdrop.open .ing-row')
        ok = rows.count() > 0 and len(rows.nth(0).inner_text()) > 20
        check(f'{pid} 팝업 열림', ok, rows.count())
        page.keyboard.press('Escape')
        page.wait_for_timeout(200)
    page.goto(f'{BASE}#/p/banana-kick', wait_until='networkidle')
    page.wait_for_timeout(500)
    page.screenshot(path=str(OUT / f'ing-{TAG}-1-detail.png'), full_page=True)
    page.locator('.ing-q-row').tap()
    page.wait_for_timeout(350)
    page.screenshot(path=str(OUT / f'ing-{TAG}-2-sheet.png'))

    # 2) 직접 입력: 사전에 없는 원재료도 설명이 나온다
    page.goto(f'{BASE}#/custom', wait_until='networkidle')
    page.reload(wait_until='networkidle')
    page.wait_for_timeout(700)
    page.fill('#f-name', '테스트 과자')
    page.fill('#f-weight', '50')
    page.fill('#f-kcal', '250')
    page.fill('#f-sodium', '120')
    page.fill('#f-sugar', '9')
    page.fill('#f-fat', '11')
    page.fill('#f-ing', '수상한퓨레시럽 8%, 밀가루, 설탕, 블루베리맛시즈닝, 복숭아향')
    page.locator('#custom-form button[type=submit], form button[type=submit]').first.tap()
    page.wait_for_timeout(700)
    btn = page.locator('.ing-q-row')
    check('직접 입력 카드에도 ? 버튼', btn.count() == 1, btn.count())
    if btn.count() == 1:
        btn.tap()
        page.wait_for_timeout(350)
        sheet = page.locator('.sheet-backdrop.open .sheet-ings')
        rows = sheet.locator('.ing-row')
        texts = [rows.nth(i).inner_text().replace('\n', ' ') for i in range(rows.count())]
        check('직접 입력 원재료 5개', rows.count() == 5, ' / '.join(texts))
        check('낯선 원재료도 설명이 있다', all(len(t) > 25 for t in texts), ' / '.join(texts))
        check('접미사 폴백(시즈닝·향)', any('시즈닝' in t for t in texts) and any('향료' in t for t in texts),
              ' / '.join(texts))
        page.screenshot(path=str(OUT / f'ing-{TAG}-3-custom.png'))
        page.keyboard.press('Escape')

    check('콘솔 오류 0', len(console) == 0, ' | '.join(console[:3]))
    check('페이지 오류 0', len(errors) == 0, ' | '.join(errors[:3]))
    check('실패한 요청 0', len(failed) == 0, ' | '.join(failed[:3]))
    b.close()

report['console_errors'] = console
report['page_errors'] = errors
report['ok'] = all(c['ok'] for c in report['checks'])
(OUT / f'ing-{TAG}.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps({'ok': report['ok'], 'passed': sum(1 for c in report['checks'] if c['ok']),
                  'total': len(report['checks'])}, ensure_ascii=False))
sys.exit(0 if report['ok'] else 1)
