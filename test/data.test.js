import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS, CATEGORIES, productById, categoryName } from '../data/products.js';

test('제품은 30종 이상', () => {
  assert.ok(PRODUCTS.length >= 30, `count=${PRODUCTS.length}`);
});

test('id는 중복이 없고 비어 있지 않다', () => {
  const ids = PRODUCTS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of PRODUCTS) assert.ok(p.id && p.id.length > 1);
});

test('네 카테고리를 모두 채운다', () => {
  for (const c of CATEGORIES) {
    const n = PRODUCTS.filter((p) => p.category === c.key).length;
    assert.ok(n >= 6, `${c.name} ${n}종`);
  }
});

test('필수 영양값이 숫자이고 범위를 지킨다', () => {
  for (const p of PRODUCTS) {
    for (const key of ['weight', 'kcal', 'sodium', 'sugar', 'fat']) {
      assert.equal(typeof p[key], 'number', `${p.id}.${key}`);
      assert.ok(p[key] >= 0, `${p.id}.${key}=${p[key]}`);
    }
    assert.ok(p.name && p.brand, p.id);
    assert.ok(p.ingredients.length >= 1, p.id);
    assert.ok(p.weight > 0, p.id);
    // 당류+지방은 무게를 넘지 않는다
    assert.ok(p.sugar + p.fat <= p.weight + 0.001, `${p.id} sugar+fat > weight`);
    // 열량 상한 (지방 9kcal/g + 탄수 4kcal/g 기준의 여유)
    assert.ok(p.kcal <= p.weight * 9 + 5, `${p.id} kcal=${p.kcal}`);
  }
});

test('bulk 비중은 양수이고 정규화하면 1이 된다', async () => {
  const { normalizeBulk } = await import('../lib/stack.js');
  for (const p of PRODUCTS) {
    if (!p.bulk) continue;
    for (const b of p.bulk) {
      assert.ok(b.kind && b.label, p.id);
      assert.ok(b.share > 0, `${p.id} share`);
    }
    const sum = normalizeBulk(p.bulk).reduce((s, b) => s + b.share, 0);
    assert.ok(Math.abs(sum - 1) < 1e-9, `${p.id} normalized=${sum}`);
  }
});

test('실제 영양성분 표기값을 반영한 과자 11종', () => {
  // 2026-11 제조사 공식 제품정보·식약처 DB 대조값(총 내용량 기준). 출처: data/nutrition-sources.md
  const expected = [
    ['banana-kick', 75, 320, 100, 37, 4.6],
    ['kkobuk-choco', 80, 426, 190, 26, 22],
    ['choco-songi', 50, 266, 110, 20, 14],
    ['choco-heim', 47, 250, 65, 17, 14],
    ['postick', 84, 395, 530, 3, 13],
    ['honey-butter-chip', 60, 325, 230, 3, 19],
    ['shrimp-cracker', 90, 465, 610, 5, 25],
    ['pocachip', 66, 377, 280, 0, 25],
    ['home-run-ball', 46, 270, 70, 15, 18],
    ['oyes', 30, 150, 60, 10, 9],
    ['pepero', 54, 270, 250, 15, 12],
  ];
  for (const [id, weight, kcal, sodium, sugar, fat] of expected) {
    const p = productById(id);
    assert.ok(p, id);
    assert.equal(p.weight, weight, `${id}.weight`);
    assert.equal(p.kcal, kcal, `${id}.kcal`);
    assert.equal(p.sodium, sodium, `${id}.sodium`);
    assert.equal(p.sugar, sugar, `${id}.sugar`);
    assert.equal(p.fat, fat, `${id}.fat`);
  }
});

test('실제 영양성분 표기값을 반영한 음료·라면·키즈 23종', () => {
  // 2026-11 제조사 공식 제품정보·식약처 DB·공식 판매페이지 표기(총 내용량 기준). 출처: data/nutrition-sources.md
  const expected = [
    ['coca-cola', 355, 152, 11, 38, 0, 38, 0],
    ['coke-zero', 355, 0, 22, 0, 0, 0, 0],
    ['banana-milk', 240, 208, 110, 27, 8, 27, 7],
    ['starbucks-double-shot', 200, 115, 85, 19, 2.4, 20, 3.8],
    ['starbucks-americano', 200, 20, 16, 0, 0, 5, 0],
    ['gatorade', 600, 160, 300, 39, 0, 40, 0],
    ['choco-emong', 250, 205, 110, 27, 6, 30, 7.5],
    ['sunkist-orange', 180, 85, 5, 18, 0, 21, 0],
    ['pocari-sweat', 500, 120, 250, 29, 0, 30, 0],
    ['shin-ramyun', 120, 500, 1790, 4, 16, 79, 10],
    ['buldak', 140, 530, 1280, 7, 16, 85, 12],
    ['jjapageti', 140, 610, 1100, 7, 20, 96, 11],
    ['cup-noodle', 37.8, 120, 890, 3, 0, 29, 1],
    ['bibim-myeon', 130, 525, 1090, 12, 19, 80, 9],
    ['haetban', 210, 315, 15, 0, 1.5, 68, 6],
    ['tuna-gimbap', 112, 224, 397, 1, 8, 32, 6],
    ['pororo-barley', 220, 0, 5, 0, 0, 0, 0],
    ['pororo-apple', 235, 75, 30, 11, 0, 20, 0],
    ['yomi-tteokppong', 30, 110, 15, 0, 0, 26, 2],
    ['baby-cheese', 18, 61, 47, 0, 5.2, 0, 3.5],
    ['maeil-milk', 200, 125, 100, 9, 7, 9, 6],
    ['iyum-apple-ring', 30, 110, 5, 0, 0.2, 25, 2],
    ['kids-yogurt', 80, 50, 25, 7, 0, 11, 1],
  ];
  assert.equal(expected.length, 23);
  for (const [id, weight, kcal, sodium, sugar, fat, carbs, protein] of expected) {
    const p = productById(id);
    assert.ok(p, id);
    assert.equal(p.weight, weight, `${id}.weight`);
    assert.equal(p.kcal, kcal, `${id}.kcal`);
    assert.equal(p.sodium, sodium, `${id}.sodium`);
    assert.equal(p.sugar, sugar, `${id}.sugar`);
    assert.equal(p.fat, fat, `${id}.fat`);
    assert.equal(p.carbs, carbs, `${id}.carbs`);
    assert.equal(p.protein, protein, `${id}.protein`);
  }
});

test('열량이 탄수·단백·지방 계산값과 크게 어긋나지 않는다', () => {
  for (const p of PRODUCTS) {
    const macro = p.carbs * 4 + p.protein * 4 + p.fat * 9;
    const diff = Math.abs(macro - p.kcal);
    assert.ok(diff <= Math.max(12, p.kcal * 0.12), `${p.id} kcal=${p.kcal} macro=${Math.round(macro)}`);
  }
});

test('카테고리 이름 조회', () => {
  assert.equal(categoryName('snack'), '과자');
  assert.equal(categoryName('drink'), '음료');
  assert.equal(categoryName('noodle'), '라면·간편식');
  assert.equal(categoryName('kids'), '아기·키즈');
  assert.equal(categoryName('coffee'), '커피·차');
  assert.equal(categoryName('nope'), 'nope');
});

test('탄수+단백질+지방은 총 내용량을 넘지 않는다', () => {
  // 중량보다 큰 영양값은 표시 자체가 불가능하다(2026-12-05 QA: 썬키스트 125g에 탄수 130.2g).
  for (const p of PRODUCTS) {
    const sum = p.carbs + p.protein + p.fat;
    // 각 값이 0.1g 단위로 반올림되므로 2% + 0.3g까지 허용한다(중량보다 큰 값은 잡힌다).
    assert.ok(
      sum <= p.weight * 1.02 + 0.3,
      `${p.id} ${p.name}: 탄단지 합 ${sum.toFixed(1)}g > 내용량 ${p.weight}g`,
    );
  }
});

test('당류는 탄수화물을 넘지 않는다', () => {
  for (const p of PRODUCTS) {
    assert.ok(p.sugar <= p.carbs + 0.05, `${p.id} ${p.name}: 당류 ${p.sugar}g > 탄수 ${p.carbs}g`);
  }
});

test('카테고리별 100g(ml)당 열량은 현실 범위 안에 있다', () => {
  // 음료는 100ml당으로 읽히므로 액체 음료의 상한을 따로 둔다.
  // 커피·차는 분말 스틱이라 100g당 300~600kcal가 정상이다.
  const RANGES = {
    // 액상차·시럽(농축)은 100ml당 250kcal대까지 정상이라 액체 음료 상한을 300으로 둔다.
    drink: { min: 0, max: 300 },
    snack: { min: 0, max: 620 },
    noodle: { min: 0, max: 520 },
    kids: { min: 0, max: 620 },
    coffee: { min: 0, max: 900 },
  };
  for (const p of PRODUCTS) {
    const range = RANGES[p.category];
    assert.ok(range, `${p.id} 알 수 없는 카테고리 ${p.category}`);
    const per100 = (p.kcal / p.weight) * 100;
    assert.ok(
      per100 >= range.min && per100 <= range.max,
      `${p.id} ${p.name}: 100${p.unit}당 ${per100.toFixed(0)}kcal (${p.category} 허용 ${range.min}~${range.max})`,
    );
  }
});

test('커피믹스·카누 같은 분말 스틱은 커피·차에만 들어간다', () => {
  // 음료에 두면 100ml당으로 환산돼 400~500kcal/100ml 같은 불가능한 표기가 된다.
  const powder = /커피믹스|카누/;
  const movedTea = ['r19830464033516', 'r19830464033562', 'r19830464033561'];
  for (const p of PRODUCTS) {
    if (!powder.test(p.name) && !movedTea.includes(p.id)) continue;
    assert.equal(p.category, 'coffee', `${p.id} ${p.name} → ${p.category}`);
    assert.equal(p.unit, 'g', `${p.id} ${p.name} 단위 ${p.unit}`);
  }
  for (const p of PRODUCTS.filter((x) => x.category === 'coffee')) {
    assert.ok(p.kcal / p.weight >= 0.2, `${p.id} ${p.name} 분말인데 100g당 열량이 낮음`);
  }
});

test('제품 이름은 30자 이내이고 슬래시·겹공백이 없다', () => {
  for (const p of PRODUCTS) {
    assert.ok(p.name.length >= 1 && p.name.length <= 30, `${p.id} 이름 ${p.name.length}자: ${p.name}`);
    assert.ok(!p.name.includes('/'), `${p.id} 슬래시: ${p.name}`);
    assert.equal(p.name, p.name.trim(), `${p.id} 앞뒤 공백: ${p.name}`);
    assert.ok(!/\s{2,}/.test(p.name), `${p.id} 겹공백: ${p.name}`);
    assert.ok(!/[\u0000-\u001f]/.test(p.name), `${p.id} 제어문자: ${p.name}`);
  }
});

test('2026-12-05 QA에서 지적된 값·분류가 고쳐졌다', () => {
  // 썬키스트: 중량보다 큰 탄수화물 → 제조사 표시사항으로 정정
  const sunkist = productById('sunkist');
  assert.equal(sunkist.kcal, 520);
  assert.equal(sunkist.carbs, 121.3);
  assert.ok(sunkist.carbs <= sunkist.weight);

  // 그래놀라 피칸: 100g 값을 총량으로 표기 → 350g 환산(100g당 437kcal)
  const pecan = productById('r19930443046139');
  assert.equal(pecan.weight, 350);
  assert.equal(pecan.kcal, 1530);
  assert.ok(Math.abs(pecan.kcal / pecan.weight - 4.37) < 0.02, '100g당 437kcal');

  // 제티쿠키앤쵸코: 제조사 표기(100g당 탄수 94.1·당류 94.1·지방 0) 그대로 — 값은 그대로 두고 확인만 했다
  const jeti = productById('r1993044304674');
  assert.equal(jeti.kcal, 1299);
  assert.ok(Math.abs(jeti.sugar / jeti.weight - 0.941) < 0.005);

  // 아기·키즈에 있던 커피 2종 이동
  assert.equal(productById('r1975020200496').category, 'coffee');
  assert.equal(productById('r19750202004248').category, 'coffee');

  // 이름이 깨진 6종 정정
  assert.equal(productById('r1993044304691').name, '고소한 현미');
  assert.equal(productById('r19970443119229').name, '마이쮸 딸기·복숭아');
  assert.equal(productById('r19870157001144').name, '홈플러스 시그니처 하루한컵 요거트 딸기');
  assert.equal(productById('r19870157001123').name, '홈플러스 시그니처 하루한컵 요거트 복숭아');
  assert.match(productById('r19930443046142').name, /^맥심 /);
  assert.match(productById('r19930443046143').name, /^맥심 /);
});

test('2026-11-28 추가 27종 — 식약처 K-FIND·제조사 공식 표기값', () => {
  // 해태·팔도 공식 제품정보의 원재료 + 식약처 K-FIND 영양성분 DB(100g당)를 총 내용량으로 환산.
  // 출처·환산 기준: data/nutrition-sources.md
  const expected = [
    ['ace', 121, 653, 593, 9.7, 36.3, 73.8, 8.5],
    ['guun-gamja', 27, 130, 210, 2.0, 6.0, 19.0, 0.7],
    ['butterring-gold', 194, 1034, 421, 38.8, 52.4, 129.2, 12.9],
    ['butterring-esh', 86, 458, 187, 17.2, 25.8, 51.6, 5.7],
    ['sable', 252, 1235, 479, 70.6, 50.4, 181.4, 13.4],
    ['cream-wafer', 50, 255, 100, 14.0, 13.0, 32.0, 3.0],
    ['strawberry-wafer', 50, 245, 85, 14.0, 11.0, 34.0, 3.0],
    ['rolypoly', 62, 295, 110, 29.0, 10.0, 45.0, 6.0],
    ['oyes-mini', 192, 927, 417, 63.9, 51.3, 103.7, 12.8],
    ['oyes-coldbrew', 360, 1800, 1199, 119.9, 96.1, 204.1, 24.0],
    ['pocky', 46, 225, 160, 15.0, 10.0, 30.0, 4.0],
    ['pocky-thin', 44, 225, 150, 15.0, 11.0, 28.0, 4.0],
    ['khanchuricon', 90, 525, 720, 9.0, 36.0, 48.0, 3.0],
    ['guun-yangpa', 60, 350, 260, 3, 23, 33, 3],
    ['garubi-original', 55, 320, 180, 1.0, 21.0, 30.0, 3.0],
    ['garubi-salmon', 55, 305, 370, 3.0, 19.0, 31.0, 3.0],
    ['freetime', 36, 172, 55, 19.0, 8.0, 22.0, 3.0],
    ['freetime-cookies', 30, 135, 50, 16.8, 4.6, 22.0, 1.0],
    ['freetime-deul', 60, 295, 95, 27.0, 14.4, 36.0, 5.4],
    // 2026-12-05: 제조사 표시사항(1개 4.8g 20kcal × 26개, 100g당 탄수 97g·당류 63g)으로 정정
    ['sunkist', 125, 520, 0, 78.8, 0.0, 121.3, 0.0],
    ['osatsu', 120, 720, 480, 20.0, 48.0, 68.0, 4.0],
    ['frenchpie-strawberry', 192, 887, 444, 59.1, 38.4, 118.1, 10.4],
    ['frenchpie-apple', 192, 887, 369, 59.1, 34.0, 132.9, 10.4],
    ['tayo', 140, 238, 147, 8.4, 9.8, 33.6, 4.2],
    ['ari-energy-lemon', 355, 10, 280, 0, 0, 2, 1],
    ['ari-energy-orange', 355, 10, 280, 0, 0, 2, 1],
    ['ari-energy-berry', 355, 10, 280, 0, 0, 2, 1],
  ];
  assert.equal(expected.length, 27);
  for (const [id, weight, kcal, sodium, sugar, fat, carbs, protein] of expected) {
    const p = productById(id);
    assert.ok(p, id);
    assert.equal(p.weight, weight, `${id}.weight`);
    assert.equal(p.kcal, kcal, `${id}.kcal`);
    assert.equal(p.sodium, sodium, `${id}.sodium`);
    assert.equal(p.sugar, sugar, `${id}.sugar`);
    assert.equal(p.fat, fat, `${id}.fat`);
    assert.equal(p.carbs, carbs, `${id}.carbs`);
    assert.equal(p.protein, protein, `${id}.protein`);
  }
});

test('2026-11-28 추가 31종 — 식약처 공공데이터·제조사 표기값', () => {
  // 식약처 품목제조보고·영양성분 공공데이터(100g당 → 총 내용량 환산), 제조사 표기가 있는 라면 5종·짜요짜요는 표기값.
  // 출처·품목제조보고번호: data/nutrition-sources.md
  const expected = [
    ['jin-ramyun-hot', 120, 500, 1860, 4.6, 15, 80, 11],
    ['jin-ramyun-mild', 120, 500, 1880, 4, 15, 79, 12],
    ['samyang-ramyun', 120, 495, 1790, 4, 16, 79, 10],
    ['ansung-tangmyeon', 125, 525, 1790, 3, 17, 82, 11],
    ['ojingeo-jjamppong', 124, 510, 1750, 6, 15, 84, 10],
    ['yukgaejang-sabal', 86, 375, 1590.1, 4, 14.6, 53.3, 7],
    ['wangttukkeong', 110, 495, 1689.6, 4, 18.7, 71.5, 9],
    ['teumsae-red', 120, 497, 1650, 3, 14.4, 82.8, 9],
    ['neoguri-big', 111, 515, 1589.5, 5, 21.1, 72.2, 9],
    ['jjawang', 134, 604, 1180.5, 8, 21.4, 92.5, 10.1],
    ['chilsung-cider', 355, 153, 7.1, 39.1, 0, 39.1, 0],
    ['pepsi', 245, 110, 4.9, 27, 0, 27, 0],
    ['pepsi-zero', 250, 0, 47.5, 0, 0, 0.3, 0],
    ['sprite', 250, 120, 25, 30, 0, 30, 0.8],
    ['fanta-orange', 355, 192, 10.7, 49.7, 0, 49.7, 0],
    ['powerade-purple', 600, 65, 318, 16.2, 0, 16.2, 0],
    ['vita500', 100, 50, 30, 11, 0, 12, 0],
    ['letsbe-mild', 200, 62, 98, 13.8, 0, 13.8, 1.2],
    ['pororo-jjajang', 65, 290, 600, 4, 11.1, 42.3, 6],
    ['pororo-mango', 120, 130, 15.6, 15.6, 0, 33.6, 0],
    ['yomi-yellow', 100, 50, 50, 9, 0, 14, 0],
    ['angpang-milk', 200, 130, 100, 9, 8, 9, 6],
    ['sangha-cheese', 18, 60, 46.1, 0, 5, 0.1, 3.1],
    ['jjayo-strawberry', 240, 285, 210, 36, 9, 39, 12],
    ['castard', 276, 1223, 480.2, 71.8, 71.8, 132.5, 12.1],
    ['jollypong', 74, 330, 119.9, 22.9, 10.4, 57, 6],
    ['mychew-strawberry', 44, 182, 10.1, 24.6, 3.9, 36.1, 0.7],
    ['moncher', 204, 1057, 389.6, 59.2, 65.3, 102, 13.9],
    ['kkokkalcon', 67, 391, 348.4, 3.4, 24.8, 38.2, 3.4],
    ['sando-milkpop', 161, 808, 579.6, 58, 35.4, 112.7, 9.7],
    ['swingchip-soy', 60, 362, 280.2, 1.4, 25.8, 28.2, 4],
  ];
  assert.equal(expected.length, 31);
  for (const [id, weight, kcal, sodium, sugar, fat, carbs, protein] of expected) {
    const p = productById(id);
    assert.ok(p, id);
    assert.equal(p.weight, weight, `${id}.weight`);
    assert.equal(p.kcal, kcal, `${id}.kcal`);
    assert.equal(p.sodium, sodium, `${id}.sodium`);
    assert.equal(p.sugar, sugar, `${id}.sugar`);
    assert.equal(p.fat, fat, `${id}.fat`);
    assert.equal(p.carbs, carbs, `${id}.carbs`);
    assert.equal(p.protein, protein, `${id}.protein`);
  }
});

test('아이템 번호는 겹치지 않고, 정리로 뺀 번호만 비어 있다', () => {
  const nums = PRODUCTS.map((p) => p.itemNo).filter((n) => typeof n === 'number');
  assert.equal(new Set(nums).size, nums.length, '중복 아이템 번호');
  assert.equal(Math.max(...nums), 1233);
  const added = nums.filter((n) => n >= 93).sort((a, b) => a - b);
  assert.equal(added.length, 1130);
  // 2026-11-29 정리(중복 10종·비간식 1종 제거)로 빈 번호 11개만 남고, 1145~1233은 2026-11-30 확장분이다
  const gaps = [];
  for (let i = 93; i <= 1233; i++) if (!added.includes(i)) gaps.push(i);
  assert.deepEqual(gaps, [187, 268, 383, 544, 552, 575, 738, 765, 821, 1018, 1132]);
});

test('2026-11-30 확장분 89종: 아이템 번호 1145~1233, 유아식·인기 간식', () => {
  const added = PRODUCTS.filter((p) => p.itemNo >= 1145 && p.itemNo <= 1233);
  assert.equal(added.length, 89);
  const count = {};
  for (const p of added) count[p.category] = (count[p.category] ?? 0) + 1;
  assert.equal(count.kids, 53);
  assert.equal(count.snack, 36);
  for (const brand of ['베베쿡', '짱죽', '엘빈즈', '매일유업', '남양유업', '아이얌', '크라운']) {
    assert.ok(added.some((p) => p.brand === brand), brand);
  }
  for (const p of added) {
    assert.ok(p.ingredients.length >= 3, `${p.name} 원재료 ${p.ingredients.length}`);
    assert.match(p.id, /^r[0-9a-z_]+$/, p.id);
    assert.ok(!p.ingredients.includes('규격외일반가공식품'), p.name);
  }
});

test('대량 추가분도 카테고리에 고르게 들어간다', () => {
  const added = PRODUCTS.filter((p) => p.itemNo >= 93);
  assert.equal(added.length, 1130);
  const count = {};
  for (const p of added) count[p.category] = (count[p.category] ?? 0) + 1;
  assert.ok(count.snack >= 429, `snack ${count.snack}`);
  assert.ok(count.drink >= 361, `drink ${count.drink}`);
  assert.ok(count.noodle >= 216, `noodle ${count.noodle}`);
  assert.ok(count.kids >= 104, `kids ${count.kids}`);
  assert.ok(count.coffee >= 20, `coffee ${count.coffee}`);
});

test('멀티팩 라면은 1봉지·1컵(1개) 기준 중량과 영양값으로 들어간다', () => {
  const expected = [
    ['r19830358021158', 120, 500, 1980],
    ['r19830358021647', 120, 505, 1590],
    ['r19720154001155', 62, 280, 940],
    ['r200105495412', 122, 510, 1720],
    ['r19860360007423', 125, 530, 1600],
    ['r2007014900241', 97, 335, 1540],
  ];
  for (const [id, weight, kcal, sodium] of expected) {
    const p = productById(id);
    assert.ok(p, id);
    assert.equal(p.weight, weight, `${id}.weight`);
    assert.equal(p.kcal, kcal, `${id}.kcal`);
    assert.equal(p.sodium, sodium, `${id}.sodium`);
    assert.ok(p.kcal / p.weight <= 6, `${id} 봉지 전체 중량으로 되돌아감`);
  }
});

test('중복 제품과 조리용 식재료는 카탈로그에 남지 않는다', () => {
  const removed = [
    'r20010549541180', // 매울신라면 = 신라면
    'r1976048700519319870415003420', // 오리온카스타드 = 카스타드
    'r19780614009473', // 롯데 초코파이 480g(12입) = 초코파이 35g
    'r19840221008221', // 해태사브레 = 사브레
    'r19830415001163', // 칸츄리콘(콘버터맛)
    'r19830415001142', // 롤리폴리초코
    'r19920308038118', // 오즈치킨진짬뽕죽 = 오즈키친 진짬뽕죽
    'r1992030803868', // 맛있는햄버그덮밥소스 = 맛있는컵밥햄버그덮밥
    'r2012051205516', // 팔도 틈새라면 빨계떡
    'r19960458039701', // 캐치!티니핑 복숭아맛(중문)
    'r19930336060163', // 청정원우리밀튀김가루
  ];
  for (const id of removed) assert.equal(productById(id), null, id);
  for (const p of PRODUCTS) {
    assert.ok(!/튀김가루|부침가루|밀가루$/.test(p.name), `조리용 식재료 ${p.name}`);
  }
  const names = PRODUCTS.map((p) => p.name.replace(/\s+/g, ''));
  assert.equal(new Set(names).size, names.length, '같은 이름 중복');
});

test('모든 제품은 일곱 가지 영양값과 원재료를 갖는다', () => {
  for (const p of PRODUCTS) {
    for (const key of ['weight', 'kcal', 'sodium', 'sugar', 'fat', 'carbs', 'protein']) {
      assert.equal(typeof p[key], 'number', `${p.id}.${key}`);
      assert.ok(Number.isFinite(p[key]), `${p.id}.${key}`);
    }
    assert.ok(p.ingredients.length >= 1, `${p.id} 원재료 ${p.ingredients.length}`);
    assert.ok(p.unit === 'g' || p.unit === 'ml', `${p.id} 단위 ${p.unit}`);
    assert.ok(p.bulk && p.bulk.length >= 1, `${p.id} bulk`);
  }
});
