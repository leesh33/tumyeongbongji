import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COMPARE_MAX,
  COMPARE_ROWS,
  basisLabel,
  compareBasis,
  compareIngredients,
  comparePicked,
  compareRows,
  ingredientKey,
  per100,
  servingLabel,
  toggleCompare,
} from '../lib/compare.js';
import { PRODUCTS, productById } from '../data/products.js';

const banana = {
  id: 'a', name: '바나나킥', brand: '농심', category: 'snack', unit: 'g', weight: 75,
  kcal: 320, sodium: 100, sugar: 37, fat: 4.6, carbs: 66, protein: 3.2,
  ingredients: ['옥수수(콘밀)', '설탕', '팜올레인유', '바나나분말 1.6%', '정제소금', '향료'],
};
const cola = {
  id: 'b', name: '코카콜라 제로', brand: '코카콜라음료', category: 'drink', unit: 'ml', weight: 355,
  kcal: 0, sodium: 22, sugar: 0, fat: 0, carbs: 0, protein: 0,
  ingredients: ['정제수', '탄산가스', '감미료', '향료', '구연산'],
};

test('100g(ml)당 환산: 값 ÷ 내용량 × 100', () => {
  assert.equal(per100(320, 75), 426.7);
  assert.equal(per100(0, 355), 0);
  assert.equal(per100(37, 0), null);
  assert.equal(per100(null, 75), null);
  assert.equal(per100(10, null), null);
});

test('단위가 같으면 g·ml, 섞이면 mixed', () => {
  assert.equal(compareBasis(banana, banana), 'g');
  assert.equal(compareBasis(cola, cola), 'ml');
  assert.equal(compareBasis(banana, cola), 'mixed');
  assert.equal(basisLabel('g'), '100g당');
  assert.equal(basisLabel('ml'), '100ml당');
  assert.equal(basisLabel('mixed'), '100g·100ml당');
});

test('1회 제공량 문구', () => {
  assert.equal(servingLabel(banana), '75g 기준');
  assert.equal(servingLabel(cola), '355ml 기준');
  assert.equal(servingLabel({ weight: null }), '내용량 미표기');
});

test('비교 줄은 6개이고 값·환산·100g당 값이 같이 나온다', () => {
  const rows = compareRows(banana, cola);
  assert.equal(rows.length, 6);
  assert.deepEqual(
    rows.map((r) => r.key),
    COMPARE_ROWS.map((r) => r.key),
  );
  const sugar = rows.find((r) => r.key === 'sugar');
  assert.equal(sugar.a.text, '37 g');
  assert.equal(sugar.a.sub, '각설탕 12.3개');
  assert.equal(sugar.a.per100, 49.3);
  assert.equal(sugar.b.text, '0 g');
  assert.equal(sugar.b.per100, 0);
  // 당류는 100g당으로도 콜라 제로가 적다
  assert.equal(sugar.lower, 'b');
});

test('더 적은 쪽만 표시하고, 같으면 표시하지 않는다', () => {
  const rows = compareRows(banana, cola);
  const sodium = rows.find((r) => r.key === 'sodium');
  assert.equal(sodium.a.per100, 133.3);
  assert.equal(sodium.b.per100, 6.2);
  assert.equal(sodium.lower, 'b');

  const same = compareRows(banana, { ...banana, id: 'c' });
  for (const row of same) assert.equal(row.lower, null, row.key);
});

test('한쪽 값이 비면 lower는 null이고 그 칸은 값 없음', () => {
  const rows = compareRows(banana, { ...cola, protein: null });
  const protein = rows.find((r) => r.key === 'protein');
  assert.equal(protein.b.has, false);
  assert.equal(protein.b.text, '—');
  assert.equal(protein.lower, null);
});

test('막대 길이는 둘 중 큰 쪽이 100%', () => {
  const rows = compareRows(banana, cola);
  const kcal = rows.find((r) => r.key === 'kcal');
  assert.equal(kcal.a.width, 100);
  assert.equal(kcal.b.width, 0);
  const sugar = rows.find((r) => r.key === 'sugar');
  assert.equal(Math.max(sugar.a.width, sugar.b.width), 100);
});

test('원재료 비교: 공통·한쪽만 있는 것', () => {
  const ing = compareIngredients(banana, cola);
  assert.equal(ing.common, 1);
  assert.deepEqual(ing.commonNames, ['향료']);
  assert.equal(ing.aOnly, 5);
  assert.equal(ing.bOnly, 4);
  assert.equal(ing.rows.length, 10);
  const salt = ing.rows.find((r) => r.name === '정제소금');
  assert.equal(salt.a, true);
  assert.equal(salt.b, false);
});

test('원재료 이름 비교는 %·괄호·공백을 무시한다', () => {
  assert.equal(ingredientKey('바나나분말 1.6%'), ingredientKey('바나나분말(1.6%)'));
  assert.equal(ingredientKey('소맥분(밀)'), ingredientKey('소맥분'));
  assert.equal(ingredientKey('정제 소금'), ingredientKey('정제소금'));
  assert.notEqual(ingredientKey('설탕'), ingredientKey('소금'));
});

test('원재료가 비어도 터지지 않는다', () => {
  const ing = compareIngredients({ ingredients: [] }, {});
  assert.deepEqual(ing.rows, []);
  assert.equal(ing.common, 0);
});

test('비교 담기: 최대 2개, 같은 것을 다시 고르면 빠진다', () => {
  assert.equal(COMPARE_MAX, 2);
  let r = toggleCompare([], 'a');
  assert.deepEqual(r, { ids: ['a'], action: 'added' });
  r = toggleCompare(r.ids, 'b');
  assert.deepEqual(r, { ids: ['a', 'b'], action: 'added' });
  r = toggleCompare(r.ids, 'c');
  assert.deepEqual(r, { ids: ['a', 'b'], action: 'full' });
  r = toggleCompare(r.ids, 'a');
  assert.deepEqual(r, { ids: ['b'], action: 'removed' });
  assert.deepEqual(toggleCompare([], ''), { ids: [], action: 'ignored' });
  // 세 개가 들어 있어도 두 개로 자른다
  assert.deepEqual(toggleCompare(['a', 'b', 'c'], 'd').ids, ['a', 'b']);
});

test('담긴 id → 제품. 없어진 제품은 건너뛴다', () => {
  const picked = comparePicked(['banana-kick', '없는-제품'], (id) => PRODUCTS.find((p) => p.id === id));
  assert.equal(picked.length, 1);
  assert.equal(picked[0].name, '바나나킥');
  assert.deepEqual(comparePicked(null, () => null), []);
});

test('실제 카탈로그: 아무 두 제품이나 비교해도 값이 나온다', () => {
  const a = productById('banana-kick');
  const b = productById('coca-cola-zero') ?? PRODUCTS[10];
  assert.ok(a && b);
  const rows = compareRows(a, b);
  for (const row of rows) {
    assert.ok(row.a.text.length > 0, row.key);
    assert.ok(row.b.text.length > 0, row.key);
    assert.ok(row.a.width >= 0 && row.a.width <= 100, row.key);
  }
  const ing = compareIngredients(a, b);
  assert.ok(ing.rows.length >= 2);
});
