-- 2026-11-28 대표 지시 '내비서에게 최대한 많은 권한을 주고 … 모든 권한을 내허락을 받고 가질 수 있도록 수정하고
-- 내비서가 직접 업무 지시를 내릴 수 있도록 만들어'.
-- Assistant powers: a capability is usable only after its owner allows it on screen (never by chat text).
--  agents     : instruct a Console (API) agent right now and get the result back in the 1:1 chat
--  pc_view    : look at the owner's PC screen / open windows / browser tabs   (PC program bridge)
--  pc_files   : read folders and files on the owner's PC                      (PC program bridge)
--  pc_control : open files, apps, addresses and run commands on the owner's PC (asks on the PC every time)

create table if not exists public.assistant_permissions (
  owner_id uuid not null references public.profiles (id) on delete cascade,
  capability text not null check (capability in ('agents', 'pc_view', 'pc_files', 'pc_control')),
  status text not null default '요청' check (status in ('요청', '허용', '거절')),
  reason text not null default '',
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  primary key (owner_id, capability)
);
alter table public.assistant_permissions enable row level security;
drop policy if exists assistant_permissions_own on public.assistant_permissions;
create policy assistant_permissions_own on public.assistant_permissions for select to authenticated using (owner_id = (select auth.uid()));
revoke all on public.assistant_permissions from anon;
revoke insert, update, delete on public.assistant_permissions from authenticated;

-- The assistant (server only) asks; the owner gets a notification and decides on screen.
create or replace function public.assistant_permission_request(p_owner uuid, p_capability text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  if p_capability not in ('agents', 'pc_view', 'pc_files', 'pc_control') then raise exception '알 수 없는 권한입니다.'; end if;
  select status into v_status from public.assistant_permissions where owner_id = p_owner and capability = p_capability;
  if v_status = '허용' then return jsonb_build_object('status', '허용'); end if;
  insert into public.assistant_permissions (owner_id, capability, status, reason, requested_at, decided_at)
  values (p_owner, p_capability, '요청', left(coalesce(p_reason, ''), 300), now(), null)
  on conflict (owner_id, capability) do update set status = '요청', reason = excluded.reason, requested_at = now(), decided_at = null;
  perform public.notify(p_owner, '시스템', '내 비서가 권한을 요청했습니다', left(coalesce(p_reason, ''), 200), '/my?assistant=permissions');
  return jsonb_build_object('status', '요청');
end $$;
revoke all on function public.assistant_permission_request(uuid, text, text) from public, anon, authenticated;
grant execute on function public.assistant_permission_request(uuid, text, text) to service_role;

-- Only the logged-in owner can allow or take back a capability of their own assistant.
create or replace function public.assistant_permission_decide(p_capability text, p_allow boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid());
begin
  if v_me is null or not public.is_active_member() then raise exception '로그인이 필요합니다.'; end if;
  if p_capability not in ('agents', 'pc_view', 'pc_files', 'pc_control') then raise exception '알 수 없는 권한입니다.'; end if;
  insert into public.assistant_permissions (owner_id, capability, status, decided_at)
  values (v_me, p_capability, case when p_allow then '허용' else '거절' end, now())
  on conflict (owner_id, capability) do update set status = excluded.status, decided_at = now();
  return jsonb_build_object('capability', p_capability, 'status', case when p_allow then '허용' else '거절' end);
end $$;
revoke all on function public.assistant_permission_decide(text, boolean) from public, anon;
grant execute on function public.assistant_permission_decide(text, boolean) to authenticated;

-- A run started by an assistant on its owner's instruction: what was asked and where to report back.
alter table public.api_agent_runs add column if not exists note text;
alter table public.api_agent_runs add column if not exists requested_by uuid references public.profiles (id) on delete set null;
alter table public.api_agent_runs add column if not exists reply_room uuid;
alter table public.api_agent_runs add column if not exists reply_as uuid;
