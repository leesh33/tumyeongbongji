// 계정 삭제(회원탈퇴) — App Store 심사 5.1.1(v) 대응.
//
// 무엇을 지우는가
//   · 이 앱이 가진 내 데이터: 댓글, 내 폴더와 담긴 제품, 프로필(닉네임) 행, 기기에 남은 사본
//   · 지우지 않는 것: 로그인 수단(카카오·구글·애플) 계정 자체와 Supabase auth 사용자 행.
//     속보이네와 꼬리핀(반려동물 지도 앱)이 같은 Supabase Auth 프로젝트를 함께 쓰기 때문에,
//     auth 행을 지우면 그 사람의 꼬리핀 계정·데이터까지 사라진다. 그래서 앱은 '속보이네 계정'만 지운다.
//     (완전 삭제는 개인정보처리방침 9번 문의처로 요청받아 처리한다.)
//
// 흐름: 확인 문구 입력 → 댓글 → 폴더(담긴 제품은 cascade) → 프로필 → 로그아웃
//   중간에 실패하면 그 단계에서 멈추고 어디까지 지웠는지 알려 준다(로그아웃하지 않는다 → 다시 시도 가능).
import { LOCAL_KEY as FOLDER_LOCAL_KEY } from './folders.js';

/** 확인을 위해 그대로 입력해야 하는 말 */
export const DELETE_WORD = '삭제';
export const NICKNAME_LOCAL_KEY = 'tb-nickname';
/** 계정 삭제 때 기기에서 함께 지우는 저장소 키 */
export const LOCAL_KEYS_TO_CLEAR = [FOLDER_LOCAL_KEY, NICKNAME_LOCAL_KEY];
export const MAX_CONFIRM_LENGTH = 20;

export const ACCOUNT_MESSAGES = {
  session: '로그인 정보가 만료됐어요. 다시 로그인한 뒤 시도해 주세요.',
  word: `계속하려면 ‘${DELETE_WORD}’라고 입력해 주세요.`,
  comments: '내 댓글을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  folders: '내 폴더를 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  profile: '내 프로필을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  server: '계정을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  done: '속보이네 계정을 삭제했어요.',
};

/** 화면에 그대로 보여 줄 수 있는 한국어 메시지를 가진 오류 */
export class AccountError extends Error {
  constructor(step, message, { status = 0, detail = '', deleted } = {}) {
    super(message);
    this.name = 'AccountError';
    this.step = step; // word | session | comments | folders | profile | server
    this.status = status;
    this.detail = detail;
    // 실패하기 전까지 실제로 지운 개수 — 화면에서 알려 준다
    this.deleted = deleted ?? null;
  }
}

/** 앞뒤·중간 공백과 제어문자를 없애고 비교한다('삭제'만 통과) */
export function normalizeConfirm(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, '')
    .slice(0, MAX_CONFIRM_LENGTH);
}

export function isDeleteConfirmed(value) {
  return normalizeConfirm(value) === DELETE_WORD;
}

/**
 * 확인 화면에 보여 줄 '무엇이 지워지는지' 목록.
 * @param {{comments?:number, folders?:number, hasProfile?:boolean}} counts
 */
export function deletionChecklist({ comments = 0, folders = 0, hasProfile = true } = {}) {
  const list = [comments > 0 ? `내가 쓴 댓글 ${comments}개` : '내가 쓴 댓글'];
  if (folders > 0) list.push(`내 폴더 ${folders}개와 담아 둔 제품`);
  if (hasProfile) list.push('내 닉네임과 프로필');
  list.push('이 기기에 저장된 내 폴더·닉네임 사본');
  return list;
}

/** 삭제한 개수를 사람이 읽는 한 줄로 */
export function deletionSummary({ comments = 0, folders = 0 } = {}) {
  const parts = [];
  if (comments) parts.push(`댓글 ${comments}개`);
  if (folders) parts.push(`폴더 ${folders}개`);
  return parts.length ? `${parts.join(' · ')}를 지웠어요.` : '저장된 내 데이터가 없어 계정만 정리했어요.';
}

function wrap(step, err, deleted) {
  if (err instanceof AccountError) return new AccountError(step, err.message, { ...err, deleted });
  const status = Number(err?.status) || 0;
  return new AccountError(step, ACCOUNT_MESSAGES[step] ?? ACCOUNT_MESSAGES.server, {
    status,
    detail: String(err?.detail ?? err?.message ?? err ?? ''),
    deleted,
  });
}

/**
 * 계정 데이터를 실제로 지운다. (화면 없이 돌아가므로 단위 테스트로 그대로 확인한다)
 * @param {{api:object, accessToken:string, userId:string, onStep?:Function}} options
 * @returns {Promise<{comments:number, folders:number, profile:boolean}>}
 */
export async function deleteAccountData({ api, accessToken, userId, onStep } = {}) {
  const token = String(accessToken ?? '').trim();
  const id = String(userId ?? '').trim();
  if (!token || !id) throw new AccountError('session', ACCOUNT_MESSAGES.session);
  if (!api) throw new AccountError('server', ACCOUNT_MESSAGES.server);

  const result = { comments: 0, folders: 0, profile: false };
  const report = (step) => {
    try {
      onStep?.(step, { ...result });
    } catch {
      /* 화면 표시 실패는 삭제를 막지 않는다 */
    }
  };

  // 1) 내 댓글
  report('comments');
  let comments = [];
  try {
    comments = await api.listMyComments({ accessToken: token, userId: id });
  } catch (err) {
    throw wrap('comments', err, { ...result });
  }
  for (const row of Array.isArray(comments) ? comments : []) {
    const commentId = String(row?.id ?? '').trim();
    if (!commentId) continue;
    try {
      const removed = await api.deleteComment(commentId, { accessToken: token });
      if (removed) result.comments += 1;
    } catch (err) {
      throw wrap('comments', err, { ...result });
    }
  }

  // 2) 내 폴더 (담긴 제품은 폴더와 함께 지워진다)
  report('folders');
  let folders = [];
  try {
    folders = await api.listFolders({ accessToken: token });
  } catch (err) {
    throw wrap('folders', err, { ...result });
  }
  for (const folder of Array.isArray(folders) ? folders : []) {
    const folderId = String(folder?.id ?? '').trim();
    if (!folderId) continue;
    try {
      await api.deleteFolder(folderId, { accessToken: token });
      result.folders += 1;
    } catch (err) {
      throw wrap('folders', err, { ...result });
    }
  }

  // 3) 프로필(닉네임) 행 — 이걸 지워야 다시 로그인해도 예전 닉네임이 남지 않는다
  report('profile');
  try {
    result.profile = Boolean(await api.deleteMyProfile({ accessToken: token, userId: id }));
  } catch (err) {
    throw wrap('profile', err, { ...result });
  }

  return result;
}

/** 기기에 남은 사본(폴더·닉네임)을 지운다. 실패해도 삭제 자체는 끝난 것으로 본다. */
export function clearLocalAccountData(storage = globalThis.localStorage, keys = LOCAL_KEYS_TO_CLEAR) {
  const cleared = [];
  for (const key of keys) {
    try {
      storage?.removeItem?.(key);
      cleared.push(key);
    } catch {
      /* 저장이 막힌 환경이면 그냥 넘어간다 */
    }
  }
  return cleared;
}
