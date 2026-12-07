// 원재료명 문자열 → 식약처 「식품등의 표시기준」 표시대상 알레르기 유발 물질 22종.
//
// 이 앱은 성분 정확성을 가장 중요하게 여긴다. 그래서 **확정(detectAllergens)** 은 원재료명에
// 실제로 적힌 표기만 근거로 삼는다. 원재료명에 없는 성분을 짐작해 확정으로 채우지 않는다.
//   · '햄'·'소시지'처럼 돼지고기·쇠고기가 섞일 수 있는 가공육은 원재료명에 '돼지고기'·'쇠고기'가
//     직접 적힌 경우만 잡는다.
//   · '게맛살'(어묵), '새우모양후레이크'(모양만), '불닭소스'(이름), '굴껍질분말'(껍질)처럼
//     이름에 글자만 겹치는 표기는 잡지 않는다.
//   · '게향'·'땅콩향'·'치즈향' 같은 향료 표기는 그 성분이 들어 있다는 뜻이 아니므로 잡지 않는다.
//   · '밀크초콜릿'은 '밀'이 아니라 '우유', '메밀'은 '메밀'이지 '밀'이 아니다.
// 조개류는 표기기준의 22종을 그대로 세도록 조개·굴·전복·홍합 네 가지로 나눠 센다.
//
// 부모 표기 안에 적힌 알레르기 표시(예: '볶음소금-1(우유, 대두, 밀, 돼지고기)')는 제조사가
// 직접 적은 표기이므로 근거로 쓴다. 토큰을 괄호·쉼표·가운뎃점에서 끊어 그 안의 표기도 함께 본다.
//
// ── 장류 추정 (detectEstimatedAllergens) ─────────────────────────────
// 간장·고추장·된장처럼 **이름만으로** 대두·밀이 원료임을 알 수 있는 장류는, 원재료명에
// '대두'·'밀' 표기가 없어도 추정으로 따로 모아 보여 준다. 추정은 절대 확정과 섞지 않는다:
//   · 이미 확정으로 잡힌 물질은 추정에서 뺀다(확정이 이긴다).
//   · '장'·'간' 같은 한 글자로는 잡지 않는다. 사전에 있는 장류 이름 전체가 들어 있을 때만 잡는다.
//   · '간장향'·'간장맛분말'처럼 맛·향만 내는 표기는 장류 원료로 보지 않는다.
//   · '고추장' 안의 '고추' 같은 식으로 다른 알레르기를 끌어내지 않는다.
// 간장은 보통 밀을 넣어 만들지만 밀을 안 넣는 간장도 있어 확정이 아니라 추정이다.

/** 표시대상 22종 — 순서는 표시기준의 나열 순서를 따른다 */
export const ALLERGENS = [
  { key: 'egg', label: '알류' },
  { key: 'milk', label: '우유' },
  { key: 'buckwheat', label: '메밀' },
  { key: 'peanut', label: '땅콩' },
  { key: 'soy', label: '대두' },
  { key: 'wheat', label: '밀' },
  { key: 'mackerel', label: '고등어' },
  { key: 'crab', label: '게' },
  { key: 'shrimp', label: '새우' },
  { key: 'pork', label: '돼지고기' },
  { key: 'peach', label: '복숭아' },
  { key: 'tomato', label: '토마토' },
  { key: 'sulfite', label: '아황산류' },
  { key: 'walnut', label: '호두' },
  { key: 'chicken', label: '닭고기' },
  { key: 'beef', label: '쇠고기' },
  { key: 'squid', label: '오징어' },
  { key: 'clam', label: '조개' },
  { key: 'oyster', label: '굴' },
  { key: 'abalone', label: '전복' },
  { key: 'mussel', label: '홍합' },
  { key: 'pine', label: '잣' },
];

const LABEL = new Map(ALLERGENS.map((a) => [a.key, a.label]));

// 표기를 어떻게 읽을지. match는 그 알레르기 원재료를 뜻하는 표기, skip은 글자만 겹치는 오탐.
const RULES = {
  egg: {
    // 난각(껍데기) 칼슘은 껍데기만 쓴 원료라 잡지 않는다 — 표기에 '(계란)'을 함께 적은 제품은
    // 그 괄호 표기로 잡힌다
    match: /계란|달걀|난백|난황|전란|메추리알/,
    skip: /계란맛|달걀맛|계란향|달걀향|계란모양|달걀모양|계란문양/,
  },
  milk: {
    match: /우유|분유|유청|유당|유크림|유지방|탈지유|전지유|유장|유단백|카제인|버터|치즈|생크림|휘핑크림|사워크림|연유|밀크|락토스|락토오스|요거트|요구르트|발효유|산양유|원유|환원유|농축유|유제품/,
    // 땅콩버터·코코아버터는 우유가 아니고, 버터향·치즈향은 향료다.
    // 가공유지는 기름, 밀크칼슘은 칼슘제, 우유응고효소는 응고 효소라 우유 원재료로 보지 않는다.
    // 코코넛밀크는 식물성 음료다.
    skip: /땅콩버터|피넛버터|코코아버터|카카오버터|코코넛밀크|코코넛크림|버터향|버터맛|버터넛|치즈향|치즈맛|밀크향|우유향|식물성버터|가공유지|밀크칼슘|우유응고효소|유당분해효소|락토바실러스/,
  },
  buckwheat: { match: /메밀/, skip: null },
  peanut: { match: /땅콩|피넛|peanut/i, skip: /땅콩향|피넛향/ },
  soy: {
    // '땅콩'에도 '콩'이 들어간다 — 땅콩을 지운 뒤 대두 표기를 본다.
    // 완두콩·렌즈콩·이집트콩 같은 다른 콩과 식물도 대두가 아니다.
    // 된장·청국장은 이름만으로 대두를 짐작하는 장류라 여기서 확정으로 잡지 않는다(추정 계층).
    match: (token) => /대두|콩|두부|두유/.test(strip(token, /땅콩/g)),
    skip: /완두콩|렌즈콩|이집트콩|강낭콩|병아리콩|리마콩|카카오콩|코코아콩|로커스트콩|미션콩|콩모양|콩향/,
  },
  wheat: {
    // 메밀·호밀은 밀이 아니고, 밀크·밀키는 우유, 콘밀은 옥수수가루, 당밀은 조청, 밀감은 감귤이다.
    // 그 글자를 지운 뒤 '밀'을 본다.
    match: (token) =>
      /밀|소맥|글루텐|중력분|강력분|박력분|우리밀/.test(strip(token, /메밀|호밀|밀크|밀키|콘밀|당밀|밀감/g)),
    skip: null,
  },
  mackerel: { match: /고등어/, skip: /고등어향|고등어모양/ },
  crab: {
    match: /꽃게|대게|홍게|킹크랩|게살|게분말|게엑기스|게추출|게농축|^게$|게$/,
    // 게맛살은 어묵이다. 위 match의 게살과 겹치지 않게 먼저 걸러야 하므로 skip에 둔다.
    skip: /게맛살|게향|게모양|게문양/,
  },
  shrimp: { match: /새우|대하|보리새우/, skip: /새우모양|새우향|새우맛살|새우깡|새우문양/ },
  // 햄·소시지처럼 돼지고기가 섞일 수 있는 가공육은 '돼지고기'가 직접 적힌 경우만 잡는다
  pork: { match: /돼지고기/, skip: null },
  peach: { match: /복숭아|백도/, skip: /복숭아향|백도향/ },
  tomato: { match: /토마토/, skip: /토마토향/ },
  sulfite: { match: /아황산|이산화황|메타중아황산|차아황산/, skip: null },
  walnut: { match: /호두|월넛|walnut/i, skip: /호두향/ },
  chicken: {
    match: /닭고기|닭가슴살|닭안심|닭다리|닭뼈|닭육수|닭발|닭갈비|닭백숙|계육/,
    // '불닭'은 소스 이름이다
    skip: /불닭|닭모양/,
  },
  beef: { match: /쇠고기|소고기|우육|비프/, skip: /비프향|비프맛|비프시즈닝/ },
  squid: { match: /오징어|squid/i, skip: /오징어향|오징어모양/ },
  clam: { match: /조개/, skip: /조개껍질|조개모양|조개향/ },
  // 굴비는 생선, 둥굴레는 뿌리, 굴껍질은 껍데기다
  oyster: { match: /굴/, skip: /둥굴|굴레|굴비|굴껍질|굴참|굴뚝|굴착|굴모양|굴향/ },
  abalone: { match: /전복/, skip: /전복껍질/ },
  mussel: { match: /홍합|담치|mussel/i, skip: null },
  pine: { match: /잣/, skip: /잣나무|잣대|잣성/ },
};

// 원산지·수량 표기 — 맞춰 보는 데는 필요 없고, 화면에 보여 줄 때만 지운다
const ORIGIN =
  /(?:국내산|국산|외국산|수입산|호주산|미국산|중국산|네덜란드산|프랑스산|덴마크산|태국산|말레이시아산|인도네시아산|러시아산|베트남산|캐나다산|뉴질랜드산|아르헨티나산|페루산|스페인산|이탈리아산|독일산|폴란드산|인도산|브라질산|필리핀산|일본산|대만산|체코산|핀란드산|벨기에산|터키산|이집트산|모로코산)/g;

const strip = (s, re) => String(s).replace(re, ' ');
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** 표기 하나를 화면에 보여 줄 이름으로 다듬는다 (맞춰 보는 데는 영향 없음) */
export function cleanToken(raw) {
  let s = String(raw ?? '')
    .replace(/[\u00a0\u3000]/g, ' ')
    .replace(/[*※()\[\]{}]/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:%|g|mg|kg|ml|mL|ℓ|L)\b/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*%/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = strip(s, ORIGIN);
  s = s.replace(
    /\s*(?:함유|이상|기준|스프류?중|건조물기준|해물함량|특정성분|(?:에\s*)?해당|상당)\s*/g,
    ' ',
  );
  s = s.replace(/^[\s•·*※■○●,;:'"\-–—]+/, '').replace(/[\s•·:,'"\-–—]+$/, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/**
 * 원재료명 한 줄을 맞춰 볼 표기 단위로 끊는다.
 * 괄호·대괄호·중괄호 안(부재료·원산지·표시사항)도 각각의 표기로 본다 — 제조사가 괄호에 적은
 * 알레르기 표시('(우유, 대두)')를 놓치지 않기 위해서다.
 * @returns {string[]} 다듬은 표기들
 */
export function allergenTokens(raw) {
  const text = String(raw ?? '')
    .replace(/\(|\)|\[|\]|\{|\}|（|）|【|】|\*|※/g, ',')
    .replace(/·|ㆍ|\/|\+|;|:|、|\t|\n/g, ',');
  return text
    .split(',')
    .map((t) => cleanToken(t))
    .filter((t) => t && !/^[\d.]+$/.test(t));
}

/** 이 표기가 그 알레르기의 표기인지 — 향료(향·풍미)와 한 글자 토막은 근거로 쓰지 않는다 */
function matches(key, token) {
  const rule = RULES[key];
  if (!rule) return false;
  if (token.length < 1) return false;
  // 향료 표기(게향·땅콩향·새우풍미유)는 그 성분이 들었다는 뜻이 아니다
  if (/향료|향$|풍미/.test(token)) return false;
  if (rule.skip && rule.skip.test(token)) return false;
  const re = rule.match;
  if (typeof re === 'function') return re(token);
  return re.test(token);
}

/** 화면에 보여 줄 표기 이름 — 너무 길면 줄인다 */
export function displayToken(token) {
  // '땅콩 또는 견과류가공품'처럼 둘을 묶은 표기는 앞의 이름만 보여 준다
  const t = String(token ?? '')
    .split(/\s*(?:또는|및)\s+/)[0]
    .trim();
  if (!t) return '';
  if (t.length <= 16) return t;
  return `${t.slice(0, 15)}…`;
}

/**
 * 원재료명 배열에서 표시대상 알레르기 유발 물질을 찾는다.
 * @param {string[]|string} ingredients 원재료 배열(또는 쉼표로 이은 문자열)
 * @returns {{key:string,label:string,sources:string[]}[]} 표시기준 나열 순서, 표기가 잡힌 것만
 */
export function detectAllergens(ingredients) {
  const list = Array.isArray(ingredients) ? ingredients : [ingredients];
  const found = new Map(ALLERGENS.map((a) => [a.key, []]));
  for (const raw of list) {
    if (raw == null || raw === '') continue;
    for (const token of allergenTokens(raw)) {
      for (const { key } of ALLERGENS) {
        if (!matches(key, token)) continue;
        const sources = found.get(key);
        const name = displayToken(token);
        if (name && !sources.includes(name)) sources.push(name);
      }
    }
  }
  return ALLERGENS.filter((a) => found.get(a.key).length).map((a) => ({
    key: a.key,
    label: a.label,
    sources: found.get(a.key).slice(0, 6),
  }));
}

// ── 장류 추정 ───────────────────────────────────
// 원재료명에 이 이름이 나오면 이름만 보고 대두·밀을 추정한다. 간장은 밀을 안 넣는 것도 있어 추정이다.
export const JANG_TERMS = [
  { term: '간장', keys: ['soy', 'wheat'] },
  { term: '양조간장', keys: ['soy', 'wheat'] },
  { term: '진간장', keys: ['soy', 'wheat'] },
  { term: '국간장', keys: ['soy', 'wheat'] },
  { term: '재래간장', keys: ['soy', 'wheat'] },
  { term: '간장분말', keys: ['soy', 'wheat'] },
  { term: '고추장', keys: ['soy', 'wheat'] },
  { term: '고추장분말', keys: ['soy', 'wheat'] },
  { term: '고추장소스', keys: ['soy', 'wheat'] },
  { term: '된장', keys: ['soy'] },
  { term: '된장분말', keys: ['soy'] },
  { term: '쌈장', keys: ['soy', 'wheat'] },
  { term: '춘장', keys: ['wheat'] },
  { term: '막장', keys: ['soy', 'wheat'] },
  { term: '두반장', keys: ['soy', 'wheat'] },
  { term: '청국장', keys: ['soy'] },
];

// 긴 이름을 먼저 맞춰 본다 — '양조간장'을 잡을 때 '간장'을 따로 또 세지 않기 위해서다.
const JANG_BY_LENGTH = [...JANG_TERMS].sort((a, b) => b.term.length - a.term.length);

// 맛·향·모양만 내는 표기('간장향', '간장맛분말', '고추장모양')는 그 원료가 들었다는 뜻이 아니다.
const JANG_FLAVOR = /향료|풍미|(?:향|맛|모양|문양)(?:분|분말|시즈닝|베이스|오일|유|엑기스)?$/;

/** 이 표기에 나오는 장류 이름들 — 글자가 겹치는 짧은 이름('양조간장' 속 '간장')은 따로 세지 않는다 */
function jangTermsIn(token) {
  if (JANG_FLAVOR.test(token)) return [];
  const found = [];
  const ranges = [];
  for (const entry of JANG_BY_LENGTH) {
    const at = token.indexOf(entry.term);
    if (at < 0) continue;
    const end = at + entry.term.length;
    if (ranges.some(([s, e]) => at < e && s < end)) continue;
    ranges.push([at, end]);
    found.push(entry);
  }
  return found;
}

/**
 * 원재료명에서 장류 이름만 보고 추정한 알레르기 유발 물질.
 * 확정(detectAllergens)에 이미 잡힌 물질은 추정에서 빼고 확정 쪽에만 둔다.
 * @param {string[]|string} ingredients 원재료 배열(또는 쉼표로 이은 문자열)
 * @param {{key:string}[]} [confirmed] 이미 잡힌 확정 목록(없으면 직접 구한다)
 * @returns {{key:string,label:string,estimated:true,basisTerm:string,basisTerms:string[]}[]}
 */
export function detectEstimatedAllergens(ingredients, confirmed) {
  const list = Array.isArray(ingredients) ? ingredients : [ingredients];
  const confirmedKeys = new Set(
    (confirmed ?? detectAllergens(ingredients)).map((hit) => hit.key),
  );
  const basis = new Map(ALLERGENS.map((a) => [a.key, []]));
  for (const raw of list) {
    if (raw == null || raw === '') continue;
    for (const token of allergenTokens(raw)) {
      for (const entry of jangTermsIn(token)) {
        for (const key of entry.keys) {
          // 원재료명에 '대두'가 직접 적혀 있으면 그 추정은 보여 주지 않는다
          if (confirmedKeys.has(key)) continue;
          const terms = basis.get(key);
          if (terms && !terms.includes(entry.term)) terms.push(entry.term);
        }
      }
    }
  }
  return ALLERGENS.filter((a) => basis.get(a.key).length).map((a) => {
    const basisTerms = basis.get(a.key);
    return {
      key: a.key,
      label: a.label,
      estimated: true,
      basisTerm: basisTerms[0],
      basisTerms,
    };
  });
}

/**
 * 확정과 추정을 한 번에 — 화면과 카드가 같은 판정을 쓰도록.
 * @returns {{confirmed:object[], estimated:object[]}}
 */
export function detectAllergensWithEstimate(ingredients) {
  const confirmed = detectAllergens(ingredients).map((hit) => ({ ...hit, estimated: false }));
  const estimated = detectEstimatedAllergens(ingredients, confirmed);
  return { confirmed, estimated };
}

/** 판정에 쓴 표기까지 한 줄로 — 테스트·디버그용 */
export function allergenSummary(ingredients) {
  return detectAllergens(ingredients)
    .map((a) => `${a.label}(${a.sources.join(', ')})`)
    .join(' / ');
}

export function allergenLabel(key) {
  return has(RULES, key) ? LABEL.get(key) : '';
}
