"""속보이네 #/custom 등록 제보 + 중복 안내 로컬 검증 (390×844).

  python3 tools/verify_pending_submissions.py [base_url] [tag]
  (기본: http://127.0.0.1:4188/ 로컬 서버, 라이브 DB 사용)
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path('/workspace/verification/tumyeongbongji')
OUT.mkdir(parents=True, exist_ok=True)
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
IPHONE_UA = (
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
    '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
)

BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4188/').rstrip('/') + '/'
TAG = sys.argv[2] if len(sys.argv) > 2 else 'local'
TEST_NAME = '자동검증 제보과자'
TEST_BRAND = '검증용제과'

report = {'base': BASE, 'tag': TAG, 'checks': [], 'console': [], 'pageerrors': [], 'screens': []}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


def shot(page, name):
    path = OUT / f'{TAG}-{name}-390x844.png'
    page.screenshot(path=str(path))
    report['screens'].append(str(path))
    return path


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=2, user_agent=IPHONE_UA)
    page.on('console', lambda m: report['console'].append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: report['pageerrors'].append(str(e)))

    # 1) 직접 입력 화면
    page.goto(BASE + '#/custom', wait_until='networkidle')
    page.wait_for_selector('#custom-form', timeout=20000)
    page.wait_for_timeout(500)
    shot(page, '01-custom-form')

    check('일반 유저 등록 버튼 노출', page.inner_text('#register-btn').strip() == '속보이네에 등록하기', page.inner_text('#register-btn'))
    check('등록 버튼 도움말', '어드민 승인' in page.inner_text('.register-help'), page.inner_text('.register-help'))

    # 2) 이미 있는 제품명(새우깡) → 중복 안내
    page.fill('#f-name', '새우깡')
    page.fill('#f-brand', '농심')
    page.fill('#f-weight', '90')
    page.fill('#f-kcal', '465')
    page.fill('#f-sodium', '610')
    page.fill('#f-sugar', '5')
    page.fill('#f-fat', '25')
    page.wait_for_timeout(700)
    page.wait_for_selector('#dup-banner:not([hidden])', timeout=8000)
    banner_text = page.inner_text('#dup-banner')
    check('중복 안내 배너 노출', '이미 속보이네에 등록된 제품이 있어요' in banner_text, banner_text.split('\n')[0])
    check('기존 제품 카드에 요약 표시', '새우깡' in banner_text and '465 kcal' in banner_text and '당 5g' in banner_text)
    check('중복이면 등록 버튼 잠김', page.locator('#register-btn').is_disabled())
    page.locator('#dup-banner').scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    shot(page, '02-custom-duplicate-banner')

    # 3) 카드 탭 → 기존 제품 상세
    page.click('#dup-banner .dup-card')
    page.wait_for_selector('.card-stage svg', timeout=20000)
    page.wait_for_timeout(600)
    check('기존 제품 상세로 이동', page.url.endswith('#/p/shrimp-cracker'), page.url)
    check('상세 제목이 새우깡', '새우깡' in page.inner_text('.topbar .title'), page.inner_text('.topbar .title'))
    shot(page, '03-existing-product-detail')

    # 4) 새 제품은 그대로 등록 → 승인 대기
    page.goto(BASE + '#/custom', wait_until='networkidle')
    page.wait_for_selector('#custom-form', timeout=20000)
    page.fill('#f-name', TEST_NAME)
    page.fill('#f-brand', TEST_BRAND)
    page.fill('#f-weight', '55')
    page.fill('#f-kcal', '280')
    page.fill('#f-sodium', '180')
    page.fill('#f-sugar', '9')
    page.fill('#f-fat', '11')
    page.fill('#f-carbs', '38')
    page.fill('#f-protein', '3')
    page.fill('#f-ing', '밀가루, 설탕, 팜유')
    page.wait_for_timeout(600)
    check('새 제품은 중복 배너 없음', page.locator('#dup-banner').is_hidden())
    check('새 제품은 등록 버튼 활성', page.locator('#register-btn').is_enabled())
    page.click('#register-btn')
    page.wait_for_selector('#register-status:not([hidden])', timeout=20000)
    page.wait_for_timeout(400)
    status = page.inner_text('#register-status')
    check('등록 완료 안내 문구', '어드민 승인 대기 데이터로 등록됐어요' in status, status)
    check('등록 후 버튼 표시', '접수' in page.inner_text('#register-btn'), page.inner_text('#register-btn'))
    shot(page, '04-custom-pending-submitted')

    check('접수 후 버튼 잠김(중복 전송 방지)', page.locator('#register-btn').is_disabled())

    # 5) 열량 없이 등록 시도 → 안내 (화면을 새로 불러 값 초기화)
    page.goto(BASE + '#/', wait_until='networkidle')
    page.goto(BASE + '#/custom', wait_until='networkidle')
    page.reload(wait_until='networkidle')
    page.wait_for_selector('#custom-form', timeout=20000)
    page.fill('#f-name', '열량없는과자')
    page.fill('#f-weight', '50')
    page.fill('#f-sodium', '100')
    page.fill('#f-sugar', '5')
    page.fill('#f-fat', '4')
    page.wait_for_timeout(400)
    page.click('#register-btn')
    page.wait_for_timeout(500)
    toast = page.inner_text('#toast') if page.locator('#toast').is_visible() else ''
    check('열량 없으면 등록 거절 안내', '열량' in toast, toast)

    # 6) 어드민 비로그인 차단
    page.goto(BASE + '#/admin', wait_until='networkidle')
    page.wait_for_selector('.admin-gate', timeout=20000)
    page.wait_for_timeout(400)
    gate = page.inner_text('.admin-gate')
    check('어드민 비로그인 차단', '관리자 계정으로 로그인' in gate, gate.split('\n')[0])
    shot(page, '05-admin-gate')

    browser.close()

errors = [c for c in report['checks'] if not c['ok']]
print('\n콘솔 오류:', len(report['console']), report['console'][:3])
print('페이지 오류:', len(report['pageerrors']), report['pageerrors'][:3])
print('실패:', len(errors))
Path(OUT / f'{TAG}-pending-submissions.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
sys.exit(1 if errors or report['pageerrors'] else 0)
