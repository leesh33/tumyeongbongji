import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS } from '../data/products.js';
import { allergenCardLines } from '../lib/card-svg.js';
import {
  ALLERGENS,
  allergenTokens,
  cleanToken,
  detectAllergens,
  detectAllergensWithEstimate,
  detectEstimatedAllergens,
  displayToken,
} from '../lib/allergens.js';

const keys = (list) => list.map((a) => a.key);
const one = (ing) => keys(detectAllergens(ing));

test('표시대상 알레르기 유발 물질은 22종이고 이름이 겹치지 않는다', () => {
  assert.equal(ALLERGENS.length, 22);
  assert.equal(new Set(keys(ALLERGENS)).size, 22);
  assert.equal(new Set(ALLERGENS.map((a) => a.label)).size, 22);
  assert.deepEqual(
    ALLERGENS.map((a) => a.label),
    [
      '알류',
      '우유',
      '메밀',
      '땅콩',
      '대두',
      '밀',
      '고등어',
      '게',
      '새우',
      '돼지고기',
      '복숭아',
      '토마토',
      '아황산류',
      '호두',
      '닭고기',
      '쇠고기',
      '오징어',
      '조개',
      '굴',
      '전복',
      '홍합',
      '잣',
    ],
  );
});

test('원재료가 없으면 아무것도 잡지 않는다', () => {
  assert.deepEqual(detectAllergens([]), []);
  assert.deepEqual(detectAllergens(undefined), []);
  assert.deepEqual(detectAllergens(['']), []);
  assert.deepEqual(detectAllergens('정제수, 정백당'), []);
});

test('알류 — 난백분말·전란액·난황분·계란지단을 잡는다', () => {
  assert.deepEqual(one(['난백분말']), ['egg']);
  assert.deepEqual(one(['전란액(계란)']), ['egg']);
  assert.deepEqual(one(['난황분말', '계란지단B']), ['egg']);
  assert.deepEqual(one(['살균전란액']), ['egg']);
  assert.deepEqual(one(['메추리알']), ['egg']);
});

test('알류 — 계란맛 표기와 난각(껍데기) 칼슘은 잡지 않는다', () => {
  assert.deepEqual(one(['계란맛어포']), []);
  assert.deepEqual(one(['계란맛찜']), []);
  assert.deepEqual(one(['난각칼슘']), []);
  // 껍데기 표기에 제조사가 '(계란)'을 함께 적으면 그 괄호 표기로 잡는다
  assert.deepEqual(one(['난각분말(계란)']), ['egg']);
});

test('우유 — 밀크초콜릿은 밀이 아니라 우유다', () => {
  assert.deepEqual(one(['밀크초콜릿']), ['milk']);
  assert.deepEqual(one(['밀크칼슘']), []); // 칼슘제는 우유 원재료로 보지 않는다
});

test('우유 — 분유·유청·유당·버터·치즈·발효유를 잡는다', () => {
  assert.deepEqual(one(['탈지분유']), ['milk']);
  assert.deepEqual(one(['유청분말']), ['milk']);
  assert.deepEqual(one(['가공버터']), ['milk']);
  assert.deepEqual(one(['가공치즈']), ['milk']);
  assert.deepEqual(one(['발효유']), ['milk']);
  assert.deepEqual(one(['유당(미국산)']), ['milk']);
});

test('우유 — 땅콩버터·코코아버터·코코넛밀크·가공유지·락토바실러스는 우유가 아니다', () => {
  assert.deepEqual(one(['땅콩버터']), ['peanut']);
  assert.deepEqual(one(['코코넛밀크분말']), []);
  assert.deepEqual(one(['유당분해효소']), []);
  assert.deepEqual(one(['코코아버터']), []);
  assert.deepEqual(one(['가공유지']), []);
  assert.deepEqual(one(['락토바실러스 유산균발효액']), []);
  assert.deepEqual(one(['프락토올리고당']), []);
});

test('밀 — 밀가루·소맥분·글루텐을 잡고, 메밀은 밀로 세지 않는다', () => {
  assert.deepEqual(one(['밀가루(밀)']), ['wheat']);
  assert.deepEqual(one(['소맥분(미국산, 호주산)']), ['wheat']);
  assert.deepEqual(one(['활성글루텐']), ['wheat']);
  assert.deepEqual(one(['메밀가루']), ['buckwheat']);
  assert.deepEqual(one(['메밀']), ['buckwheat']);
});

test('밀 — 콘밀(옥수수)·당밀(조청)·밀감(감귤)·밀키(우유)는 밀이 아니다', () => {
  assert.deepEqual(one(['콘밀']), []);
  assert.deepEqual(one(['당밀']), []);
  assert.deepEqual(one(['밀감']), []);
  assert.deepEqual(one(['밀키페이스트']), []);
});

test('대두 — 대두유·분리대두단백·콩기름은 대두다', () => {
  assert.deepEqual(one(['대두유']), ['soy']);
  assert.deepEqual(one(['분리대두단백']), ['soy']);
  assert.deepEqual(one(['콩기름']), ['soy']);
  assert.deepEqual(one(['두부']), ['soy']);
});

test('대두 — 땅콩·완두콩·로커스트콩검을 대두로 세지 않는다(콩 글자 오탐)', () => {
  assert.deepEqual(one(['땅콩']), ['peanut']);
  assert.deepEqual(one(['땅콩 또는 견과류가공품']), ['peanut']);
  assert.deepEqual(one(['완두콩']), []);
  assert.deepEqual(one(['로커스트콩검']), []);
});

test('돼지고기 — 가공육 이름만으로는 단정하지 않고, 적힌 경우만 잡는다', () => {
  assert.deepEqual(one(['햄']), []);
  assert.deepEqual(one(['소시지']), []);
  assert.deepEqual(one(['베이컨']), []);
  assert.deepEqual(one(['돼지고기']), ['pork']);
  assert.deepEqual(one(['조미양념분(돼지고기)']), ['pork']);
});

test('쇠고기·닭고기 — 고기 이름을 잡고, 불닭 같은 요리 이름은 잡지 않는다', () => {
  assert.deepEqual(one(['소고기']), ['beef']);
  assert.deepEqual(one(['쇠고기육수분말']), ['beef']);
  assert.deepEqual(one(['닭가슴살']), ['chicken']);
  assert.deepEqual(one(['닭고기맛분말']), ['chicken']);
  assert.deepEqual(one(['불닭소스']), []);
});

test('부모 표기 괄호에 적힌 알레르기 표시를 함께 읽는다', () => {
  const hits = detectAllergens(['볶음소금-1(우유, 대두, 밀, 돼지고기)']);
  assert.deepEqual(keys(hits), ['milk', 'soy', 'wheat', 'pork']);
  assert.deepEqual(hits.map((h) => h.sources), [['우유'], ['대두'], ['밀'], ['돼지고기']]);
});

test('게 — 게맛살(어묵)·게향은 게가 아니고, 꽃게·대게살은 게다', () => {
  assert.deepEqual(one(['게맛살']), []);
  assert.deepEqual(one(['게향']), []);
  assert.deepEqual(one(['꽃게베이스(게)']), ['crab']);
  assert.deepEqual(one(['붉은대게살']), ['crab']);
});

test('새우 — 모양만 새우인 후레이크는 새우가 아니다', () => {
  assert.deepEqual(one(['새우모양후레이크']), []);
  assert.deepEqual(one(['새우분말(새우)']), ['shrimp']);
  assert.deepEqual(one(['건새우']), ['shrimp']);
});

test('굴·전복·홍합·조개를 따로 센다 (굴비·둥굴레·굴껍질은 굴이 아니다)', () => {
  assert.deepEqual(one(['굴']), ['oyster']);
  assert.deepEqual(one(['굴비']), []);
  assert.deepEqual(one(['둥굴레']), []);
  assert.deepEqual(one(['굴껍질분말']), []);
  assert.deepEqual(one(['전복']), ['abalone']);
  assert.deepEqual(one(['홍합엑기스분말']), ['mussel']);
  assert.deepEqual(one(['조개']), ['clam']);
});

test('아황산류 — 산성아황산나트륨·이산화황을 잡는다', () => {
  assert.deepEqual(one(['산성아황산나트륨']), ['sulfite']);
  assert.deepEqual(one(['이산화황']), ['sulfite']);
});

test('향료 표기(게향·땅콩향·치즈향·버터오징어향)는 근거로 쓰지 않는다', () => {
  assert.deepEqual(one(['땅콩향']), []);
  assert.deepEqual(one(['치즈향']), []);
  assert.deepEqual(one(['합성향료(버터오징어향)']), []);
  assert.deepEqual(one(['복숭아향']), []);
});

test('고등어·잣·호두·오징어·토마토·복숭아를 잡는다', () => {
  assert.deepEqual(one(['고등어']), ['mackerel']);
  assert.deepEqual(one(['잣가루']), ['pine']);
  assert.deepEqual(one(['호두페이스트']), ['walnut']);
  assert.deepEqual(one(['호두향']), []);
  assert.deepEqual(one(['오징어조미분말']), ['squid']);
  assert.deepEqual(one(['토마토페이스트']), ['tomato']);
  assert.deepEqual(one(['복숭아농축과즙']), ['peach']);
});

test('같은 표기가 여러 번 나와도 한 번만, 표시기준 나열 순서로 돌려준다', () => {
  const hits = detectAllergens(['우유', '밀가루', '우유(국산)', '대두유', '계란']);
  assert.deepEqual(keys(hits), ['egg', 'milk', 'soy', 'wheat']);
  assert.deepEqual(hits[1].sources, ['우유']);
});

test('표기 다듬기 — 퍼센트·원산지·각주를 지우고, 긴 표기는 줄인다', () => {
  assert.equal(cleanToken('바나나분말 1.6%'), '바나나분말');
  assert.equal(cleanToken('탈지분유 2.35%(국산)'), '탈지분유');
  assert.equal(cleanToken('땅콩 또는 견과류가공품'), '땅콩 또는 견과류가공품');
  assert.equal(displayToken('아주아주아주긴원재료이름입니다정말로'), '아주아주아주긴원재료이름입니다…');
  assert.equal(displayToken('땅콩 또는 견과류가공품'), '땅콩');
  assert.deepEqual(allergenTokens('우유, 대두[대두유(외국산)]'), ['우유', '대두', '대두유']);
});

test('실제 데이터 — 바나나킥은 잡히는 알레르기 표기가 없다', () => {
  const banana = PRODUCTS.find((p) => p.name === '바나나킥');
  assert.ok(banana);
  assert.deepEqual(detectAllergens(banana.ingredients), []);
});

test('실제 데이터 — 쵸코샌드는 알류·우유·땅콩·대두·밀이 함께 잡힌다', () => {
  const product = PRODUCTS.find((p) => p.name === '쵸코샌드');
  assert.ok(product);
  const hits = detectAllergens(product.ingredients);
  assert.deepEqual(keys(hits), ['egg', 'milk', 'peanut', 'soy', 'wheat']);
  const egg = hits.find((h) => h.key === 'egg');
  assert.ok(egg.sources.includes('전란액'));
});

test('실제 데이터 1,222종 — 잡힌 표기에 없는 글자를 만들어 내지 않는다', () => {
  // 화면에 보여 주는 표기는 원재료명 글자를 순서대로 이어 붙인 것이어야 한다.
  // (숫자·단위·원산지를 지우고 띄어쓰기를 없앤 뒤, 부분 수열인지 본다.)
  const hangul = (s) => String(s).replace(/[^가-힣]/g, '');
  const isSubsequence = (needle, haystack) => {
    let i = 0;
    for (const ch of haystack) if (ch === needle[i]) i += 1;
    return i === needle.length;
  };
  for (const product of PRODUCTS) {
    const raw = hangul((product.ingredients ?? []).join(' '));
    for (const hit of detectAllergens(product.ingredients)) {
      assert.ok(hit.sources.length > 0, `${product.name} ${hit.key}`);
      for (const source of hit.sources) {
        const shown = hangul(source.replace(/…$/, ''));
        assert.ok(isSubsequence(shown, raw), `${product.name}: '${source}' 표기가 원재료명에 없다`);
      }
    }
  }
});

/* ── 장류 추정 ─────────────────────────────────────
   이름만 보고 대두·밀을 짐작하는 층. 확정과 섞이지 않는지, 장·간 한 글자로 오탐이 없는지 본다. */
const est = (ing) => detectEstimatedAllergens(ing).map((hit) => hit.key);

test('장류 추정 — 간장 이름들은 대두·밀을 추정한다', () => {
  for (const term of ['간장', '양조간장', '진간장', '국간장', '재래간장', '간장분말']) {
    assert.deepEqual(est([term]), ['soy', 'wheat'], term);
  }
  assert.deepEqual(est(['정제수', '간장', '설탕']), ['soy', 'wheat']);
  assert.equal(detectAllergens(['간장']).length, 0, '간장은 확정이 아니다');
});

test('장류 추정 — 고추장 이름들은 대두·밀을 추정한다', () => {
  for (const term of ['고추장', '고추장분말', '고추장소스']) {
    assert.deepEqual(est([term]), ['soy', 'wheat'], term);
  }
});

test('장류 추정 — 된장·청국장은 대두만 추정한다(밀은 아니다)', () => {
  for (const term of ['된장', '된장분말', '청국장']) {
    assert.deepEqual(est([term]), ['soy'], term);
  }
  assert.equal(detectAllergens(['된장']).length, 0, '된장은 이름만으로 확정하지 않는다');
});

test('장류 추정 — 춘장은 밀만 추정한다(대두는 아니다)', () => {
  assert.deepEqual(est(['춘장']), ['wheat']);
  assert.deepEqual(est(['영화춘장']), ['wheat']);
});

test('장류 추정 — 쌈장·막장·두반장은 대두·밀을 추정한다', () => {
  assert.deepEqual(est(['쌈장']), ['soy', 'wheat']);
  assert.deepEqual(est(['막장']), ['soy', 'wheat']);
  assert.deepEqual(est(['두반장']), ['soy', 'wheat']);
});

test('장류 추정 — 장·간 한 글자로는 잡지 않는다', () => {
  assert.deepEqual(detectEstimatedAllergens(['장']), []);
  assert.deepEqual(detectEstimatedAllergens(['간']), []);
  assert.deepEqual(detectEstimatedAllergens(['양념장', '조미분', '소금']), []);
  assert.deepEqual(detectEstimatedAllergens(['참맛볶음장분말']), []);
});

test('장류 추정 — 간장게장처럼 간장이 실제 원료인 이름은 잡는다', () => {
  assert.deepEqual(est(['간장게장']), ['soy', 'wheat']);
  assert.deepEqual(est(['간장게장양념']), ['soy', 'wheat']);
});

test('장류 추정 — 원재료명에 직접 표기된 물질은 확정에만 두고 추정에서 뺀다', () => {
  const looks = detectAllergensWithEstimate(['대두', '간장']);
  assert.deepEqual(keys(looks.confirmed), ['soy']);
  assert.deepEqual(keys(looks.estimated), ['wheat'], '대두는 확정, 밀만 추정');
  const both = detectAllergensWithEstimate(['대두', '밀', '고추장']);
  assert.deepEqual(keys(both.confirmed), ['soy', 'wheat']);
  assert.deepEqual(both.estimated, []);
  // 같은 물질이 확정과 추정에 동시에 나오지 않는다
  for (const p of PRODUCTS) {
    const r = detectAllergensWithEstimate(p.ingredients);
    const overlap = keys(r.estimated).filter((k) => keys(r.confirmed).includes(k));
    assert.deepEqual(overlap, [], p.name);
  }
});

test('장류 추정 — 간장향·간장맛분말 같은 맛·향 표기는 장류 원료로 보지 않는다', () => {
  for (const term of ['간장향', '간장맛분말', '고추장모양', '된장풍미분', '간장향료']) {
    assert.deepEqual(detectEstimatedAllergens([term]), [], term);
  }
});

test('장류 추정 — 고추장 안의 고추로 다른 알레르기를 잡지 않는다', () => {
  const r = detectAllergensWithEstimate(['고추장']);
  assert.deepEqual(keys(r.confirmed), []);
  assert.deepEqual(keys(r.estimated), ['soy', 'wheat']);
});

test('장류 추정 — 근거는 그 표기에 실제로 들어 있는 가장 긴 장류 이름이다', () => {
  const [yangjo] = detectEstimatedAllergens(['양조간장분말']);
  assert.equal(yangjo.basisTerm, '양조간장');
  assert.deepEqual(yangjo.basisTerms, ['양조간장'], '간장을 따로 또 세지 않는다');
  const [chamchi] = detectEstimatedAllergens(['오뚜기참치간장분말']);
  assert.equal(chamchi.basisTerm, '간장분말');
  const multi = detectEstimatedAllergens(['된장분말', '간장']);
  const soy = multi.find((hit) => hit.key === 'soy');
  assert.deepEqual(soy.basisTerms, ['된장분말', '간장']);
});

test('장류 추정 — 반환 구조에 추정 표시와 근거 표기가 있다', () => {
  const hits = detectEstimatedAllergens(['고추장']);
  assert.equal(hits.length, 2);
  for (const hit of hits) {
    assert.equal(hit.estimated, true);
    assert.equal(hit.basisTerm, '고추장');
    assert.ok(hit.label);
  }
  const { confirmed, estimated } = detectAllergensWithEstimate(['계란', '간장']);
  assert.ok(confirmed.every((hit) => hit.estimated === false));
  assert.ok(estimated.every((hit) => hit.estimated === true));
});

test('실제 데이터 — 먹태깡 고추장마요맛은 확정 없이 대두·밀을 추정한다', () => {
  const product = PRODUCTS.find((p) => p.name === '먹태깡 고추장마요맛');
  assert.ok(product);
  const r = detectAllergensWithEstimate(product.ingredients);
  assert.deepEqual(keys(r.confirmed), []);
  assert.deepEqual(keys(r.estimated), ['soy', 'wheat']);
  assert.equal(r.estimated[0].basisTerm, '고추장');
});

test('실제 데이터 — 진라면 매운맛은 확정 밀에 대두 추정이 더해진다', () => {
  const product = PRODUCTS.find((p) => p.name === '진라면 매운맛');
  assert.ok(product);
  const r = detectAllergensWithEstimate(product.ingredients);
  assert.deepEqual(keys(r.confirmed), ['wheat', 'beef']);
  assert.deepEqual(keys(r.estimated), ['soy']);
  assert.equal(r.estimated[0].basisTerm, '간장분말');
});

test('실제 데이터 1,222종 — 추정 근거는 원재료명 글자 안에 있다', () => {
  const hangul = (s) => String(s).replace(/[^가-힣]/g, '');
  const isSubsequence = (needle, haystack) => {
    let i = 0;
    for (const ch of haystack) if (ch === needle[i]) i += 1;
    return i === needle.length;
  };
  for (const product of PRODUCTS) {
    const raw = hangul((product.ingredients ?? []).join(' '));
    for (const hit of detectEstimatedAllergens(product.ingredients)) {
      for (const term of hit.basisTerms) {
        assert.ok(isSubsequence(hangul(term), raw), `${product.name}: '${term}' 근거가 원재료명에 없다`);
      }
    }
  }
});

test('카드 줄 — 추정은 (추정) 괄호로 확정과 구분한다', () => {
  assert.deepEqual(allergenCardLines(['소맥분', '간장']), ['알레르기 표기 · 밀(소맥분), 대두(추정)']);
  assert.deepEqual(allergenCardLines(['고추장']), ['알레르기 표기 · 대두(추정), 밀(추정)']);
  assert.deepEqual(allergenCardLines(['정제수']), []);
});

test('카드 줄 — 세 줄을 넘으면 추정부터 줄이고 확정은 남긴다', () => {
  const many = [
    '난백분말', '우유', '메밀', '땅콩', '대두', '소맥분', '글루텐', '고등어', '꽃게', '새우',
    '돼지고기', '복숭아', '토마토', '아황산나트륨', '호두', '닭고기', '쇠고기', '오징어',
    '조개', '굴', '전복', '홍합', '잣', '간장', '고추장',
  ];
  const lines = allergenCardLines(many);
  assert.equal(lines.length, 3);
  assert.ok(!lines.join('').includes('추정'), '확정이 넘치면 추정은 넣지 않는다');
  assert.ok(lines[0].includes('알류') && lines[1].includes('고등어'));
  // 확정은 두 줄, 추정이 한 줄에 들어가면 추정을 붙인다
  const fits = allergenCardLines(['난백분말', '우유', '땅콩', '새우', '꽃게', '춘장']);
  assert.equal(fits.length, 1);
  assert.ok(fits[0].endsWith('밀(추정)'));
});
