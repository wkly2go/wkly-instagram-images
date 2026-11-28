-- 2026-11-28 대표 지시 'PC 연결 기능 개발 진행해 · 내가 자연어로 하는 모든 명령이 바로 반영되도록'.
-- PC bridge queue: the assistant (server) puts a request, the owner's PC program runs it and marks it done.
-- Results go back into the 1:1 chat as the owner's own message, so nothing sensitive is stored here.

create table if not exists public.pc_commands (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('screenshot', 'windows', 'chrome_tabs', 'list_dir', 'read_file', 'find_files', 'open', 'run')),
  args jsonb not null default '{}'::jsonb,
  status text not null default '대기' check (status in ('대기', '완료', '거절', '실패', '만료')),
  room_id uuid,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists pc_commands_owner_wait on public.pc_commands (owner_id, created_at) where status = '대기';
alter table public.pc_commands enable row level security;
drop policy if exists pc_commands_own on public.pc_commands;
create policy pc_commands_own on public.pc_commands for select to authenticated using (owner_id = (select auth.uid()));
revoke all on public.pc_commands from anon;
revoke insert, update, delete on public.pc_commands from authenticated;

-- The owner's PC program reports the outcome (only its own waiting requests).
create or replace function public.pc_command_finish(p_id uuid, p_status text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if p_status not in ('완료', '거절', '실패') then raise exception '알 수 없는 상태입니다.'; end if;
  update public.pc_commands set status = p_status, done_at = now()
   where id = p_id and owner_id = (select auth.uid()) and status = '대기';
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;
revoke all on function public.pc_command_finish(uuid, text) from public, anon;
grant execute on function public.pc_command_finish(uuid, text) to authenticated;

-- Requests nobody picked up (PC program closed) expire after 10 minutes; old rows are dropped after 7 days.
create or replace function private.pc_commands_sweep()
returns void language sql security definer set search_path = '' as $$
  update public.pc_commands set status = '만료', done_at = now() where status = '대기' and created_at < now() - interval '10 minutes';
  delete from public.pc_commands where created_at < now() - interval '7 days';
$$;
select cron.schedule('pc_commands_sweep', '13,43 * * * *', 'select private.pc_commands_sweep()');

-- The owner says it in the 1:1 chat ("허용해" · "거둬"): the server checks the owner's own last message, then records it.
create or replace function public.assistant_permission_grant(p_owner uuid, p_capability text, p_allow boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_capability not in ('agents', 'pc_view', 'pc_files', 'pc_control') then raise exception '알 수 없는 권한입니다.'; end if;
  insert into public.assistant_permissions (owner_id, capability, status, reason, decided_at)
  values (p_owner, p_capability, case when p_allow then '허용' else '거절' end, '대화에서 주인이 말함', now())
  on conflict (owner_id, capability) do update set status = excluded.status, reason = excluded.reason, decided_at = now();
  return jsonb_build_object('capability', p_capability, 'status', case when p_allow then '허용' else '거절' end);
end $$;
revoke all on function public.assistant_permission_grant(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.assistant_permission_grant(uuid, text, boolean) to service_role;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'pc_commands') then
    alter publication supabase_realtime add table public.pc_commands;
  end if;
end $$;
