-- AI whiteboard connector (2026-11-29 · 대표 지시 '클로드와 쳇지피티가 인트라넷의 화이트보드를 연결해서 직접 조작 … 가능하게 만들어')
--  - 서버 함수 board-mcp 가 쓰는 연결 열쇠 · 저장 · 되돌릴 사본. 열쇠는 관리자가 만들고 한 번만 보임(지문만 저장).
--  - 열쇠 하나 = AI 앱 하나의 연결. 읽기 전용 / 읽기 · 쓰기. 거두면 바로 끊김.
create table if not exists private.board_ai_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  hash text not null unique,
  can_write boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  calls int not null default 0,
  revoked_at timestamptz
);
-- AI 가 고치기 전 보드 사본: 보드마다 시간대 8칸을 돌려 씀(늘 최근 8시간대만 남음)
create table if not exists private.board_ai_backups (
  board_id uuid not null references public.project_boards(id) on delete cascade,
  slot int not null,
  hour timestamptz not null,
  version int not null,
  scene jsonb not null,
  key_id uuid,
  primary key (board_id, slot)
);

create or replace function public.board_ai_key_create(p_name text, p_write boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; k uuid;
begin
  if not public.is_admin() then raise exception '관리자만 만들 수 있습니다.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_name, ''))) < 1 then raise exception '연결 이름을 적어 주세요.' using errcode = '22023'; end if;
  if (select count(*) from private.board_ai_keys where revoked_at is null) >= 10 then raise exception '연결은 10개까지 둘 수 있습니다. 안 쓰는 것을 거둔 뒤 만들어 주세요.' using errcode = '22023'; end if;
  t := 'wb_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into private.board_ai_keys (name, hash, can_write, created_by)
  values (left(btrim(p_name), 40), encode(extensions.digest(t, 'sha256'), 'hex'), coalesce(p_write, true), auth.uid()) returning id into k;
  return jsonb_build_object('id', k, 'token', t);
end $$;

create or replace function public.board_ai_keys()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'can_write', k.can_write, 'created_at', k.created_at,
      'created_by', coalesce(p.name, ''), 'last_used_at', k.last_used_at, 'calls', k.calls, 'revoked_at', k.revoked_at) order by k.revoked_at nulls first, k.created_at desc)
    from private.board_ai_keys k left join public.profiles p on p.id = k.created_by where k.revoked_at is null or k.revoked_at > now() - interval '30 days'), '[]'::jsonb) end
$$;

create or replace function public.board_ai_key_revoke(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 거둘 수 있습니다.' using errcode = '42501'; end if;
  update private.board_ai_keys set revoked_at = now() where id = p_id and revoked_at is null;
end $$;

-- 서버 함수만: 열쇠 확인 (쓴 시각 · 횟수 기록)
create or replace function public.board_ai_key_check(p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  update private.board_ai_keys set last_used_at = now(), calls = calls + 1 where hash = p_hash and revoked_at is null
  returning id, name, can_write into r;
  if not found then return null; end if;
  return jsonb_build_object('id', r.id, 'name', r.name, 'can_write', r.can_write);
end $$;

create or replace function public.board_ai_key_owner(p_key uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select created_by from private.board_ai_keys where id = p_key
$$;

-- 서버 함수만: 버전이 맞을 때만 저장 · 그 시간대 첫 저장이면 고치기 전 그림을 사본으로
create or replace function public.board_ai_save(p_id uuid, p_scene jsonb, p_version int, p_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cur record; v int; nm text; h timestamptz := date_trunc('hour', now());
begin
  select name into nm from private.board_ai_keys where id = p_key and revoked_at is null and can_write;
  if nm is null then raise exception '쓰기 연결이 아닙니다.' using errcode = '42501'; end if;
  select version, scene into cur from public.project_boards where id = p_id for update;
  if not found then raise exception '보드를 찾을 수 없습니다.' using errcode = '22023'; end if;
  if cur.version <> p_version then return jsonb_build_object('ok', false, 'version', cur.version); end if;
  insert into private.board_ai_backups (board_id, slot, hour, version, scene, key_id)
  values (p_id, (extract(epoch from h)::bigint / 3600 % 8)::int, h, cur.version, cur.scene, p_key)
  on conflict (board_id, slot) do update set hour = excluded.hour, version = excluded.version, scene = excluded.scene, key_id = excluded.key_id
    where private.board_ai_backups.hour < excluded.hour;
  update public.project_boards set scene = p_scene, version = version + 1, updated_by = null, guest_editor = left('AI · ' || nm, 60), updated_at = now()
   where id = p_id returning version into v;
  return jsonb_build_object('ok', true, 'version', v);
end $$;

-- 관리자: 사본 목록 · 되돌리기 (되돌리기 전 지금 그림도 사본 칸에 남지 않으므로 버전만 올려 다른 화면이 다시 읽게 함)
create or replace function public.board_ai_backups(p_board uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('hour', b.hour, 'version', b.version, 'elements', jsonb_array_length(coalesce(b.scene->'elements', '[]'::jsonb))) order by b.hour desc)
    from private.board_ai_backups b where b.board_id = p_board), '[]'::jsonb) end
$$;
create or replace function public.board_ai_restore(p_board uuid, p_hour timestamptz)
returns int language plpgsql security definer set search_path = '' as $$
declare s jsonb; v int;
begin
  if not public.is_admin() then raise exception '관리자만 되돌릴 수 있습니다.' using errcode = '42501'; end if;
  select scene into s from private.board_ai_backups where board_id = p_board and hour = p_hour;
  if s is null then raise exception '그 시각의 사본이 없습니다.' using errcode = '22023'; end if;
  update public.project_boards set scene = s, version = version + 1, updated_by = auth.uid(), guest_editor = null, updated_at = now() where id = p_board returning version into v;
  return v;
end $$;

revoke all on function public.board_ai_key_create(text, boolean), public.board_ai_keys(), public.board_ai_key_revoke(uuid), public.board_ai_backups(uuid), public.board_ai_restore(uuid, timestamptz) from public, anon;
grant execute on function public.board_ai_key_create(text, boolean), public.board_ai_keys(), public.board_ai_key_revoke(uuid), public.board_ai_backups(uuid), public.board_ai_restore(uuid, timestamptz) to authenticated;
revoke all on function public.board_ai_key_check(text), public.board_ai_key_owner(uuid), public.board_ai_save(uuid, jsonb, int, uuid) from public, anon, authenticated;
grant execute on function public.board_ai_key_check(text), public.board_ai_key_owner(uuid), public.board_ai_save(uuid, jsonb, int, uuid) to service_role;
notify pgrst, 'reload schema';
