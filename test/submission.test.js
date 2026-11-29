import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SUBMISSION_LIMITS,
  buildSubmissionPayload,
  contributorLabel,
  findCatalogDuplicates,
  normalizeProductText,
} from '../lib/submission.js';

const CATALOG = [
  { id: 'shrimp-cracker', name: '새우깡', brand: '농심', category: 'snack', unit: 'g', weight: 90, kcal: 465, sodium: 610, sugar: 5 },
  { id: 'shin-ramyun', name: '신라면', brand: '농심', category: 'noodle', unit: 'g', weight: 120, kcal: 500, sodium: 1790, sugar: 4 },
  { id: 'oyes', name: '오예스', brand: '해태', category: 'snack', unit: 'g', weight: 30, kcal: 150, sodium: 60, sugar: 10 },
  { id: 'oyes-mini', name: '오예스 미니 쿠키앤크림', brand: '해태', category: 'snack', unit: 'g', weight: 192, kcal: 927, sodium: 417, sugar: 63.9 },
  { id: 'coke-zero', name: '코카콜라 제로', brand: '코카콜라', category: 'drink', unit: 'ml', weight: 355, kcal: 0, sodium: 22, sugar: 0 },
  { id: 'sprite', name: '스프라이트', brand: '코카콜라음료', category: 'drink', unit: 'ml', weight: 250, kcal: 120, sodium: 25, sugar: 30 },
];

const product = {
  name: '새로 나온 과자',
  brand: '테스트',
  category: 'snack',
  unit: 'g',
  weight: 60,
  kcal: 300,
  sodium: 150,
  sugar: 12,
  fat: 10,
  carbs: 40,
  protein: 3,
  ingredients: ['밀가루', '설탕'],
  note: '',
};

test('이름 정규화: 공백·괄호·특수문자를 지우고 소문자로', () => {
  assert.equal(normalizeProductText('새우깡 (90g)'), '새우깡90g');
  assert.equal(normalizeProductText('  Coca-Cola  ZERO '), 'cocacolazero');
  assert.equal(normalizeProductText(''), '');
});

test('중복 찾기: 이름이 같으면 exact', () => {
  const found = findCatalogDuplicates({ name: '새우깡' }, CATALOG);
  assert.equal(found.length, 1);
  assert.equal(found[0].product.id, 'shrimp-cracker');
  assert.equal(found[0].kind, 'exact');
});

test('중복 찾기: 띄어쓰기·용량 표기가 달라도 같은 이름으로 본다', () => {
  const found = findCatalogDuplicates({ name: '새 우 깡 90g' }, CATALOG);
  assert.equal(found[0]?.product.id, 'shrimp-cracker');
  assert.equal(found[0]?.kind, 'similar');
});

test('중복 찾기: 맛이 붙은 이름은 similar', () => {
  const found = findCatalogDuplicates({ name: '새우깡 매운맛' }, CATALOG);
  assert.equal(found[0]?.product.id, 'shrimp-cracker');
  assert.equal(found[0]?.kind, 'similar');
});

test('중복 찾기: 제조사가 같고 이름이 앞부분을 공유하면 similar', () => {
  const found = findCatalogDuplicates({ name: '오예스', brand: '해태' }, CATALOG);
  const ids = found.map((f) => f.product.id);
  assert.deepEqual(ids.sort(), ['oyes', 'oyes-mini']);
  assert.equal(found.find((f) => f.product.id === 'oyes').kind, 'exact');
  assert.equal(found.find((f) => f.product.id === 'oyes-mini').kind, 'similar');
  // 제조사가 다르면 이름만 겹치는 것으로 본다
  const other = findCatalogDuplicates({ name: '스프라이트', brand: '롯데칠성음료' }, CATALOG);
  assert.equal(other[0]?.product.id, 'sprite');
});

test('중복 찾기: 관계없는 제품은 잡지 않는다', () => {
  assert.deepEqual(findCatalogDuplicates({ name: '감자깡', brand: '오리온' }, CATALOG), []);
  assert.deepEqual(findCatalogDuplicates({ name: '', brand: '농심' }, CATALOG), []);
});

test('중복 찾기: 카탈로그 밖 제품명은 빈 배열, 결과 수는 limit까지', () => {
  assert.deepEqual(findCatalogDuplicates({ name: '없는제품' }, CATALOG), []);
  const many = [
    { id: 'a', name: '테스트과자' },
    { id: 'b', name: '테스트과자 매운맛' },
    { id: 'c', name: '테스트과자 달콤맛' },
    { id: 'd', name: '테스트과자 치즈맛' },
  ];
  assert.equal(findCatalogDuplicates({ name: '테스트과자' }, many).length, 3);
});

test('등록 페이로드: 필수 값이 다 있으면 통과하고 숫자·닉네임을 정리한다', () => {
  const { ok, errors, payload } = buildSubmissionPayload(
    { ...product, weight: '60', kcal: '300', sodium: '150', sugar: '12', fat: '10' },
    { nickname: '  길동  ' },
  );
  assert.equal(ok, true);
  assert.deepEqual(errors, {});
  assert.equal(payload.weight, 60);
  assert.equal(payload.kcal, 300);
  assert.equal(payload.unit, 'g');
  assert.equal(payload.nickname, '길동');
  assert.deepEqual(payload.ingredients, ['밀가루', '설탕']);
});

test('등록 페이로드: 이름·중량·열량이 없으면 칸별 오류', () => {
  const { ok, errors } = buildSubmissionPayload({ ...product, name: '  ', kcal: '' });
  assert.equal(ok, false);
  assert.match(errors.name, /이름/);
  assert.match(errors.kcal, /열량/);
});

test('등록 페이로드: 범위를 벗어난 성분과 잘못된 카테고리는 거절', () => {
  const { ok, errors } = buildSubmissionPayload({ ...product, category: 'etc', sodium: 99999 });
  assert.equal(ok, false);
  assert.match(errors.category, /종류/);
  assert.match(errors.sodium, /나트륨/);
});

test('등록 페이로드: 단위는 ml만 인정하고 나머지는 g, 탄수화물·단백질은 0으로', () => {
  const { payload } = buildSubmissionPayload({ ...product, unit: 'ml', carbs: '', protein: 'x' });
  assert.equal(payload.unit, 'ml');
  assert.equal(payload.carbs, 0);
  assert.equal(payload.protein, 0);
});

test('등록 페이로드: 원재료는 항목당 길이를 자르고 개수 제한', () => {
  const long = '가'.repeat(80);
  const { payload } = buildSubmissionPayload({
    ...product,
    ingredients: [...Array(SUBMISSION_LIMITS.ingredientsMax + 5).keys()].map((i) => `${long}${i}`),
  });
  assert.equal(payload.ingredients.length, SUBMISSION_LIMITS.ingredientsMax);
  assert.equal(payload.ingredients[0].length, SUBMISSION_LIMITS.ingredientMax);
});

test('제보자 표시: 닉네임이 없으면 익명', () => {
  assert.equal(contributorLabel('길동'), '길동');
  assert.equal(contributorLabel('  '), '익명');
  assert.equal(contributorLabel(null), '익명');
});
