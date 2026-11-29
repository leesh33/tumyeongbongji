// 원재료 표기 문자열 → 쉬운 설명.
// 라벨에 적힌 원재료는 '우유 16%', '쇼트닝{팜올레인유(말레이시아산)...}'처럼
// 비율·부재료·원산지가 붙어 있다. 그 장식을 걷어 낸 이름으로 사전(data/ingredients.js)을
// 찾고, 사전에 없는 이름은 접미사(분말·시즈닝·농축액...)와 맛 이름(마늘·사골...)으로
// 설명을 만든다. 그래야 직접 입력·AI 인식으로 처음 보는 원재료가 들어와도 빈칸이 없다.
import { FLAVORS, FORMS, INGREDIENT_NOTES, TAGS } from '../data/ingredients.js';

export { TAGS };

const NUMERALS = /[\u2460-\u2473]/g; // ①②③ …
const CATEGORY_TAIL = /(?:향|맛)\s*(?:일반과자|과자|음료|스프류|스프)$/;
const ORIGIN_PREFIX = /^(?:국내산|국산|수입산|외국산|미국산|호주산|중국산|태국산)/;

/**
 * 라벨 표기에서 설명을 찾을 이름만 남긴다.
 * - 괄호·대괄호·중괄호 안(부재료·원산지·비율)은 지운다. 짝이 안 맞으면 그 앞에서 자른다.
 * - 퍼센트, '2종', 앞 번호(①), 뒤 번호(코코아분말1), '외'를 지운다.
 * - '면:소맥분'처럼 앞이 분류 이름이면 뒤쪽을 쓴다.
 * - 띄어쓰기·가운뎃점 없이 붙여 쓴 이름을 돌려준다.
 */
export function normalizeIngredient(raw) {
  let s = String(raw ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/[’‘`]/g, "'");
  // '건목이버섯 *특정성분 …' 같은 각주 표기는 * 뒤를 버린다
  s = s.replace(/\s\*.*$/, ' ');
  for (let i = 0; i < 6; i++) {
    const next = s.replace(/\([^()]*\)|\[[^\[\]]*\]|\{[^{}]*\}/g, ' ');
    if (next === s) break;
    s = next;
  }
  // 짝이 맞지 않는 괄호는 그 앞까지만 쓴다
  const broken = s.search(/[([{]/);
  if (broken >= 0) s = s.slice(0, broken);
  s = s.replace(/\d+(?:\.\d+)?\s*%/g, ' ');
  s = s.replace(/\d+\s*종/g, ' ');
  s = s.replace(NUMERALS, ' ');
  const parts = s
    .split(':')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) s = parts[parts.length - 1];
  s = s.replace(/^[\s•·*※■○●\-–—]+/, '');
  s = s.replace(ORIGIN_PREFIX, '');
  s = s.replace(CATEGORY_TAIL, (m) => (m.startsWith('향') ? '향' : '맛'));
  s = s.replace(/\.\s*(?:스프류|스프|과자|음료)$/, '');
  // '면-소맥분'처럼 분류 이름이 하이픈으로 붙은 경우
  s = s.replace(/^(?:면|스프|소스|분말|건더기)\s*[-–]\s*/, '');
  s = s.replace(/[\u00b7]/g, '');
  s = s.replace(/(?<=[가-힣])\.(?=[가-힣])/g, '');
  s = s.replace(/[,;]+$/g, '');
  s = s.replace(/\s+/g, '');
  s = s.replace(/\s*[-_]\s*\d+$/g, '');
  s = s.replace(/외$/, '');
  return s.trim();
}

/** 라벨에서 함께 읽어 두면 쓸모 있는 값(비율) */
export function ingredientPercent(raw) {
  const m = String(raw ?? '').match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? m[1] : '';
}

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function noteOf(key) {
  if (!key) return null;
  if (has(INGREDIENT_NOTES, key)) {
    const [tag, desc] = INGREDIENT_NOTES[key];
    return { tag, desc };
  }
  // '코코아분말1' → '코코아분말', '조미마늘분-3' → '조미마늘분'
  const bare = key.replace(/\d+$/, '').replace(/(?:플러스|에스)$/, '');
  if (bare && bare !== key && has(INGREDIENT_NOTES, bare)) {
    const [tag, desc] = INGREDIENT_NOTES[bare];
    return { tag, desc };
  }
  return null;
}

/** 이름 안에서 맛 이름(마늘·사골·딸기…)을 찾는다 */
function flavorOf(key) {
  for (const [token, label, kind] of FLAVORS) {
    // '매운·숙성' 같은 수식어는 문장에 넣지 않는다(어색한 문장이 된다)
    if (kind === 'adj') continue;
    if (key.includes(token)) return { token, label };
  }
  return null;
}

/** 조미·가공 원료의 꼴(분말·베이스·시즈닝…)을 찾는다. 긴 꼴부터 본다. */
function formOf(key) {
  for (const form of FORMS) {
    if (form.test.test(key)) return form;
  }
  return null;
}

/**
 * 원재료 하나를 설명으로 바꾼다.
 * @returns {{raw:string, name:string, key:string, percent:string, tag:string,
 *   tagLabel:string, desc:string, source:'dictionary'|'compound'|'fallback'}}
 */
export function describeIngredient(raw) {
  const key = normalizeIngredient(raw);
  const percent = ingredientPercent(raw);
  const tagLabel = (tag) => TAGS[tag]?.label ?? TAGS.other.label;

  const note = noteOf(key);
  if (note) {
    return {
      raw: String(raw ?? '').trim(),
      name: key,
      key,
      percent,
      tag: note.tag,
      tagLabel: note.tagLabel ?? tagLabel(note.tag),
      desc: note.desc,
      source: 'dictionary',
    };
  }

  const form = formOf(key);
  if (form) {
    const flavor = flavorOf(key);
    return {
      raw: String(raw ?? '').trim(),
      name: key,
      key,
      percent,
      tag: form.tag,
      tagLabel: tagLabel(form.tag),
      desc: form.describe(flavor?.label ?? '', key),
      source: 'compound',
    };
  }

  return {
    raw: String(raw ?? '').trim(),
    name: key,
    key,
    percent,
    tag: 'other',
    tagLabel: tagLabel('other'),
    desc: '제조사가 표기한 원재료예요. 어떤 성분인지 정확히 알려면 제품 포장의 원재료명을 함께 확인해 주세요.',
    source: 'fallback',
  };
}

/** 제품(또는 직접 입력)의 원재료 배열 → 팝업에 그릴 목록. 순서는 라벨에 적힌 그대로. */
export function explainIngredients(ingredients) {
  const list = (ingredients ?? []).map((raw) => String(raw ?? '').trim()).filter(Boolean);
  const seen = new Map();
  return list.map((raw, index) => {
    const item = describeIngredient(raw);
    // 같은 이름이 두 번 나오면 뒤의 것에 '중복 표기'를 달아 구분한다
    const count = (seen.get(item.key) ?? 0) + 1;
    seen.set(item.key, count);
    return { ...item, index: index + 1, repeat: count > 1 };
  });
}

/** 층 라벨('우유·유크림')에 해당하는 원재료 이름 목록을 만든다(화면에서는 지금 쓰지 않지만 데이터 로직으로 남겨 둔다) */
export function ingredientsForLayer(explained, label, sub) {
  const tokens = String(`${label ?? ''}·${sub ?? ''}`)
    .split(/[·,/]/)
    .map((t) => normalizeIngredient(t))
    .filter((t) => t.length >= 1);
  if (!tokens.length) return [];
  const hits = [];
  for (const item of explained) {
    if (tokens.some((t) => item.key.includes(t) || t.includes(item.key))) hits.push(item.key);
  }
  return [...new Set(hits)];
}
