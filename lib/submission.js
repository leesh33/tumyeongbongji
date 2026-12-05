// #/custom에서 만든 제품을 DB로 보내기 전에 쓰는 순수 계산.
// - 등록 제보(pending) 페이로드 검증·정리
// - 이미 카탈로그에 있는 제품인지 이름·제조사 정규화 매칭
// DOM 없이 돌아가므로 단위 테스트로 그대로 확인한다.
import { CATEGORIES } from '../data/categories.js';

export const SUBMISSION_LIMITS = {
  nameMax: 40,
  brandMax: 20,
  noteMax: 80,
  ingredientMax: 40,
  ingredientsMax: 30,
  kcalMax: 5000,
  weightMax: 100000,
  sodiumMax: 20000,
  gramMax: 1000,
};

const CATEGORY_KEYS = CATEGORIES.map((c) => c.key);
const asNumber = (value) => {
  if (value === '' || value === null || value === undefined) return NaN;
  const n = Number(value);
  return Number.isFinite(n) ? n : NaN;
};
const clampText = (value, max) => String(value ?? '').trim().slice(0, max);

/** 이름·제조사 비교용: 공백·괄호·특수문자를 지우고 소문자로 */
export function normalizeProductText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * 카탈로그에서 같은(또는 아주 비슷한) 제품 찾기.
 * - 이름이 정규화 후 같으면 exact
 * - 한쪽 이름이 다른 쪽을 포함하고 짧은 쪽이 3자 이상·절반 이상이면 similar
 *   (예: '새우깡' ↔ '새우깡 매운맛')
 * - 제조사가 같고 이름이 앞부분을 공유하면 similar
 *   (예: 해태 '오예스' ↔ '오예스 미니 쿠키앤크림')
 * @param {{name?:string, brand?:string}} product
 * @param {Array<{id:string,name:string,brand?:string}>} catalog
 * @returns {Array<{product:object, kind:'exact'|'similar', score:number}>}
 */
export function findCatalogDuplicates(product, catalog = [], { limit = 3 } = {}) {
  const nameN = normalizeProductText(product?.name);
  if (!nameN || !Array.isArray(catalog)) return [];
  const brandN = normalizeProductText(product?.brand);
  const found = [];

  for (const candidate of catalog) {
    const otherN = normalizeProductText(candidate?.name);
    if (!otherN) continue;
    const otherBrandN = normalizeProductText(candidate?.brand);
    const brandHit = Boolean(
      brandN &&
        otherBrandN &&
        (brandN === otherBrandN || brandN.includes(otherBrandN) || otherBrandN.includes(brandN)),
    );
    const [short, long] = nameN.length <= otherN.length ? [nameN, otherN] : [otherN, nameN];
    const ratio = short.length / long.length;
    let kind = '';
    let score = 0;

    if (nameN === otherN) {
      kind = 'exact';
      score = 100;
    } else if (short.length >= 3 && long.includes(short) && ratio >= 0.5) {
      kind = 'similar';
      score = Math.round(60 * ratio);
    } else if (brandHit && short.length >= 2 && long.includes(short) && ratio >= 0.3) {
      kind = 'similar';
      score = 40;
    }
    if (!kind) continue;
    if (brandHit) score += 15;
    found.push({ product: candidate, kind, score });
  }

  found.sort(
    (a, b) => b.score - a.score || String(a.product.name).localeCompare(String(b.product.name), 'ko'),
  );
  return found.slice(0, limit);
}

/**
 * 등록 요청으로 보낼 값 검증·정리. DB의 tb_submit_pending_product()와 같은 범위를 쓴다.
 * @param {object} product #/custom 폼에서 만든 제품
 * @param {{nickname?:string}} [options]
 * @returns {{ok:boolean, errors:Record<string,string>, payload:object|null}}
 */
export function buildSubmissionPayload(product = {}, { nickname = '' } = {}) {
  const errors = {};
  const name = clampText(product.name, SUBMISSION_LIMITS.nameMax);
  if (!name) errors.name = '제품 이름을 적어 주세요.';

  const brand = clampText(product.brand, SUBMISSION_LIMITS.brandMax);
  const category = String(product.category ?? '');
  if (!CATEGORY_KEYS.includes(category)) errors.category = '제품 종류를 골라 주세요.';

  const unit = product.unit === 'ml' ? 'ml' : 'g';

  const weight = asNumber(product.weight);
  if (!Number.isFinite(weight) || weight < 0.1 || weight > SUBMISSION_LIMITS.weightMax) {
    errors.weight = '중량을 숫자로 적어 주세요.';
  }

  const kcal = asNumber(product.kcal);
  if (!Number.isFinite(kcal) || kcal < 0 || kcal > SUBMISSION_LIMITS.kcalMax) {
    errors.kcal = '등록하려면 열량(kcal)을 숫자로 적어 주세요.';
  }

  const sodium = asNumber(product.sodium);
  if (!Number.isFinite(sodium) || sodium < 0 || sodium > SUBMISSION_LIMITS.sodiumMax) {
    errors.sodium = '나트륨을 숫자로 적어 주세요.';
  }

  const sugar = asNumber(product.sugar);
  if (!Number.isFinite(sugar) || sugar < 0 || sugar > SUBMISSION_LIMITS.gramMax) {
    errors.sugar = '당류를 숫자로 적어 주세요.';
  }

  const fat = asNumber(product.fat);
  if (!Number.isFinite(fat) || fat < 0 || fat > SUBMISSION_LIMITS.gramMax) {
    errors.fat = '지방을 숫자로 적어 주세요.';
  }

  const optionalGram = (value) => {
    const n = asNumber(value);
    return Number.isFinite(n) && n >= 0 && n <= SUBMISSION_LIMITS.gramMax ? n : 0;
  };
  const carbs = optionalGram(product.carbs);
  const protein = optionalGram(product.protein);

  const ingredients = (Array.isArray(product.ingredients) ? product.ingredients : String(product.ingredients ?? '').split(/[,·\n]/))
    .map((v) => clampText(v, SUBMISSION_LIMITS.ingredientMax))
    .filter(Boolean)
    .slice(0, SUBMISSION_LIMITS.ingredientsMax);

  const note = clampText(product.note, SUBMISSION_LIMITS.noteMax);
  const ok = Object.keys(errors).length === 0;

  return {
    ok,
    errors,
    payload: ok
      ? {
          name,
          brand,
          category,
          unit,
          weight,
          kcal,
          sodium,
          sugar,
          fat,
          carbs,
          protein,
          ingredients,
          note,
          nickname: clampText(nickname, 20),
        }
      : null,
  };
}

/** 제보자 표시: 닉네임이 없으면 '익명' */
export function contributorLabel(name) {
  const nick = String(name ?? '').trim();
  return nick || '익명';
}
