-- 화이트보드 노트 (2026-12-26 대표 '화이트보드에 노션의 기능을 담아 회의록 작성이나 아이디어 노트에 사용할 수 있도록 만들어')
-- 보드마다 글로 쓰는 노트 여러 장(회의록 · 아이디어 · 자유 노트). 내용은 블록 목록(jsonb) · 파일은 받지 않음(사진 · 도면은 보드에 · 파일은 드라이브에).
-- 읽기 · 만들기 · 고치기: 활성 팀원 · 지우기: 만든 사람 · 관리자. 외부 협업방 손님과 로그인 없는(anon) 사람에게는 열지 않음.
-- 저장은 version 이 맞을 때만 · 어긋나면 서버 내용을 돌려주고 화면이 블록마다 합쳐 다시 저장(board_save 와 같은 약속).
create table if not exists public.board_notes (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references public.project_boards (id) on delete cascade,
  kind text not null default '노트' check (kind in ('회의록', '아이디어', '노트')),
  title text not null default '새 노트' check (length(btrim(title)) between 1 and 80),
  doc jsonb not null default '[]'::jsonb check (jsonb_typeof(doc) = 'array' and octet_length(doc::text) < 2000000),
  version int not null default 1,
  approval_id uuid references public.approvals (id) on delete set null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists board_notes_board_idx on public.board_notes (board_id, updated_at desc);
create index if not exists board_notes_recent_idx on public.board_notes (updated_at desc);
alter table public.board_notes enable row level security;
drop policy if exists board_notes_select on public.board_notes;
drop policy if exists board_notes_insert on public.board_notes;
drop policy if exists board_notes_update on public.board_notes;
drop policy if exists board_notes_delete on public.board_notes;
create policy board_notes_select on public.board_notes for select to authenticated using ((select public.is_active_member()));
create policy board_notes_insert on public.board_notes for insert to authenticated with check ((select public.is_active_member()) and created_by = (select auth.uid()));
create policy board_notes_update on public.board_notes for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
create policy board_notes_delete on public.board_notes for delete to authenticated using ((select public.is_active_member()) and (created_by = (select auth.uid()) or (select public.is_admin())));
revoke all on table public.board_notes from anon, authenticated;
grant select, delete on table public.board_notes to authenticated;
grant insert (board_id, kind, title, doc, created_by, updated_by) on table public.board_notes to authenticated;
grant update (title, doc, version, approval_id, updated_by, updated_at) on table public.board_notes to authenticated;

create or replace function public.board_note_save(p_id uuid, p_title text, p_doc jsonb, p_version int)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v int; cur record;
begin
  update public.board_notes set doc = p_doc, title = coalesce(nullif(btrim(left(p_title, 80)), ''), '제목 없음'), version = version + 1, updated_by = auth.uid(), updated_at = now()
   where id = p_id and version = p_version
  returning version into v;
  if v is not null then return jsonb_build_object('ok', true, 'version', v); end if;
  select n.version, n.doc, n.title into cur from public.board_notes n where n.id = p_id;
  if not found then raise exception '노트를 찾을 수 없습니다. 다른 사람이 지웠을 수 있습니다.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', false, 'version', cur.version, 'doc', cur.doc, 'title', cur.title);
end $$;
revoke all on function public.board_note_save(uuid, text, jsonb, int) from public, anon;
grant execute on function public.board_note_save(uuid, text, jsonb, int) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('board-note-minutes', '화이트보드', 'PC', '누구나', '노트에 쓴 회의록이 할 일로 이어지는지', E'프로젝트 보드를 열고 머리 줄의 ''노트'' › ''회의록''을 누릅니다.\n할 일 칸에 ''견적서 보내기 @이름 @내일''처럼 적습니다.\n''회의록으로 저장''을 누릅니다.\n뜨는 창에서 ''할 일로 만들기''를 누릅니다.', '담당과 기한이 채워져 있고, 만든 할 일이 할 일 화면에 보입니다. 드라이브 01.협의자료 › 03.회의록에도 글 파일이 생깁니다.', '/boards', '2026-12-26', 980),
  ('board-note-two', '화이트보드', 'PC', '누구나', '두 사람이 같은 노트를 동시에 써도 지워지지 않는지', E'두 사람이 같은 보드의 같은 노트를 엽니다.\n서로 다른 줄에 글을 적습니다.\n5초쯤 기다립니다.', '두 사람이 적은 줄이 양쪽 화면에 모두 보입니다.', '/boards', '2026-12-26', 990),
  ('board-note-phone', '화이트보드', '휴대폰', '누구나', '휴대폰에서 노트를 한글로 쓸 수 있는지', E'휴대폰에서 보드를 열고 ''노트''를 누릅니다.\n''아이디어''를 누르고 한글로 두 줄 적습니다.\n닫았다가 다시 엽니다.', '글자가 겹치거나 빠지지 않고, 다시 열어도 적은 글이 그대로 있습니다.', '/boards', '2026-12-26', 1000)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
