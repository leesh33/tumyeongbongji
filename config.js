// 앱 이름·카피를 한 곳에서 바꾼다. (index.html의 <title>은 빌드 시 이 값을 쓴다)
export const APP = {
  name: '속보이네',
  tagline: '과자 봉지를 투명하게 들여다보기',
  description:
    '나트륨은 라면 국물 국자로, 당류는 각설탕으로, 지방은 밥숟가락으로. 영양성분표를 눈에 보이는 단위로 바꿔 보여줍니다.',
  disclaimer:
    '본 이미지는 영양성분표를 바탕으로 환산해 구현한 참고용 이미지로, 특정 제품의 광고나 비하 의도는 없습니다.',
  dataNote:
    '영양정보는 각 제품의 공개 영양성분표를 참고해 정리했으며, 제조사 개정에 따라 실제와 다를 수 있습니다.',
  // 단위 환산 기준
  sodiumMgPerLadle: 220,
  sugarGPerCube: 3,
  fatGPerSpoon: 10,
};

// 제안·제보 게시판 / 제품별 댓글 저장소 (Supabase REST).
// 공개(publishable) 키이며, 테이블은 RLS로 anon의 SELECT·INSERT만 허용한다.
// 이 값은 브라우저에 그대로 실려 나가는 공개 키이므로 비밀값이 아니다.
export const SUPABASE = {
  url: 'https://nhdzexqkibotubfovbpa.supabase.co',
  key: 'sb_publishable_Q0Uf4DKkuZ2GenyB62j59g_udl3BwfI',
  feedbackTable: 'tumyeongbongji_feedback',
  commentsTable: 'tumyeongbongji_comments',
  productsTable: 'tumyeongbongji_products',
  // '내 폴더' — 로그인한 사용자만 자기 폴더를 읽고 쓴다(RLS)
  foldersTable: 'tumyeongbongji_folders',
  folderItemsTable: 'tumyeongbongji_folder_items',
  // 소셜 로그인 프로필(닉네임) — 계정 삭제 때 본인 행을 지운다(RLS)
  profilesTable: 'tumyeongbongji_profiles',
};
