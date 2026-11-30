// 개인정보처리방침(#/privacy) · 이용약관(#/terms) 문서.
//
// App Store 심사는 로그인 없이 열리는 개인정보처리방침 URL을 요구한다.
// 그래서 문구를 화면 코드에 섞지 않고 여기 한 곳에 두어 테스트로 검사한다.
//   · 화면: app.js 의 renderLegal() — 링크는 홈 하단·로그인 시트·내 프로필 시트에 있다.
//   · 내용은 지금 앱이 실제로 하는 일과 맞춰야 한다:
//       - 로그인(카카오·구글·애플) → Supabase Auth/프로필
//       - 댓글·내 폴더 → Supabase 테이블
//       - 제안·제보 게시판 → 익명 작성 가능
//       - 사진 → 기기 안에서만 처리, '성분 자동 인식(Vision AI)'을 누를 때만 Google Gemini 로 전송
import { APP, SUPABASE } from '../config.js';

export const LEGAL_UPDATED = '2026-11-30';
export const CONTACT_EMAIL = 'andy.leesh33@gmail.com';
export const SERVICE_NAME = APP.name;
export const SERVICE_URL = 'https://sokboyne.vercel.app';export const LEGAL_ROUTES = ['privacy', 'terms'];

const TITLE = {
  privacy: '개인정보처리방침',
  terms: '이용약관',
};

const INTRO = {
  privacy: `${SERVICE_NAME}(${SERVICE_URL})는 이용자의 개인정보를 소중히 다루며, 「개인정보 보호법」 등 관계 법령을 지킵니다. 이 방침은 서비스가 어떤 정보를 어떤 목적으로 받고, 어디에 두며, 어떻게 지우는지 설명합니다.`,
  terms: `${SERVICE_NAME}(이하 '서비스')를 쓰기 전에 이 약관을 읽어 주세요. 서비스를 쓰면 이 약관에 동의한 것으로 봅니다.`,
};

const PRIVACY_SECTIONS = [
  {
    heading: '1. 받는 정보',
    paragraphs: ['서비스는 아래 정보를 받습니다. 로그인하지 않아도 영양정보 조회·비교·카드 저장은 쓸 수 있습니다.'],
    items: [
      '로그인 정보(선택): 카카오·구글·애플 로그인을 하면 그 제공자가 넘겨 주는 계정 식별자, 이메일, 이름(닉네임 후보)과 로그인 제공자 이름을 받습니다.',
      '내가 정한 닉네임: 댓글에 표시할 이름(1~20자).',
      '댓글: 댓글 내용, 작성 시각, 작성한 계정의 식별자.',
      '내 폴더: 폴더 이름·이모지·색, 폴더에 담은 제품 번호.',
      '제안·제보: 분류, 제목, 내용, 닉네임. 익명으로 쓸 수 있고, 그때는 계정과 연결하지 않습니다.',
      '성분표 사진: 기기 안에서만 열어 보고, 아래 3번에서 설명하는 경우에만 서버를 거쳐 외부로 전송합니다.',
    ],
  },
  {
    heading: '2. 쓰는 목적',
    paragraphs: ['받은 정보는 아래 목적에만 씁니다.'],
    items: [
      '댓글에 작성자를 표시하고 내 댓글을 관리하기 위해',
      '내 폴더를 계정에 보관하고 다른 기기에서도 같은 폴더를 보기 위해',
      '제안·제보를 확인하고 서비스(제품 정보)를 고치기 위해',
      '로그인 상태를 유지하고 계정 삭제 요청을 처리하기 위해',
    ],
  },
  {
    heading: '3. 사진과 성분 자동 인식',
    paragraphs: [
      '성분표 사진은 기본적으로 기기(브라우저) 안에서만 처리합니다. 사진을 고르거나 찍어도 서버로 올라가지 않습니다.',
      '사진 속 숫자를 자동으로 읽는 기능 중 기기 안에서 도는 방식(성분표 숫자 자동으로 읽기)은 사진을 기기 밖으로 보내지 않습니다.',
      "'성분 자동 인식(Vision AI)'을 직접 누른 경우에만 사진 한 장이 서비스의 서버(Vercel)를 거쳐 Google Gemini API로 전송되어 성분 숫자를 읽습니다. 서버는 그 사진을 저장하지 않고, 읽은 결과만 돌려준 뒤 요청을 끝냅니다. 원하지 않으면 이 버튼을 누르지 않고 숫자를 직접 적으면 됩니다.",
    ],
  },
  {
    heading: '4. 보관하는 곳과 기간',
    paragraphs: [
      `로그인·댓글·폴더 정보는 Supabase(${SUPABASE.url.replace('https://', '')}) 데이터베이스에, 화면은 Vercel에 두고 있습니다.`,
      '보관 기간은 아래와 같습니다.',
    ],
    items: [
      '계정 정보(프로필·댓글·폴더): 계정을 삭제할 때까지. 앱의 [내 프로필 → 계정 삭제]로 직접 지울 수 있습니다.',
      '제안·제보 글: 서비스 개선을 위해 남겨 둘 수 있으며, 지워 달라고 요청하면 처리합니다.',
      '로그인 세션: 기기(브라우저 저장소)에만 두고, 로그아웃하거나 계정을 삭제하면 지웁니다.',
      '서버 접속 기록: 호스팅 사업자(Vercel)가 보안·장애 대응을 위해 일정 기간 자동으로 남길 수 있습니다.',
    ],
  },
  {
    heading: '5. 다른 곳에 넘기는 경우',
    paragraphs: ['서비스는 광고나 추적을 위해 정보를 팔거나 넘기지 않습니다. 기능을 돌리는 데 필요한 아래 사업자에게만, 그 기능에 필요한 만큼만 맡깁니다.'],
    items: [
      'Supabase: 로그인 처리와 데이터 저장(서울 리전).',
      'Vercel: 웹·앱 화면 제공과 성분 자동 인식 요청 전달.',
      'Google Gemini API: 이용자가 성분 자동 인식을 누른 사진의 성분 숫자 읽기.',
      '카카오·구글·애플: 이용자가 고른 로그인 수단의 인증.',
    ],
  },
  {
    heading: '6. 기기에 저장되는 것',
    paragraphs: [
      '로그인 세션 토큰, 마지막에 쓴 닉네임, 로그인하지 않고 만든 내 폴더는 기기(브라우저 저장소)에 저장됩니다. 브라우저의 사이트 데이터 삭제로 언제든 지울 수 있습니다.',
    ],
  },
  {
    heading: '7. 이용자의 권리',
    paragraphs: [
      '이용자는 언제든지 자신의 정보를 확인·수정하거나 삭제할 수 있습니다. 앱에서 [내 프로필]에서 닉네임을 바꾸고, [계정 삭제]로 속보이네에 저장된 내 정보(프로필·댓글·내 폴더·담은 제품)를 지울 수 있습니다.',
      `계정 삭제는 되돌릴 수 없습니다. 로그인 수단(카카오·구글·애플 계정) 자체는 지워지지 않으며, 같은 로그인을 함께 쓰는 다른 서비스(${SERVICE_NAME} 외 반려동물 지도 앱 '꼬리핀')의 정보도 지워지지 않습니다. 로그인 계정 자체의 삭제를 원하시면 아래 문의처로 알려 주세요.`,
    ],
  },
  {
    heading: '8. 어린이',
    paragraphs: ['서비스는 만 14세 미만 어린이의 가입을 받지 않습니다. 어린이의 정보가 들어온 것을 알게 되면 지체 없이 지웁니다.'],
  },
  {
    heading: '9. 문의처',
    paragraphs: [`개인정보에 관한 문의·삭제 요청은 ${CONTACT_EMAIL} 로 보내 주세요. 받은 날부터 7일 안에 답하겠습니다.`],
  },
  {
    heading: '10. 바뀌면',
    paragraphs: ['이 방침이 바뀌면 이 화면에 바뀐 날짜와 내용을 올립니다. 중요한 변경은 앱 안에서도 알립니다.'],
  },
];

const TERMS_SECTIONS = [
  {
    heading: '1. 서비스가 하는 일',
    paragraphs: [
      `${SERVICE_NAME}는 과자·음료·라면·키즈 간식 봉지의 영양성분표를 국자·각설탕·밥숟가락 같은 익숙한 단위로 바꾸고, 봉지 속 원재료 단면을 그림으로 보여 주는 정보 서비스입니다.`,
      '영양정보는 참고용입니다. 의학적·영양학적 조언이 아니며, 건강 상태에 따른 판단은 전문가와 상의해 주세요.',
    ],
  },
  {
    heading: '2. 정보의 정확성',
    paragraphs: [
      '성분 값은 제조사 공식 자료와 공개된 영양성분표를 바탕으로 정리합니다. 제조사의 배합 변경·리뉴얼로 실제 제품과 다를 수 있고, 그때는 제보를 받아 고칩니다.',
      '서비스는 정보의 완전성·최신성을 보증하지 않으며, 이를 근거로 한 결정의 결과에 책임지지 않습니다.',
    ],
  },
  {
    heading: '3. 계정과 로그인',
    paragraphs: [
      '댓글을 남기거나 내 폴더를 계정에 보관하려면 카카오·구글·애플 로그인이 필요합니다. 처음 로그인하면 자동으로 가입됩니다.',
      '계정은 본인만 써야 하며, 로그인 수단의 관리 책임은 이용자에게 있습니다.',
      '앱의 [내 프로필 → 계정 삭제]로 언제든지 속보이네에 저장된 내 정보를 지울 수 있습니다.',
    ],
  },
  {
    heading: '4. 쓰면 안 되는 일',
    paragraphs: ['다른 사람의 정보를 올리거나, 아래에 해당하는 글·사진을 올리면 안 됩니다. 서비스는 이런 내용을 사전 통지 없이 지울 수 있습니다.'],
    items: [
      '욕설·비방·차별, 다른 사람의 개인정보 노출',
      '허위 성분 정보, 광고·홍보 목적의 반복 글',
      '저작권·상표권 등 다른 사람의 권리를 침해하는 내용',
      '서비스 운영을 방해하는 행위(과도한 요청, 자동화된 수집 등)',
    ],
  },
  {
    heading: '5. 이용자가 쓴 글',
    paragraphs: [
      '이용자가 남긴 댓글·제보의 권리는 이용자에게 있습니다. 다만 서비스는 이를 서비스 화면에 보여 주고, 서비스 개선(성분 정보 수정 등)에 활용할 수 있습니다.',
      '본인이 쓴 댓글은 삭제할 수 있습니다.',
    ],
  },
  {
    heading: '6. 제휴 링크',
    paragraphs: [
      '제품 상세의 대체 간식·저당 대체 링크 중 일부는 쿠팡 파트너스 같은 제휴 링크일 수 있습니다. 이 경우 서비스는 구매 금액의 일부를 수수료로 받을 수 있고, 이용자가 내는 금액은 달라지지 않습니다.',
    ],
  },
  {
    heading: '7. 서비스의 변경·중단',
    paragraphs: ['서비스 내용은 더 나은 방향으로 바뀔 수 있습니다. 점검·장애·사업상 필요로 잠시 또는 완전히 멈출 수 있으며, 중단할 때는 가능한 한 미리 알립니다.'],
  },
  {
    heading: '8. 책임의 한계',
    paragraphs: [
      '서비스는 무료로 제공되며, 천재지변·통신 장애·이용자 환경 등 서비스가 통제할 수 없는 이유로 생긴 손해에 책임지지 않습니다.',
      '법령이 정한 범위를 넘어 이용자의 손해를 면책하지 않습니다.',
    ],
  },
  {
    heading: '9. 준거법과 분쟁',
    paragraphs: ['이 약관은 대한민국 법률에 따릅니다. 분쟁이 생기면 서로 이야기해 풀고, 해결되지 않으면 관할 법원에 따릅니다.'],
  },
  {
    heading: '10. 문의',
    paragraphs: [`서비스 이용에 관한 문의는 ${CONTACT_EMAIL} 로 보내 주세요.`],
  },
];

const DOCS = {
  privacy: {
    kind: 'privacy',
    title: TITLE.privacy,
    intro: INTRO.privacy,
    updated: LEGAL_UPDATED,
    sections: PRIVACY_SECTIONS,
  },
  terms: {
    kind: 'terms',
    title: TITLE.terms,
    intro: INTRO.terms,
    updated: LEGAL_UPDATED,
    sections: TERMS_SECTIONS,
  },
};

export function isLegalRoute(kind) {
  return LEGAL_ROUTES.includes(String(kind ?? ''));
}

/**
 * 해시 없는 주소(/privacy, /terms)를 문서 종류로 바꾼다.
 * App Store Connect 의 '개인정보처리방침 URL'은 해시 없는 주소가 보기 좋아서
 * vercel.json 이 /privacy · /terms 를 index.html 로 넘기고, 앱이 시작할 때 이 함수로 #/privacy 로 맞춘다.
 * @returns {'privacy'|'terms'|''}
 */
export function legalPathRoute(pathname) {
  const path = String(pathname ?? '')
    .replace(/\/+$/, '')
    .replace(/^\/+/, '');
  return isLegalRoute(path) ? path : '';
}

/** @returns {{kind:string,title:string,intro:string,updated:string,sections:Array<{heading:string,paragraphs?:string[],items?:string[]}>}|null} */
export function legalDoc(kind) {
  const key = String(kind ?? '');
  return isLegalRoute(key) ? DOCS[key] : null;
}

/** 다른 문서 링크 (개인정보처리방침 ↔ 이용약관) */
export function otherLegalDoc(kind) {
  return legalDoc(kind === 'privacy' ? 'terms' : 'privacy');
}

/** 문서 머리말의 '시행일' 표기 */
export function updatedLabel(isoDate = LEGAL_UPDATED) {
  const [y, m, d] = String(isoDate).split('-');
  return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}
