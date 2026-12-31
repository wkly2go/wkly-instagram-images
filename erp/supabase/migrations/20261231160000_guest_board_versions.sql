-- 외부인과 함께 쓰는 위클리 보드의 지난 모습 지키기 (2026-12-31 · 20261226150000 의 함수 셋을 이어 고침 · 개수 20 · 4MB · 90일은 그대로)
--  1) 팀원이 마지막으로 저장한 모습은 개수 · 크기로 줄일 때 지우지 않음 — 외부인이 저장을 되풀이해 팀원 것을 모두 밀어내지 못하게
--  2) 외부인이 이어서 저장하는 동안은 3분에 하나까지만 남김 ('절반 넘게 사라지면 바로'도 이때는 쉼)
--  3) 되돌리기: 요소 버전이 아주 크거나 정수가 아니어도 멈추지 않음

create or replace function private.board_versions_trim(p_item uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.board_versions v using (
    select id, row_number() over (order by id desc) n, sum(pg_column_size(data)) over (order by id desc) bytes from public.board_versions where item_id = p_item
  ) x where v.id = x.id and x.n > 1 and (x.n > 20 or x.bytes > 4000000)
    and v.id is distinct from (select max(k.id) from public.board_versions k where k.item_id = p_item and k.saved_by is not null);
  delete from public.board_versions where kept_at < now() - interval '90 days';
$$;
revoke all on function private.board_versions_trim(uuid) from public, anon, authenticated;

create or replace function private.board_keep_version() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_last timestamptz; v_note boolean := tg_table_name = 'board_notes'; v_live int; v_new int; v_name text; v_other boolean; v_force boolean; v_data jsonb; v_guest boolean := false;
begin
  v_force := coalesce(current_setting('app.board_keep', true), '') = '1';
  select max(kept_at) into v_last from public.board_versions where item_id = old.id;
  v_other := old.updated_by is distinct from new.updated_by;
  if v_note then
    v_live := jsonb_array_length(old.doc); v_new := jsonb_array_length(new.doc); v_data := old.doc;
  else
    v_live := public.board_live_count(old); v_new := public.board_live_count(new); v_data := old.scene;
    -- 외부인이 저장한 모습 (AI 연결이 저장한 것은 'AI · ' 로 시작)
    v_guest := old.updated_by is null and old.guest_editor is not null and old.guest_editor not like 'AI · %';
  end if;
  if v_live = 0 then return new; end if;
  -- 20분에 한 번 · 다른 사람이 이어받으면 3분 · 절반 넘게 사라지면 바로 (외부인이 저장한 모습이면 이것도 3분에 하나)
  if not (v_force or v_last is null or v_last < now() - interval '20 minutes' or (v_other and v_last < now() - interval '3 minutes')
    or (v_live >= 4 and v_new * 2 <= v_live and (not v_guest or v_last < now() - interval '3 minutes'))) then return new; end if;
  select p.name into v_name from public.profiles p where p.id = old.updated_by;
  if not v_note then v_name := coalesce(v_name, old.guest_editor); end if;
  insert into public.board_versions (kind, item_id, title, data, version, live, saved_by, saved_name, saved_at)
  values (case when v_note then 'note' else 'board' end, old.id, old.title, v_data, old.version, v_live, old.updated_by, v_name, old.updated_at);
  perform private.board_versions_trim(old.id);
  return new;
end $$;
revoke all on function private.board_keep_version() from public, anon, authenticated;

/** 요소 버전을 0 ~ 10억 사이 정수로 (없거나 수가 아니면 0) */
create or replace function private.board_el_version(e jsonb) returns bigint language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(e->'version') = 'number' then least(greatest(floor((e->>'version')::numeric), 0), 1000000000)::bigint else 0 end
$$;
revoke all on function private.board_el_version(jsonb) from public, anon, authenticated;

create or replace function public.board_version_restore(p_id bigint) returns int language plpgsql security definer set search_path = '' as $$
declare v public.board_versions; cur jsonb; els jsonb; v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint; out_v int;
begin
  if not coalesce(public.is_active_member(), false) then raise exception '팀원만 되돌릴 수 있습니다.' using errcode = '42501'; end if;
  select * into v from public.board_versions where id = p_id;
  if not found then raise exception '지난 모습을 찾을 수 없습니다. 오래되어 지워졌을 수 있습니다.' using errcode = '22023'; end if;
  perform set_config('app.board_keep', '1', true);
  if v.kind = 'note' then
    update public.board_notes set doc = v.data, title = coalesce(nullif(btrim(v.title), ''), title), version = version + 1, updated_by = auth.uid(), updated_at = now() where id = v.item_id returning version into out_v;
  else
    select scene into cur from public.project_boards where id = v.item_id for update;
    select coalesce(jsonb_agg(e order by o), '[]'::jsonb) into els from (
      select x.e || jsonb_build_object('version', greatest(private.board_el_version(x.e), private.board_el_version(c.e), 1) + case when c.e is null then 100000 else 1 end, 'versionNonce', floor(random() * 2000000000)::int + 1, 'updated', v_now) e, x.o
        from jsonb_array_elements(v.data->'elements') with ordinality x(e, o)
        -- 하루 넘게 열어 둔 화면에만 남은 '지움' 표시보다도 앞서게, 지금 없는 것은 크게 올림
        left join (select distinct on (k.e->>'id') k.e->>'id' id, k.e from jsonb_array_elements(coalesce(cur->'elements', '[]'::jsonb)) k(e) order by k.e->>'id') c on c.id = x.e->>'id'
      union all
      -- 그 뒤에 생긴 것은 지운 것으로
      select c.e || jsonb_build_object('isDeleted', true, 'version', greatest(private.board_el_version(c.e), 1) + 1, 'versionNonce', floor(random() * 2000000000)::int + 1, 'updated', v_now), 1000000 + c.o
        from jsonb_array_elements(coalesce(cur->'elements', '[]'::jsonb)) with ordinality c(e, o)
       where not exists (select 1 from jsonb_array_elements(v.data->'elements') x(e) where x.e->>'id' = c.e->>'id')
    ) t;
    update public.project_boards set scene = v.data || jsonb_build_object('elements', els, 'files', coalesce(cur->'files', '{}'::jsonb) || coalesce(v.data->'files', '{}'::jsonb)),
      version = version + 1, updated_by = auth.uid(), guest_editor = null, updated_at = now() where id = v.item_id returning version into out_v;
  end if;
  perform set_config('app.board_keep', '', true);
  if out_v is null then raise exception '지금은 지워진 것입니다. 휴지통에서 먼저 되살려 주세요.' using errcode = '22023'; end if;
  return out_v;
end $$;
revoke all on function public.board_version_restore(bigint) from public, anon;
grant execute on function public.board_version_restore(bigint) to authenticated;
