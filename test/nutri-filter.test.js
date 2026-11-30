import test from 'node:test';
import assert from 'node:assert/strict';

import {
  NUTRI_FILTERS,
  activeFilterCount,
  applyBrowse,
  countNutriFilters,
  inNutriFilter,
  nutrientPer100,
  nutriFilter,
} from '../lib/browse.js';
import { PRODUCTS } from '../data/products.js';

const snack = (sugar, sodium, fat, kcal, weight = 100, id = 's') => ({
  id, name: id, brand: '농심', category: 'snack', unit: 'g', weight, kcal, sodium, sugar, fat,
});
const drink = (sugar, sodium, fat, kcal, weight = 100, id = 'd') => ({
  id, name: id, brand: '롯데칠성음료', category: 'drink', unit: 'ml', weight, kcal, sodium, sugar, fat,
});

test('영양 조건 다섯 가지의 기준값이 식약처 기준과 같다', () => {
  const byKey = Object.fromEntries(NUTRI_FILTERS.map((f) => [f.key, f]));
  assert.deepEqual(
    NUTRI_FILTERS.map((f) => f.key),
    ['lowSugar', 'noSugar', 'lowSodium', 'lowFat', 'lowKcal'],
  );
  // 저당 100g당 5g / 음료 100ml당 2.5g
  assert.equal(byKey.lowSugar.limit, 5);
  assert.equal(byKey.lowSugar.drinkLimit, 2.5);
  // 무당 0.5g
  assert.equal(byKey.noSugar.limit, 0.5);
  // 저나트륨 100g당 120mg
  assert.equal(byKey.lowSodium.limit, 120);
  // 저지방 3g / 음료 1.5g
  assert.equal(byKey.lowFat.limit, 3);
  assert.equal(byKey.lowFat.drinkLimit, 1.5);
  // 저열량 40kcal / 음료 20kcal
  assert.equal(byKey.lowKcal.limit, 40);
  assert.equal(byKey.lowKcal.drinkLimit, 20);
  assert.equal(nutriFilter('없는키'), null);
});

test('100g당 환산과 기준 미만 판정', () => {
  assert.equal(nutrientPer100(snack(10, 100, 5, 400), 'sugar'), 10);
  assert.equal(nutrientPer100({ ...snack(10, 100, 5, 400), weight: 50 }, 'sugar'), 20);
  assert.equal(nutrientPer100({ ...snack(10, 100, 5, 400), weight: 0 }, 'sugar'), null);
  // 경계값: '미만'이라 5g은 저당이 아니다
  assert.equal(inNutriFilter(snack(5, 0, 0, 0), 'lowSugar'), false);
  assert.equal(inNutriFilter(snack(4.9, 0, 0, 0), 'lowSugar'), true);
  assert.equal(inNutriFilter(snack(0.5, 0, 0, 0), 'noSugar'), false);
  assert.equal(inNutriFilter(snack(0.4, 0, 0, 0), 'noSugar'), true);
  assert.equal(inNutriFilter(snack(0, 120, 0, 0), 'lowSodium'), false);
  assert.equal(inNutriFilter(snack(0, 119, 0, 0), 'lowSodium'), true);
  assert.equal(inNutriFilter(snack(0, 0, 3, 100), 'lowFat'), false);
  assert.equal(inNutriFilter(snack(0, 0, 2.9, 100), 'lowFat'), true);
  assert.equal(inNutriFilter(snack(0, 0, 0, 40), 'lowKcal'), false);
  assert.equal(inNutriFilter(snack(0, 0, 0, 39), 'lowKcal'), true);
});

test('음료는 100ml당 기준을 쓴다', () => {
  // 500ml 한 병에 당 10g = 100ml당 2g → 저당
  assert.equal(inNutriFilter(drink(10, 0, 0, 100, 500), 'lowSugar'), true);
  // 500ml 한 병에 당 14g = 100ml당 2.8g → 저당 아님(같은 값을 g 제품으로 보면 2.8g/100g이라 저당)
  assert.equal(inNutriFilter(drink(14, 0, 0, 100, 500), 'lowSugar'), false);
  assert.equal(inNutriFilter(snack(14, 0, 0, 100, 500), 'lowSugar'), true);
  // 저열량 음료 100ml당 20kcal 미만(경계값 20은 아님)
  assert.equal(inNutriFilter(drink(0, 0, 0, 90, 500), 'lowKcal'), true);
  assert.equal(inNutriFilter(drink(0, 0, 0, 100, 500), 'lowKcal'), false);
  assert.equal(inNutriFilter(drink(0, 0, 0, 101, 500), 'lowKcal'), false);
});

test('값이 없으면 어떤 영양 조건에도 맞지 않는다', () => {
  assert.equal(inNutriFilter({ id: 'x', unit: 'g', weight: 100 }, 'lowSugar'), false);
  assert.equal(inNutriFilter({ id: 'x', unit: 'g', weight: null, sugar: 0 }, 'lowSugar'), false);
  assert.equal(inNutriFilter(null, 'lowSugar'), false);
});

test('여러 영양 조건은 AND로 걸린다', () => {
  const rows = [
    snack(2, 50, 1, 30, 100, 'a'),
    snack(9, 50, 1, 30, 100, 'b'),
    snack(2, 300, 1, 30, 100, 'c'),
  ];
  assert.deepEqual(applyBrowse(rows, { nutri: ['lowSugar'] }).map((p) => p.id), ['a', 'c']);
  assert.deepEqual(applyBrowse(rows, { nutri: ['lowSugar', 'lowSodium'] }).map((p) => p.id), ['a']);
  assert.deepEqual(applyBrowse(rows, {}).map((p) => p.id), ['a', 'b', 'c']);
});

test('영양 조건도 다른 필터와 함께 걸리고 개수에 센다', () => {
  const rows = [
    { ...snack(2, 10, 1, 30, 100, 'a'), brand: '농심' },
    { ...snack(2, 10, 1, 30, 100, 'b'), brand: '해태' },
    { ...snack(9, 10, 1, 30, 100, 'c'), brand: '농심' },
  ];
  assert.deepEqual(
    applyBrowse(rows, { brand: '농심', nutri: ['lowSugar'] }).map((p) => p.id),
    ['a'],
  );
  assert.equal(activeFilterCount({}), 0);
  assert.equal(activeFilterCount({ nutri: ['lowSugar'] }), 1);
  assert.equal(activeFilterCount({ brand: '농심', kcal: 'le100', nutri: ['lowSugar', 'lowSodium'] }), 4);
  assert.equal(activeFilterCount({ nutri: ['없는키'] }), 0);
});

test('조건별 개수를 센다', () => {
  const rows = [snack(2, 10, 1, 30, 100, 'a'), snack(9, 300, 5, 200, 100, 'b')];
  const counts = countNutriFilters(rows);
  assert.equal(counts.lowSugar, 1);
  assert.equal(counts.lowSodium, 1);
  assert.equal(counts.lowFat, 1);
  assert.equal(counts.lowKcal, 1);
  assert.equal(counts.noSugar, 0);
});

test('실제 카탈로그: 저당·저나트륨 결과가 모두 기준 안에 있다', () => {
  for (const key of ['lowSugar', 'noSugar', 'lowSodium', 'lowFat', 'lowKcal']) {
    const rows = applyBrowse(PRODUCTS, { nutri: [key] });
    assert.ok(rows.length > 5, `${key}=${rows.length}`);
    for (const p of rows) {
      assert.equal(inNutriFilter(p, key), true, `${key}: ${p.name}`);
    }
  }
  const lowSugar = applyBrowse(PRODUCTS, { nutri: ['lowSugar'] });
  assert.ok(lowSugar.length < PRODUCTS.length, '저당이 전체와 같으면 안 된다');
  assert.ok(lowSugar.some((p) => p.category === 'drink'));
  assert.ok(lowSugar.some((p) => p.category === 'snack'));
});
