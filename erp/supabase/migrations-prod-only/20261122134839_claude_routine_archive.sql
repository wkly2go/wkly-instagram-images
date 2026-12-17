create table if not exists private.claude_routine_archive (
  trigger_id text primary key,
  name text not null,
  meta jsonb not null default '{}',
  prompt text not null,
  archived_at timestamptz not null default now()
);
comment on table private.claude_routine_archive is '2026-11-22 대표 지시로 지운 Claude 예약 작업(루틴) 지시문 원문 백업 · 관리자도 화면에서는 안 보임(서버만)';;

