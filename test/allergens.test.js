import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS } from '../data/products.js';
import {
  ALLERGENS,
  allergenTokens,
  cleanToken,
  detectAllergens,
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
