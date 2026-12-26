-- 위클리 보드 남은 기능 (2026-12-26 대표 '남은 기능 이어서 만들기')
-- ① 함께 쓰는 색 · 글자 모양: 회사 공통 표. 값을 바꾸면 이어진 곳이 함께 바뀜(바꾸는 일은 보드 화면이)
-- ② 노트 즐겨찾기: 사람마다 따로  ③ 나를 연결한 노트: 노트 글 속 주소를 되짚어 찾음(따로 적어 두지 않으니 어긋날 일이 없음)

create table if not exists public.board_styles (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('색', '글자')),
  name text not null check (length(btrim(name)) between 1 and 40),
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  look jsonb check (jsonb_typeof(look) = 'object' and octet_length(look::text) < 200),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = '색' and color is not null and look is null) or (kind = '글자' and look is not null and color is null))
);
create unique index if not exists board_styles_name_idx on public.board_styles (kind, lower(btrim(name)));
alter table public.board_styles enable row level security;
drop policy if exists board_styles_select on public.board_styles;
drop policy if exists board_styles_insert on public.board_styles;
drop policy if exists board_styles_update on public.board_styles;
drop policy if exists board_styles_delete on public.board_styles;
create policy board_styles_select on public.board_styles for select to authenticated using ((select public.is_active_member()));
create policy board_styles_insert on public.board_styles for insert to authenticated with check ((select public.is_active_member()) and created_by = (select auth.uid()));
create policy board_styles_update on public.board_styles for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
create policy board_styles_delete on public.board_styles for delete to authenticated using ((select public.is_active_member()) and (created_by = (select auth.uid()) or (select public.is_admin())));
revoke all on table public.board_styles from anon, authenticated;
grant select, delete on table public.board_styles to authenticated;
grant insert (kind, name, color, look, created_by, updated_by) on table public.board_styles to authenticated;
grant update (name, color, look, updated_by, updated_at) on table public.board_styles to authenticated;

create table if not exists public.board_note_stars (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  note_id uuid not null references public.board_notes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, note_id)
);
create index if not exists board_note_stars_note_idx on public.board_note_stars (note_id);
alter table public.board_note_stars enable row level security;
drop policy if exists board_note_stars_select on public.board_note_stars;
drop policy if exists board_note_stars_insert on public.board_note_stars;
drop policy if exists board_note_stars_delete on public.board_note_stars;
create policy board_note_stars_select on public.board_note_stars for select to authenticated using ((select public.is_active_member()) and user_id = (select auth.uid()));
create policy board_note_stars_insert on public.board_note_stars for insert to authenticated with check ((select public.is_active_member()) and user_id = (select auth.uid()));
create policy board_note_stars_delete on public.board_note_stars for delete to authenticated using ((select public.is_active_member()) and user_id = (select auth.uid()));
revoke all on table public.board_note_stars from anon, authenticated;
grant select, delete on table public.board_note_stars to authenticated;
grant insert (user_id, note_id) on table public.board_note_stars to authenticated;

-- 휴지통에서 되살리면 별도 함께 (누가 별을 달았는지는 화면에 열지 않음 — 읽기 권한을 주지 않은 칸)
alter table public.board_trash add column if not exists stars jsonb not null default '[]'::jsonb;
create or replace function private.board_to_trash() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.board_trash where removed_at < now() - interval '30 days';
  if tg_table_name = 'project_boards' then
    -- 아무것도 없는 보드는 담지 않음
    if public.board_live_count(old) = 0 and not exists (select 1 from public.board_notes n where n.board_id = old.id) and not exists (select 1 from public.board_comments c where c.board_id = old.id)
      and not exists (select 1 from public.board_versions v where v.item_id = old.id) then return old; end if;
    insert into public.board_trash (id, kind, board_id, project_id, title, data, notes, comments, stars, removed_by)
    values (old.id, 'board', old.id, old.project_id, old.title, to_jsonb(old),
      coalesce((select jsonb_agg(to_jsonb(n)) from public.board_notes n where n.board_id = old.id), '[]'::jsonb),
      coalesce((select jsonb_agg(to_jsonb(c) order by c.parent_id nulls first, c.created_at) from public.board_comments c where c.board_id = old.id), '[]'::jsonb),
      coalesce((select jsonb_agg(to_jsonb(s)) from public.board_note_stars s join public.board_notes n on n.id = s.note_id where n.board_id = old.id), '[]'::jsonb), auth.uid())
    on conflict (id) do update set data = excluded.data, notes = excluded.notes, comments = excluded.comments, stars = excluded.stars, title = excluded.title, project_id = excluded.project_id, removed_by = excluded.removed_by, removed_at = now();
  else
    -- 보드가 지워지며 함께 지워지는 노트는 보드와 함께 담겼음
    if not exists (select 1 from public.project_boards b where b.id = old.board_id) then return old; end if;
    insert into public.board_trash (id, kind, board_id, title, data, stars, removed_by) values (old.id, 'note', old.board_id, old.title, to_jsonb(old), coalesce((select jsonb_agg(to_jsonb(s)) from public.board_note_stars s where s.note_id = old.id), '[]'::jsonb), auth.uid())
    on conflict (id) do update set data = excluded.data, stars = excluded.stars, title = excluded.title, board_id = excluded.board_id, removed_by = excluded.removed_by, removed_at = now();
  end if;
  return old;
end $$;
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
  insert into public.board_note_stars (user_id, note_id, created_at)
    select x.id, n.id, (j.v->>'created_at')::timestamptz from jsonb_array_elements(t.stars) j(v) join public.profiles x on x.id::text = j.v->>'user_id' join public.board_notes n on n.id::text = j.v->>'note_id' on conflict do nothing;
  delete from public.board_trash where id = p_id;
  return t.board_id;
end $$;

/** 이 노트(p_note) 또는 이 보드(p_board)를 글 속에서 연결한 노트. 보드는 그 보드 자체를 연결한 것만(보드 안 노트를 연결한 것은 그 노트에서 보임) */
create or replace function public.board_note_backlinks(p_note uuid default null, p_board uuid default null)
returns table (id uuid, board_id uuid, kind text, title text, board text, updated_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select n.id, n.board_id, n.kind, n.title, b.title, n.updated_at
    from public.board_notes n join public.project_boards b on b.id = n.board_id
   where (p_note is not null and n.id <> p_note and strpos(n.doc::text, 'note=' || p_note::text) > 0)
      or (p_note is null and p_board is not null and n.board_id <> p_board
          and (strpos(n.doc::text, '/board?id=' || p_board::text || '"') > 0 or strpos(n.doc::text, '/board?id=' || p_board::text || '#') > 0))
   order by n.updated_at desc limit 50
$$;
revoke all on function public.board_note_backlinks(uuid, uuid) from public, anon;
grant execute on function public.board_note_backlinks(uuid, uuid) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('board-style-share', '위클리 보드', 'PC', '누구나', '함께 쓰는 색을 바꾸면 다른 보드에서도 맞출 수 있는지', E'보드에서 ''디자인'' › ''색''을 열고 도형을 고른 뒤 ''고른 것의 색 저장''을 누릅니다.\n다른 보드의 도형에도 그 색을 씁니다.\n첫 보드에서 그 색을 다른 색으로 바꿉니다.\n다른 보드의 ''디자인'' › ''색''을 다시 엽니다.', '첫 보드는 바로 바뀌고, 다른 보드에는 ''예전 색 1곳 맞추기'' 단추가 보입니다. 누르면 새 색이 됩니다.', '/boards', '2026-12-26', 1040),
  ('board-note-star', '위클리 보드', 'PC', '누구나', '즐겨찾기가 사람마다 따로이고, 연결한 노트가 되짚어 보이는지', E'노트를 열고 별을 누릅니다.\n다른 노트에서 @ 뒤에 그 노트 이름을 쳐서 고릅니다.\n처음 노트를 다시 엽니다.\n다른 사람 계정으로도 같은 노트를 엽니다.', '위클리 보드 첫 화면 ''즐겨찾기한 노트''에 보이고, 노트 아래에 ''이 노트를 연결한 노트''가 나옵니다. 다른 사람에게는 별이 꺼져 있습니다.', '/boards', '2026-12-26', 1050)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
