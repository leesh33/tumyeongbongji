-- 속보이네: 등록 대기(pending) 제품 — #/custom에서 올린 제품을 어드민 승인 후 공개
-- 2026-11-29 Supabase(프로젝트 nhdzexqkibotubfovbpa)에서 실행.
-- 꼬리핀과 같은 프로젝트를 쓰므로 tumyeongbongji_* / tb_* 만 건드린다. 여러 번 실행해도 안전(idempotent).
--
-- 흐름
--   관리자(#/custom)  → tumyeongbongji_products 에 approval_status='approved' 로 바로 등록 (기존 INSERT 정책 그대로)
--   일반 유저(#/custom) → tb_submit_pending_product() RPC 로 approval_status='pending' 등록 (공개 목록에는 안 보임)
--   관리자(#/admin)   → 승인 대기 목록에서 내용 수정 후 tb_approve_product() 로 공개

-- ─────────────────────────────────────────────────────────────
-- 1) 승인 상태·기여자 컬럼
-- ─────────────────────────────────────────────────────────────
alter table public.tumyeongbongji_products
  add column if not exists approval_status text not null default 'approved';
alter table public.tumyeongbongji_products
  add column if not exists submitted_by uuid references auth.users(id) on delete set null;
alter table public.tumyeongbongji_products
  add column if not exists contributor_name text not null default '';
alter table public.tumyeongbongji_products
  add column if not exists submitted_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.tumyeongbongji_products'::regclass
      and conname = 'tumyeongbongji_products_approval_status_check'
  ) then
    alter table public.tumyeongbongji_products
      add constraint tumyeongbongji_products_approval_status_check
      check (approval_status in ('approved', 'pending', 'rejected'));
  end if;
end $$;

-- 기존 92종은 모두 승인 상태
update public.tumyeongbongji_products
   set approval_status = 'approved'
 where approval_status is null or approval_status = '';

-- 승인 대기 조회가 빨라지도록
create index if not exists tumyeongbongji_products_approval_idx
  on public.tumyeongbongji_products (approval_status, created_at desc);

-- ─────────────────────────────────────────────────────────────
-- 2) RLS: 공개 목록은 '승인 + 노출' 행만, 관리자는 대기·숨김까지 전부
--    INSERT/UPDATE/DELETE 정책은 그대로 관리자(tb_is_admin())만
-- ─────────────────────────────────────────────────────────────
alter table public.tumyeongbongji_products enable row level security;

drop policy if exists tb_products_select_all on public.tumyeongbongji_products;
create policy tb_products_select_all on public.tumyeongbongji_products
  for select to anon, authenticated
  using ((is_active = true and approval_status = 'approved') or public.tb_is_admin());

-- ─────────────────────────────────────────────────────────────
-- 3) 일반 유저 등록 제보 → 승인 대기 행 (강제로 pending, 공개는 false)
--    · 이름/제조사/카테고리/단위/성분 범위·길이 검증
--    · 10분 내 대기 요청이 너무 많거나 같은 이름이 이미 접수되면 거절(도배 방지)
--    · 승인 상태·노출 여부는 인자로 바꿀 수 없다 (항상 pending, is_active=false)
-- ─────────────────────────────────────────────────────────────
create or replace function public.tb_submit_pending_product(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(payload->>'name', ''));
  v_brand text := btrim(coalesce(payload->>'brand', ''));
  v_category text := btrim(coalesce(payload->>'category', ''));
  v_unit text := btrim(coalesce(payload->>'unit', 'g'));
  v_weight numeric;
  v_kcal numeric;
  v_sodium numeric;
  v_sugar numeric;
  v_fat numeric;
  v_carbs numeric;
  v_protein numeric;
  v_note text := btrim(coalesce(payload->>'note', ''));
  v_nick text;
  v_ing jsonb := '[]'::jsonb;
  v_norm text;
  v_recent integer;
  v_id text;
  v_row record;
  num_text constant text := '^[0-9]+([.][0-9]+)?$';
begin
  v_weight := case when coalesce(payload->>'weight', '') ~ num_text then (payload->>'weight')::numeric end;
  v_kcal := case when coalesce(payload->>'kcal', '') ~ num_text then (payload->>'kcal')::numeric end;
  v_sodium := case when coalesce(payload->>'sodium', '') ~ num_text then (payload->>'sodium')::numeric end;
  v_sugar := case when coalesce(payload->>'sugar', '') ~ num_text then (payload->>'sugar')::numeric end;
  v_fat := case when coalesce(payload->>'fat', '') ~ num_text then (payload->>'fat')::numeric end;
  v_carbs := case when coalesce(payload->>'carbs', '') ~ num_text then (payload->>'carbs')::numeric end;
  v_protein := case when coalesce(payload->>'protein', '') ~ num_text then (payload->>'protein')::numeric end;

  if char_length(v_name) < 1 or char_length(v_name) > 40 then
    raise exception '제품명은 1~40자로 적어 주세요.';
  end if;
  if char_length(v_brand) > 20 then
    raise exception '제조사는 20자까지 적을 수 있어요.';
  end if;
  if v_category not in ('snack', 'drink', 'noodle', 'kids') then
    raise exception '제품 종류를 골라 주세요.';
  end if;
  if v_unit not in ('g', 'ml') then
    raise exception '단위는 g 또는 ml만 쓸 수 있어요.';
  end if;
  if v_weight is null or v_weight < 0.1 or v_weight > 100000 then
    raise exception '중량을 숫자로 적어 주세요.';
  end if;
  if v_kcal is null or v_kcal < 0 or v_kcal > 5000 then
    raise exception '열량을 숫자로 적어 주세요.';
  end if;
  if v_sodium is null or v_sodium < 0 or v_sodium > 20000 then
    raise exception '나트륨을 숫자로 적어 주세요.';
  end if;
  if v_sugar is null or v_sugar < 0 or v_sugar > 1000 then
    raise exception '당류를 숫자로 적어 주세요.';
  end if;
  if v_fat is null or v_fat < 0 or v_fat > 1000 then
    raise exception '지방을 숫자로 적어 주세요.';
  end if;
  if v_carbs is not null and (v_carbs < 0 or v_carbs > 1000) then
    raise exception '탄수화물은 0~1000g 사이로 적어 주세요.';
  end if;
  if v_protein is not null and (v_protein < 0 or v_protein > 1000) then
    raise exception '단백질은 0~1000g 사이로 적어 주세요.';
  end if;
  if char_length(v_note) > 80 then
    raise exception '한줄 설명은 80자까지 적을 수 있어요.';
  end if;

  -- 원재료: 문자열 배열만, 항목당 40자·최대 30개
  if jsonb_typeof(payload->'ingredients') = 'array' then
    select coalesce(jsonb_agg(to_jsonb(left(btrim(item), 40))), '[]'::jsonb)
      into v_ing
      from (
        select item
          from jsonb_array_elements_text(payload->'ingredients') as t(item)
         where btrim(item) <> ''
         limit 30
      ) s;
  end if;

  -- 기여자 이름: 로그인했으면 프로필 닉네임, 아니면 보낸 nickname
  v_nick := left(btrim(coalesce(payload->>'nickname', '')), 20);
  if auth.uid() is not null then
    select left(btrim(nickname), 20) into v_nick
      from public.tumyeongbongji_profiles
     where user_id = auth.uid()
       and btrim(nickname) <> '';
    if v_nick is null then
      v_nick := left(btrim(coalesce(payload->>'nickname', '')), 20);
    end if;
  end if;

  -- 도배 방지 ①: 10분 안에 들어온 승인 대기 요청이 25건을 넘으면 잠시 막는다
  select count(*) into v_recent
    from public.tumyeongbongji_products
   where approval_status = 'pending'
     and created_at > now() - interval '10 minutes';
  if v_recent >= 25 then
    raise exception '등록 요청이 잠깐 몰렸어요. 1~2분 뒤 다시 시도해 주세요.';
  end if;

  -- 도배 방지 ②: 같은 이름·제조사의 대기 요청이 24시간 안에 또 들어오면 거절
  v_norm := regexp_replace(lower(v_name), '[^0-9a-z가-힣]', '', 'g');
  if exists (
    select 1 from public.tumyeongbongji_products
     where approval_status = 'pending'
       and created_at > now() - interval '24 hours'
       and regexp_replace(lower(name), '[^0-9a-z가-힣]', '', 'g') = v_norm
       and regexp_replace(lower(brand), '[^0-9a-z가-힣]', '', 'g')
           = regexp_replace(lower(v_brand), '[^0-9a-z가-힣]', '', 'g')
  ) then
    raise exception '이미 접수된 등록 요청이 있어요. 어드민 확인을 기다려 주세요.';
  end if;

  v_id := 'sub-' || to_char(now() at time zone 'utc', 'YYMMDDHH24MISS')
          || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);

  insert into public.tumyeongbongji_products
    (id, name, brand, category, unit, weight, kcal, sodium, sugar, fat, carbs, protein,
     ingredients, bulk, note, alt_links, is_active,
     approval_status, submitted_by, contributor_name, submitted_at)
  values
    (v_id, v_name, v_brand, v_category, v_unit, v_weight, v_kcal, v_sodium, v_sugar, v_fat,
     coalesce(v_carbs, 0), coalesce(v_protein, 0),
     v_ing, '[]'::jsonb, v_note, '[]'::jsonb, false,
     'pending', auth.uid(), coalesce(v_nick, ''), now())
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'name', v_row.name,
    'approval_status', v_row.approval_status
  );
end $$;

revoke all on function public.tb_submit_pending_product(jsonb) from public;
grant execute on function public.tb_submit_pending_product(jsonb) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
-- 4) 관리자 승인 → 전체 목록 공개 (item_no 가 비어 있으면 다음 번호 채번)
-- ─────────────────────────────────────────────────────────────
create or replace function public.tb_approve_product(p_id text, p_item_no integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_no integer;
  v_row record;
begin
  if not public.tb_is_admin() then
    raise exception '관리자만 승인할 수 있어요.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_id), '') = '' then
    raise exception '승인할 제품을 찾지 못했어요.';
  end if;

  select coalesce(p_item_no, (select coalesce(max(item_no), 0) + 1 from public.tumyeongbongji_products))
    into v_no;
  if p_item_no is not null and exists (
    select 1 from public.tumyeongbongji_products
     where item_no = p_item_no and id <> btrim(p_id)
  ) then
    raise exception '이미 쓰는 아이템 번호예요. 다른 번호를 골라 주세요.';
  end if;

  update public.tumyeongbongji_products
     set approval_status = 'approved',
         is_active = true,
         item_no = coalesce(item_no, v_no),
         -- 공개되면 제보자 정보는 지운다(공개 SELECT로 닉네임이 새어 나가지 않게)
         submitted_by = null,
         contributor_name = '',
         updated_at = now()
   where id = btrim(p_id)
  returning * into v_row;

  if v_row.id is null then
    raise exception '승인할 제품을 찾지 못했어요.';
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'item_no', v_row.item_no,
    'approval_status', v_row.approval_status
  );
end $$;

revoke all on function public.tb_approve_product(text, integer) from public;
grant execute on function public.tb_approve_product(text, integer) to authenticated;

-- ─────────────────────────────────────────────────────────────
-- 5) 확인용 (실행 후 눈으로 볼 때)
-- ─────────────────────────────────────────────────────────────
-- select approval_status, count(*) from public.tumyeongbongji_products group by approval_status;
-- select id, name, brand, approval_status, is_active from public.tumyeongbongji_products where approval_status = 'pending';
