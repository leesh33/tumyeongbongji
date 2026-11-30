// 두 제품을 나란히 놓고 보기 위한 값 계산.
// 화면(DOM) 없이 돌아가므로 단위 테스트로 그대로 확인한다.
//
// 값은 제품의 총 내용량 기준 영양값(data/products.js)이고,
// 막대·강조는 100g(음료는 100ml)당으로 환산해 비교한다.
// 30g 봉지와 200ml 병을 총량으로 견주면 양이 많은 쪽이 무조건 커 보이기 때문이다.
import { fmt, fmtAmount, toCubes, toLadle, toSpoons } from './units.js';

export const COMPARE_MAX = 2;

const numeric = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** 비교 표의 줄. convert는 익숙한 단위 문구를 만든다. */
export const COMPARE_ROWS = [
  { key: 'kcal', label: '열량', unit: 'kcal' },
  { key: 'sugar', label: '당류', unit: 'g', convert: (v) => `각설탕 ${fmt(toCubes(v))}개` },
  { key: 'sodium', label: '나트륨', unit: 'mg', convert: (v) => `국자 ${fmt(toLadle(v))}` },
  { key: 'fat', label: '지방', unit: 'g', convert: (v) => `밥숟가락 ${fmt(toSpoons(v))}스푼` },
  { key: 'carbs', label: '탄수화물', unit: 'g' },
  { key: 'protein', label: '단백질', unit: 'g' },
];

/** 총 내용량 기준 값 → 100g(ml)당 값. 내용량이 없으면 null. */
export function per100(value, weight) {
  const v = numeric(value);
  const w = numeric(weight);
  if (v === null || w === null || w <= 0) return null;
  return Math.round((v / w) * 1000) / 10;
}

/** 제품의 단위(g·ml). 음료는 ml라 100ml당으로 읽어야 한다. */
export function unitOf(product) {
  return product?.unit === 'ml' ? 'ml' : 'g';
}

/** 비교 기준: 둘 다 같은 단위면 'g'·'ml', 섞여 있으면 'mixed' */
export function compareBasis(a, b) {
  const ua = unitOf(a);
  const ub = unitOf(b);
  return ua === ub ? ua : 'mixed';
}

/** '100g당' / '100ml당' / '100g·100ml당' */
export function basisLabel(basis) {
  if (basis === 'ml') return '100ml당';
  if (basis === 'mixed') return '100g·100ml당';
  return '100g당';
}

/** 한쪽 값(총량 기준)을 표에 쓰는 문구로 */
function cell(product, row) {
  const raw = numeric(product?.[row.key]);
  const weight = numeric(product?.weight);
  if (raw === null) {
    return { has: false, text: '—', sub: '', per100: null, unit: row.unit };
  }
  const amount = row.key === 'kcal' ? String(Math.round(raw)) : fmtAmount(raw);
  return {
    has: true,
    text: `${amount}${row.unit === 'kcal' ? ' kcal' : ` ${row.unit}`}`,
    sub: row.convert ? row.convert(raw) : '',
    per100: per100(raw, weight),
    unit: row.unit,
  };
}

/**
 * 두 제품의 영양 줄을 만든다. 값이 작은 쪽(100g당)을 lower로 표시한다.
 * 한쪽 값이 없거나 둘이 같으면 lower는 null이다.
 */
export function compareRows(a, b) {
  return COMPARE_ROWS.map((row) => {
    const A = cell(a, row);
    const B = cell(b, row);
    let lower = null;
    if (A.per100 !== null && B.per100 !== null && A.per100 !== B.per100) {
      lower = A.per100 < B.per100 ? 'a' : 'b';
    }
    // 막대 길이는 둘 중 큰 쪽을 100%로 둔다(둘 다 0이면 0)
    const max = Math.max(A.per100 ?? 0, B.per100 ?? 0);
    const width = (v) => (max > 0 && v !== null ? Math.round((v / max) * 100) : 0);
    return {
      key: row.key,
      label: row.label,
      a: { ...A, width: width(A.per100) },
      b: { ...B, width: width(B.per100) },
      lower,
    };
  });
}

/** 제품의 1회 제공량 문구: '75g 기준' / '220ml 기준' */
export function servingLabel(product) {
  const w = numeric(product?.weight);
  if (w === null) return '내용량 미표기';
  return `${fmtAmount(w)}${unitOf(product)} 기준`;
}

/** 원재료 이름 비교용 키: %·괄호·공백·기호를 떼고 소문자로 */
export function ingredientKey(name) {
  return String(name ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[0-9]+(\.[0-9]+)?\s*%/g, ' ')
    .replace(/[\s·.,/&+\-_~'"]/g, '')
    .toLowerCase();
}

/**
 * 두 제품의 원재료를 견준다. 같은 원재료는 common=true.
 * 줄 순서는 A의 원재료 순서를 따르고, B에만 있는 것은 그 뒤에 붙인다.
 */
export function compareIngredients(a, b) {
  const listA = (a?.ingredients ?? []).filter(Boolean);
  const listB = (b?.ingredients ?? []).filter(Boolean);
  const keyB = new Map();
  for (const name of listB) keyB.set(ingredientKey(name), name);

  const rows = [];
  const seen = new Set();
  for (const name of listA) {
    const key = ingredientKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rows.push({ name, a: true, b: keyB.has(key), key });
  }
  for (const name of listB) {
    const key = ingredientKey(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rows.push({ name, a: false, b: true, key });
  }

  const common = rows.filter((r) => r.a && r.b);
  return {
    rows,
    common: common.length,
    commonNames: common.map((r) => r.name),
    aOnly: rows.filter((r) => r.a && !r.b).length,
    bOnly: rows.filter((r) => r.a === false && r.b).length,
  };
}

/** 비교 담기: 이미 담겼으면 빼고, 2개가 차 있으면 full. */
export function toggleCompare(ids, id) {
  const list = Array.isArray(ids) ? ids.filter(Boolean).slice(0, COMPARE_MAX) : [];
  if (!id) return { ids: list, action: 'ignored' };
  if (list.includes(id)) return { ids: list.filter((x) => x !== id), action: 'removed' };
  if (list.length >= COMPARE_MAX) return { ids: list, action: 'full' };
  return { ids: [...list, id], action: 'added' };
}

/** 담긴 id를 실제 제품으로 바꾼다(사라진 제품은 건너뛴다). */
export function comparePicked(ids, findById) {
  return (Array.isArray(ids) ? ids : []).map((id) => findById(id)).filter(Boolean).slice(0, COMPARE_MAX);
}
