// 개인정보처리방침·이용약관을 **정적 HTML**(/privacy, /terms)로도 만들어 둔다.
//
// 왜: App Store Connect 의 '개인정보처리방침 URL'에는 해시(#/privacy) 없는 주소를 넣는 게 자연스럽고,
//     심사자가 열었을 때 자바스크립트 없이도 본문이 보이는 편이 안전하다.
//     (Vercel 의 cleanUrls 가 /privacy → /privacy.html 로 연결한다)
//
// 실행: node tools/build_legal_pages.js     (lib/legal.js 를 고친 뒤 다시 돌린다 — test/legal.test.js 가 어긋남을 잡는다)
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { APP } from '../config.js';
import { CONTACT_EMAIL, LEGAL_ROUTES, legalDoc, otherLegalDoc, updatedLabel } from '../lib/legal.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function page(kind) {
  const doc = legalDoc(kind);
  const other = otherLegalDoc(kind);
  const sections = doc.sections
    .map(
      (section) => `      <section class="legal-sec">
        <h2>${esc(section.heading)}</h2>
${(section.paragraphs ?? []).map((p) => `        <p>${esc(p)}</p>`).join('\n')}
${section.items?.length ? `        <ul>\n${section.items.map((i) => `          <li>${esc(i)}</li>`).join('\n')}\n        </ul>` : ''}
      </section>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#EFE4D6" />
    <title>${esc(doc.title)} — ${esc(APP.name)}</title>
    <meta name="description" content="${esc(APP.name)} ${esc(doc.title)}" />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23F1E5D4'/%3E%3Crect x='9' y='6' width='14' height='20' rx='3' fill='%23FFFCF7' stroke='%23C9B79C'/%3E%3Crect x='11' y='13' width='10' height='5' fill='%23E6B24A'/%3E%3Crect x='11' y='18' width='10' height='6' fill='%23EFE2C2'/%3E%3C/svg%3E" />
    <link rel="apple-touch-icon" href="/icon-180.png" />
    <link rel="stylesheet" href="/styles.css" />
  </head>
  <body>
    <!-- tools/build_legal_pages.js 가 lib/legal.js 로 만든 정적 페이지입니다. 직접 고치지 말고 다시 생성하세요. -->
    <header class="topbar">
      <a class="back-btn" href="/" aria-label="앱으로 돌아가기">‹</a>
      <span class="title">${esc(doc.title)}</span>
    </header>
    <article class="legal" id="legal-${esc(doc.kind)}">
      <p class="legal-meta">${esc(APP.name)} · 시행일 ${esc(updatedLabel(doc.updated))}</p>
      <p class="legal-intro">${esc(doc.intro)}</p>
${sections}
      <p class="legal-contact">문의: <a href="mailto:${esc(CONTACT_EMAIL)}">${esc(CONTACT_EMAIL)}</a></p>
      <p class="legal-links"><a href="/${esc(other.kind)}">${esc(other.title)} 보기</a><span aria-hidden="true"> · </span><a href="/">홈으로</a></p>
    </article>
  </body>
</html>
`;
}

let wrote = 0;
for (const kind of LEGAL_ROUTES) {
  const file = join(ROOT, `${kind}.html`);
  writeFileSync(file, page(kind), 'utf8');
  wrote += 1;
  console.log(`wrote ${kind}.html`);
}
console.log(`${wrote} pages — ${APP.name}`);
