// '내 폴더' — 제품을 폴더로 모아 보는 기능의 저장·검증 로직.
// 화면(DOM) 없이 돌아가므로 단위 테스트로 그대로 확인한다.
//
// 저장소는 두 가지를 같은 모양으로 쓴다.
//   · 비로그인 — 이 기기의 localStorage (폴더 목록 + 폴더별 product_id 배열)
//   · 로그인   — Supabase tumyeongbongji_folders / tumyeongbongji_folder_items (RLS로 본인만)
// 로그인하면 기기에만 있던 폴더를 계정으로 옮긴다(같은 이름은 하나로 합친다).

export const FOLDER_LIMITS = {
  nameMin: 1,
  nameMax: 30,
  maxFolders: 50,
  maxItems: 500,
  maxProductId: 80,
};

export const DEFAULT_EMOJI = '📁';
export const LOCAL_KEY = 'tb-folders-v1';
export const STATE_VERSION = 1;

/**
 * 폴더 색 8가지 — 따뜻한 크림·베이지 화면에 어울리면서 서로 잘 구분되는 톤.
 *   dot  : 점·테두리에 쓰는 진한 색
 *   tint : 칩·줄의 부드러운 배경
 *   deep : 골랐을 때의 배경(흰 글씨가 읽히는 어두운 톤)
 *   ink  : tint 위에 쓰는 글씨색
 */
export const FOLDER_COLORS = [
  { key: 'coral', label: '코랄', dot: '#e2603c', tint: '#fdece5', deep: '#b8431f', ink: '#8a3417' },
  { key: 'amber', label: '앰버', dot: '#d98a1f', tint: '#fdf2dc', deep: '#a8630c', ink: '#7d4a09' },
  { key: 'olive', label: '올리브', dot: '#7a9a3f', tint: '#eef4de', deep: '#5c7a26', ink: '#47601c' },
  { key: 'mint', label: '민트', dot: '#2f9a8d', tint: '#e0f4f0', deep: '#1f7a6f', ink: '#17605a' },
  { key: 'sky', label: '하늘', dot: '#3f86c8', tint: '#e6f0fb', deep: '#2a6499', ink: '#1f4d77' },
  { key: 'lavender', label: '라벤더', dot: '#7d6ac9', tint: '#eeebfa', deep: '#5f4dab', ink: '#4a3b86' },
  { key: 'rose', label: '로즈', dot: '#cf5c85', tint: '#fce8ef', deep: '#a83f66', ink: '#86304f' },
  { key: 'slate', label: '슬레이트', dot: '#7a6a5c', tint: '#f1ece6', deep: '#5b4d42', ink: '#463b32' },
];

export const COLOR_KEYS = FOLDER_COLORS.map((c) => c.key);
export const DEFAULT_COLOR = COLOR_KEYS[0];

/** 색 키에 맞는 팔레트 한 줄 (모르는 값이면 null) */
export function colorEntry(color) {
  const key = String(color ?? '').trim().toLowerCase();
  if (!key) return null;
  return FOLDER_COLORS.find((c) => c.key === key) ?? null;
}

/** 팔레트에 있는 색 키만 통과시킨다 (없으면 '') */
export function normalizeColor(color) {
  return colorEntry(color)?.key ?? '';
}

/**
 * 새 폴더에 줄 색: 지금까지 가장 적게 쓴 색부터. 처음 만드는 폴더는 코랄 → 앰버 → 올리브 … 순서로 채워져
 * 바로 알록달록 구분된다. 색이 없는 예전 폴더도 이 규칙으로 채운다.
 */
export function nextColor(folders) {
  const used = new Map(COLOR_KEYS.map((key) => [key, 0]));
  (Array.isArray(folders) ? folders : []).forEach((folder) => {
    const key = normalizeColor(folder?.color);
    if (key) used.set(key, used.get(key) + 1);
  });
  return COLOR_KEYS.reduce((best, key) => (used.get(best) <= used.get(key) ? best : key), COLOR_KEYS[0]);
}

/** 화면에 그대로 보여 줄 수 있는 한국어 메시지를 가진 오류 */
export class FolderError extends Error {
  constructor(kind, message, { status = 0 } = {}) {
    super(message);
    this.name = 'FolderError';
    this.kind = kind; // validation | duplicate | limit | auth | storage | server
    this.status = status;
  }
}

export const MESSAGES = {
  emptyName: '폴더 이름을 입력해 주세요.',
  longName: `폴더 이름은 ${FOLDER_LIMITS.nameMax}자까지 쓸 수 있어요.`,
  duplicate: '같은 이름의 폴더가 이미 있어요.',
  tooManyFolders: `폴더는 ${FOLDER_LIMITS.maxFolders}개까지 만들 수 있어요.`,
  tooManyItems: `폴더 하나에는 ${FOLDER_LIMITS.maxItems}개까지 담을 수 있어요.`,
  noFolder: '폴더를 찾지 못했어요. 새로고침해 주세요.',
  badColor: '고를 수 없는 폴더 색이에요.',
  auth: '로그인 정보가 만료됐어요. 다시 로그인해 주세요.',
  storage: '이 브라우저에 폴더를 저장하지 못했어요. 저장 공간을 확인해 주세요.',
  server: '폴더를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
};

const CONTROL = /[\u0000-\u001f\u007f]/g;

/** 앞뒤 공백·줄바꿈·제어문자를 정리한다(이름 비교도 이 값을 쓴다) */
export function normalizeName(raw) {
  return String(raw ?? '')
    .replace(CONTROL, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function charCount(value) {
  return [...String(value ?? '')].length;
}

/** 폴더 이름 검증: 1~30자 */
export function validateName(raw, { max = FOLDER_LIMITS.nameMax } = {}) {
  const name = normalizeName(raw);
  if (!name) return { ok: false, name, error: MESSAGES.emptyName };
  if (charCount(name) > max) return { ok: false, name, error: MESSAGES.longName };
  return { ok: true, name, error: '' };
}

/** 이름 비교용 키 (대소문자·앞뒤 공백 무시) */
export function nameKey(name) {
  return normalizeName(name).toLowerCase();
}

export function findByName(folders, name, exceptId = '') {
  const wanted = nameKey(name);
  if (!wanted) return null;
  return (
    (Array.isArray(folders) ? folders : []).find(
      (f) => f && f.id !== exceptId && nameKey(f.name) === wanted,
    ) ?? null
  );
}

/**
 * 같은 이름이 있으면 '이름 (2)', '이름 (3)'처럼 번호를 붙여 겹치지 않는 이름을 만든다.
 * 30자 제한을 넘지 않게 본문을 잘라 쓴다.
 * @param {Array<{id:string,name:string}>} folders
 * @param {string} raw 새 폴더 이름
 * @param {string} [exceptId] 이름을 바꾸는 폴더 자신의 id
 */
export function uniqueName(folders, raw, exceptId = '', { max = FOLDER_LIMITS.nameMax } = {}) {
  const base = normalizeName(raw).slice(0, max * 2).trim();
  if (!base) return '';
  if (!findByName(folders, base, exceptId)) return fitName(base, max, '');
  for (let n = 2; n <= 99; n += 1) {
    const suffix = ` (${n})`;
    const candidate = fitName(base, max, suffix) + suffix;
    if (!findByName(folders, candidate, exceptId)) return candidate;
  }
  return fitName(base, max, ' (99)') + ' (99)';
}

/** 접미사를 붙일 자리를 남기고 본문을 max 길이에 맞춘다 */
function fitName(base, max, suffix) {
  const room = Math.max(1, max - charCount(suffix));
  const chars = [...base];
  if (chars.length <= room) return base;
  return chars.slice(0, room).join('').trim();
}

export function emptyState() {
  return { version: STATE_VERSION, folders: [], items: {} };
}

/** 저장된 문자열(또는 객체)을 안전한 상태로 읽는다. 깨진 값은 버린다. */
export function parseState(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch {
      return emptyState();
    }
  }
  if (!data || typeof data !== 'object') return emptyState();

  const seen = new Set();
  const list = [];
  (Array.isArray(data.folders) ? data.folders : []).forEach((row) => {
    if (!row || typeof row !== 'object') return;
    const id = String(row.id ?? '').trim();
    const name = normalizeName(row.name);
    if (!id || !name || seen.has(id)) return;
    if (charCount(name) > FOLDER_LIMITS.nameMax) return;
    seen.add(id);
    list.push({
      id,
      name,
      emoji: typeof row.emoji === 'string' && row.emoji ? row.emoji.slice(0, 8) : DEFAULT_EMOJI,
      // 색이 없는 예전 폴더는 지금까지 쓴 색 다음 것으로 채운다
      color: normalizeColor(row.color) || nextColor(list),
      sortOrder: Number.isFinite(Number(row.sortOrder)) ? Number(row.sortOrder) : list.length,
      createdAt: String(row.createdAt ?? ''),
    });
  });

  const items = {};
  const rawItems = data.items && typeof data.items === 'object' ? data.items : {};
  Object.entries(rawItems).forEach(([folderId, ids]) => {
    if (!seen.has(folderId) || !Array.isArray(ids)) return;
    const unique = [];
    ids.forEach((id) => {
      const pid = String(id ?? '').trim();
      if (!pid || pid.length > FOLDER_LIMITS.maxProductId || unique.includes(pid)) return;
      unique.push(pid);
    });
    if (unique.length) items[folderId] = unique;
  });

  return { version: STATE_VERSION, folders: list, items };
}

function safeNow(now) {
  const n = Number(typeof now === 'function' ? now() : now);
  return Number.isFinite(n) ? n : 0;
}

export function readState(storage, key = LOCAL_KEY) {
  try {
    return parseState(storage?.getItem(key));
  } catch {
    return emptyState();
  }
}

/** 저장에 실패하면 false (시크릿 모드·용량 초과) */
export function writeState(storage, state, key = LOCAL_KEY) {
  try {
    storage?.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** 폴더 목록 정렬: sort_order → 만든 순서 → 이름 */
export function sortFolders(folders) {
  return [...(Array.isArray(folders) ? folders : [])].sort((a, b) => {
    const ao = Number.isFinite(a?.sortOrder) ? a.sortOrder : 0;
    const bo = Number.isFinite(b?.sortOrder) ? b.sortOrder : 0;
    if (ao !== bo) return ao - bo;
    const ac = String(a?.createdAt ?? '');
    const bc = String(b?.createdAt ?? '');
    if (ac !== bc) return ac < bc ? -1 : 1;
    return String(a?.name ?? '').localeCompare(String(b?.name ?? ''), 'ko');
  });
}

function defaultIdFactory() {
  const rand = Math.random().toString(36).slice(2, 8);
  return `f_${Date.now().toString(36)}_${rand}`;
}

/**
 * 비로그인 저장소: localStorage 한 칸에 폴더 목록과 폴더별 제품 id를 담는다.
 * @param {{storage?:Storage, key?:string, now?:Function, idFactory?:Function}} [options]
 */
export function createLocalFolderStore(options = {}) {
  const storage = options.storage ?? globalThis.localStorage;
  const key = options.key ?? LOCAL_KEY;
  const now = options.now ?? (() => Date.now());
  const idFactory = options.idFactory ?? defaultIdFactory;

  const read = () => readState(storage, key);
  const write = (next) => {
    if (!writeState(storage, next, key)) throw new FolderError('storage', MESSAGES.storage);
    return next;
  };

  function folderOf(state, id) {
    const folder = state.folders.find((f) => f.id === id);
    if (!folder) throw new FolderError('validation', MESSAGES.noFolder);
    return folder;
  }

  return {
    mode: 'local',

    async snapshot() {
      const state = read();
      const items = {};
      state.folders.forEach((f) => {
        if (state.items[f.id]?.length) items[f.id] = [...state.items[f.id]];
      });
      return { folders: sortFolders(state.folders), items };
    },

    async createFolder(rawName, { emoji = DEFAULT_EMOJI, color = '' } = {}) {
      const state = read();
      const { ok, name, error } = validateName(rawName);
      if (!ok) throw new FolderError('validation', error);
      if (state.folders.length >= FOLDER_LIMITS.maxFolders) {
        throw new FolderError('limit', MESSAGES.tooManyFolders);
      }
      if (findByName(state.folders, name)) throw new FolderError('duplicate', MESSAGES.duplicate);
      const folder = {
        id: idFactory(),
        name,
        emoji: emoji || DEFAULT_EMOJI,
        color: normalizeColor(color) || nextColor(state.folders),
        sortOrder: state.folders.length,
        createdAt: new Date(safeNow(now)).toISOString(),
      };
      state.folders.push(folder);
      write(state);
      return folder;
    },

    async renameFolder(id, rawName) {
      const state = read();
      const folder = folderOf(state, id);
      const { ok, name, error } = validateName(rawName);
      if (!ok) throw new FolderError('validation', error);
      if (name === folder.name) return folder;
      if (findByName(state.folders, name, id)) throw new FolderError('duplicate', MESSAGES.duplicate);
      folder.name = name;
      write(state);
      return { ...folder };
    },

    async setFolderColor(id, rawColor) {
      const state = read();
      const folder = folderOf(state, id);
      const color = normalizeColor(rawColor);
      if (!color) throw new FolderError('validation', MESSAGES.badColor);
      if (color !== folder.color) {
        folder.color = color;
        write(state);
      }
      return { ...folder };
    },

    async deleteFolder(id) {
      const state = read();
      folderOf(state, id);
      state.folders = state.folders.filter((f) => f.id !== id);
      delete state.items[id];
      write(state);
      return true;
    },

    async addItem(folderId, productId) {
      const pid = String(productId ?? '').trim();
      if (!pid) throw new FolderError('validation', '담을 제품을 찾지 못했어요.');
      const state = read();
      folderOf(state, folderId);
      const list = state.items[folderId] ?? [];
      if (list.includes(pid)) return false;
      if (list.length >= FOLDER_LIMITS.maxItems) throw new FolderError('limit', MESSAGES.tooManyItems);
      state.items[folderId] = [...list, pid];
      write(state);
      return true;
    },

    async removeItem(folderId, productId) {
      const state = read();
      folderOf(state, folderId);
      const list = state.items[folderId] ?? [];
      if (!list.includes(productId)) return false;
      const next = list.filter((id) => id !== productId);
      if (next.length) state.items[folderId] = next;
      else delete state.items[folderId];
      write(state);
      return true;
    },

    async clear() {
      return write(emptyState());
    },
  };
}

const str = (value) => String(value ?? '').trim();

/**
 * 로그인 저장소: Supabase 테이블 두 개를 얇은 api(lib/supabase.js)로 읽고 쓴다.
 * user_id는 DB 기본값(auth.uid())이 채우므로 앱이 보내지 않는다.
 * @param {{api:object, getToken:Function, now?:Function}} options
 */
export function createRemoteFolderStore(options = {}) {
  const api = options.api;
  if (!api) throw new FolderError('validation', '폴더 저장소가 준비되지 않았어요.');

  async function token() {
    const accessToken = await options.getToken?.();
    if (!accessToken) throw new FolderError('auth', MESSAGES.auth);
    return accessToken;
  }

  const toFolder = (row) => ({
    id: str(row?.id),
    name: normalizeName(row?.name),
    emoji: str(row?.emoji) || DEFAULT_EMOJI,
    color: normalizeColor(row?.color),
    sortOrder: Number.isFinite(Number(row?.sort_order)) ? Number(row.sort_order) : 0,
    createdAt: str(row?.created_at),
  });

  return {
    mode: 'account',

    async snapshot() {
      const accessToken = await token();
      const [folders, rows] = await Promise.all([
        api.listFolders({ accessToken }),
        api.listFolderItems({ accessToken }),
      ]);
      const list = (Array.isArray(folders) ? folders : []).map(toFolder).filter((f) => f.id && f.name);
      // 색이 비어 있는 폴더(색 컬럼 추가 전에 만든 폴더)는 기기 저장소와 같은 규칙으로 채운다
      list.forEach((folder, i) => {
        if (!folder.color) folder.color = nextColor(list.slice(0, i));
      });
      const known = new Set(list.map((f) => f.id));
      const items = {};
      (Array.isArray(rows) ? rows : []).forEach((row) => {
        const folderId = str(row?.folder_id);
        const productId = str(row?.product_id);
        if (!known.has(folderId) || !productId) return;
        (items[folderId] ??= []).push(productId);
      });
      return { folders: sortFolders(list), items };
    },

    async createFolder(rawName, { emoji = DEFAULT_EMOJI, color = '', sortOrder = 0 } = {}) {
      const { ok, name, error } = validateName(rawName);
      if (!ok) throw new FolderError('validation', error);
      const accessToken = await token();
      const row = await api.createFolder(
        { name, emoji: emoji || DEFAULT_EMOJI, color: normalizeColor(color) || DEFAULT_COLOR, sortOrder },
        { accessToken },
      );
      return toFolder(row);
    },

    async renameFolder(id, rawName) {
      const { ok, name, error } = validateName(rawName);
      if (!ok) throw new FolderError('validation', error);
      const accessToken = await token();
      const row = await api.renameFolder(id, { name }, { accessToken });
      return toFolder(row);
    },

    async setFolderColor(id, rawColor) {
      const color = normalizeColor(rawColor);
      if (!color) throw new FolderError('validation', MESSAGES.badColor);
      const accessToken = await token();
      const row = await api.renameFolder(id, { color }, { accessToken });
      return toFolder(row);
    },

    async deleteFolder(id) {
      const accessToken = await token();
      return api.deleteFolder(id, { accessToken });
    },

    async addItem(folderId, productId) {
      const pid = str(productId);
      if (!pid) throw new FolderError('validation', '담을 제품을 찾지 못했어요.');
      const accessToken = await token();
      const row = await api.addFolderItem({ folderId, productId: pid }, { accessToken });
      return Boolean(row); // 이미 담겨 있으면 null(중복)
    },

    async removeItem(folderId, productId) {
      const accessToken = await token();
      return api.removeFolderItem(folderId, str(productId), { accessToken });
    },

    async clear() {
      const snapshot = await this.snapshot();
      for (const folder of snapshot.folders) await this.deleteFolder(folder.id);
      return true;
    },
  };
}

/** 폴더가 든 제품 id 목록(없으면 빈 배열) */
export function folderProductIds(items, folderId) {
  const list = items?.[folderId];
  return Array.isArray(list) ? list : [];
}

/** 제품이 담긴 폴더들 */
export function foldersWithProduct(folders, items, productId) {
  const pid = str(productId);
  if (!pid) return [];
  return (Array.isArray(folders) ? folders : []).filter((f) => folderProductIds(items, f?.id).includes(pid));
}

/**
 * 로그인 여부에 따라 저장소를 고르고, 로그인할 때 기기 폴더를 계정으로 올린다.
 * @param {{local:object, remote:object, isSignedIn?:Function}} options
 */
export function createFolderService(options = {}) {
  const { local, remote } = options;
  const isSignedIn = options.isSignedIn ?? (() => false);

  const store = () => (isSignedIn() && remote ? remote : local);

  return {
    mode: () => (isSignedIn() && remote ? 'account' : 'local'),
    snapshot: () => store().snapshot(),
    createFolder: (name, opts) => store().createFolder(name, opts),
    renameFolder: (id, name) => store().renameFolder(id, name),
    setFolderColor: (id, color) => store().setFolderColor(id, color),
    deleteFolder: (id) => store().deleteFolder(id),
    addItem: (folderId, productId) => store().addItem(folderId, productId),
    removeItem: (folderId, productId) => store().removeItem(folderId, productId),

    /**
     * 로그인 직후 한 번: 이 기기에만 있던 폴더·제품을 계정으로 옮긴다.
     * 계정에 같은 이름의 폴더가 있으면 그 폴더에 합치고, 다 옮긴 뒤에야 기기 사본을 지운다.
     * 중간에 실패하면 기기 사본을 그대로 두고 오류를 올려 보낸다.
     * @returns {Promise<{folders:number, items:number}>} 옮긴 폴더·제품 수
     */
    async mergeLocalIntoAccount() {
      if (!remote) return { folders: 0, items: 0 };
      const localSnap = await local.snapshot();
      if (!localSnap.folders.length) return { folders: 0, items: 0 };

      const account = await remote.snapshot();
      let folders = 0;
      let items = 0;
      for (const folder of localSnap.folders) {
        let target = findByName(account.folders, folder.name);
        if (!target) {
          target = await remote.createFolder(folder.name, { emoji: folder.emoji, color: folder.color });
          account.folders.push(target);
        }
        folders += 1;
        for (const productId of folderProductIds(localSnap.items, folder.id)) {
          if (folderProductIds(account.items, target.id).includes(productId)) continue;
          await remote.addItem(target.id, productId);
          (account.items[target.id] ??= []).push(productId);
          items += 1;
        }
      }
      await local.clear();
      return { folders, items };
    },
  };
}
