-- 속보이네 '내 폴더' — 로그인 사용자별 폴더와 담긴 제품
-- 프로젝트: nhdzexqkibotubfovbpa (꼬리핀과 공유). 이 파일은 tumyeongbongji_* 두 테이블만 만진다.
-- 반복 실행 안전(idempotent). 2026-11-29.

create table if not exists public.tumyeongbongji_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  emoji text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tumyeongbongji_folders_name_len check (char_length(btrim(name)) between 1 and 30),
  constraint tumyeongbongji_folders_emoji_len check (emoji is null or char_length(emoji) between 1 and 8)
);

-- 한 사용자 안에서 이름은 하나만(대소문자·앞뒤 공백 무시). 앱이 '이름 (2)'로 미리 비켜 간다.
create unique index if not exists tumyeongbongji_folders_user_name_key
  on public.tumyeongbongji_folders (user_id, lower(btrim(name)));

create index if not exists tumyeongbongji_folders_user_order_idx
  on public.tumyeongbongji_folders (user_id, sort_order, created_at);

create table if not exists public.tumyeongbongji_folder_items (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.tumyeongbongji_folders (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id text not null,
  created_at timestamptz not null default now(),
  constraint tumyeongbongji_folder_items_product_len check (char_length(product_id) between 1 and 80),
  constraint tumyeongbongji_folder_items_unique unique (folder_id, product_id)
);

create index if not exists tumyeongbongji_folder_items_user_idx
  on public.tumyeongbongji_folder_items (user_id);
create index if not exists tumyeongbongji_folder_items_folder_idx
  on public.tumyeongbongji_folder_items (folder_id);

-- 정책: 로그인한 본인 행만. 비로그인(anon)은 권한 자체를 주지 않는다(401).
alter table public.tumyeongbongji_folders enable row level security;
alter table public.tumyeongbongji_folder_items enable row level security;

revoke all on public.tumyeongbongji_folders from anon;
revoke all on public.tumyeongbongji_folder_items from anon;
grant select, insert, update, delete on public.tumyeongbongji_folders to authenticated;
grant select, insert, update, delete on public.tumyeongbongji_folder_items to authenticated;

drop policy if exists tb_folders_select_own on public.tumyeongbongji_folders;
create policy tb_folders_select_own on public.tumyeongbongji_folders
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists tb_folders_insert_own on public.tumyeongbongji_folders;
create policy tb_folders_insert_own on public.tumyeongbongji_folders
  for insert to authenticated with check (auth.uid() = user_id);

drop policy if exists tb_folders_update_own on public.tumyeongbongji_folders;
create policy tb_folders_update_own on public.tumyeongbongji_folders
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists tb_folders_delete_own on public.tumyeongbongji_folders;
create policy tb_folders_delete_own on public.tumyeongbongji_folders
  for delete to authenticated using (auth.uid() = user_id);

drop policy if exists tb_folder_items_select_own on public.tumyeongbongji_folder_items;
create policy tb_folder_items_select_own on public.tumyeongbongji_folder_items
  for select to authenticated using (auth.uid() = user_id);

-- 담을 때는 그 폴더도 내 것이어야 한다(남의 폴더 id에 붙이는 것 방지)
drop policy if exists tb_folder_items_insert_own on public.tumyeongbongji_folder_items;
create policy tb_folder_items_insert_own on public.tumyeongbongji_folder_items
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.tumyeongbongji_folders f
      where f.id = folder_id and f.user_id = auth.uid()
    )
  );

drop policy if exists tb_folder_items_update_own on public.tumyeongbongji_folder_items;
create policy tb_folder_items_update_own on public.tumyeongbongji_folder_items
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists tb_folder_items_delete_own on public.tumyeongbongji_folder_items;
create policy tb_folder_items_delete_own on public.tumyeongbongji_folder_items
  for delete to authenticated using (auth.uid() = user_id);

-- 폴더를 고치면 updated_at을 자동으로 갱신
create or replace function public.tb_folders_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists tb_folders_touch on public.tumyeongbongji_folders;
create trigger tb_folders_touch
  before update on public.tumyeongbongji_folders
  for each row execute function public.tb_folders_touch();

-- 확인: 두 테이블이 생겼고 RLS가 켜져 있는지
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       (select count(*) from pg_policy p where p.polrelid = c.oid) as policies
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('tumyeongbongji_folders', 'tumyeongbongji_folder_items')
order by c.relname;
