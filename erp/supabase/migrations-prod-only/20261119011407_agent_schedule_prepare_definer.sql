-- 예약(agent_schedules) 넣을 때 도는 트리거가 private.schedule_next 를 부르는데, 서버 함수(service_role)는 private 구역 권한이 없어
-- 'permission denied for schema private' 로 실패했다(비서 schedule_work 가 막힘 · 2026-11-17 수정 요청 c15c145f). 트리거 함수만 정의자 권한으로 돌린다.
alter function private.agent_schedule_prepare() security definer;;

