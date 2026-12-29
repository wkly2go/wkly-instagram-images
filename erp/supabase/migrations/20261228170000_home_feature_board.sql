-- 특집기사는 팝업 스케줄과 나눈 홈페이지 게시판(/feature)에 올림 (2026-12-28 대표 '홈페이지에 특집기사 형식으로 기존의 스케줄과 분리해줘')
alter table public.home_posts drop constraint if exists home_posts_board_check;
alter table public.home_posts add constraint home_posts_board_check check (board in ('feature', 'schedule', 'POPUP-ITEMS', 'trend', 'interview'));
