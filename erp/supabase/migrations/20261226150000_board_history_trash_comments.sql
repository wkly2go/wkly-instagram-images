-- 위클리 보드 완성도 (2026-12-26 대표 '위클리보드의 완성도를 켄바와 노션, 피그마와 같게 만들어')
-- ① 지난 모습(버전): 보드 · 노트가 바뀌기 전 모습을 저절로 남기고 되돌림  ② 휴지통: 지운 보드 · 노트를 30일 동안 되살림
-- ③ 보드 위 댓글: 자리를 찍어 남기고 답글 · 해결 · @이름 알림  ④ 보드 · 노트 글까지 찾기
-- 어디에서 저장하든(화면 · 협업방 손님 · AI 연결 · 피그마) 표 트리거가 남김. DB 가 넘치지 않게 개수 · 크기 · 날짜로 줄임.

-- ── ① 지난 모습 ──
create table if not exists public.board_versions (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('board', 'note')),
  item_id uuid not null,
  title text not null default '',
  data jsonb not null,
  version int not null,
  live int not null default 0,
  saved_by uuid,
  saved_name text,
  saved_at timestamptz not null,
  kept_at timestamptz not null default now()
);
create index if not exists board_versions_item_idx on public.board_versions (item_id, id desc);
alter table public.board_versions enable row level security;
drop policy if exists board_versions_select on public.board_versions;
create policy board_versions_select on public.board_versions for select to authenticated using ((select public.is_active_member()));
revoke all on table public.board_versions from anon, authenticated;
grant select on table public.board_versions to authenticated;

/** 한 보드 · 노트에 20개, 합쳐 4MB, 90일까지만 */
create or replace function private.board_versions_trim(p_item uuid) returns void language sql security definer set search_path = '' as $$
  delete from public.board_versions v using (
    select id, row_number() over (order by id desc) n, sum(pg_column_size(data)) over (order by id desc) bytes from public.board_versions where item_id = p_item
  ) x where v.id = x.id and x.n > 1 and (x.n > 20 or x.bytes > 4000000);
  delete from public.board_versions where kept_at < now() - interval '90 days';
$$;
revoke all on function private.board_versions_trim(uuid) from public, anon, authenticated;

create or replace function private.board_keep_version() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_last timestamptz; v_note boolean := tg_table_name = 'board_notes'; v_live int; v_new int; v_name text; v_other boolean; v_force boolean; v_data jsonb;
begin
  v_force := coalesce(current_setting('app.board_keep', true), '') = '1';
  select max(kept_at) into v_last from public.board_versions where item_id = old.id;
  v_other := old.updated_by is distinct from new.updated_by;
  if v_note then
    v_live := jsonb_array_length(old.doc); v_new := jsonb_array_length(new.doc); v_data := old.doc;
  else
    v_live := public.board_live_count(old); v_new := public.board_live_count(new); v_data := old.scene;
  end if;
  if v_live = 0 then return new; end if;
  -- 20분에 한 번 · 다른 사람이 이어받으면 3분 · 절반 넘게 사라지면 바로
  if not (v_force or v_last is null or v_last < now() - interval '20 minutes' or (v_other and v_last < now() - interval '3 minutes') or (v_live >= 4 and v_new * 2 <= v_live)) then return new; end if;
  select p.name into v_name from public.profiles p where p.id = old.updated_by;
  if not v_note then v_name := coalesce(v_name, old.guest_editor); end if;
  insert into public.board_versions (kind, item_id, title, data, version, live, saved_by, saved_name, saved_at)
  values (case when v_note then 'note' else 'board' end, old.id, old.title, v_data, old.version, v_live, old.updated_by, v_name, old.updated_at);
  perform private.board_versions_trim(old.id);
  return new;
end $$;
revoke all on function private.board_keep_version() from public, anon, authenticated;
drop trigger if exists board_keep_version on public.project_boards;
create trigger board_keep_version before update on public.project_boards for each row when (old.version is distinct from new.version) execute function private.board_keep_version();
drop trigger if exists board_note_keep_version on public.board_notes;
create trigger board_note_keep_version before update on public.board_notes for each row when (old.version is distinct from new.version) execute function private.board_keep_version();

-- 되돌리기: 지금 모습도 먼저 남김. 보드는 요소마다 버전을 올려, 열어 둔 다른 사람 화면과 합쳐져도 되돌린 모습이 이김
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
      select x.e || jsonb_build_object('version', greatest(coalesce((x.e->>'version')::int, 1), coalesce((c.e->>'version')::int, 0)) + case when c.e is null then 100000 else 1 end, 'versionNonce', floor(random() * 2000000000)::int + 1, 'updated', v_now) e, x.o
        from jsonb_array_elements(v.data->'elements') with ordinality x(e, o)
        -- 하루 넘게 열어 둔 화면에만 남은 '지움' 표시보다도 앞서게, 지금 없는 것은 크게 올림
        left join (select distinct on (k.e->>'id') k.e->>'id' id, k.e from jsonb_array_elements(coalesce(cur->'elements', '[]'::jsonb)) k(e) order by k.e->>'id') c on c.id = x.e->>'id'
      union all
      -- 그 뒤에 생긴 것은 지운 것으로
      select c.e || jsonb_build_object('isDeleted', true, 'version', coalesce((c.e->>'version')::int, 1) + 1, 'versionNonce', floor(random() * 2000000000)::int + 1, 'updated', v_now), 1000000 + c.o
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

-- ── ③ 댓글 (휴지통이 함께 담으므로 먼저) ──
create table if not exists public.board_comments (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.project_boards (id) on delete cascade,
  parent_id uuid references public.board_comments (id) on delete cascade,
  element_id text check (length(element_id) <= 80),
  x double precision not null default 0,
  y double precision not null default 0,
  body text not null check (length(btrim(body)) between 1 and 2000),
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists board_comments_board_idx on public.board_comments (board_id, created_at);
create index if not exists board_comments_parent_idx on public.board_comments (parent_id) where parent_id is not null;
alter table public.board_comments enable row level security;
drop policy if exists board_comments_select on public.board_comments;
drop policy if exists board_comments_insert on public.board_comments;
drop policy if exists board_comments_update on public.board_comments;
drop policy if exists board_comments_delete on public.board_comments;
create policy board_comments_select on public.board_comments for select to authenticated using ((select public.is_active_member()));
create policy board_comments_insert on public.board_comments for insert to authenticated with check ((select public.is_active_member()) and author_id = (select auth.uid()));
create policy board_comments_update on public.board_comments for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
create policy board_comments_delete on public.board_comments for delete to authenticated using ((select public.is_active_member()) and (author_id = (select auth.uid()) or (select public.is_admin())));
revoke all on table public.board_comments from anon, authenticated;
grant select, delete on table public.board_comments to authenticated;
grant insert (board_id, parent_id, element_id, x, y, body, author_id) on table public.board_comments to authenticated;
-- 고칠 수 있는 것은 자리와 해결 표시뿐(글은 지우고 다시 씀 — 남의 글을 바꾸지 못하게)
grant update (x, y, element_id, resolved_at, resolved_by) on table public.board_comments to authenticated;

create or replace function private.board_comment_notify() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_who text; v_board text; r record;
begin
  if coalesce(current_setting('app.board_restoring', true), '') = '1' then return null; end if;
  select coalesce(nullif(btrim(p.name), ''), '누군가') into v_who from public.profiles p where p.id = new.author_id;
  select b.title into v_board from public.project_boards b where b.id = new.board_id;
  for r in
    select p.id, strpos(new.body, '@' || p.name) > 0 as named from public.profiles p
     where p.active and not p.is_agent and p.id is distinct from new.author_id and btrim(p.name) <> ''
       and (strpos(new.body, '@' || p.name) > 0
            or (new.parent_id is not null and p.id in (select c.author_id from public.board_comments c where c.id = new.parent_id or c.parent_id = new.parent_id)))
  loop
    perform public.notify(r.id, '멘션', coalesce(v_who, '누군가') || case when r.named then '님이 언급했어요 · ' else '님의 답글 · ' end || coalesce(v_board, '위클리 보드'), left(new.body, 80), '/board?id=' || new.board_id || '&comment=' || coalesce(new.parent_id, new.id));
  end loop;
  return null;
end $$;
revoke all on function private.board_comment_notify() from public, anon, authenticated;
drop trigger if exists board_comment_notify on public.board_comments;
create trigger board_comment_notify after insert on public.board_comments for each row execute function private.board_comment_notify();

-- ── ② 휴지통: 지우는 순간의 내용을 통째로 옮겨 둠 → 목록 · AI 연결 · 협업방은 지운 것을 볼 일이 없음 ──
create table if not exists public.board_trash (
  id uuid primary key,
  kind text not null check (kind in ('board', 'note')),
  board_id uuid,
  project_id uuid,
  title text not null default '',
  data jsonb not null,
  notes jsonb not null default '[]'::jsonb,
  comments jsonb not null default '[]'::jsonb,
  removed_by uuid,
  removed_at timestamptz not null default now()
);
create index if not exists board_trash_at_idx on public.board_trash (removed_at desc);
alter table public.board_trash enable row level security;
drop policy if exists board_trash_select on public.board_trash;
create policy board_trash_select on public.board_trash for select to authenticated using ((select public.is_active_member()));
revoke all on table public.board_trash from anon, authenticated;
grant select (id, kind, board_id, project_id, title, removed_by, removed_at) on table public.board_trash to authenticated;

create or replace function private.board_to_trash() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.board_trash where removed_at < now() - interval '30 days';
  if tg_table_name = 'project_boards' then
    -- 아무것도 없는 보드는 담지 않음
    if public.board_live_count(old) = 0 and not exists (select 1 from public.board_notes n where n.board_id = old.id) and not exists (select 1 from public.board_comments c where c.board_id = old.id)
      and not exists (select 1 from public.board_versions v where v.item_id = old.id) then return old; end if;
    insert into public.board_trash (id, kind, board_id, project_id, title, data, notes, comments, removed_by)
    values (old.id, 'board', old.id, old.project_id, old.title, to_jsonb(old),
      coalesce((select jsonb_agg(to_jsonb(n)) from public.board_notes n where n.board_id = old.id), '[]'::jsonb),
      coalesce((select jsonb_agg(to_jsonb(c) order by c.parent_id nulls first, c.created_at) from public.board_comments c where c.board_id = old.id), '[]'::jsonb), auth.uid())
    on conflict (id) do update set data = excluded.data, notes = excluded.notes, comments = excluded.comments, title = excluded.title, project_id = excluded.project_id, removed_by = excluded.removed_by, removed_at = now();
  else
    -- 보드가 지워지며 함께 지워지는 노트는 보드와 함께 담겼음
    if not exists (select 1 from public.project_boards b where b.id = old.board_id) then return old; end if;
    insert into public.board_trash (id, kind, board_id, title, data, removed_by) values (old.id, 'note', old.board_id, old.title, to_jsonb(old), auth.uid())
    on conflict (id) do update set data = excluded.data, title = excluded.title, board_id = excluded.board_id, removed_by = excluded.removed_by, removed_at = now();
  end if;
  return old;
end $$;
revoke all on function private.board_to_trash() from public, anon, authenticated;
drop trigger if exists board_to_trash on public.project_boards;
create trigger board_to_trash before delete on public.project_boards for each row execute function private.board_to_trash();
drop trigger if exists board_note_to_trash on public.board_notes;
create trigger board_note_to_trash before delete on public.board_notes for each row execute function private.board_to_trash();

/** 그 사이 없어진 사람 · 프로젝트 · 결재를 가리키는 칸은 비움 */
create or replace function private.board_note_row(p jsonb) returns public.board_notes language sql stable security definer set search_path = '' as $$
  select jsonb_populate_record(null::public.board_notes, p || jsonb_build_object(
    'approval_id', (select a.id from public.approvals a where a.id::text = p->>'approval_id'),
    'created_by', (select x.id from public.profiles x where x.id::text = p->>'created_by'), 'updated_by', (select x.id from public.profiles x where x.id::text = p->>'updated_by')))
$$;
revoke all on function private.board_note_row(jsonb) from public, anon, authenticated;
create or replace function public.board_trash_restore(p_id uuid) returns uuid language plpgsql security definer set search_path = '' as $$
declare t public.board_trash; b public.project_boards; r jsonb;
begin
  if not coalesce(public.is_active_member(), false) then raise exception '팀원만 되살릴 수 있습니다.' using errcode = '42501'; end if;
  select * into t from public.board_trash where id = p_id for update;
  if not found then raise exception '휴지통에 없습니다. 30일이 지났거나 이미 되살렸습니다.' using errcode = '22023'; end if;
  if t.kind = 'note' then
    if not exists (select 1 from public.project_boards x where x.id = t.board_id) then raise exception '이 노트가 있던 보드가 지워져 있습니다. 보드를 먼저 되살려 주세요.' using errcode = '22023'; end if;
    insert into public.board_notes select (private.board_note_row(t.data)).*;
  else
    b := jsonb_populate_record(null::public.project_boards, t.data || jsonb_build_object(
      -- 실시간 열쇠는 새로: 지우기 전에 끊긴 바깥 사람이 예전 열쇠로 커서를 보지 못하게
      'live_key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'project_id', (select x.id from public.projects x where x.id::text = t.data->>'project_id'),
      'created_by', (select x.id from public.profiles x where x.id::text = t.data->>'created_by'), 'updated_by', (select x.id from public.profiles x where x.id::text = t.data->>'updated_by')));
    insert into public.project_boards select b.*;
    insert into public.board_notes select n.* from jsonb_array_elements(t.notes) j(v), lateral private.board_note_row(j.v) n;
    perform set_config('app.board_restoring', '1', true);
    insert into public.board_comments select c.* from jsonb_array_elements(t.comments) j(v), lateral jsonb_populate_record(null::public.board_comments, j.v || jsonb_build_object(
      'author_id', (select x.id from public.profiles x where x.id::text = j.v->>'author_id'), 'resolved_by', (select x.id from public.profiles x where x.id::text = j.v->>'resolved_by'))) c;
    perform set_config('app.board_restoring', '', true);
  end if;
  delete from public.board_trash where id = p_id;
  return t.board_id;
end $$;
revoke all on function public.board_trash_restore(uuid) from public, anon;
grant execute on function public.board_trash_restore(uuid) to authenticated;

-- ── ④ 찾기: 보드 이름 · 보드 안의 글 · 노트 제목 · 노트 글 ──
create or replace function public.board_search(p_q text) returns table (kind text, id uuid, board_id uuid, title text, sub text, snippet text, updated_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  with q as (select '%' || replace(replace(replace(btrim(left(p_q, 60)), '\', '\\'), '%', '\%'), '_', '\_') || '%' as k, lower(btrim(left(p_q, 60))) as w where length(btrim(coalesce(p_q, ''))) >= 2),
  b as (
    select b.id, b.title, b.project_id, b.is_template, b.updated_at,
      (select e->>'text' from jsonb_array_elements(case when jsonb_typeof(b.scene->'elements') = 'array' then b.scene->'elements' else '[]'::jsonb end) e
        where e->>'type' = 'text' and coalesce(e->>'isDeleted', 'false') <> 'true' and e->>'text' ilike q.k limit 1) hit, q.k, q.w
      from public.project_boards b, q),
  n as (
    select n.id, n.board_id, n.title, n.kind, n.updated_at, x.txt, q.k, q.w, b.title as board
      from q, public.board_notes n join public.project_boards b on b.id = n.board_id
      cross join lateral (select string_agg(t #>> '{}', ' ') txt from jsonb_path_query(n.doc, 'strict $.**.text ? (@.type() == "string")') t) x)
  select * from (
    select '보드', b.id, b.id, b.title, coalesce((select p.name from public.projects p where p.id = b.project_id), case when b.is_template then '템플릿' else '공통 보드' end), left(regexp_replace(coalesce(b.hit, ''), '\s+', ' ', 'g'), 90), b.updated_at from b where b.title ilike b.k or b.hit is not null
    union all
    select '노트', n.id, n.board_id, n.title, n.kind || ' · ' || n.board, case when n.txt ilike n.k then btrim(substr(n.txt, greatest(1, strpos(lower(n.txt), n.w) - 20), 90)) else '' end, n.updated_at from n where n.title ilike n.k or n.txt ilike n.k
  ) r order by 7 desc limit 30
$$;
revoke all on function public.board_search(text) from public, anon;
grant execute on function public.board_search(text) to authenticated;
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('board-design', '위클리 보드', 'PC', '누구나', '디자인 칸으로 게시물 한 장을 만들 수 있는지', E'보드를 열고 머리 줄의 ''디자인''을 누릅니다.\n템플릿 하나를 누르고 ''사진'' 탭에서 사진을 넣습니다.\n''색'' 탭에서 색 조합을 바꿉니다.\n''크기'' 탭에서 PNG 로 내려받습니다.', '화면에서 본 모양 그대로 그림 파일이 받아집니다.', '/boards', '2026-12-26', 60),
  ('board-history', '위클리 보드', 'PC', '누구나', '지난 모습으로 되돌릴 수 있는지', E'그림이 있는 보드를 열고 몇 가지를 고칩니다.\n머리 줄의 ''지난 모습''을 누르고 하나를 고릅니다.\n''이 모습으로 되돌리기''를 누릅니다.', '보드가 그때 모습으로 바뀌고, 되돌리기 전 모습도 목록에 남습니다.', '/boards', '2026-12-26', 61),
  ('board-comment', '위클리 보드', 'PC', '누구나', '댓글에서 부른 사람에게 알림이 가는지', E'보드에서 ''댓글'' › ''댓글 달기''를 누르고 그림 위를 누릅니다.\n@이름과 내용을 적고 ''남기기''를 누릅니다.\n부른 사람이 알림을 누릅니다.', '그 보드가 열리고 댓글 자리로 바로 옮겨집니다.', '/boards', '2026-12-26', 62)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
