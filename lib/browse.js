// 홈 목록의 검색 필터(제조사·칼로리 구간)와 정렬(칼로리·그램·당·나트륨).
// 화면(DOM) 없이 돌아가므로 단위 테스트로 그대로 확인한다.
import { matchesProductQuery } from './admin.js';

/**
 * 칼로리 구간 프리셋. 92종 분포(0~1800kcal)를 보고 고른 값이다.
 * min은 미포함(초과), max는 포함(이하)이다.
 */
export const KCAL_RANGES = [
  { key: 'all', label: '전체', short: '전체', min: null, max: null },
  { key: 'le100', label: '100kcal 이하', short: '100kcal 이하', min: null, max: 100 },
  { key: '100to300', label: '100~300kcal', short: '100~300kcal', min: 100, max: 300 },
  { key: 'gt300', label: '300kcal 초과', short: '300kcal 초과', min: 300, max: null },
];

/**
 * 정렬 기준. 기본순만 field가 없다.
 * 가나다순은 글자 정렬이라 방향 이름이 낮은순·높은순 대신 가→하·하→가이고,
 * 도구 줄의 짧은 이름(chip)은 '이름 가→하'처럼 쓴다.
 */
export const SORTS = [
  { key: 'default', label: '기본순', field: null },
  {
    key: 'name',
    label: '가나다순',
    field: 'name',
    text: true,
    chip: '이름',
    dirs: { asc: '가→하', desc: '하→가' },
  },
  { key: 'kcal', label: '칼로리', field: 'kcal' },
  { key: 'weight', label: '그램', field: 'weight' },
  { key: 'sugar', label: '당', field: 'sugar' },
  { key: 'sodium', label: '나트륨', field: 'sodium' },
];

export const SORT_DIRS = [
  { key: 'asc', label: '낮은순' },
  { key: 'desc', label: '높은순' },
];

const DEFAULT_RANGE = KCAL_RANGES[0];
const DEFAULT_SORT = SORTS[0];

const numeric = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const text = (value) => {
  const s = String(value ?? '').trim();
  return s === '' ? null : s;
};

/** 한국어 가나다순. 숫자는 2 < 10처럼 자릿수대로 비교한다(제로콜라 1.5L·500ml 같은 이름). */
const NAME_COLLATOR = new Intl.Collator('ko-KR', { numeric: true });

export function kcalRange(key) {
  return KCAL_RANGES.find((r) => r.key === key) ?? DEFAULT_RANGE;
}

export function kcalRangeLabel(key) {
  return kcalRange(key).short;
}

/** 칼로리가 이 구간에 들어가는지. 값이 없으면 '전체'에서만 보인다. */
export function inKcalRange(kcal, key) {
  const range = kcalRange(key);
  if (range.min === null && range.max === null) return true;
  const value = numeric(kcal);
  if (value === null) return false;
  if (range.min !== null && value <= range.min) return false;
  if (range.max !== null && value > range.max) return false;
  return true;
}

export function sortOption(key) {
  return SORTS.find((s) => s.key === key) ?? DEFAULT_SORT;
}

export function sortField(key) {
  return sortOption(key).field;
}

/** 정렬 방향 이름. 가나다순은 '가→하'/'하→가', 나머지는 '낮은순'/'높은순'. */
export function sortDirLabel(dir, key = '') {
  const option = sortOption(key);
  const label = option.dirs?.[dir === 'desc' ? 'desc' : 'asc'];
  if (label) return label;
  return dir === 'desc' ? '높은순' : '낮은순';
}

/** 도구 줄의 정렬 버튼에 쓰는 짧은 이름: '기본순' / '칼로리 낮은순' / '이름 가→하' */
export function sortChipLabel(key, dir) {
  const option = sortOption(key);
  if (!option.field) return option.label;
  return `${option.chip ?? option.label} ${sortDirLabel(dir, key)}`;
}

/**
 * 값이 없는 제품은 방향과 상관없이 항상 뒤로 민다.
 * 같은 값이면 원래 순서(기본순)를 지킨다 — Array#sort가 안정 정렬이라 그대로 둔다.
 * 가나다순은 이름을 한국어 로케일로 비교한다.
 */
export function sortProducts(products, key, dir = 'asc') {
  const option = sortOption(key);
  const field = option.field;
  const list = Array.isArray(products) ? products.slice() : [];
  if (!field) return list;
  const sign = dir === 'desc' ? -1 : 1;
  if (option.text) {
    return list.sort((a, b) => {
      const av = text(a?.[field]);
      const bv = text(b?.[field]);
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      const diff = NAME_COLLATOR.compare(av, bv);
      if (diff === 0) return 0;
      return diff < 0 ? -sign : sign;
    });
  }
  return list.sort((a, b) => {
    const av = numeric(a?.[field]);
    const bv = numeric(b?.[field]);
    if (av === null && bv === null) return 0;
    if (av === null) return 1;
    if (bv === null) return -1;
    if (av === bv) return 0;
    return av < bv ? -sign : sign;
  });
}

/** 제조사 목록: 실제 목록에 있는 brand 값만, 가나다순, 제품 수와 함께. */
export function brandOptions(products) {
  const counts = new Map();
  for (const p of products ?? []) {
    const brand = String(p?.brand ?? '').trim();
    if (!brand) continue;
    counts.set(brand, (counts.get(brand) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ko'));
}

/** 지금 목록에서 각 칼로리 구간에 들어가는 제품 수 */
export function countKcalRanges(products) {
  const rows = products ?? [];
  const out = {};
  for (const range of KCAL_RANGES) {
    out[range.key] = rows.filter((p) => inKcalRange(p?.kcal, range.key)).length;
  }
  return out;
}

/** 카테고리·검색어·제조사·칼로리 구간을 AND로 걸고 정렬한다. */
export function applyBrowse(
  products,
  {
    category = 'all',
    query = '',
    brand = '',
    kcal = 'all',
    sortKey = 'default',
    sortDir = 'asc',
  } = {},
) {
  const rows = (products ?? []).filter((p) => {
    if (!p) return false;
    if (category !== 'all' && p.category !== category) return false;
    if (brand && String(p.brand ?? '').trim() !== brand) return false;
    if (!inKcalRange(p.kcal, kcal)) return false;
    // 홈 검색은 고객용이라 아이템 번호로는 찾지 않는다
    return matchesProductQuery(p, query, { includeItemNo: false });
  });
  return sortProducts(rows, sortKey, sortDir);
}

/** 켜져 있는 필터 수(칼로리 '전체'는 세지 않는다) */
export function activeFilterCount({ brand = '', kcal = 'all' } = {}) {
  return (brand ? 1 : 0) + (kcal && kcal !== 'all' ? 1 : 0);
}
