// 카테고리 정의 — 화면 틀(칩·필터·카드 머리)만 그릴 때는 이 파일만 있으면 된다.
// 제품 목록(data/products.js, 1MB)은 DB를 못 읽었을 때만 따로 불러온다.
export const CATEGORIES = [
  { key: 'snack', name: '과자', short: '과자', emoji: '🥨' },
  { key: 'drink', name: '음료', short: '음료', emoji: '🥤' },
  { key: 'noodle', name: '라면·간편식', short: '라면', emoji: '🍜' },
  { key: 'kids', name: '아기·키즈', short: '키즈', emoji: '🍼' },
  // 분말 스틱(커피믹스·카누·차)은 액체 음료가 아니라 분말이라 100g 기준으로 본다.
  { key: 'coffee', name: '커피·차', short: '커피', emoji: '☕' },
];

export const categoryName = (key) => CATEGORIES.find((c) => c.key === key)?.name ?? key;
