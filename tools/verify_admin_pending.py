"""속보이네 어드민 승인 대기 화면 검증 (390×844, 네트워크 모의).

관리자 계정 로그인은 사용자 구글 계정 인증이 필요해 이 환경에서 할 수 없다.
그래서 앱 코드는 그대로 두고, Supabase 응답만 모의해 승인 대기 목록·수정·승인 버튼이
어떻게 그려지고 동작하는지 확인한다. (라이브 데이터 변경 없음)

  python3 tools/verify_admin_pending.py [base_url]
"""
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path('/workspace/verification/tumyeongbongji')
OUT.mkdir(parents=True, exist_ok=True)
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
BASE = (sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4188/').rstrip('/') + '/'

APPROVED = [
    {
        'item_no': 1, 'id': 'banana-kick', 'name': '바나나킥', 'brand': '농심', 'category': 'snack',
        'unit': 'g', 'weight': 75, 'kcal': 320, 'sodium': 100, 'sugar': 37, 'fat': 4.6,
        'carbs': 66, 'protein': 3.2, 'ingredients': ['옥수수', '설탕'], 'bulk': [], 'note': '',
        'alt_links': [], 'is_active': True, 'approval_status': 'approved', 'submitted_by': None,
        'contributor_name': '', 'submitted_at': '2026-11-27T00:00:00Z',
    },
    {
        'item_no': 7, 'id': 'shrimp-cracker', 'name': '새우깡', 'brand': '농심', 'category': 'snack',
        'unit': 'g', 'weight': 90, 'kcal': 465, 'sodium': 610, 'sugar': 5, 'fat': 25,
        'carbs': 54, 'protein': 6, 'ingredients': ['소맥분', '새우살'], 'bulk': [], 'note': '',
        'alt_links': [], 'is_active': True, 'approval_status': 'approved', 'submitted_by': None,
        'contributor_name': '', 'submitted_at': '2026-11-27T00:00:00Z',
    },
]

PENDING = {
    'item_no': 93, 'id': 'sub-261129114702-eaa8d9', 'name': '자동검증 제보과자', 'brand': '검증용제과',
    'category': 'snack', 'unit': 'g', 'weight': 55, 'kcal': 280, 'sodium': 180, 'sugar': 9,
    'fat': 11, 'carbs': 38, 'protein': 3, 'ingredients': ['밀가루', '설탕', '팜유'], 'bulk': [],
    'note': '', 'alt_links': [], 'is_active': False, 'approval_status': 'pending',
    'submitted_by': None, 'contributor_name': '길동', 'submitted_at': '2026-11-29T02:47:00Z',
}

report = {'base': BASE, 'checks': [], 'console': [], 'pageerrors': [], 'screens': []}
state = {'approved': False}


def check(name, ok, detail=''):
    report['checks'].append({'name': name, 'ok': bool(ok), 'detail': str(detail)})
    print(('PASS ' if ok else 'FAIL ') + name + (f' — {detail}' if detail else ''))


def shot(page, name):
    path = OUT / f'admin-mock-{name}-390x844.png'
    page.screenshot(path=str(path))
    report['screens'].append(str(path))
    return path


def rows():
    pending = [] if state['approved'] else [{**PENDING, 'approval_status': 'pending', 'is_active': False}]
    approved = list(APPROVED)
    if state['approved']:
        approved.append({**PENDING, 'approval_status': 'approved', 'is_active': True})
    return approved + pending


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    now = int(time.time())
    context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2)
    context.add_init_script(
        "localStorage.setItem('tb-auth-session', JSON.stringify({"
        f"accessToken:'mock-admin-token',refreshToken:'',expiresAt:{now + 86400},tokenType:'bearer',"
        "user:{id:'00000000-0000-4000-8000-000000000001',email:'andy.leesh33@gmail.com',"
        "user_metadata:{full_name:'Andy Lee',name:'Andy Lee'},app_metadata:{provider:'google'}},provider:'google'}));"
    )

    def handle(route, request):
        url = request.url
        method = request.method
        if '/rest/v1/rpc/tb_is_admin' in url:
            return route.fulfill(status=200, content_type='application/json', body='true')
        if '/rest/v1/rpc/tb_approve_product' in url:
            state['approved'] = True
            return route.fulfill(
                status=200,
                content_type='application/json',
                body=json.dumps({'ok': True, 'id': PENDING['id'], 'item_no': 93, 'approval_status': 'approved'}),
            )
        if '/rest/v1/tumyeongbongji_products' in url:
            if method == 'GET':
                return route.fulfill(status=200, content_type='application/json', body=json.dumps(rows()))
            if method == 'POST':
                body = json.loads(request.post_data or '{}')
                body.update({'item_no': 96, 'approval_status': 'approved', 'is_active': True})
                return route.fulfill(status=201, content_type='application/json', body=json.dumps([body]))
            if method == 'PATCH':
                return route.fulfill(status=200, content_type='application/json', body=json.dumps([{**PENDING, 'name': '자동검증 제보과자(수정)'}]))
            return route.fulfill(status=200, content_type='application/json', body='[]')
        if '/rest/v1/' in url:
            return route.fulfill(status=200, content_type='application/json', body='[]')
        return route.continue_()

    page = context.new_page()
    page.route('https://nhdzexqkibotubfovbpa.supabase.co/**', handle)
    page.on('console', lambda m: report['console'].append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: report['pageerrors'].append(str(e)))

    page.goto(BASE + '#/admin', wait_until='networkidle')
    page.wait_for_selector('.admin-list', timeout=20000)
    page.wait_for_timeout(500)

    check('어드민 로그인 상태로 목록 열림', page.locator('.admin-tabs').count() == 1)
    chip = page.inner_text('[data-admin-filter="pending"]')
    check('승인 대기 칩에 개수 표시', chip.strip() == '승인 대기 1', chip)
    check('대기 제품이 목록 맨 위에 배지와 함께', '자동검증 제보과자' in page.inner_text('.admin-list') and '승인 대기' in page.inner_text('.admin-row.pending'))
    shot(page, '01-items-with-pending')

    page.click('[data-admin-filter="pending"]')
    page.wait_for_timeout(300)
    check('승인 대기 필터는 대기 건만 보여 준다', page.locator('.admin-row').count() == 1, page.locator('.admin-row').count())
    pending_text = page.inner_text('.admin-row.pending')
    check('제보자·성분 요약 노출', '길동' in pending_text and '당 9g' in pending_text and '나트륨 180mg' in pending_text)
    shot(page, '02-pending-filter')

    page.click('[data-approve]')
    page.wait_for_timeout(1200)
    toast = page.inner_text('#toast') if page.locator('#toast').is_visible() else ''
    check('승인 버튼 → 공개 안내', '공개했어요' in toast, toast)
    check('승인 후 대기 목록 비움', '승인 대기 중인 제품이 없어요' in page.inner_text('#admin-list'))
    shot(page, '03-after-approve')

    # 수정 화면(승인 전) 확인은 상태를 되돌려 다시 연다
    state['approved'] = False
    page.reload(wait_until='networkidle')
    page.wait_for_selector('.admin-list', timeout=20000)
    page.click('[data-admin-filter="pending"]')
    page.wait_for_timeout(300)
    page.click('.admin-row.pending [data-edit]')
    page.wait_for_selector('#admin-form', timeout=10000)
    page.wait_for_timeout(400)
    form_text = page.inner_text('.admin-form-card')
    check('수정 화면에 승인 안내', '승인 대기' in form_text and '길동' in form_text)
    check('수정 화면에 승인하고 공개 버튼', page.locator('#admin-approve').count() == 1)
    check('아이템 번호가 채워져 있음', page.input_value('#f-itemno') == '93', page.input_value('#f-itemno'))
    shot(page, '04-pending-edit-form')

    page.click('#admin-approve')
    page.wait_for_timeout(1500)
    toast = page.inner_text('#toast') if page.locator('#toast').is_visible() else ''
    check('수정 후 승인하고 공개 → 안내', '승인하고 전체 목록에 공개' in toast, toast)
    shot(page, '05-approved-from-form')

    # 5) 관리자 로그인 상태의 #/custom: '전체 목록에 바로 등록'
    page.goto(BASE + '#/custom', wait_until='networkidle')
    page.wait_for_selector('#custom-form', timeout=20000)
    page.wait_for_timeout(400)
    check('관리자에게는 바로 등록 버튼', page.inner_text('#register-btn').strip() == '전체 목록에 바로 등록', page.inner_text('#register-btn'))
    check('관리자 안내 문구', '바로 공개' in page.inner_text('.register-help'), page.inner_text('.register-help'))
    page.fill('#f-name', '관리자 등록 과자')
    page.fill('#f-brand', '테스트')
    page.fill('#f-weight', '40')
    page.fill('#f-kcal', '200')
    page.fill('#f-sodium', '120')
    page.fill('#f-sugar', '6')
    page.fill('#f-fat', '8')
    page.wait_for_timeout(400)
    shot(page, '06-admin-custom-form')
    page.click('#register-btn')
    page.wait_for_timeout(1500)
    check('관리자 바로 등록 → 상세로 이동', '/#/p/' in page.url, page.url)
    shot(page, '07-admin-registered-detail')

    browser.close()

errors = [c for c in report['checks'] if not c['ok']]
print('\n콘솔 오류:', len(report['console']), report['console'][:3])
print('페이지 오류:', len(report['pageerrors']), report['pageerrors'][:3])
print('실패:', len(errors))
Path(OUT / 'admin-mock-pending.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
sys.exit(1 if errors or report['pageerrors'] else 0)
