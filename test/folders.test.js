import test from 'node:test';
import assert from 'node:assert/strict';

import {
  COLOR_KEYS,
  DEFAULT_COLOR,
  DEFAULT_EMOJI,
  FOLDER_COLORS,
  FOLDER_LIMITS,
  FolderError,
  colorEntry,
  createFolderService,
  createLocalFolderStore,
  createRemoteFolderStore,
  findByName,
  folderProductIds,
  foldersWithProduct,
  nextColor,
  normalizeColor,
  normalizeName,
  parseState,
  readState,
  sortFolders,
  uniqueName,
  validateName,
  writeState,
  LOCAL_KEY,
} from '../lib/folders.js';
import { SESSION_KEY, createAuthClient, sessionToken } from '../lib/auth.js';

/** localStorage 대역 */
function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    get size() {
      return map.size;
    },
    dump: () => Object.fromEntries(map),
  };
}

function idFactory(prefix = 'f') {
  let n = 0;
  return () => `${prefix}${++n}`;
}

const fixedNow = () => Date.parse('2026-11-29T12:00:00Z');

/* ── 이름 검증 ─────────────────────────────── */

test('폴더 이름: 앞뒤 공백·줄바꿈·제어문자를 정리한다', () => {
  assert.equal(normalizeName('  아이   간식 '), '아이 간식');
  assert.equal(normalizeName('아이\n간식'), '아이 간식');
  assert.equal(normalizeName('\u0000초코\u0007'), '초코');
  assert.equal(normalizeName(null), '');
});

test('폴더 이름: 1~30자만 통과하고 빈 이름·31자는 이유와 함께 거절', () => {
  assert.deepEqual(validateName('아이 간식'), { ok: true, name: '아이 간식', error: '' });
  assert.equal(validateName('   ').ok, false);
  assert.equal(validateName('   ').error, '폴더 이름을 입력해 주세요.');
  const thirty = 'ㄱ'.repeat(30);
  assert.equal(validateName(thirty).ok, true);
  const long = validateName('ㄱ'.repeat(31));
  assert.equal(long.ok, false);
  assert.match(long.error, /30자/);
  // 이모지는 글자 수로 센다(서로게이트 페어 1자)
  assert.equal(validateName('🍪'.repeat(30)).ok, true);
  assert.equal(validateName('🍪'.repeat(31)).ok, false);
});

test('같은 이름: 대소문자·공백만 다른 이름도 같은 폴더로 본다', () => {
  const folders = [
    { id: 'a', name: '아이 간식' },
    { id: 'b', name: 'Snack' },
  ];
  assert.equal(findByName(folders, '아이  간식')?.id, 'a');
  assert.equal(findByName(folders, 'snack')?.id, 'b');
  assert.equal(findByName(folders, 'snack', 'b'), null);
  assert.equal(findByName(folders, '없음'), null);
});

test('중복 이름: 번호를 붙이고 30자 제한을 넘지 않게 줄인다', () => {
  const folders = [
    { id: 'a', name: '아이 간식' },
    { id: 'b', name: '아이 간식 (2)' },
  ];
  assert.equal(uniqueName([], '아이 간식'), '아이 간식');
  assert.equal(uniqueName(folders, '아이 간식'), '아이 간식 (3)');
  // 이름을 바꾸는 폴더 자신은 빼고 견준다
  assert.equal(uniqueName(folders, '아이 간식', 'a'), '아이 간식');
  assert.equal(uniqueName(folders, '아이 간식 (2)', 'b'), '아이 간식 (2)');

  const long = 'ㄱ'.repeat(30);
  const filled = [{ id: 'x', name: long }];
  const next = uniqueName(filled, long);
  assert.equal([...next].length, 30);
  assert.match(next, /\(2\)$/);
  assert.equal(findByName(filled, next), null);
});

test('폴더 정렬: 정렬 순서 → 만든 순서 → 이름', () => {
  const rows = [
    { id: 'c', name: '다', sortOrder: 2, createdAt: '2026-01-03' },
    { id: 'a', name: '가', sortOrder: 1, createdAt: '2026-01-02' },
    { id: 'b', name: '나', sortOrder: 1, createdAt: '2026-01-01' },
  ];
  assert.deepEqual(
    sortFolders(rows).map((f) => f.id),
    ['b', 'a', 'c'],
  );
  assert.deepEqual(sortFolders(null), []);
});

/* ── 폴더 색 ─────────────────────────────── */

test('폴더 색: 여덟 가지 팔레트는 키·이름·네 가지 색이 모두 다르다', () => {
  assert.equal(FOLDER_COLORS.length, 8);
  assert.equal(new Set(COLOR_KEYS).size, 8);
  assert.equal(DEFAULT_COLOR, 'coral');
  FOLDER_COLORS.forEach((c) => {
    for (const field of ['dot', 'tint', 'deep', 'ink']) assert.match(c[field], /^#[0-9a-f]{6}$/i);
    assert.ok(c.label.length > 0);
  });
  assert.deepEqual(colorEntry('MINT'), FOLDER_COLORS.find((c) => c.key === 'mint'));
  assert.equal(colorEntry('보라'), null);
  assert.equal(normalizeColor(' rose '), 'rose');
  assert.equal(normalizeColor('red'), '');
  assert.equal(normalizeColor(null), '');
});

test('폴더 색 자동 추천: 가장 적게 쓴 색 → 처음엔 코랄·앰버·올리브 순서', () => {
  assert.equal(nextColor([]), 'coral');
  const made = [];
  for (let i = 0; i < 8; i += 1) {
    const color = nextColor(made);
    made.push({ id: `f${i}`, name: `폴더${i}`, color });
  }
  assert.deepEqual(made.map((f) => f.color), COLOR_KEYS);
  // 아홉 번째부터는 다시 가장 적게 쓴 색(모두 1개면 코랄)으로 돌아온다
  assert.equal(nextColor(made), 'coral');
  // 하나를 지우면 그 색이 먼저 채워진다
  assert.equal(nextColor(made.filter((f) => f.color !== 'mint')), 'mint');
  // 색이 없는 예전 폴더가 섞여 있어도 이미 쓴 색을 피한다
  assert.equal(nextColor([{ id: 'a', name: '과자' }, { id: 'b', name: '음료', color: 'coral' }]), 'amber');
  assert.equal(nextColor([{ id: 'a', name: '과자' }]), 'coral');
});

/* ── 로컬 저장 ─────────────────────────────── */

test('로컬 저장소: 폴더 만들기·이름 바꾸기·삭제가 그대로 남는다', async () => {
  const storage = memoryStorage();
  const store = createLocalFolderStore({ storage, now: fixedNow, idFactory: idFactory('f') });

  const snack = await store.createFolder('  아이   간식 ');
  assert.equal(snack.id, 'f1');
  assert.equal(snack.name, '아이 간식');
  assert.equal(snack.emoji, DEFAULT_EMOJI);
  assert.equal(snack.color, 'coral');
  assert.equal(snack.sortOrder, 0);
  assert.equal(snack.createdAt, '2026-11-29T12:00:00.000Z');

  const drink = await store.createFolder('마실 것');
  assert.equal(drink.sortOrder, 1);
  assert.equal(drink.color, 'amber');

  let snap = await store.snapshot();
  assert.deepEqual(
    snap.folders.map((f) => f.name),
    ['아이 간식', '마실 것'],
  );
  assert.deepEqual(snap.items, {});

  await store.renameFolder('f1', '아이 간식·과자');
  snap = await store.snapshot();
  assert.equal(snap.folders[0].name, '아이 간식·과자');

  await store.deleteFolder('f1');
  snap = await store.snapshot();
  assert.deepEqual(
    snap.folders.map((f) => f.id),
    ['f2'],
  );

  // 다시 읽어도 같은 값(기기에 남아 있다)
  const again = createLocalFolderStore({ storage });
  assert.deepEqual(await again.snapshot(), snap);
});

test('로컬 저장소: 담기·빼기, 같은 제품을 두 번 담으면 그대로', async () => {
  const storage = memoryStorage();
  const store = createLocalFolderStore({ storage, idFactory: idFactory('f') });
  const folder = await store.createFolder('아이 간식');

  assert.equal(await store.addItem(folder.id, 'choco-heim'), true);
  assert.equal(await store.addItem(folder.id, 'choco-heim'), false);
  assert.equal(await store.addItem(folder.id, 'banana-kick'), true);
  let snap = await store.snapshot();
  assert.deepEqual(snap.items[folder.id], ['choco-heim', 'banana-kick']);

  assert.equal(await store.removeItem(folder.id, 'choco-heim'), true);
  assert.equal(await store.removeItem(folder.id, 'choco-heim'), false);
  snap = await store.snapshot();
  assert.deepEqual(snap.items[folder.id], ['banana-kick']);

  // 마지막 제품을 빼면 빈 배열을 남기지 않는다
  await store.removeItem(folder.id, 'banana-kick');
  snap = await store.snapshot();
  assert.equal(snap.items[folder.id], undefined);
});

test('로컬 저장소: 없는 폴더·빈 제품 id는 거절', async () => {
  const store = createLocalFolderStore({ storage: memoryStorage() });
  await assert.rejects(() => store.addItem('없음', 'x'), (err) => err instanceof FolderError);
  await assert.rejects(() => store.removeItem('없음', 'x'), FolderError);
  await assert.rejects(() => store.renameFolder('없음', '이름'), FolderError);
  await assert.rejects(() => store.deleteFolder('없음'), FolderError);
  const folder = await store.createFolder('과자');
  await assert.rejects(() => store.addItem(folder.id, '  '), FolderError);
});

test('로컬 저장소: 중복 이름·50개 한도·긴 이름은 만들지 않는다', async () => {
  const store = createLocalFolderStore({ storage: memoryStorage(), idFactory: idFactory('f') });
  await store.createFolder('과자');
  await assert.rejects(
    () => store.createFolder('  과자 '),
    (err) => err instanceof FolderError && err.kind === 'duplicate',
  );
  await assert.rejects(
    () => store.createFolder('ㄱ'.repeat(31)),
    (err) => err instanceof FolderError && err.kind === 'validation',
  );

  const small = createLocalFolderStore({
    storage: memoryStorage(),
    idFactory: idFactory('g'),
  });
  for (let i = 0; i < FOLDER_LIMITS.maxFolders; i += 1) await small.createFolder(`폴더${i}`);
  await assert.rejects(
    () => small.createFolder('하나 더'),
    (err) => err instanceof FolderError && err.kind === 'limit',
  );
});

test('로컬 저장소: 고른 색으로 만들고, 나중에 색만 바꾼다', async () => {
  const storage = memoryStorage();
  const store = createLocalFolderStore({ storage, idFactory: idFactory('f') });
  const folder = await store.createFolder('음료', { color: 'sky' });
  assert.equal(folder.color, 'sky');

  const changed = await store.setFolderColor(folder.id, 'mint');
  assert.equal(changed.color, 'mint');
  assert.equal((await store.snapshot()).folders[0].color, 'mint');
  // 같은 색을 다시 골라도 그대로
  assert.equal((await store.setFolderColor(folder.id, 'mint')).color, 'mint');

  await assert.rejects(
    () => store.setFolderColor(folder.id, 'red'),
    (err) => err instanceof FolderError && err.kind === 'validation',
  );
  await assert.rejects(() => store.setFolderColor('없음', 'mint'), FolderError);
});

test('로컬 저장소: 저장이 막힌 브라우저면 storage 오류로 알린다', async () => {
  const storage = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota');
    },
  };
  const store = createLocalFolderStore({ storage });
  await assert.rejects(
    () => store.createFolder('과자'),
    (err) => err instanceof FolderError && err.kind === 'storage',
  );
});

test('로컬 저장: 깨진 값·이상한 값은 버리고 안전한 상태로 읽는다', async () => {
  assert.deepEqual(parseState('{'), { version: 1, folders: [], items: {} });
  assert.deepEqual(parseState(null), { version: 1, folders: [], items: {} });
  assert.deepEqual(parseState({ folders: 'nope' }), { version: 1, folders: [], items: {} });

  const parsed = parseState({
    version: 1,
    folders: [
      { id: 'a', name: '과자' },
      { id: 'a', name: '중복 id' },
      { id: '', name: 'id 없음' },
      { id: 'b', name: '   ' },
      { id: 'c', name: 'ㄱ'.repeat(31) },
      { id: 'd', name: '음료', emoji: '🥤', sortOrder: '2' },
    ],
    items: {
      a: ['x', 'x', '', 3],
      z: ['남는 폴더'],
      d: 'not-array',
    },
  });
  assert.deepEqual(
    parsed.folders.map((f) => f.id),
    ['a', 'd'],
  );
  assert.deepEqual(parsed.items.a, ['x', '3']);
  assert.equal(parsed.items.z, undefined);
  assert.equal(parsed.items.d, undefined);
  assert.equal(parsed.folders[1].emoji, '🥤');
  assert.equal(parsed.folders[1].sortOrder, 2);
});

test('로컬 저장: storage 예외는 빈 상태로, 쓰기 실패는 false', () => {
  const hostile = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(readState(hostile), { version: 1, folders: [], items: {} });
  assert.equal(writeState(hostile, { version: 1, folders: [], items: {} }), false);
  const storage = memoryStorage();
  assert.equal(writeState(storage, { version: 1, folders: [], items: {} }, LOCAL_KEY), true);
  assert.ok(storage.dump()[LOCAL_KEY].includes('folders'));
});

test('로컬 저장: 색이 없는 예전 폴더·모르는 색은 팔레트 순서로 채운다', () => {
  const parsed = parseState({
    folders: [
      { id: 'a', name: '과자', color: 'mint' },
      { id: 'b', name: '음료' },
      { id: 'c', name: '라면', color: '#FF0000' },
    ],
  });
  assert.deepEqual(
    parsed.folders.map((f) => f.color),
    ['mint', 'coral', 'amber'],
  );
});

/* ── 계정 저장(원격) ───────────────────────── */

function fakeApi(overrides = {}) {
  const calls = [];
  const rows = [];
  const items = [];
  const api = {
    async listFolders({ accessToken }) {
      calls.push({ fn: 'listFolders', accessToken });
      return rows.map((r) => ({ ...r }));
    },
    async createFolder(body, { accessToken }) {
      calls.push({ fn: 'createFolder', body, accessToken });
      const row = {
        id: `db${rows.length + 1}`,
        name: body.name,
        emoji: body.emoji ?? null,
        color: body.color ?? null,
        sort_order: body.sortOrder ?? 0,
        created_at: `2026-11-29T00:0${rows.length}:00Z`,
      };
      rows.push(row);
      return { ...row };
    },
    async renameFolder(id, patch, { accessToken }) {
      calls.push({ fn: 'renameFolder', id, patch, accessToken });
      const row = rows.find((r) => r.id === id);
      if (!row) throw new Error('missing');
      Object.assign(row, { name: patch.name ?? row.name, color: patch.color ?? row.color });
      return { ...row };
    },
    async deleteFolder(id, { accessToken }) {
      calls.push({ fn: 'deleteFolder', id, accessToken });
      const at = rows.findIndex((r) => r.id === id);
      if (at < 0) return false;
      rows.splice(at, 1);
      return true;
    },
    async listFolderItems({ accessToken }) {
      calls.push({ fn: 'listFolderItems', accessToken });
      return items.map((r) => ({ ...r }));
    },
    async addFolderItem({ folderId, productId }, { accessToken }) {
      calls.push({ fn: 'addFolderItem', folderId, productId, accessToken });
      if (items.some((r) => r.folder_id === folderId && r.product_id === productId)) return null;
      const row = { folder_id: folderId, product_id: productId };
      items.push(row);
      return { ...row };
    },
    async removeFolderItem(folderId, productId, { accessToken }) {
      calls.push({ fn: 'removeFolderItem', folderId, productId, accessToken });
      const at = items.findIndex((r) => r.folder_id === folderId && r.product_id === productId);
      if (at < 0) return false;
      items.splice(at, 1);
      return true;
    },
    ...overrides,
  };
  return { api, calls, rows, items };
}

test('계정 저장소: 행을 앱 모양으로 옮겨 읽고 토큰을 싣는다', async () => {
  const { api, calls, rows, items } = fakeApi();
  rows.push(
    { id: 'b', name: '음료', emoji: '🥤', color: 'sky', sort_order: 2, created_at: '2026-11-29T00:02:00Z' },
    { id: 'a', name: '아이 간식', emoji: null, color: null, sort_order: 1, created_at: '2026-11-29T00:01:00Z' },
  );
  items.push({ folder_id: 'a', product_id: 'choco-heim' }, { folder_id: 'zz', product_id: '남의 폴더' });

  const store = createRemoteFolderStore({ api, getToken: async () => 'tok' });
  const snap = await store.snapshot();
  assert.deepEqual(
    snap.folders.map((f) => [f.id, f.name, f.emoji]),
    [
      ['a', '아이 간식', DEFAULT_EMOJI],
      ['b', '음료', '🥤'],
    ],
  );
  // 색이 비어 있는 폴더는 기기 저장소와 같은 규칙으로 채운다
  assert.deepEqual(
    snap.folders.map((f) => f.color),
    ['coral', 'sky'],
  );
  assert.deepEqual(snap.items, { a: ['choco-heim'] });
  assert.equal(calls[0].accessToken, 'tok');
  assert.equal(calls[1].accessToken, 'tok');
});

test('계정 저장소: 토큰이 없으면 요청하지 않고 로그인 오류', async () => {
  const { api, calls } = fakeApi();
  const store = createRemoteFolderStore({ api, getToken: async () => '' });
  await assert.rejects(
    () => store.snapshot(),
    (err) => err instanceof FolderError && err.kind === 'auth',
  );
  await assert.rejects(
    () => store.createFolder('과자'),
    (err) => err instanceof FolderError && err.kind === 'auth',
  );
  assert.equal(calls.length, 0);
});

test('계정 저장소: 만들기·이름 바꾸기·담기·빼기·삭제를 api로 넘긴다', async () => {
  const { api, calls } = fakeApi();
  const store = createRemoteFolderStore({ api, getToken: async () => 'tok' });

  const folder = await store.createFolder('아이 간식', { sortOrder: 3 });
  assert.equal(folder.name, '아이 간식');
  assert.deepEqual(calls.at(-1).body, {
    name: '아이 간식',
    emoji: DEFAULT_EMOJI,
    color: DEFAULT_COLOR,
    sortOrder: 3,
  });

  const minted = await store.createFolder('음료', { color: 'lavender' });
  assert.equal(calls.at(-1).body.color, 'lavender');
  assert.equal(minted.color, 'lavender');

  // 색만 바꾸기: color만 담아 PATCH하고 바뀐 행을 그대로 돌려준다
  const recolored = await store.setFolderColor(folder.id, 'mint');
  assert.equal(recolored.color, 'mint');
  assert.deepEqual(calls.at(-1).patch, { color: 'mint' });
  await assert.rejects(
    () => store.setFolderColor(folder.id, 'red'),
    (err) => err instanceof FolderError && err.kind === 'validation',
  );

  const renamed = await store.renameFolder(folder.id, '아이 간식·과자');
  assert.equal(renamed.name, '아이 간식·과자');
  assert.deepEqual(calls.at(-1).patch, { name: '아이 간식·과자' });

  assert.equal(await store.addItem(folder.id, 'choco-heim'), true);
  assert.equal(await store.addItem(folder.id, 'choco-heim'), false);
  assert.equal(await store.removeItem(folder.id, 'choco-heim'), true);
  assert.equal(await store.deleteFolder(folder.id), true);

  await assert.rejects(
    () => store.createFolder('   '),
    (err) => err instanceof FolderError && err.kind === 'validation',
  );
});

/* ── 저장소 선택·로그인 병합 ───────────────── */

function makeService() {
  const storage = memoryStorage();
  const local = createLocalFolderStore({ storage, idFactory: idFactory('l') });
  const remoteState = fakeApi();
  const remote = createRemoteFolderStore({
    api: remoteState.api,
    getToken: async () => 'tok',
  });
  let signedIn = false;
  const service = createFolderService({ local, remote, isSignedIn: () => signedIn });
  return {
    storage,
    local,
    remote,
    remoteState,
    service,
    signIn: () => {
      signedIn = true;
    },
  };
}

test('저장소 선택: 비로그인은 기기, 로그인은 계정에 담는다', async () => {
  const { service, signIn, remoteState } = makeService();
  assert.equal(service.mode(), 'local');
  const localFolder = await service.createFolder('기기 폴더');
  assert.ok(localFolder.id.startsWith('l'));

  signIn();
  assert.equal(service.mode(), 'account');
  const accountFolder = await service.createFolder('계정 폴더');
  assert.equal(accountFolder.id, 'db1');
  assert.equal(remoteState.calls.at(-1).fn, 'createFolder');

  const snap = await service.snapshot();
  assert.deepEqual(
    snap.folders.map((f) => f.name),
    ['계정 폴더'],
  );
});

test('로그인 병합: 기기 폴더·제품을 계정으로 올리고 같은 이름은 합친 뒤 기기 사본을 지운다', async () => {
  const { service, local, remoteState, signIn, storage } = makeService();
  // 기기에 폴더 두 개
  const snack = await local.createFolder('아이 간식');
  await local.addItem(snack.id, 'choco-heim');
  await local.addItem(snack.id, 'banana-kick');
  const drink = await local.createFolder('음료');
  await local.addItem(drink.id, 'cider');

  // 계정에는 같은 이름의 폴더와 이미 담긴 제품 하나
  const existing = await remoteState.api.createFolder(
    { name: '아이 간식', emoji: '📁', sortOrder: 0 },
    { accessToken: 'tok' },
  );
  await remoteState.api.addFolderItem({ folderId: existing.id, productId: 'choco-heim' }, { accessToken: 'tok' });

  signIn();
  const result = await service.mergeLocalIntoAccount();
  // choco-heim은 이미 계정 폴더에 있어 옮기지 않는다 → banana-kick + cider
  assert.deepEqual(result, { folders: 2, items: 2 });

  const snap = await service.snapshot();
  assert.deepEqual(
    snap.folders.map((f) => f.name),
    ['아이 간식', '음료'],
  );
  // 기기에서 고른 색도 계정으로 따라 간다
  assert.deepEqual(
    snap.folders.map((f) => f.color),
    ['coral', 'amber'],
  );
  assert.deepEqual(snap.items[existing.id].sort(), ['banana-kick', 'choco-heim']);

  // 기기 사본은 비었다
  assert.deepEqual(await local.snapshot(), { folders: [], items: {} });
  assert.ok(storage.dump()[LOCAL_KEY]);
});

test('로그인 병합: 올릴 것이 없으면 아무 요청도 하지 않는다', async () => {
  const { service, signIn, remoteState } = makeService();
  signIn();
  assert.deepEqual(await service.mergeLocalIntoAccount(), { folders: 0, items: 0 });
  assert.equal(remoteState.calls.length, 0);
});

test('로그인 병합: 중간에 실패하면 기기 사본을 그대로 둔다', async () => {
  const { service, local, remoteState, signIn } = makeService();
  const folder = await local.createFolder('아이 간식');
  await local.addItem(folder.id, 'choco-heim');

  remoteState.api.addFolderItem = async () => {
    throw new Error('network');
  };
  signIn();
  await assert.rejects(() => service.mergeLocalIntoAccount(), /network/);
  const localSnap = await local.snapshot();
  assert.equal(localSnap.folders.length, 1);
  assert.deepEqual(localSnap.items[folder.id], ['choco-heim']);
});

test('저장소 선택: 색 바꾸기는 로그인 여부에 맞는 저장소로 간다', async () => {
  const { service, signIn, remoteState } = makeService();
  const local = await service.createFolder('기기 폴더', { color: 'rose' });
  assert.equal(local.color, 'rose');
  const recolored = await service.setFolderColor(local.id, 'slate');
  assert.equal(recolored.color, 'slate');

  signIn();
  const account = await service.createFolder('계정 폴더');
  await service.setFolderColor(account.id, 'olive');
  assert.equal(remoteState.calls.at(-1).fn, 'renameFolder');
  assert.deepEqual(remoteState.calls.at(-1).patch, { color: 'olive' });
  assert.equal((await service.snapshot()).folders[0].color, 'olive');
});

/* ── 회귀: 로그인 세션의 토큰이 폴더 요청에 실린다 ───────── */

test('회귀: createAuthClient 세션(accessToken)의 토큰이 폴더 요청에 그대로 실린다', async () => {
  // lib/auth.js 의 세션은 accessToken(camelCase) — 예전에 access_token을 읽어 항상 빈 토큰으로 요청했습니다
  const session = {
    accessToken: 'sess-token',
    refreshToken: '',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u1' },
  };
  const storage = {
    get: (key) => (key === SESSION_KEY ? JSON.stringify(session) : null),
    set: () => {},
    remove: () => {},
  };
  const auth = createAuthClient({
    url: 'https://example.supabase.co',
    key: 'k',
    storage,
    fetchImpl: async () => {
      throw new Error('이 테스트는 네트워크를 쓰지 않는다');
    },
  });

  // 앱(app.js)과 같은 배선: currentSession() → sessionToken() → getToken
  assert.equal(sessionToken(await auth.ensureSession()), 'sess-token');
  // snake_case만 있는 값은 토큰이 아니다(예전 버그의 모양)
  assert.equal(sessionToken({ access_token: 'sess-token' }), '');
  assert.equal(sessionToken(null), '');

  const { api, calls } = fakeApi();
  const store = createRemoteFolderStore({
    api,
    getToken: async () => sessionToken(await auth.ensureSession()),
  });
  const snap = await store.snapshot();
  assert.deepEqual(snap, { folders: [], items: {} });
  assert.deepEqual(
    calls.map((c) => c.accessToken),
    ['sess-token', 'sess-token'],
  );
  assert.deepEqual(calls.map((c) => c.fn).sort(), ['listFolderItems', 'listFolders']);

  const folder = await store.createFolder('아이 간식', { color: 'mint' });
  assert.equal(folder.color, 'mint');
  assert.equal(calls.at(-1).accessToken, 'sess-token');
});

/* ── 폴더가 든 제품 조회 ───────────────────── */

test('폴더에 담긴 제품: 폴더별 id 목록과 제품이 담긴 폴더들', () => {
  const folders = [
    { id: 'a', name: '아이 간식' },
    { id: 'b', name: '음료' },
  ];
  const items = { a: ['choco-heim', 'banana-kick'], b: ['choco-heim'] };
  assert.deepEqual(folderProductIds(items, 'a'), ['choco-heim', 'banana-kick']);
  assert.deepEqual(folderProductIds(items, '없음'), []);
  assert.deepEqual(
    foldersWithProduct(folders, items, 'choco-heim').map((f) => f.name),
    ['아이 간식', '음료'],
  );
  assert.deepEqual(foldersWithProduct(folders, items, '없음'), []);
});
