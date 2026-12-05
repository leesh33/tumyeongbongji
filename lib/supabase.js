// Supabase REST(/rest/v1) 얇은 클라이언트. SDK 없이 fetch만 쓴다.
// 테이블: tumyeongbongji_feedback(제안·제보), tumyeongbongji_comments(제품별 댓글)
// - 게시판(feedback): 로그인 없이도 SELECT·INSERT (익명 허용)
// - 댓글(comments): 목록은 누구나, 작성·삭제는 로그인한 본인만
//   (Authorization: Bearer <user_access_token> 를 실어 보내고 RLS가 auth.uid()를 검사한다)
import { SUPABASE } from '../config.js';

/** 화면에 그대로 보여 줄 수 있는 한국어 메시지를 가진 오류 */
export class BoardError extends Error {
  constructor(kind, message, { status = 0, detail = '' } = {}) {
    super(message);
    this.name = 'BoardError';
    this.kind = kind; // network | timeout | auth | validation | server | response
    this.status = status;
    this.detail = detail;
  }
}

const MESSAGES = {
  network: '인터넷 연결이 불안정해요. 연결을 확인하고 다시 시도해 주세요.',
  timeout: '서버 응답이 늦어지고 있어요. 잠시 뒤 다시 시도해 주세요.',
  auth: '지금은 서버가 글을 받지 못했어요. 잠시 뒤 다시 시도해 주세요.',
  validation: '입력한 내용이 서버 규칙에 맞지 않아요. 글자 수를 확인해 주세요.',
  server: '서버에 잠시 문제가 생겼어요. 조금 뒤 다시 시도해 주세요.',
  response: '서버 응답을 읽지 못했어요. 새로고침한 뒤 다시 시도해 주세요.',
  login: '기명 댓글은 로그인한 뒤에 남길 수 있어요. 로그인해 주세요.',
  session: '로그인 정보가 만료됐어요. 다시 로그인해 주세요.',
  admin: '관리자 계정으로 로그인해야 할 수 있어요.',
  folderLogin: '내 폴더는 로그인한 뒤에 계정에 담을 수 있어요. 로그인해 주세요.',
};

export function friendlyMessage(err) {
  if (err instanceof BoardError && err.message) return err.message;
  return '알 수 없는 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.';
}

function errorFromResponse(status, data) {
  const detail = String(data?.message ?? data?.error_description ?? '');
  const options = { status, detail };
  if (status === 401 || status === 403) return new BoardError('auth', MESSAGES.auth, options);
  // 등록 제보 RPC처럼 서버가 한국어 안내문을 돌려주면 그대로 보여 준다
  if (status === 400 && /[가-힣]/.test(detail)) return new BoardError('validation', detail, options);
  if (status === 400 || status === 409 || status === 422)
    return new BoardError('validation', MESSAGES.validation, options);
  if (status >= 500) return new BoardError('server', MESSAGES.server, options);
  return new BoardError('response', MESSAGES.response, options);
}

/**
 * @param {{url?:string, key?:string, fetchImpl?:Function, timeoutMs?:number, tables?:{feedback:string,comments:string,products:string}}} [options]
 */
export function createBoardApi(options = {}) {
  const url = String(options.url ?? SUPABASE.url).replace(/\/+$/, '');
  const key = options.key ?? SUPABASE.key;
  const tables = {
    feedback: options.tables?.feedback ?? SUPABASE.feedbackTable,
    comments: options.tables?.comments ?? SUPABASE.commentsTable,
    products: options.tables?.products ?? SUPABASE.productsTable,
    folders: options.tables?.folders ?? SUPABASE.foldersTable,
    folderItems: options.tables?.folderItems ?? SUPABASE.folderItemsTable,
    profiles: options.tables?.profiles ?? SUPABASE.profilesTable,
  };
  const timeoutMs = options.timeoutMs ?? 12000;
  const fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args));

  function headers(hasBody, accessToken, prefer) {
    const h = {
      apikey: key,
      // 로그인한 사용자의 토큰을 그대로 실어 RLS가 auth.uid()를 볼 수 있게 한다
      Authorization: `Bearer ${accessToken || key}`,
      Accept: 'application/json',
    };
    if (hasBody) h['Content-Type'] = 'application/json';
    if (prefer || hasBody) h.Prefer = prefer || 'return=representation';
    return h;
  }

  async function request(path, { method = 'GET', body, accessToken, prefer } = {}) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let res;
    try {
      res = await fetchImpl(`${url}/rest/v1/${path}`, {
        method,
        headers: headers(body != null, accessToken, prefer),
        body: body != null ? JSON.stringify(body) : undefined,
        signal: controller?.signal,
      });
    } catch (err) {
      if (timer) clearTimeout(timer);
      if (err?.name === 'AbortError') throw new BoardError('timeout', MESSAGES.timeout);
      throw new BoardError('network', MESSAGES.network, { detail: String(err?.message ?? err) });
    }
    if (timer) clearTimeout(timer);

    const text = typeof res.text === 'function' ? await res.text() : '';
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!res.ok) throw errorFromResponse(res.status, data);
    if (data == null && method !== 'GET') throw new BoardError('response', MESSAGES.response);
    return data;
  }

  /** RPC(/rest/v1/rpc/...) — tb_is_admin() 처럼 DB 함수를 부를 때 */
  async function callRpc(name, args, { accessToken } = {}) {
    const res = await request(`rpc/${name}`, { method: 'POST', body: args ?? {}, accessToken });
    return res;
  }

  /** 관리자 쓰기 요청은 로그인 토큰이 없으면 서버에 보내지 않는다 */
  function requireAdminToken(accessToken) {
    if (!accessToken) throw new BoardError('login', MESSAGES.admin);
  }

  const asRow = (data) => (Array.isArray(data) ? data[0] : data);

  /** 상품 행에서 앱이 쓰는 컬럼만 고른다 */
  const PRODUCT_COLUMNS =
    'item_no,id,name,brand,category,unit,weight,kcal,sodium,sugar,fat,carbs,protein,ingredients,bulk,note,alt_links,is_active,approval_status,reject_reason,submitted_by,contributor_name,submitted_at';

  return {
    /** 최신순 제안·제보 목록 */
    async listFeedback({ category = 'all', limit = 50 } = {}) {
      const query = new URLSearchParams();
      query.set('select', 'id,category,title,body,nickname,status,created_at');
      if (category && category !== 'all') query.set('category', `eq.${category}`);
      query.set('order', 'created_at.desc');
      query.set('limit', String(limit));
      const data = await request(`${tables.feedback}?${query.toString()}`);
      return Array.isArray(data) ? data : [];
    },

    /** 글 한 건 등록 (성공하면 저장된 행을 돌려준다) */
    async createFeedback(payload) {
      const data = await request(tables.feedback, {
        method: 'POST',
        body: {
          category: payload.category,
          title: payload.title,
          body: payload.body,
          nickname: payload.nickname,
        },
      });
      const row = asRow(data);
      if (!row?.id) throw new BoardError('response', MESSAGES.response);
      return row;
    },

    /** 제품 하나의 댓글 (오래된 순) — user_id 로 내 댓글에 삭제 버튼을 붙인다 */
    async listComments(productId, { limit = 100 } = {}) {
      const query = new URLSearchParams();
      query.set('select', 'id,product_id,nickname,body,user_id,created_at');
      query.set('product_id', `eq.${productId}`);
      query.set('order', 'created_at.asc');
      query.set('limit', String(limit));
      const data = await request(`${tables.comments}?${query.toString()}`);
      return Array.isArray(data) ? data : [];
    },

    /**
     * 제품별 댓글 수만 가볍게 센다(홈 목록의 '💬 3' 표시용).
     * 본문은 받지 않고 product_id 만 읽어 세며, PostgREST의 1,000행 제한에 맞춰
     * 1,000행씩 끊어 끝까지 읽는다. 돌려주는 값은 product_id → 댓글 수 Map.
     */
    async listCommentCounts({ pageSize = 1000 } = {}) {
      const counts = new Map();
      for (let offset = 0; ; offset += pageSize) {
        const query = new URLSearchParams();
        query.set('select', 'product_id');
        // 같은 값끼리 모아 읽어야 페이지를 넘겨도 빠지거나 겹치지 않는다
        query.set('order', 'product_id.asc');
        query.set('limit', String(pageSize));
        query.set('offset', String(offset));
        const data = await request(`${tables.comments}?${query.toString()}`);
        const rows = Array.isArray(data) ? data : [];
        for (const row of rows) {
          const productId = String(row?.product_id ?? '').trim();
          if (!productId) continue;
          counts.set(productId, (counts.get(productId) ?? 0) + 1);
        }
        if (rows.length < pageSize) break;
        if (offset > pageSize * 50) break; // 안전장치(5만 행)
      }
      return counts;
    },

    /**
     * 기명 댓글 등록. 로그인 사용자의 access token 이 없으면 보내지 않는다.
     * @param {{productId:string,nickname:string,body:string,userId:string}} payload
     * @param {{accessToken?:string}} [options]
     */
    async createComment(payload, { accessToken } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.login);
      if (!payload?.userId) throw new BoardError('validation', MESSAGES.session);
      const data = await request(tables.comments, {
        method: 'POST',
        accessToken,
        body: {
          product_id: payload.productId,
          nickname: payload.nickname,
          body: payload.body,
          user_id: payload.userId,
        },
      });
      const row = asRow(data);
      if (!row?.id) throw new BoardError('response', MESSAGES.response);
      return row;
    },

    /**
     * 내 댓글 삭제 (RLS가 본인 댓글만 지우게 한다).
     * 실제로 지워졌는지까지 확인해서 돌려준다.
     */
    async deleteComment(id, { accessToken } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.login);
      const commentId = String(id ?? '').trim();
      if (!commentId) throw new BoardError('validation', '지울 댓글을 찾지 못했어요. 새로고침해 주세요.');
      const data = await request(`${tables.comments}?id=eq.${encodeURIComponent(commentId)}&select=id`, {
        method: 'DELETE',
        accessToken,
        prefer: 'return=representation',
      });
      return Array.isArray(data) && data.length > 0;
    },

    /* ── 내 댓글 · 계정 삭제 ───────────────────────
       RLS가 본인 행만 보이게/지우게 한다. 토큰이 없으면 서버에 보내지 않는다. */

    /** 내가 쓴 댓글 전부 (계정 삭제 때 지울 목록) */
    async listMyComments({ accessToken, userId, limit = 1000 } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.login);
      const uid = String(userId ?? '').trim();
      if (!uid) throw new BoardError('validation', MESSAGES.session);
      const query = new URLSearchParams();
      query.set('select', 'id,product_id,created_at');
      query.set('user_id', `eq.${uid}`);
      query.set('order', 'created_at.asc');
      query.set('limit', String(limit));
      const data = await request(`${tables.comments}?${query.toString()}`, { accessToken });
      return Array.isArray(data) ? data : [];
    },

    /** 내 프로필(닉네임) 행 삭제 — 실제로 지워졌는지까지 확인한다 */
    async deleteMyProfile({ accessToken, userId } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.login);
      const uid = String(userId ?? '').trim();
      if (!uid) throw new BoardError('validation', MESSAGES.session);
      const data = await request(`${tables.profiles}?user_id=eq.${encodeURIComponent(uid)}&select=user_id`, {
        method: 'DELETE',
        accessToken,
        prefer: 'return=representation',
      });
      return Array.isArray(data) && data.length > 0;
    },

    /* ── 상품(아이템) ───────────────────────────────
       목록은 누구나(숨김 제외), 추가·수정·삭제는 관리자만. RLS가 최종 판단한다. */

    /**
     * 아이템 목록 (아이템 번호 오름차순).
     * PostgREST는 한 번에 1,000행까지만 돌려주므로(서버 max-rows)
     * 1,000행씩 끊어 끝까지 읽는다. 1,000종이 넘어도 빠지는 제품이 없게.
     */
    async fetchProducts({ includeInactive = false, accessToken, pageSize = 1000 } = {}) {
      const all = [];
      for (let offset = 0; ; offset += pageSize) {
        const query = new URLSearchParams();
        query.set('select', PRODUCT_COLUMNS);
        if (!includeInactive) query.set('is_active', 'eq.true');
        query.set('order', 'item_no.asc');
        query.set('limit', String(pageSize));
        query.set('offset', String(offset));
        const data = await request(`${tables.products}?${query.toString()}`, { accessToken });
        const rows = Array.isArray(data) ? data : [];
        all.push(...rows);
        if (rows.length < pageSize) break;
        if (offset > pageSize * 50) break; // 안전장치(5만 행)
      }
      return all;
    },

    /** 아이템 추가 — 저장된 행을 돌려준다 */
    async createProduct(row, { accessToken } = {}) {
      requireAdminToken(accessToken);
      if (!row?.id || !row?.name) throw new BoardError('validation', '새 아이템 정보가 올바르지 않아요.');
      const data = await request(tables.products, { method: 'POST', body: row, accessToken });
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('response', MESSAGES.response);
      return saved;
    },

    /** 아이템 수정 (item_no 기준) — 실제로 바뀐 행을 돌려준다 */
    async updateProduct(itemNo, patch, { accessToken } = {}) {
      requireAdminToken(accessToken);
      const no = Number(itemNo);
      if (!Number.isInteger(no) || no <= 0) throw new BoardError('validation', '수정할 아이템 번호를 찾지 못했어요.');
      const data = await request(
        `${tables.products}?item_no=eq.${no}&select=${PRODUCT_COLUMNS}`,
        { method: 'PATCH', body: patch, accessToken, prefer: 'return=representation' },
      );
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('auth', MESSAGES.admin);
      return saved;
    },

    /** 아이템 수정 (id 기준) — 승인 대기처럼 번호가 바뀌지 않은 행에 쓴다 */
    async updateProductById(id, patch, { accessToken } = {}) {
      requireAdminToken(accessToken);
      const productId = String(id ?? '').trim();
      if (!productId) throw new BoardError('validation', '수정할 아이템을 찾지 못했어요.');
      const body = { ...(patch ?? {}) };
      delete body.id;
      const data = await request(
        `${tables.products}?id=eq.${encodeURIComponent(productId)}&select=${PRODUCT_COLUMNS}`,
        { method: 'PATCH', body, accessToken, prefer: 'return=representation' },
      );
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('auth', MESSAGES.admin);
      return saved;
    },

    /** 아이템 삭제 (id 기준) */
    async deleteProductById(id, { accessToken } = {}) {
      requireAdminToken(accessToken);
      const productId = String(id ?? '').trim();
      if (!productId) throw new BoardError('validation', '지울 아이템을 찾지 못했어요.');
      const data = await request(
        `${tables.products}?id=eq.${encodeURIComponent(productId)}&select=item_no,id`,
        { method: 'DELETE', accessToken, prefer: 'return=representation' },
      );
      return Array.isArray(data) && data.length > 0;
    },

    /** 아이템 삭제 — 실제로 지워졌는지까지 확인한다 */
    async deleteProduct(itemNo, { accessToken } = {}) {
      requireAdminToken(accessToken);
      const no = Number(itemNo);
      if (!Number.isInteger(no) || no <= 0) throw new BoardError('validation', '지울 아이템 번호를 찾지 못했어요.');
      const data = await request(`${tables.products}?item_no=eq.${no}&select=item_no,id`, {
        method: 'DELETE',
        accessToken,
        prefer: 'return=representation',
      });
      return Array.isArray(data) && data.length > 0;
    },

    /**
     * 일반 유저 등록 제보 → 승인 대기(pending) 행.
     * DB 함수(tb_submit_pending_product)가 검증·도배 방지·pending 고정을 맡는다.
     * @param {object} payload buildSubmissionPayload()의 payload
     */
    async submitPendingProduct(payload, { accessToken } = {}) {
      if (!payload?.name) throw new BoardError('validation', '등록할 제품 정보가 올바르지 않아요.');
      const data = await callRpc('tb_submit_pending_product', { payload }, { accessToken });
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('response', MESSAGES.response);
      return saved;
    },

    /** 관리자 승인 → 전체 목록 공개 (item_no가 비어 있으면 DB가 다음 번호를 붙인다) */
    async approveProduct(id, { accessToken, itemNo = null } = {}) {
      requireAdminToken(accessToken);
      const productId = String(id ?? '').trim();
      if (!productId) throw new BoardError('validation', '승인할 제품을 찾지 못했어요.');
      const args = { p_id: productId };
      if (Number.isInteger(Number(itemNo)) && Number(itemNo) > 0) args.p_item_no = Number(itemNo);
      const data = await callRpc('tb_approve_product', args, { accessToken });
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('auth', MESSAGES.admin);
      return saved;
    },

    /**
     * 승인 대기 제품을 반려한다(공개하지 않고 큐에서 뺀다).
     * 행은 지우지 않고 approval_status만 rejected로 바꿔, 잘못 반려했을 때 되돌릴 수 있게 한다.
     * 사유는 선택이며 reject_reason에 남긴다(RLS가 비공개 목록에서 숨긴다).
     */
    async rejectProduct(id, { accessToken, reason = '' } = {}) {
      requireAdminToken(accessToken);
      const productId = String(id ?? '').trim();
      if (!productId) throw new BoardError('validation', '반려할 제품을 찾지 못했어요.');
      const text = String(reason ?? '').trim();
      const data = await request(
        `${tables.products}?id=eq.${encodeURIComponent(productId)}&select=${PRODUCT_COLUMNS}`,
        {
          method: 'PATCH',
          body: { approval_status: 'rejected', reject_reason: text || null },
          accessToken,
          prefer: 'return=representation',
        },
      );
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('auth', MESSAGES.admin);
      return saved;
    },

    /** 지금 로그인한 계정이 관리자인지 (DB의 tb_is_admin()) */
    async checkIsAdmin({ accessToken } = {}) {
      if (!accessToken) return false;
      const data = await callRpc('tb_is_admin', {}, { accessToken });
      return data === true || data === 'true';
    },

    /** 어드민 댓글 관리: 전체 댓글 최신순 */
    async fetchAllCommentsForAdmin({ accessToken, limit = 200 } = {}) {
      requireAdminToken(accessToken);
      const query = new URLSearchParams();
      query.set('select', 'id,product_id,nickname,body,user_id,created_at');
      query.set('order', 'created_at.desc');
      query.set('limit', String(limit));
      const data = await request(`${tables.comments}?${query.toString()}`, { accessToken });
      return Array.isArray(data) ? data : [];
    },

    /** 관리자 댓글 삭제 */
    async deleteCommentByAdmin(id, { accessToken } = {}) {
      requireAdminToken(accessToken);
      const commentId = String(id ?? '').trim();
      if (!commentId) throw new BoardError('validation', '지울 댓글을 찾지 못했어요. 새로고침해 주세요.');
      const data = await request(`${tables.comments}?id=eq.${encodeURIComponent(commentId)}&select=id`, {
        method: 'DELETE',
        accessToken,
        prefer: 'return=representation',
      });
      return Array.isArray(data) && data.length > 0;
    },

    /** 어드민 제보 관리: 전체 제안·제보 최신순 */
    async fetchAllFeedbackForAdmin({ accessToken, limit = 200 } = {}) {
      requireAdminToken(accessToken);
      const query = new URLSearchParams();
      query.set('select', 'id,category,title,body,nickname,status,created_at');
      query.set('order', 'created_at.desc');
      query.set('limit', String(limit));
      const data = await request(`${tables.feedback}?${query.toString()}`, { accessToken });
      return Array.isArray(data) ? data : [];
    },

    /** 제보 상태 변경 ('open' | 'done') */
    async updateFeedbackStatus(id, status, { accessToken } = {}) {
      requireAdminToken(accessToken);
      if (status !== 'open' && status !== 'done') {
        throw new BoardError('validation', '상태는 대기/완료 중 하나예요.');
      }
      const feedbackId = String(id ?? '').trim();
      if (!feedbackId) throw new BoardError('validation', '바꿀 글을 찾지 못했어요. 새로고침해 주세요.');
      const data = await request(
        `${tables.feedback}?id=eq.${encodeURIComponent(feedbackId)}&select=id,status`,
        { method: 'PATCH', body: { status }, accessToken, prefer: 'return=representation' },
      );
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('auth', MESSAGES.admin);
      return saved;
    },

    /* ── 내 폴더 ───────────────────────────────────
       로그인 사용자만 자기 폴더를 읽고 쓴다. user_id는 DB 기본값(auth.uid())이 채우고,
       RLS(auth.uid() = user_id)가 남의 폴더 접근을 막는다. 토큰이 없으면 보내지 않는다. */

    /** 내 폴더 목록 (정렬 순서 → 만든 순서) */
    async listFolders({ accessToken } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.folderLogin);
      const query = new URLSearchParams();
      query.set('select', 'id,name,emoji,color,sort_order,created_at,updated_at');
      query.set('order', 'sort_order.asc,created_at.asc');
      const data = await request(`${tables.folders}?${query.toString()}`, { accessToken });
      return Array.isArray(data) ? data : [];
    },

    /** 새 폴더 — 저장된 행을 돌려준다 */
    async createFolder({ name, emoji = null, color = null, sortOrder = 0 } = {}, { accessToken } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.folderLogin);
      const folderName = String(name ?? '').trim();
      if (!folderName) throw new BoardError('validation', '폴더 이름을 입력해 주세요.');
      const body = { name: folderName, sort_order: Number(sortOrder) || 0 };
      if (emoji) body.emoji = String(emoji).slice(0, 8);
      if (color) body.color = String(color).trim().slice(0, 24);
      const data = await request(tables.folders, { method: 'POST', body, accessToken });
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('response', MESSAGES.response);
      return saved;
    },

    /** 폴더 이름·정렬 순서 수정 — 실제로 바뀐 행을 돌려준다 */
    async renameFolder(id, patch = {}, { accessToken } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.folderLogin);
      const folderId = String(id ?? '').trim();
      if (!folderId) throw new BoardError('validation', '바꿀 폴더를 찾지 못했어요.');
      const body = {};
      if (patch.name != null) {
        const name = String(patch.name).trim();
        if (!name) throw new BoardError('validation', '폴더 이름을 입력해 주세요.');
        body.name = name;
      }
      if (patch.emoji != null) body.emoji = String(patch.emoji).slice(0, 8);
      if (patch.color != null) body.color = String(patch.color).trim().slice(0, 24);
      if (patch.sortOrder != null) body.sort_order = Number(patch.sortOrder) || 0;
      const data = await request(
        `${tables.folders}?id=eq.${encodeURIComponent(folderId)}&select=id,name,emoji,color,sort_order,created_at,updated_at`,
        { method: 'PATCH', body, accessToken, prefer: 'return=representation' },
      );
      const saved = asRow(data);
      if (!saved?.id) throw new BoardError('auth', MESSAGES.folderLogin);
      return saved;
    },

    /** 폴더 삭제 — 안에 담긴 제품도 함께 지워진다(on delete cascade) */
    async deleteFolder(id, { accessToken } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.folderLogin);
      const folderId = String(id ?? '').trim();
      if (!folderId) throw new BoardError('validation', '지울 폴더를 찾지 못했어요.');
      const data = await request(`${tables.folders}?id=eq.${encodeURIComponent(folderId)}&select=id`, {
        method: 'DELETE',
        accessToken,
        prefer: 'return=representation',
      });
      return Array.isArray(data) && data.length > 0;
    },

    /** 내 폴더에 담긴 제품 전부 (folder_id, product_id) */
    async listFolderItems({ accessToken, folderId = '' } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.folderLogin);
      const query = new URLSearchParams();
      query.set('select', 'folder_id,product_id,created_at');
      if (folderId) query.set('folder_id', `eq.${folderId}`);
      query.set('order', 'created_at.asc');
      query.set('limit', '2000');
      const data = await request(`${tables.folderItems}?${query.toString()}`, { accessToken });
      return Array.isArray(data) ? data : [];
    },

    /** 폴더에 제품 담기 — 이미 담겨 있으면 null(409 중복은 오류로 보지 않는다) */
    async addFolderItem({ folderId, productId } = {}, { accessToken } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.folderLogin);
      const fid = String(folderId ?? '').trim();
      const pid = String(productId ?? '').trim();
      if (!fid || !pid) throw new BoardError('validation', '담을 제품을 찾지 못했어요.');
      try {
        const data = await request(tables.folderItems, {
          method: 'POST',
          body: { folder_id: fid, product_id: pid },
          accessToken,
        });
        return asRow(data) ?? null;
      } catch (err) {
        if (err instanceof BoardError && err.status === 409) return null;
        throw err;
      }
    },

    /** 폴더에서 제품 빼기 — 실제로 빠졌는지까지 확인한다 */
    async removeFolderItem(folderId, productId, { accessToken } = {}) {
      if (!accessToken) throw new BoardError('login', MESSAGES.folderLogin);
      const fid = String(folderId ?? '').trim();
      const pid = String(productId ?? '').trim();
      if (!fid || !pid) throw new BoardError('validation', '뺄 제품을 찾지 못했어요.');
      const data = await request(
        `${tables.folderItems}?folder_id=eq.${encodeURIComponent(fid)}&product_id=eq.${encodeURIComponent(pid)}&select=id`,
        { method: 'DELETE', accessToken, prefer: 'return=representation' },
      );
      return Array.isArray(data) && data.length > 0;
    },

    /** 관리자 제보 삭제 */
    async deleteFeedbackByAdmin(id, { accessToken } = {}) {
      requireAdminToken(accessToken);
      const feedbackId = String(id ?? '').trim();
      if (!feedbackId) throw new BoardError('validation', '지울 글을 찾지 못했어요. 새로고침해 주세요.');
      const data = await request(`${tables.feedback}?id=eq.${encodeURIComponent(feedbackId)}&select=id`, {
        method: 'DELETE',
        accessToken,
        prefer: 'return=representation',
      });
      return Array.isArray(data) && data.length > 0;
    },
  };
}

export const boardApi = createBoardApi();
