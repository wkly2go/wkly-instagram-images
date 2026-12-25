-- 외부 연결 (2026-12-25 대표 '클로드에서 mcp를 설치할때 외부싸이트에 자동으로 연결하는 방법을 우리 인트라넷에 넣어서')
--  화면에는 이름 · 상태 · 기능 이름만, 토큰은 금고에만. 서버 함수 connect 만 금고를 읽는다
create table if not exists public.connections (
  id uuid primary key default gen_random_uuid(),
  url text not null unique check (url ~ '^https://' and char_length(url) <= 500),
  name text not null check (char_length(name) between 1 and 80),
  tools jsonb not null default '[]'::jsonb check (jsonb_typeof(tools) = 'array'),
  error text check (char_length(error) <= 300),
  connected_by uuid references public.profiles (id) on delete set null,
  connected_at timestamptz not null default now(),
  checked_at timestamptz not null default now()
);
alter table public.connections enable row level security;
revoke all on public.connections from anon, authenticated;
grant select on public.connections to authenticated;
grant all on public.connections to service_role;
create policy connections_read on public.connections for select to authenticated using ((select public.is_admin()));

-- 로그인하러 간 사이의 한 번짜리 표 (15분)
create table if not exists private.connect_flows (state text primary key, flow jsonb not null, created_at timestamptz not null default now());
alter table private.connect_flows enable row level security;
revoke all on private.connect_flows from public, anon, authenticated;

create or replace function public.connect_flow_put(p_state text, p_flow jsonb)
returns void language sql security definer set search_path = '' as $$
  delete from private.connect_flows where created_at < now() - interval '15 minutes';
  insert into private.connect_flows (state, flow) values (p_state, p_flow);
$$;
create or replace function public.connect_flow_take(p_state text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  delete from private.connect_flows where state = p_state and created_at > now() - interval '15 minutes' returning flow into v;
  return v;
end $$;

create or replace function public.connect_secret_put(p_id uuid, p_secret text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text := 'CONNECT_' || p_id;
begin
  select id into v_id from vault.secrets where name = v_name;
  if v_id is null then perform vault.create_secret(p_secret, v_name, '외부 연결 (connect 함수)'); else perform vault.update_secret(v_id, p_secret); end if;
end $$;
create or replace function public.connect_secret_get(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', c.name, 'secret', s.decrypted_secret) from public.connections c join vault.decrypted_secrets s on s.name = 'CONNECT_' || c.id where c.id = p_id
$$;
create or replace function public.connect_save(p_url text, p_name text, p_by uuid, p_secret text, p_tools jsonb, p_error text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.connections as c (url, name, tools, error, connected_by) values (p_url, p_name, p_tools, p_error, p_by)
  on conflict (url) do update set name = excluded.name, error = excluded.error, checked_at = now(),
    tools = case when excluded.error is null then excluded.tools else c.tools end
  returning id into v_id;
  perform public.connect_secret_put(v_id, p_secret);
  return v_id;
end $$;
create or replace function public.connect_remove(p_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from vault.secrets where name = 'CONNECT_' || p_id;
  delete from public.connections where id = p_id;
$$;
revoke all on function public.connect_flow_put(text, jsonb), public.connect_flow_take(text), public.connect_secret_put(uuid, text), public.connect_secret_get(uuid), public.connect_save(text, text, uuid, text, jsonb, text), public.connect_remove(uuid) from public, anon, authenticated;
grant execute on function public.connect_flow_put(text, jsonb), public.connect_flow_take(text), public.connect_secret_put(uuid, text), public.connect_secret_get(uuid), public.connect_save(text, text, uuid, text, jsonb, text), public.connect_remove(uuid) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('connect-hub', '관리', 'PC', '관리자', '외부 연결에서 단추 하나로 이어지는지',
   E'관리자 전용 › 외부 연결을 엽니다.\nMetricool의 ''연결''을 누르고 열린 로그인 창에서 허용합니다.\n돌아온 화면에서 ''확인''을 누릅니다.\n빙 검색 통계의 ''연결''을 열고 열쇠를 복사한 뒤 ''붙여 넣고 연결''을 누릅니다.',
   '두 줄 모두 ''연결됨''이라고 보이고 Metricool 아래에 할 수 있는 일이 나옵니다.', '/connect', '2026-12-25', 1290)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
