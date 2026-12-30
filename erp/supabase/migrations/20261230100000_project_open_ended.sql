-- 2026-12-30 대표 '자동으로 메일을 프로젝트에 가져오고 인트라넷과 구글 드라이브 연동을 시켜' 와 함께 한 인트라넷 개선 — 프로젝트 끝나는 날.
-- 진행 프로젝트에 종료일이 비어 있어 마감 점검 · 지연 표시가 날짜로 움직이지 못했다.
-- 끝나는 날은 화면이 있는 자료로 제안하고 사람이 확인한다(여기서 종료일을 채우지 않음).
-- 계속하는 일(채널 운영 · 제휴처럼 끝나는 날이 없는 것)은 사람이 한 번 표시하면 다시 묻지 않는다.
-- 권한: 새 칸은 projects 의 기존 정책(활성 팀원 읽기 · 고치기, 손님 없음)을 그대로 따른다.
-- 다른 긴 작업이 projects 를 잡고 있으면 기다리지 않고 멈춤(기다리는 동안 앱의 프로젝트 읽기가 모두 막힘) — 멈추면 잠시 뒤 다시 적용
set local lock_timeout = '3s';
alter table public.projects add column if not exists open_ended boolean not null default false;
comment on column public.projects.open_ended is '끝나는 날이 없는 계속하는 일 — 종료일을 묻지 않음 (사람이 표시 · 2026-12-30)';
