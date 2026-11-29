-- 속보이네 '내 폴더' — 여러 색으로 그룹핑하기 위한 color 칼럼 추가
-- 프로젝트: nhdzexqkibotubfovbpa (꼬리핀과 공유). 이 파일은 public.tumyeongbongji_folders 한 테이블만 만진다.
-- 반복 실행 안전(idempotent). 2026-11-30.

-- 색은 앱의 팔레트 키(coral·amber·olive·mint·sky·lavender·rose·slate)로 저장한다.
-- null 이면 앱이 아직 안 쓴 색을 순서대로 골라 채운다(색 칼럼 전에 만든 폴더).
alter table public.tumyeongbongji_folders add column if not exists color text;

alter table public.tumyeongbongji_folders drop constraint if exists tumyeongbongji_folders_color_key;
alter table public.tumyeongbongji_folders
  add constraint tumyeongbongji_folders_color_key
  check (
    color is null
    or color in ('coral', 'amber', 'olive', 'mint', 'sky', 'lavender', 'rose', 'slate')
  );

-- 칼럼이 생겼고 RLS·권한이 그대로인지 확인
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       (select count(*) from pg_policy p where p.polrelid = c.oid) as policies
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'tumyeongbongji_folders';

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'tumyeongbongji_folders'
order by ordinal_position;
