-- 현장 사진 돌려 보기: 옆으로 누워 찍힌 사진을 보기 화면에서 돌려 놓으면 모두에게 그 방향으로 보임
-- (드라이브 원본은 건드리지 않음 · 파일 id 마다 각도만 기억)
create table if not exists public.field_file_turns (
  file_id text primary key check (file_id ~ '^[A-Za-z0-9_-]{10,80}$'),
  turn smallint not null default 0 check (turn in (0, 90, 180, 270)),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.field_file_turns enable row level security;
revoke all on public.field_file_turns from anon;
grant select, insert, update on public.field_file_turns to authenticated;
create policy field_file_turns_read on public.field_file_turns for select to authenticated using ((select public.is_active_member()));
create policy field_file_turns_add on public.field_file_turns for insert to authenticated with check ((select public.is_active_member()));
create policy field_file_turns_set on public.field_file_turns for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
