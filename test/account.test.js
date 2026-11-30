import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ACCOUNT_MESSAGES,
  AccountError,
  DELETE_WORD,
  LOCAL_KEYS_TO_CLEAR,
  clearLocalAccountData,
  deleteAccountData,
  deletionChecklist,
  deletionSummary,
  isDeleteConfirmed,
  normalizeConfirm,
} from '../lib/account.js';

function makeApi({ comments = [], folders = [], failOn = '', profileResult = true } = {}) {
  const calls = [];
  const api = {
    calls,
    async listMyComments() {
      calls.push('listComments');
      if (failOn === 'listComments') throw Object.assign(new Error('boom'), { status: 500 });
      return comments;
    },
    async deleteComment(id) {
      calls.push(`deleteComment:${id}`);
      if (failOn === 'deleteComment') throw Object.assign(new Error('nope'), { status: 403 });
      return true;
    },
    async listFolders() {
      calls.push('listFolders');
      if (failOn === 'listFolders') throw Object.assign(new Error('boom'), { status: 500 });
      return folders;
    },
    async deleteFolder(id) {
      calls.push(`deleteFolder:${id}`);
      if (failOn === 'deleteFolder') throw Object.assign(new Error('nope'), { status: 500 });
      return true;
    },
    async deleteMyProfile({ userId }) {
      calls.push(`deleteProfile:${userId}`);
      if (failOn === 'deleteProfile') throw Object.assign(new Error('nope'), { status: 403 });
      return profileResult;
    },
  };
  return api;
}

test('확인 문구는 ‘삭제’만 통과한다(공백은 무시)', () => {
  assert.equal(DELETE_WORD, '삭제');
  assert.equal(isDeleteConfirmed('삭제'), true);
  assert.equal(isDeleteConfirmed('  삭제  '), true);
  assert.equal(isDeleteConfirmed(' 삭 제 '), true);
  assert.equal(isDeleteConfirmed('삭제해줘'), false);
  assert.equal(isDeleteConfirmed('delete'), false);
  assert.equal(isDeleteConfirmed(''), false);
  assert.equal(isDeleteConfirmed(null), false);
  assert.equal(normalizeConfirm(' 삭\n제 '), '삭제');
});

test('삭제 항목 안내는 실제로 지우는 것만 보여 준다', () => {
  const full = deletionChecklist({ comments: 3, folders: 2, hasProfile: true });
  assert.ok(full.some((line) => line.includes('댓글 3개')));
  assert.ok(full.some((line) => line.includes('폴더 2개')));
  assert.ok(full.some((line) => line.includes('닉네임')));
  assert.ok(full.some((line) => line.includes('기기')));

  // 개수를 모를 때도 '댓글'은 지운다는 것을 빠뜨리지 않는다
  const none = deletionChecklist({ comments: 0, folders: 0, hasProfile: false });
  assert.equal(none.length, 2);
  assert.ok(none[0].includes('댓글'));
  assert.ok(none[1].includes('기기'));
});

test('삭제 결과 요약', () => {
  assert.equal(deletionSummary({ comments: 2, folders: 1 }), '댓글 2개 · 폴더 1개를 지웠어요.');
  assert.match(deletionSummary({}), /계정만 정리/);
});

test('계정 데이터를 댓글 → 폴더 → 프로필 순서로 지운다', async () => {
  const api = makeApi({
    comments: [{ id: 'c1' }, { id: 'c2' }],
    folders: [{ id: 'f1' }, { id: 'f2' }, { id: 'f3' }],
  });
  const steps = [];
  const result = await deleteAccountData({
    api,
    accessToken: 'tok',
    userId: 'user-1',
    onStep: (step) => steps.push(step),
  });

  assert.deepEqual(result, { comments: 2, folders: 3, profile: true });
  assert.deepEqual(steps, ['comments', 'folders', 'profile']);
  assert.deepEqual(api.calls, [
    'listComments',
    'deleteComment:c1',
    'deleteComment:c2',
    'listFolders',
    'deleteFolder:f1',
    'deleteFolder:f2',
    'deleteFolder:f3',
    'deleteProfile:user-1',
  ]);
});

test('로그인 토큰이 없으면 아무것도 지우지 않고 세션 오류', async () => {
  const api = makeApi();
  await assert.rejects(
    () => deleteAccountData({ api, accessToken: '', userId: 'user-1' }),
    (err) => {
      assert.ok(err instanceof AccountError);
      assert.equal(err.step, 'session');
      assert.equal(err.message, ACCOUNT_MESSAGES.session);
      return true;
    },
  );
  assert.deepEqual(api.calls, []);
});

test('중간에 실패하면 그 단계에서 멈추고, 지운 개수를 알려 준다', async () => {
  const api = makeApi({
    comments: [{ id: 'c1' }, { id: 'c2' }],
    folders: [{ id: 'f1' }],
    failOn: 'deleteFolder',
  });
  await assert.rejects(
    () => deleteAccountData({ api, accessToken: 'tok', userId: 'u' }),
    (err) => {
      assert.ok(err instanceof AccountError);
      assert.equal(err.step, 'folders');
      assert.equal(err.message, ACCOUNT_MESSAGES.folders);
      assert.deepEqual(err.deleted, { comments: 2, folders: 0, profile: false });
      return true;
    },
  );
  // 실패한 뒤에는 프로필을 건드리지 않는다(로그아웃하지 않고 다시 시도할 수 있게)
  assert.ok(!api.calls.some((call) => call.startsWith('deleteProfile')));
});

test('프로필 행이 이미 없으면 false 로 두고 끝난다', async () => {
  const api = makeApi({ comments: [], folders: [], profileResult: false });
  const result = await deleteAccountData({ api, accessToken: 'tok', userId: 'u' });
  assert.equal(result.profile, false);
  assert.equal(result.comments, 0);
  assert.equal(result.folders, 0);
});

test('기기에 남은 사본(폴더·닉네임)을 지운다', () => {
  const store = new Map(LOCAL_KEYS_TO_CLEAR.map((key) => [key, 'x']));
  const storage = {
    removeItem: (key) => store.delete(key),
  };
  const cleared = clearLocalAccountData(storage);
  assert.deepEqual(cleared, LOCAL_KEYS_TO_CLEAR);
  assert.equal(store.size, 0);
});

test('저장소가 막혀 있어도 삭제 자체를 실패시키지 않는다', () => {
  const storage = {
    removeItem() {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(clearLocalAccountData(storage), []);
});
