import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  CONTACT_EMAIL,
  LEGAL_ROUTES,
  LEGAL_UPDATED,
  SERVICE_URL,
  isLegalRoute,
  legalDoc,
  legalPathRoute,
  otherLegalDoc,
  updatedLabel,
} from '../lib/legal.js';

const allText = (doc) =>
  [doc.title, doc.intro, ...doc.sections.flatMap((s) => [s.heading, ...(s.paragraphs ?? []), ...(s.items ?? [])])].join('\n');

test('개인정보처리방침과 이용약관 두 문서가 있다', () => {
  assert.deepEqual(LEGAL_ROUTES, ['privacy', 'terms']);
  for (const kind of LEGAL_ROUTES) {
    const doc = legalDoc(kind);
    assert.ok(doc, `${kind} 문서가 있어야 한다`);
    assert.equal(doc.kind, kind);
    assert.equal(doc.updated, LEGAL_UPDATED);
    assert.ok(doc.sections.length >= 8, `${kind} 문서는 항목이 충분해야 한다`);
  }
});

test('문서 주소 판별: 아는 주소만 통과한다', () => {
  assert.equal(isLegalRoute('privacy'), true);
  assert.equal(isLegalRoute('terms'), true);
  assert.equal(isLegalRoute('Privacy'), false);
  assert.equal(isLegalRoute('board'), false);
  assert.equal(isLegalRoute(''), false);
  assert.equal(isLegalRoute(null), false);
  assert.equal(legalDoc('nope'), null);
});

test('해시 없는 주소(/privacy, /terms)도 문서로 연결된다', () => {
  // App Store Connect 에 넣는 주소 — vercel.json 이 index.html 로 넘기고 앱이 해시를 붙인다
  assert.equal(legalPathRoute('/privacy'), 'privacy');
  assert.equal(legalPathRoute('/terms'), 'terms');
  assert.equal(legalPathRoute('/privacy/'), 'privacy');
  assert.equal(legalPathRoute('privacy'), 'privacy');
  assert.equal(legalPathRoute('/'), '');
  assert.equal(legalPathRoute('/p/choco-heim'), '');
  assert.equal(legalPathRoute(''), '');
  assert.equal(legalPathRoute(null), '');
});

test('다른 문서 링크는 서로를 가리킨다', () => {
  assert.equal(otherLegalDoc('privacy').kind, 'terms');
  assert.equal(otherLegalDoc('terms').kind, 'privacy');
});

test('시행일은 한국어 날짜로 보여 준다', () => {
  assert.equal(updatedLabel('2026-11-30'), '2026년 11월 30일');
  assert.equal(updatedLabel('2026-01-05'), '2026년 1월 5일');
});

test('모든 항목은 제목이 있고, 비어 있지 않다', () => {
  for (const kind of LEGAL_ROUTES) {
    const doc = legalDoc(kind);
    for (const section of doc.sections) {
      assert.ok(section.heading.trim().length > 0, `${kind}: 항목 제목이 필요하다`);
      const body = [...(section.paragraphs ?? []), ...(section.items ?? [])];
      assert.ok(body.length > 0, `${kind} > ${section.heading}: 내용이 필요하다`);
      for (const line of body) {
        assert.equal(typeof line, 'string');
        assert.ok(line.trim().length > 5, `${kind} > ${section.heading}: 빈 줄이 있으면 안 된다`);
      }
    }
  }
});

test('개인정보처리방침은 앱이 실제로 하는 일을 담는다', () => {
  const text = allText(legalDoc('privacy'));
  // 받는 정보·목적·보관·제3자·권리·문의 — 심사에서 확인하는 항목
  for (const keyword of ['받는 정보', '목적', '보관', 'Supabase', 'Vercel', 'Gemini', '계정 삭제', '문의']) {
    assert.ok(text.includes(keyword), `개인정보처리방침에 '${keyword}'가 있어야 한다`);
  }
  // 사진이 언제 밖으로 나가는지(자동 인식을 눌렀을 때만) — 실제 동작과 같은 문구
  assert.match(text, /성분 자동 인식|Vision AI/);
  assert.match(text, /기기/);
  // 같은 로그인을 쓰는 꼬리핀 데이터는 지우지 않는다는 안내
  assert.ok(text.includes('꼬리핀'));
  assert.ok(text.includes(CONTACT_EMAIL));
  assert.ok(text.includes(SERVICE_URL.replace('https://', '')) || text.includes('sokboyne'));
});

test('이용약관은 서비스·금지행위·책임·문의를 담는다', () => {
  const text = allText(legalDoc('terms'));
  for (const keyword of ['영양', '로그인', '계정 삭제', '제휴', '책임', '문의', '대한민국']) {
    assert.ok(text.includes(keyword), `이용약관에 '${keyword}'가 있어야 한다`);
  }
  assert.ok(text.includes(CONTACT_EMAIL));
});

test('앱 이름이 문서에 반영된다', () => {
  for (const kind of LEGAL_ROUTES) {
    const text = allText(legalDoc(kind));
    assert.ok(text.includes('속보이네'));
  }
});

test('정적 페이지(privacy.html · terms.html)가 문서와 어긋나지 않는다', () => {
  // App Store Connect 에 넣는 해시 없는 주소(/privacy, /terms)는 이 두 파일이 답한다.
  // lib/legal.js 를 고치고 다시 만들지 않으면 여기서 잡힌다: node tools/build_legal_pages.js
  for (const kind of LEGAL_ROUTES) {
    const html = readFileSync(new URL(`../${kind}.html`, import.meta.url), 'utf8');
    const doc = legalDoc(kind);
    assert.ok(html.includes(`<title>${doc.title} — 속보이네</title>`), `${kind}.html 제목이 문서와 다르다`);
    for (const section of doc.sections) {
      assert.ok(html.includes(section.heading), `${kind}.html 에 '${section.heading}' 가 없다 — node tools/build_legal_pages.js 를 다시 실행하세요`);
    }
    assert.ok(html.includes(CONTACT_EMAIL), `${kind}.html 에 문의처가 없다`);
    assert.ok(html.includes('/styles.css'), `${kind}.html 이 사이트 스타일을 쓰지 않는다`);
    // 본문에 스크립트가 없어야 한다(심사자가 JS 없이도 읽을 수 있게)
    assert.ok(!/<script/i.test(html), `${kind}.html 에 스크립트가 들어 있다`);
  }
});
