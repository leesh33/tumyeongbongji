"""iOS 앱 아이콘(1024×1024, 알파 없음) 만들기.

  python3 tools/make_ios_icon.py

tools/icon.svg 의 봉지 그림을 iOS 규격에 맞춰 다시 그린다.
  · iOS 는 아이콘 모서리를 시스템이 둥글게 잘라 내므로, 원본의 둥근 사각형 대신
    배경(#EFE4D6)을 캔버스 전체에 채운 '꽉 찬 정사각형'으로 그린다.
  · App Store 는 알파 채널이 있는 아이콘을 거절한다 → 마지막에 RGB 로 평탄화하고 알파가 없는지 확인한다.

결과: ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png (1024×1024)
"""
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
TARGET = ROOT / 'ios' / 'App' / 'App' / 'Assets.xcassets' / 'AppIcon.appiconset' / 'AppIcon-512@2x.png'
CHROME = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
SIZE = 1024
BG = '#EFE4D6'

# tools/icon.svg 의 봉지 그림(512 기준 좌표)을 그대로 쓰되 배경만 꽉 채운다.
SVG = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{SIZE}" height="{SIZE}">
  <rect width="512" height="512" fill="{BG}"/>
  <rect x="132" y="66" width="248" height="380" rx="34" fill="#FFFCF7" stroke="#C9B79C" stroke-width="8"/>
  <path d="M142 132h228" stroke="#E4D8C6" stroke-width="10"/>
  <rect x="156" y="252" width="200" height="86" fill="#E6B24A"/>
  <rect x="156" y="338" width="200" height="72" fill="#EFE2C2"/>
  <rect x="156" y="206" width="200" height="46" fill="#FBFAF5"/>
  <rect x="156" y="252" width="200" height="86" fill="url(#g)" opacity="0.35"/>
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#fff" stop-opacity="0.9"/>
      <stop offset="0.35" stop-color="#fff" stop-opacity="0"/>
      <stop offset="1" stop-color="#fff" stop-opacity="0.7"/>
    </linearGradient>
  </defs>
  <rect x="132" y="66" width="248" height="380" rx="34" fill="none" stroke="#FFFFFF" stroke-width="6"/>
</svg>"""

HTML = f"""<!doctype html><html><head><meta charset="utf-8" />
<style>
  html, body {{ margin: 0; padding: 0; background: {BG}; }}
  svg {{ display: block; width: {SIZE}px; height: {SIZE}px; }}
</style></head><body>{SVG}</body></html>"""


def main():
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    tmp_png = TARGET.with_name('icon-raw.png')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': SIZE, 'height': SIZE}, device_scale_factor=1)
        page.set_content(HTML)
        page.wait_for_timeout(200)
        page.screenshot(path=str(tmp_png), omit_background=False)
        browser.close()

    raw = Image.open(tmp_png)
    if raw.size != (SIZE, SIZE):
        print(f'FAIL 크기가 {raw.size} — {SIZE}×{SIZE} 이어야 한다')
        return 1
    # 알파가 있으면 배경색 위에 평탄화해 없앤다(모서리 반투명 제거)
    if raw.mode in ('RGBA', 'LA', 'P'):
        canvas = Image.new('RGB', raw.size, BG)
        rgba = raw.convert('RGBA')
        canvas.paste(rgba, (0, 0), rgba)
        flat = canvas
    else:
        flat = raw.convert('RGB')
    flat.save(TARGET, format='PNG')

    check = Image.open(TARGET)
    alpha = check.getchannel('A') if 'A' in check.getbands() else None
    print(f'saved {TARGET} — {check.size[0]}×{check.size[1]}, mode={check.mode}, alpha={"yes" if alpha else "no"}')
    ok = check.size == (SIZE, SIZE) and check.mode == 'RGB'

    # 모서리가 불투명한지(평탄화 확인)
    if alpha is not None:
        ok = ok and alpha.getextrema() == (255, 255)
    tmp_png.unlink(missing_ok=True)
    print('PASS' if ok else 'FAIL')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
