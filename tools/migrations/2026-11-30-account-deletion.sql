-- 속보이네: 앱 안에서 내 계정(데이터) 삭제 — App Store 심사 5.1.1(v)
-- 2026-11-30, Supabase SQL Editor 에서 실행 완료 (프로젝트 nhdzexqkibotubfovbpa — 꼬리핀과 공유).
-- 이 파일은 tumyeongbongji_* 테이블만 만진다. 반복 실행 안전(idempotent).
--
-- 무엇이 바뀌나
--   · tumyeongbongji_profiles: 로그인한 본인이 자기 프로필(닉네임) 행을 지울 수 있게 DELETE 권한·정책 추가.
--     (기존에는 select/insert/update 만 부여되어 있어 앱에서 프로필 행을 지울 수 없었다.)
--
-- 이미 허용되어 있던 것(이 파일은 건드리지 않음)
--   · tumyeongbongji_comments  → tb_comments_delete_own      (2026-11-27-auth-comments.sql)
--   · tumyeongbongji_folders   → tb_folders_delete_own       (2026-11-29-folders.sql)
--   · tumyeongbongji_folder_items → tb_folder_items_delete_own (2026-11-29-folders.sql)
--
-- 지우지 않는 것: auth.users 행.
--   속보이네와 꼬리핀(반려동물 지도 앱)이 같은 Supabase Auth 프로젝트를 함께 쓰기 때문에
--   auth 행을 지우면 그 사람의 꼬리핀 계정·데이터까지 사라진다. 그래서 앱은 '속보이네 계정'만 지우고,
--   로그인 수단(카카오·구글·애플)과 auth 행은 그대로 둔다. 완전 삭제는 개인정보처리방침 9번 문의처로 요청받는다.

grant delete on public.tumyeongbongji_profiles to authenticated;

drop policy if exists tb_profiles_delete_own on public.tumyeongbongji_profiles;
create policy tb_profiles_delete_own on public.tumyeongbongji_profiles
  for delete to authenticated using (auth.uid() = user_id);
