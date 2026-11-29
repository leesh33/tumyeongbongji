import test from 'node:test';
import assert from 'node:assert/strict';

import {
  KCAL_RANGES,
  SORTS,
  activeFilterCount,
  applyBrowse,
  brandOptions,
  countKcalRanges,
  inKcalRange,
  sortChipLabel,
  sortDirLabel,
  sortProducts,
} from '../lib/browse.js';
import { PRODUCTS } from '../data/products.js';

const sample = [
  { id: 'a', name: '가', brand: '농심', category: 'snack', weight: 60, kcal: 300, sugar: 5, sodium: 200 },
  { id: 'b', name: '나', brand: '해태', category: 'drink', unit: 'ml', weight: 500, kcal: 0, sugar: 0, sodium: 10 },
  { id: 'c', name: '다', brand: '농심', category: 'snack', weight: 90, kcal: 100, sugar: 20, sodium: 500 },
  { id: 'd', name: '라', brand: '오리온', category: 'noodle', weight: 120, kcal: 550, sugar: 3, sodium: 1800 },
  { id: 'e', name: '마', brand: '농심', category: 'snack', weight: null, kcal: null, sugar: null, sodium: null },
];

test('제조사 목록: 실제 목록의 brand만, 가나다순, 개수 포함', () => {
  const brands = brandOptions(sample);
  assert.deepEqual(
    brands.map((b) => b.value),
    ['농심', '오리온', '해태'],
  );
  assert.equal(brands.find((b) => b.value === '농심').count, 3);
  assert.deepEqual(brandOptions([{ id: 'x' }, { id: 'y', brand: '  ' }]), []);
});

test('실제 92종의 제조사가 모두 필터 후보로 나온다', () => {
  const brands = brandOptions(PRODUCTS);
  const distinct = new Set(PRODUCTS.map((p) => p.brand.trim()));
  assert.equal(brands.length, distinct.size);
  assert.ok(brands.length >= 20, `brands=${brands.length}`);
  assert.equal(
    brands.reduce((sum, b) => sum + b.count, 0),
    PRODUCTS.length,
  );
  assert.ok(brands.some((b) => b.value === '해태'));
});

test('칼로리 구간 경계: 100 이하 / 100~300 / 300 초과', () => {
  assert.equal(inKcalRange(0, 'le100'), true);
  assert.equal(inKcalRange(100, 'le100'), true);
  assert.equal(inKcalRange(101, 'le100'), false);
  assert.equal(inKcalRange(100, '100to300'), false);
  assert.equal(inKcalRange(101, '100to300'), true);
  assert.equal(inKcalRange(300, '100to300'), true);
  assert.equal(inKcalRange(301, '100to300'), false);
  assert.equal(inKcalRange(300, 'gt300'), false);
  assert.equal(inKcalRange(301, 'gt300'), true);
  assert.equal(inKcalRange(null, 'le100'), false);
  assert.equal(inKcalRange(null, 'all'), true);
  assert.equal(inKcalRange(1800, 'all'), true);
  assert.equal(inKcalRange(120, '모르는키'), true);
});

test('구간별 개수 합은 전체와 같고 모든 구간에 제품이 있다', () => {
  const counts = countKcalRanges(PRODUCTS);
  assert.equal(counts.all, PRODUCTS.length);
  assert.equal(counts.le100 + counts['100to300'] + counts.gt300, PRODUCTS.length);
  for (const range of KCAL_RANGES) {
    if (range.key === 'all') continue;
    assert.ok(counts[range.key] >= 5, `${range.label}=${counts[range.key]}`);
  }
});

test('필터는 카테고리·검색어·제조사·칼로리를 AND로 건다', () => {
  const rows = applyBrowse(PRODUCTS, { category: 'snack', brand: '해태' });
  assert.ok(rows.length > 0);
  for (const p of rows) {
    assert.equal(p.category, 'snack');
    assert.equal(p.brand, '해태');
  }

  const both = applyBrowse(PRODUCTS, { brand: '해태', kcal: 'gt300' });
  for (const p of both) {
    assert.equal(p.brand, '해태');
    assert.ok(p.kcal > 300);
  }

  const query = applyBrowse(PRODUCTS, { query: '초코', brand: '오리온' });
  assert.ok(query.length > 0);
  for (const p of query) {
    assert.equal(p.brand, '오리온');
    assert.ok(p.name.includes('초코') || p.ingredients.join(' ').includes('초코'));
  }

  // 홈 검색은 아이템 번호로 찾지 않는다
  assert.equal(applyBrowse(PRODUCTS, { query: '#004' }).length, 0);
});

test('없는 제조사·구간 조합은 빈 목록', () => {
  assert.deepEqual(applyBrowse(PRODUCTS, { brand: '없는제조사' }), []);
  assert.deepEqual(applyBrowse(sample, { brand: '해태', category: 'snack' }), []);
});

test('정렬: 낮은순·높은순, 같은 값은 원래 순서', () => {
  const asc = sortProducts(sample, 'kcal', 'asc');
  assert.deepEqual(
    asc.map((p) => p.id),
    ['b', 'c', 'a', 'd', 'e'],
  );
  const desc = sortProducts(sample, 'kcal', 'desc');
  assert.deepEqual(
    desc.map((p) => p.id),
    ['d', 'a', 'c', 'b', 'e'],
  );

  const ties = [
    { id: '1', kcal: 100 },
    { id: '2', kcal: 50 },
    { id: '3', kcal: 100 },
  ];
  assert.deepEqual(
    sortProducts(ties, 'kcal', 'asc').map((p) => p.id),
    ['2', '1', '3'],
  );
  assert.deepEqual(
    sortProducts(ties, 'kcal', 'desc').map((p) => p.id),
    ['1', '3', '2'],
  );
});

test('결측치는 오름·내림 모두 맨 뒤로 밀고 원래 배열은 건드리지 않는다', () => {
  const before = sample.map((p) => p.id);
  const asc = sortProducts(sample, 'sodium', 'asc');
  const desc = sortProducts(sample, 'sodium', 'desc');
  assert.equal(asc[asc.length - 1].id, 'e');
  assert.equal(desc[desc.length - 1].id, 'e');
  assert.deepEqual(
    sample.map((p) => p.id),
    before,
  );

  const broken = [{ id: 'x', sugar: 'abc' }, { id: 'y', sugar: 3 }, { id: 'z' }];
  assert.deepEqual(
    sortProducts(broken, 'sugar', 'asc').map((p) => p.id),
    ['y', 'x', 'z'],
  );
});

test('그램 정렬은 g·ml를 같은 숫자 기준으로 섞어 비교한다', () => {
  const rows = [
    { id: 'g60', unit: 'g', weight: 60 },
    { id: 'ml500', unit: 'ml', weight: 500 },
    { id: 'g120', unit: 'g', weight: 120 },
    { id: 'none', unit: 'g', weight: null },
  ];
  assert.deepEqual(
    sortProducts(rows, 'weight', 'asc').map((p) => p.id),
    ['g60', 'g120', 'ml500', 'none'],
  );
  assert.deepEqual(
    sortProducts(rows, 'weight', 'desc').map((p) => p.id),
    ['ml500', 'g120', 'g60', 'none'],
  );
});

test('기본순은 들어온 순서 그대로이고, 모르는 정렬 키도 안전하다', () => {
  assert.deepEqual(
    sortProducts(sample, 'default', 'desc').map((p) => p.id),
    sample.map((p) => p.id),
  );
  assert.deepEqual(
    sortProducts(sample, '없는키').map((p) => p.id),
    sample.map((p) => p.id),
  );
  assert.deepEqual(sortProducts(null, 'kcal'), []);
});

test('네 가지 정렬 모두 실제 92종에서 값이 단조롭게 늘어난다', () => {
  for (const key of ['kcal', 'weight', 'sugar', 'sodium']) {
    const rows = sortProducts(PRODUCTS, key, 'asc');
    assert.equal(rows.length, PRODUCTS.length);
    for (let i = 1; i < rows.length; i += 1) {
      assert.ok(rows[i - 1][key] <= rows[i][key], `${key} @${i}`);
    }
  }
});

test('가나다순: 한글은 ㄱ·나·다 순서로, 내림은 그 반대', () => {
  const rows = [
    { id: 'honey', name: '허니버터칩' },
    { id: 'nacho', name: '나초' },
    { id: 'gana', name: '가나초콜릿' },
    { id: 'dari', name: '다리오' },
  ];
  assert.deepEqual(
    sortProducts(rows, 'name', 'asc').map((p) => p.id),
    ['gana', 'nacho', 'dari', 'honey'],
  );
  assert.deepEqual(
    sortProducts(rows, 'name', 'desc').map((p) => p.id),
    ['honey', 'dari', 'nacho', 'gana'],
  );
});

test('가나다순: 숫자·영문·한글이 섞여도 자연 순서, 빈 이름은 맨 뒤', () => {
  const rows = [
    { id: 'h', name: '허니버터칩' },
    { id: 'ten', name: '10분 라면' },
    { id: 'coke', name: 'Coke Zero' },
    { id: 'two', name: '2배 오렌지' },
    { id: 'gana', name: '가나초콜릿' },
    { id: 'blank', name: '   ' },
    { id: 'none', name: null },
  ];
  assert.deepEqual(
    sortProducts(rows, 'name', 'asc').map((p) => p.id),
    ['two', 'ten', 'gana', 'h', 'coke', 'blank', 'none'],
  );
  // 숫자는 2가 10보다 앞, 한국어 로케일에서는 한글이 영문보다 앞 — 내림에서도 순서가 뒤집힌다
  assert.deepEqual(
    sortProducts(rows, 'name', 'desc').map((p) => p.id),
    ['coke', 'h', 'gana', 'ten', 'two', 'blank', 'none'],
  );
});

test('가나다순: 실제 카탈로그가 한국어 로케일 기준으로 단조롭게 정렬된다', () => {
  const collator = new Intl.Collator('ko-KR', { numeric: true });
  const rows = sortProducts(PRODUCTS, 'name', 'asc');
  assert.equal(rows.length, PRODUCTS.length);
  for (let i = 1; i < rows.length; i += 1) {
    assert.ok(collator.compare(rows[i - 1].name, rows[i].name) <= 0, `${rows[i - 1].name} > ${rows[i].name}`);
  }
});

test('정렬 이름과 필터 개수', () => {
  assert.equal(sortChipLabel('default', 'asc'), '기본순');
  assert.equal(sortChipLabel('kcal', 'asc'), '칼로리 낮은순');
  assert.equal(sortChipLabel('weight', 'desc'), '그램 높은순');
  assert.equal(sortChipLabel('name', 'asc'), '이름 가→하');
  assert.equal(sortChipLabel('name', 'desc'), '이름 하→가');
  assert.equal(sortDirLabel('asc'), '낮은순');
  assert.equal(sortDirLabel('desc', 'name'), '하→가');
  assert.equal(sortChipLabel('없는키', 'asc'), '기본순');
  assert.equal(activeFilterCount({}), 0);
  assert.equal(activeFilterCount({ kcal: 'all' }), 0);
  assert.equal(activeFilterCount({ brand: '해태', kcal: 'gt300' }), 2);
  assert.deepEqual(
    SORTS.map((s) => s.label),
    ['기본순', '가나다순', '칼로리', '그램', '당', '나트륨'],
  );
  assert.equal(KCAL_RANGES.length, 4);
});

test('검색어+제조사+칼로리+정렬 조합', () => {
  const rows = applyBrowse(PRODUCTS, {
    query: '해태',
    brand: '해태',
    kcal: 'gt300',
    sortKey: 'kcal',
    sortDir: 'desc',
  });
  assert.ok(rows.length > 0);
  assert.equal(rows[0].kcal, Math.max(...rows.map((p) => p.kcal)));
  for (const p of rows) {
    assert.equal(p.brand, '해태');
    assert.ok(p.kcal > 300);
  }
});
