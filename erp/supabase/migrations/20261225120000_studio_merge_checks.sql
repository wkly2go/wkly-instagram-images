-- 광고·콘텐츠 메뉴를 콘텐츠 제작실로 합침 (2026-12-25 대표 '광고 콘텐츠를 제작실과 합치고 겹치는 내용은 삭제해')
-- 실사용 확인 목록의 화면 이름과 주소만 새 자리로 고친다. 확인 결과(status · note)는 건드리지 않음
update public.usage_checks c
set path = v.path, steps = v.steps
from (values
  ('meta-ad', '/review?s=ads&tab=autopilot', E'콘텐츠 제작실 › 광고 › 자동 운영에서 월 · 하루 한도를 넣습니다.\n제작 › 광고 기획 · 소재에서 준비 완료한 캠페인의 ''메타에 광고로 올리기''를 누릅니다.'),
  ('naver-ad', '/review?s=ads&tab=autopilot', E'콘텐츠 제작실 › 광고 › 자동 운영 › ''네이버 검색광고 연결''에 열쇠와 고객 번호를 넣습니다.\n다음 날 아침 ''자동 운영'' 화면을 봅니다.'),
  ('video-edit', '/review?m=video', '콘텐츠 제작실 › 제작 › 촬영 영상 편집에서 촬영 폴더 · 틀 · 길이를 골라 요청합니다(맥 작업 처리기가 켜져 있어야 합니다).'),
  ('ad-shift', '/review?s=board&tab=summary', E'콘텐츠 제작실 › 대시보드 › 광고 요약을 엽니다.\n''최근 3일 크게 달라진 캠페인''이 있으면 펼칩니다.\n그 캠페인을 매체 관리 화면 숫자와 견줘 봅니다.'),
  ('post-board', '/review', E'마케팅 › 콘텐츠 제작실을 엽니다\n인스타그램 숫자 하나를 골라 앱에서 보이는 조회와 견줍니다\n게시물을 눌러 날짜별 숫자를 봅니다'),
  ('ad-plan', '/review?s=ads', E'콘텐츠 제작실 › 광고를 엽니다\n맨 위 광고 집행안의 총액과 기간을 봅니다\n승인을 누르고 창에서 다시 승인합니다'),
  ('ad-google-guard', '/review?s=ads&tab=autopilot', E'콘텐츠 제작실 › 광고 › 자동 운영에서 스크립트 복사를 누릅니다\n구글 애즈 › 도구 › 일괄 작업 › 스크립트에 새로 붙여 넣습니다\n권한을 허용하고 빈도를 매시간으로 정합니다')
) as v(key, path, steps)
where c.key = v.key;
