// 앱이 화면에 쓰는 상품 목록.
// DB(tumyeongbongji_products)에서 불러오면 그 목록을 쓰고,
// 네트워크·DB 문제가 있으면 data/products.js의 내장 목록을 그때 불러와 쓴다.
//
// 내장 목록(1,222종, 1MB)은 첫 화면에 필요 없다 — DB가 정상이면 받지도 않는다.
// 그래서 import를 정적으로 두지 않고 loadFallbackProducts()에서 동적으로 받는다.
// (2026-12-05 첫 로딩 개선: products.js 150KB(gzip)를 첫 화면 경로에서 뺐다)

let list = [];
let source = 'empty';
let fallback = null;
let loading = null;

export function listProducts() {
  return list;
}

export function catalogSource() {
  return source;
}

/** 내장 목록을 미리 넣어 둔다(테스트·오프라인 준비용) */
export function setFallbackProducts(products) {
  fallback = Array.isArray(products) ? products.slice() : null;
  return fallback;
}

/**
 * DB를 못 읽었을 때 쓸 내장 목록을 불러온다.
 * 여러 번 불려도 import는 한 번만 일어난다.
 */
export async function loadFallbackProducts() {
  if (!fallback) {
    if (!loading) {
      loading = import('../data/products.js').then((mod) => {
        fallback = mod.PRODUCTS.slice();
        return fallback;
      });
    }
    await loading;
  }
  return resetProducts();
}

/** DB에서 받은 상품 목록으로 바꾼다 (빈 목록이면 내장 목록 유지) */
export function setProducts(next) {
  const rows = Array.isArray(next) ? next.filter((p) => p && p.id) : [];
  if (!rows.length) return resetProducts();
  list = rows.slice().sort((a, b) => (a.itemNo ?? 1e9) - (b.itemNo ?? 1e9));
  source = 'db';
  return list;
}

/** 내장 목록으로 되돌린다 (DB를 못 읽었거나 비었을 때) */
export function resetProducts() {
  if (fallback) {
    list = fallback.slice();
    source = 'fallback';
  } else {
    list = [];
    source = 'empty';
  }
  return list;
}

export function productById(id) {
  return list.find((p) => p.id === id) ?? null;
}

/** 카탈로그에 있는(상세·댓글이 붙는) 제품인지 */
export function isCatalogProduct(id) {
  return list.some((p) => p.id === id);
}

/** 저장 직후 목록에 반영 (수정: 같은 id 교체 / 추가: 끝에 붙임) */
export function upsertProduct(product) {
  if (!product?.id) return list;
  const idx = list.findIndex((p) => p.id === product.id);
  if (idx >= 0) list[idx] = { ...list[idx], ...product };
  else list.push(product);
  list = list.slice().sort((a, b) => (a.itemNo ?? 1e9) - (b.itemNo ?? 1e9));
  return list;
}

export function removeProduct(id) {
  list = list.filter((p) => p.id !== id);
  return list;
}
