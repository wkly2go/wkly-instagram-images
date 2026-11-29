-- 2026-11-29 ① AI 화이트보드 연결: 프로젝트별 제한 · 보드 그림(미리보기) · 되돌리기 화면용 목록
--            ② Claude Console 실제 비용: 관리자용 열쇠를 금고에 넣으면 하루 네 번 비용 보고를 받아 둠
-- 지우는 문장 없음(확인 질문 없이 적용).

-- ① 연결 범위: project_ids 가 비어 있으면(null) 모든 보드, 있으면 그 프로젝트의 보드만
alter table private.board_ai_keys add column if not exists project_ids uuid[];
alter table public.project_boards add column if not exists preview_path text;
alter table public.project_boards add column if not exists preview_version int;
alter table public.project_boards add column if not exists preview_at timestamptz;

create or replace function public.board_ai_key_make(p_name text, p_write boolean, p_projects uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; k uuid; ps uuid[];
begin
  if not public.is_admin() then raise exception '관리자만 만들 수 있습니다.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_name, ''))) < 1 then raise exception '연결 이름을 적어 주세요.' using errcode = '22023'; end if;
  if (select count(*) from private.board_ai_keys where revoked_at is null) >= 10 then raise exception '연결은 10개까지 둘 수 있습니다. 안 쓰는 것을 거둔 뒤 만들어 주세요.' using errcode = '22023'; end if;
  select array_agg(p.id) into ps from public.projects p where p.id = any(coalesce(p_projects, '{}'::uuid[]));
  if coalesce(array_length(p_projects, 1), 0) > 0 and ps is null then raise exception '고른 프로젝트를 찾을 수 없습니다.' using errcode = '22023'; end if;
  t := 'wb_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into private.board_ai_keys (name, hash, can_write, created_by, project_ids)
  values (left(btrim(p_name), 40), encode(extensions.digest(t, 'sha256'), 'hex'), coalesce(p_write, true), auth.uid(), ps) returning id into k;
  return jsonb_build_object('id', k, 'token', t);
end $$;

create or replace function public.board_ai_keys()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'can_write', k.can_write, 'created_at', k.created_at,
      'created_by', coalesce(p.name, ''), 'last_used_at', k.last_used_at, 'calls', k.calls, 'revoked_at', k.revoked_at,
      'projects', (select coalesce(jsonb_agg(coalesce(j.code || ' ', '') || j.name order by j.code), '[]'::jsonb) from public.projects j where j.id = any(k.project_ids)),
      'scoped', k.project_ids is not null) order by k.revoked_at nulls first, k.created_at desc)
    from private.board_ai_keys k left join public.profiles p on p.id = k.created_by where k.revoked_at is null or k.revoked_at > now() - interval '30 days'), '[]'::jsonb) end
$$;

create or replace function public.board_ai_key_check(p_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  update private.board_ai_keys set last_used_at = now(), calls = calls + 1 where hash = p_hash and revoked_at is null
  returning id, name, can_write, project_ids into r;
  if not found then return null; end if;
  return jsonb_build_object('id', r.id, 'name', r.name, 'can_write', r.can_write, 'projects', to_jsonb(r.project_ids));
end $$;

-- 저장할 때도 범위를 한 번 더 확인 (서버 함수가 놓쳐도 DB 가 막음)
create or replace function public.board_ai_save(p_id uuid, p_scene jsonb, p_version int, p_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cur record; v int; nm text; ps uuid[]; h timestamptz := date_trunc('hour', now());
begin
  select name, project_ids into nm, ps from private.board_ai_keys where id = p_key and revoked_at is null and can_write;
  if nm is null then raise exception '쓰기 연결이 아닙니다.' using errcode = '42501'; end if;
  select version, scene, project_id into cur from public.project_boards where id = p_id for update;
  if not found then raise exception '보드를 찾을 수 없습니다.' using errcode = '22023'; end if;
  if ps is not null and (cur.project_id is null or not cur.project_id = any(ps)) then raise exception '이 연결이 볼 수 없는 보드입니다.' using errcode = '42501'; end if;
  if cur.version <> p_version then return jsonb_build_object('ok', false, 'version', cur.version); end if;
  insert into private.board_ai_backups (board_id, slot, hour, version, scene, key_id)
  values (p_id, (extract(epoch from h)::bigint / 3600 % 8)::int, h, cur.version, cur.scene, p_key)
  on conflict (board_id, slot) do update set hour = excluded.hour, version = excluded.version, scene = excluded.scene, key_id = excluded.key_id
    where private.board_ai_backups.hour < excluded.hour;
  update public.project_boards set scene = p_scene, version = version + 1, updated_by = null, guest_editor = left('AI · ' || nm, 60), updated_at = now()
   where id = p_id returning version into v;
  return jsonb_build_object('ok', true, 'version', v);
end $$;

-- 되돌리기 화면: AI 가 고친 적 있는 보드와 남아 있는 사본
create or replace function public.board_ai_backup_list()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(x order by x->>'last' desc) from (
      select jsonb_build_object('board', b.id, 'title', b.title, 'project', coalesce((select coalesce(j.code || ' ', '') || j.name from public.projects j where j.id = b.project_id), '공통'),
        'version', b.version, 'last', max(k.hour),
        'copies', jsonb_agg(jsonb_build_object('hour', k.hour, 'version', k.version, 'elements', jsonb_array_length(coalesce(k.scene->'elements', '[]'::jsonb)),
          'by', coalesce((select n.name from private.board_ai_keys n where n.id = k.key_id), '')) order by k.hour desc)) x
      from private.board_ai_backups k join public.project_boards b on b.id = k.board_id group by b.id, b.title, b.project_id, b.version) q), '[]'::jsonb) end
$$;

-- 편집기가 올린 보드 그림 자리 기록 (AI 에게 보여 줄 그림)
create or replace function public.board_preview_set(p_id uuid, p_path text, p_version int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if p_path is null or p_path !~ ('^' || p_id::text || '/preview-[0-9a-z]+\.(jpg|png)$') then raise exception '그림 경로가 맞지 않습니다.' using errcode = '22023'; end if;
  update public.project_boards set preview_path = p_path, preview_version = p_version, preview_at = now()
   where id = p_id and coalesce(preview_version, -1) <= p_version;
end $$;

revoke all on function public.board_ai_key_make(text, boolean, uuid[]), public.board_ai_backup_list(), public.board_preview_set(uuid, text, int) from public, anon;
grant execute on function public.board_ai_key_make(text, boolean, uuid[]), public.board_ai_backup_list(), public.board_preview_set(uuid, text, int) to authenticated;
revoke all on function public.board_ai_key_check(text), public.board_ai_save(uuid, jsonb, int, uuid) from public, anon, authenticated;
grant execute on function public.board_ai_key_check(text), public.board_ai_save(uuid, jsonb, int, uuid) to service_role;

-- ② Claude Console 실제 비용 (Admin API cost_report · 금액은 센트 단위 글자)
create or replace function private.anthropic_cost_sync()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  k text; r record; body jsonb; b jsonb; x jsonb; page text; n int := 0; tries int;
  m0 timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  p0 timestamptz := (date_trunc('month', now() at time zone 'utc') - interval '1 month') at time zone 'utc';
  days jsonb := '{}'::jsonb; d text; cents numeric; url text; res jsonb;
  cur numeric := 0; prev numeric := 0; err text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'ANTHROPIC_ADMIN_KEY';
  if k is null or k !~ '^sk-ant-admin' then return jsonb_build_object('ok', false, 'error', '열쇠 없음'); end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '25');
  begin
    for tries in 1..6 loop
      url := 'https://api.anthropic.com/v1/organizations/cost_report?starting_at=' || to_char(p0 at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') || '&limit=31' || coalesce('&page=' || page, '');
      select * into r from extensions.http(('GET', url, array[extensions.http_header('x-api-key', k), extensions.http_header('anthropic-version', '2023-06-01'), extensions.http_header('user-agent', 'wkly-intranet/1.0')], null, null)::extensions.http_request);
      if r.status <> 200 then err := 'Console 응답 ' || r.status || ' ' || left(coalesce(r.content::jsonb #>> '{error,message}', ''), 160); exit; end if;
      body := r.content::jsonb;
      for b in select * from jsonb_array_elements(coalesce(body->'data', '[]'::jsonb)) loop
        d := left(b->>'starting_at', 10); cents := 0;
        for x in select * from jsonb_array_elements(coalesce(b->'results', '[]'::jsonb)) loop
          cents := cents + coalesce(nullif(x->>'amount', '')::numeric, 0);
        end loop;
        days := days || jsonb_build_object(d, coalesce((days->>d)::numeric, 0) + round(cents / 100.0, 4));
        n := n + 1;
      end loop;
      exit when not coalesce((body->>'has_more')::boolean, false) or body->>'next_page' is null;
      page := body->>'next_page';
    end loop;
  exception when others then err := left(sqlerrm, 200);
  end;
  if err is not null then
    res := coalesce((select value from public.app_settings where key = 'anthropic_console_cost'), '{}'::jsonb) || jsonb_build_object('ok', false, 'error', err, 'tried_at', now());
  else
    select coalesce(sum(value::numeric) filter (where key::date >= (m0 at time zone 'utc')::date), 0), coalesce(sum(value::numeric) filter (where key::date < (m0 at time zone 'utc')::date), 0)
      into cur, prev from jsonb_each_text(days);
    res := jsonb_build_object('ok', true, 'synced_at', now(), 'month', to_char(m0 at time zone 'utc', 'YYYY-MM'), 'month_usd', round(cur, 2), 'prev_month_usd', round(prev, 2), 'buckets', n,
      'days', (select coalesce(jsonb_agg(jsonb_build_object('day', key, 'usd', round(value::numeric, 2)) order by key), '[]'::jsonb) from jsonb_each_text(days)));
  end if;
  insert into public.app_settings (key, value, updated_at) values ('anthropic_console_cost', res, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return res - 'days';
end $$;

-- 관리자: 열쇠 넣기(넣자마자 한 번 받아 봄) · 지금 다시 받기 · 상태
create or replace function public.anthropic_admin_key_set(p_value text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid; val text := btrim(coalesce(p_value, ''));
begin
  if not public.is_admin() then raise exception '관리자만 넣을 수 있습니다.' using errcode = '42501'; end if;
  if val !~ '^sk-ant-admin[0-9A-Za-z_-]{20,300}$' then raise exception '관리자용 열쇠(sk-ant-admin 으로 시작)가 아닙니다. 일반 API 열쇠는 넣지 마세요.' using errcode = '22023'; end if;
  select id into v_id from vault.secrets where name = 'ANTHROPIC_ADMIN_KEY';
  if v_id is null then perform vault.create_secret(val, 'ANTHROPIC_ADMIN_KEY', 'Claude Console 관리자용 열쇠 (비용 보고 읽기에만 씀)');
  else perform vault.update_secret(v_id, val); end if;
  insert into public.app_settings (key, value, updated_at) values ('anthropic_admin_key_info', jsonb_build_object('set_at', now(), 'set_by', auth.uid()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return private.anthropic_cost_sync();
end $$;
create or replace function public.anthropic_cost_refresh()
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 쓸 수 있습니다.' using errcode = '42501'; end if;
  return private.anthropic_cost_sync();
end $$;
create or replace function public.anthropic_console_cost()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.is_admin() then null else jsonb_build_object(
    'has_key', exists(select 1 from vault.secrets where name = 'ANTHROPIC_ADMIN_KEY'),
    'key_set_at', (select value->>'set_at' from public.app_settings where key = 'anthropic_admin_key_info'),
    'cost', (select value from public.app_settings where key = 'anthropic_console_cost')) end
$$;
revoke all on function public.anthropic_admin_key_set(text), public.anthropic_cost_refresh(), public.anthropic_console_cost() from public, anon;
grant execute on function public.anthropic_admin_key_set(text), public.anthropic_cost_refresh(), public.anthropic_console_cost() to authenticated;
revoke all on function private.anthropic_cost_sync() from public, anon, authenticated;

select cron.schedule('anthropic_cost_sync', '19 0,6,12,18 * * *', $c$select private.anthropic_cost_sync()$c$);
notify pgrst, 'reload schema';

-- Board picture on request: the AI connector sets preview_want, an open editor renders and uploads, the connector reads it back.
alter table public.project_boards add column if not exists preview_want jsonb;
alter table public.project_boards add column if not exists preview_page text;
create or replace function public.board_preview_put(p_id uuid, p_path text, p_version int, p_page text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if p_path is null or p_path !~ ('^' || p_id::text || '/preview-[0-9a-z]+\.jpg$') then raise exception '그림 경로가 맞지 않습니다.' using errcode = '22023'; end if;
  update public.project_boards set preview_path = p_path, preview_version = p_version, preview_at = now(), preview_page = nullif(left(coalesce(p_page, ''), 80), '')
   where id = p_id;
end $$;
revoke all on function public.board_preview_put(uuid, text, int, text) from public, anon;
grant execute on function public.board_preview_put(uuid, text, int, text) to authenticated;
notify pgrst, 'reload schema';
