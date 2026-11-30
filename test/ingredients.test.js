import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS } from '../data/products.js';
import { FLAVORS, FORMS, INGREDIENT_NOTES, TAGS } from '../data/ingredients.js';
import {
  describeIngredient,
  explainIngredients,
  ingredientPercent,
  ingredientsForLayer,
  normalizeIngredient,
} from '../lib/ingredients.js';

test('퍼센트·괄호·원산지·중량 표기를 걷어 낸 이름을 만든다', () => {
  assert.equal(normalizeIngredient('우유 16%'), '우유');
  assert.equal(normalizeIngredient('커피추출액 11.22%'), '커피추출액');
  assert.equal(normalizeIngredient('유크림 1%'), '유크림');
  assert.equal(normalizeIngredient('정제수'), '정제수');
  assert.equal(normalizeIngredient('탈지분유 2.35%(국산)'), '탈지분유');
  assert.equal(normalizeIngredient('생감자 91%(국산)'), '생감자');
  assert.equal(normalizeIngredient('국산원유99.8%(세균수기준1급A)'), '원유');
  assert.equal(normalizeIngredient('밀가루[밀(미국산)]'), '밀가루');
  assert.equal(normalizeIngredient('쇼트닝{팜올레인유(말레이시아산), 팜스테아린유(말레이시아산)}'), '쇼트닝');
  assert.equal(normalizeIngredient('면:소맥분(미국산, 호주산)'), '소맥분');
  assert.equal(normalizeIngredient('①레몬 : 물엿'), '물엿');
  assert.equal(normalizeIngredient('감자전분(외국산:덴마크, 프랑스, 독일 등)'), '감자전분');
  assert.equal(normalizeIngredient('산도조절제 2종'), '산도조절제');
  assert.equal(normalizeIngredient('조미마늘분-3'), '조미마늘분');
  assert.equal(normalizeIngredient('매운맛분말외'), '매운맛분말');
  assert.equal(normalizeIngredient('건목이버섯 *특정성분 스프류중 오징어10.8%(페루산80.5%)'), '건목이버섯');
  assert.equal(normalizeIngredient('혼합제제B(인산, 정제수, 카페인'), '혼합제제B');
  assert.equal(normalizeIngredient('비타민 B2'), '비타민B2');
  assert.equal(normalizeIngredient('과.채가공품'), '과채가공품');
  assert.equal(normalizeIngredient('크림소다향 일반과자'), '크림소다향');
  assert.equal(normalizeIngredient('5’-리보뉴클레오티드이나트륨'), "5'-리보뉴클레오티드이나트륨");
  assert.equal(normalizeIngredient(''), '');
  assert.equal(normalizeIngredient(null), '');
});

test('라벨의 비율은 따로 읽어 둔다', () => {
  assert.equal(ingredientPercent('우유 16%'), '16');
  assert.equal(ingredientPercent('커피추출액 11.22%'), '11.22');
  assert.equal(ingredientPercent('정제수'), '');
});

test('사전은 태그와 두 줄 안의 설명을 갖춘다', () => {
  for (const [key, entry] of Object.entries(INGREDIENT_NOTES)) {
    assert.ok(key.length >= 1, '빈 이름');
    assert.ok(Array.isArray(entry) && entry.length === 2, `${key} 형식`);
    const [tag, desc] = entry;
    assert.ok(TAGS[tag], `${key} 태그 ${tag}`);
    assert.equal(typeof desc, 'string');
    assert.ok(desc.length >= 8, `${key} 설명이 너무 짧음`);
    assert.ok(desc.length <= 70, `${key} 설명이 너무 김(${desc.length})`);
    assert.ok(!/[()]?\s*undefined|NaN/.test(desc), `${key} 깨진 값`);
  }
});

test('꼴·맛 이름 규칙이 깨지지 않았다', () => {
  assert.ok(FORMS.length > 5);
  for (const form of FORMS) {
    assert.ok(form.test instanceof RegExp);
    assert.ok(TAGS[form.tag], `꼴 태그 ${form.tag}`);
    const text = form.describe('마늘');
    assert.ok(typeof text === 'string' && text.length >= 8, form.test.source);
    const plain = form.describe('');
    assert.ok(typeof plain === 'string' && plain.length >= 8, form.test.source);
    assert.ok(!plain.includes('undefined'));
  }
  for (const entry of FLAVORS) {
    assert.ok(entry.length === 2 || entry.length === 3, `맛 항목 ${entry[0]}`);
  }
});

test('카탈로그 1,222종의 모든 원재료가 사전·꼴 설명으로 채워진다', () => {
  assert.equal(PRODUCTS.length, 1222);
  const missing = [];
  const keys = new Set();
  const dictionary = new Set();
  let total = 0;
  for (const product of PRODUCTS) {
    for (const raw of product.ingredients ?? []) {
      total += 1;
      const item = describeIngredient(raw);
      keys.add(item.key);
      if (item.source === 'dictionary') dictionary.add(item.key);
      if (item.source === 'fallback') missing.push(`${product.name}: ${raw}`);
      assert.equal(item.name, normalizeIngredient(raw));
      assert.ok(TAGS[item.tag], `${raw} 태그`);
      assert.equal(item.tagLabel, TAGS[item.tag].label);
      assert.ok(item.desc.length >= 8, `${raw} 설명`);
      assert.ok(!item.desc.includes('undefined'), `${raw} 깨진 설명`);
    }
  }
  assert.deepEqual(missing, []);
  assert.ok(total > 1000, `원재료 ${total}개`);
  // 사전에 직접 쓴 설명이 대부분이어야 한다(꼴 규칙은 낯선 이름을 받쳐 주는 역할)
  assert.ok(dictionary.size / keys.size > 0.55, `사전 비율 ${dictionary.size}/${keys.size}`);
});

test('사전에 없는 원재료도 빈칸 없이 설명한다', () => {
  const item = describeIngredient('수상한가루 12%');
  assert.equal(item.source, 'fallback');
  assert.equal(item.tag, 'other');
  assert.equal(item.percent, '12');
  assert.ok(item.desc.length > 10);
  assert.ok(!item.desc.includes('undefined'));
});

test('낯선 이름도 접미사로 꼴을 알아본다', () => {
  const seasoning = describeIngredient('블루베리맛시즈닝');
  assert.equal(seasoning.source, 'compound');
  assert.equal(seasoning.tag, 'seasoning');
  assert.ok(seasoning.desc.includes('시즈닝'));

  const flavor = describeIngredient('복숭아향');
  assert.equal(flavor.source, 'compound');
  assert.equal(flavor.tag, 'flavor');
});

test('원재료는 라벨 순서대로 번호가 붙고 중복도 남는다', () => {
  const list = explainIngredients(['정제수', '우유 16%', '정제수']);
  assert.deepEqual(
    list.map((i) => i.index),
    [1, 2, 3],
  );
  assert.deepEqual(
    list.map((i) => i.name),
    ['정제수', '우유', '정제수'],
  );
  assert.equal(list[1].percent, '16');
  assert.equal(list[2].repeat, true);
  assert.equal(list[0].repeat, false);
  assert.deepEqual(explainIngredients(null), []);
  assert.deepEqual(explainIngredients(['', '  ']), []);
});

test('층 라벨로 그 층에 들어간 원재료를 찾는다', () => {
  const product = PRODUCTS.find((p) => p.name === '스타벅스 더블샷 에스프레소&크림');
  const explained = explainIngredients(product.ingredients);
  const dairy = ingredientsForLayer(explained, '우유·유크림', '원유·유크림');
  assert.ok(dairy.includes('우유'));
  assert.ok(dairy.includes('유크림'));
  assert.ok(!dairy.includes('정제수'));

  const coffee = ingredientsForLayer(explained, '커피추출액', '커피추출액·정제수');
  assert.ok(coffee.includes('커피추출액'));
  assert.ok(coffee.includes('정제수'));

  assert.deepEqual(ingredientsForLayer(explained, '', ''), []);
});
