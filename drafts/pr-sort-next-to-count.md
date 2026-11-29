## 무엇을

- 홈 `정렬` 버튼을 카테고리 아래 도구 줄에서 **목록 헤더의 결과 개수(`92개`) 바로 옆**으로 옮겼습니다. (`인기 간식 … 92개 [↑↓ 기본순]`)
- 정렬 버튼이 빠진 `#home-tools` 줄은 활성 필터 태그(`해태 ✕`)와 `초기화`만 남기고, **켜진 필터가 없으면 줄째로 숨깁니다**(`.list-tools[hidden]{display:none}`). 그만큼 목록이 위로 올라옵니다.
- 정렬이 기본순이 아니면 헤더의 알약이 먹색으로 켜지고 라벨이 `나트륨 높은순`처럼 지금 기준을 그대로 보여 줍니다.

## 구현

- `renderHomeFeed()`: `.section-head` 오른쪽에 `.section-count`(`N개`) → `.sort-open`(27px 알약) 순서로 그리고, 클릭은 같은 곳에서 묶습니다(검색 입력 재렌더에도 유지).
- `homeToolsHtml()`: 태그가 없으면 빈 문자열 → `#hidden`으로 줄 자체를 숨김. `renderHomeTools()`도 같이 `hidden`을 맞춥니다.
- `styles.css`: `.tool` → `.sort-open`(27px·11.5px·먹색 `on`), `.section-head`를 `align-items:center`+`gap`으로, 제목은 말줄임, `.section-count`는 흰 배경 없이 옅은 글자.
- 초기화 동작(필터+정렬 모두 기본으로)과 상세 다녀오기 상태 유지는 그대로입니다.

## 검증

- `node --test` **226/226**.
- `tools/verify_filtersort.py`에 배치 검증 추가(정렬이 헤더 안 / `92개` 바로 옆 gap 8px·같은 줄 / 도구 줄에 없음 / 필터 없을 때 태그 줄 `display:none`·높이 0 / 필터 켜면 태그 줄 보임 / 초기화하면 다시 숨김) + 320·390·414px 헤더 한 줄·제목·개수·버튼 잘림 없음·가로 넘침 0.
- `LOCAL_ROOT=<repo>` 배포 전 **70/70 PASS**, 콘솔·페이지·네트워크 오류 0. 병합 후 라이브 `https://sokboyne.vercel.app` 390×844 재검증.
- 캡처: `verification/tumyeongbongji/filtersort-{local,live}-{01-home,03-brand-filter,05-sorted,10-width-*}.png`
