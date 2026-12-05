"""Paperlogy 웹폰트 서브셋을 만든다.

왜: 원본 5굵기 816KB(굵기당 약 163KB)가 첫 화면 전송량의 71%였다.
앱이 실제로 쓰는 글자(제품명·원재료·화면 문구)만 담은 서브셋을 따로 서빙하고,
그 밖의 글자(사용자가 직접 입력한 처음 보는 이름)는 원본 파일로 받게 한다.

- fonts/Paperlogy-*.woff2       원본 그대로 (PNG 내보내기용 — 임의 글자 보장)
- fonts/subsets/Paperlogy-<w>-app.woff2   앱 문구·카탈로그 글자 서브셋(웹 첫 로딩용)
- fonts/subsets/Paperlogy-<w>-tag.woff2   굵기 500 전용(태그라인 한 줄만 쓰임)
- fonts/subsets/paperlogy.css       unicode-range 로 나눈 @font-face

사용: python3 tools/build_font_subsets.py
데이터를 크게 늘린 뒤(새 제품 200종 이상)에 다시 돌리면 서브셋이 새 글자를 포함한다.
"""

import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FONT_DIR = os.path.join(ROOT, 'fonts')
OUT_DIR = os.path.join(FONT_DIR, 'subsets')

WEIGHTS = [
    (400, 'Paperlogy-4Regular.woff2'),
    (500, 'Paperlogy-5Medium.woff2'),
    (600, 'Paperlogy-6SemiBold.woff2'),
    (700, 'Paperlogy-7Bold.woff2'),
    (800, 'Paperlogy-8ExtraBold.woff2'),
]

# 화면 문구·데이터에서 글자를 모을 때 읽는 파일
SOURCES = ['index.html', 'app.js', 'styles.css', 'config.js', 'data/products.js', 'data/ingredients.js']
SOURCE_DIRS = ['lib']

# 서브셋에 늘 넣는 기본 글자(숫자·영문·문장부호·단위)
BASE_CHARS = (
    ''.join(chr(c) for c in range(0x20, 0x7F))
    + '·…—–‘’“”「」『』〈〉《》【】、。→←↑↓₩$€£¥±×÷≤≥°′″％℃㎎㎖㎏ㆍ※›‹»«▸‣◆◇●○■□★☆✓✔✕✖＋－'
    + '\u00a0\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u200b\u3000'
)


def read_sources():
    texts = []
    for rel in SOURCES:
        path = os.path.join(ROOT, rel)
        if os.path.exists(path):
            texts.append(open(path, encoding='utf-8').read())
    for rel in SOURCE_DIRS:
        d = os.path.join(ROOT, rel)
        for name in sorted(os.listdir(d)):
            if name.endswith('.js'):
                texts.append(open(os.path.join(d, name), encoding='utf-8').read())
    return '\n'.join(texts)


def app_charset():
    text = read_sources()
    chars = set(ch for ch in text if not ch.isspace())
    # 제어문자·이모지(컬러 폰트)는 폰트 파일에 없다
    chars = {c for c in chars if ord(c) >= 0x20 and not (0x1F000 <= ord(c) <= 0x1FAFF) and ord(c) != 0xFE0F}
    return chars | set(BASE_CHARS)


def tagline_charset():
    """굵기 500은 .brand p 태그라인에만 쓰인다 — 그 한 줄 + 숫자/영문이면 충분하다."""
    config = open(os.path.join(ROOT, 'config.js'), encoding='utf-8').read()
    m = re.search(r"tagline:\s*'([^']*)'", config)
    text = m.group(1) if m else '과자 봉지를 투명하게 들여다보기'
    return set(text) | set(BASE_CHARS)


def ranges_of(charset):
    """코드포인트 집합 → CSS unicode-range 문자열(연속 구간으로 묶는다)"""
    points = sorted(ord(c) for c in charset)
    out = []
    start = prev = points[0]
    for p in points[1:]:
        if p == prev + 1:
            prev = p
            continue
        out.append((start, prev))
        start = prev = p
    out.append((start, prev))
    return ', '.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in out)


# Paperlogy에 없는 이모지·기호 블록. 이 구간은 어느 @font-face에도 넣지 않아
# 시스템 폰트가 그리게 한다(원본 파일을 내려받지 않는다).
NO_FONT_BLOCKS = [
    (0x2190, 0x21FF),  # 화살표(→는 BASE에 넣어 서브셋이 담당)
    (0x2300, 0x23FF),  # 기술 기호
    (0x2600, 0x27BF),  # 각종 기호·딩뱃(⚖️·✕ 등)
    (0x2B00, 0x2BFF),
    (0xFE00, 0xFE0F),  # 변이 선택자
    (0x1F000, 0x1FAFF),  # 이모지
    (0x200D, 0x200D),  # ZWJ
]


def _in_no_font(p):
    return any(a <= p <= b for a, b in NO_FONT_BLOCKS)


def complement_ranges(charset):
    """유니코드 전체에서 charset과 '폰트가 없는 블록'을 뺀 구간(원본 파일이 담당하는 글자)"""
    points = sorted(ord(c) for c in charset)
    out = []
    prev = 0
    for p in points:
        if p > prev:
            out.append((prev, p - 1))
        prev = p + 1
    if prev <= 0x10FFFF:
        out.append((prev, 0x10FFFF))

    kept = []
    for a, b in out:
        # 폰트가 없는 블록과 겹치는 부분은 잘라낸다
        pieces = [(a, b)]
        for x, y in NO_FONT_BLOCKS:
            nxt = []
            for pa, pb in pieces:
                if y < pa or x > pb:
                    nxt.append((pa, pb))
                    continue
                if pa < x:
                    nxt.append((pa, x - 1))
                if pb > y:
                    nxt.append((y + 1, pb))
            pieces = nxt
        kept.extend(p for p in pieces if p[0] <= p[1])
    return ', '.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in kept)


def subset(src, out, chars):
    text_file = os.path.join(OUT_DIR, '_chars.tmp')
    with open(text_file, 'w', encoding='utf-8') as f:
        f.write(''.join(sorted(chars)))
    subprocess.run(
        [
            'pyftsubset',
            src,
            f'--text-file={text_file}',
            '--flavor=woff2',
            '--layout-features=kern,liga,calt',
            '--no-hinting',
            '--desubroutinize',
            f'--output-file={out}',
        ],
        check=True,
    )
    os.remove(text_file)
    return os.path.getsize(out)


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    app = app_charset()
    tag = tagline_charset()
    css = [
        '/* Paperlogy 웹 서브셋 — tools/build_font_subsets.py 가 생성한다. 직접 고치지 말 것. */',
        '/* 원본 fonts/Paperlogy-*.woff2 는 PNG 내보내기용으로 그대로 남겨 둔다. */',
    ]
    total = 0
    print(f'앱 글자 {len(app)}자 · 태그라인 {len(tag)}자')
    for weight, file in WEIGHTS:
        src = os.path.join(FONT_DIR, file)
        chars = tag if weight == 500 else app
        suffix = 'tag' if weight == 500 else 'app'
        out_name = f'Paperlogy-{weight}-{suffix}.woff2'
        size = subset(src, os.path.join(OUT_DIR, out_name), chars)
        total += size
        print(f'  {weight}: fonts/subsets/{out_name} {size / 1024:.1f}KB')
        # 원본(나머지 글자) 먼저, 서브셋을 나중에 — 같은 글자가 겹치지 않게 구간을 나눈다
        css.append(
            '@font-face{font-family:"Paperlogy";font-style:normal;font-weight:%d;font-display:swap;'
            "src:url('../%s') format('woff2');unicode-range:%s;}" % (weight, file, complement_ranges(chars))
        )
        css.append(
            '@font-face{font-family:"Paperlogy";font-style:normal;font-weight:%d;font-display:swap;'
            "src:url('%s') format('woff2');unicode-range:%s;}" % (weight, out_name, ranges_of(chars))
        )
    with open(os.path.join(OUT_DIR, 'paperlogy.css'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(css) + '\n')
    print(f'서브셋 합계 {total / 1024:.1f}KB (원본 5굵기 {sum(os.path.getsize(os.path.join(FONT_DIR, f)) for _, f in WEIGHTS) / 1024:.1f}KB)')


if __name__ == '__main__':
    sys.exit(main())
