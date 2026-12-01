-- 프로젝트 분류에 '설계' 추가 (2026-12-01 대표 지시 '설계도 만들어')
--  분류: 팝업 · 캠페인 · 콘텐츠 · 설계 · 기타. 기존 줄은 바꾸지 않는다.
alter table public.projects drop constraint if exists projects_category_check;
alter table public.projects add constraint projects_category_check
  check (category = any (array['팝업', '캠페인', '콘텐츠', '설계', '기타']));
