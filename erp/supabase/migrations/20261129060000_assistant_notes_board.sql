-- 내 비서 업무 노트 + 비서가 화이트보드를 고침 (2026-11-29 대표 '내비서가 학습을 통해서 업무 능력이 향상되도록' · '화이트보드에 내비서에서 수정 지시' · '모두 적용해')
-- 업무 노트: 주인이 고쳐 준 것 · 일하는 방식을 한 줄씩 쌓아 비서가 매번 읽음. 주인만 봄(관리자도 남의 노트는 못 봄).
create table if not exists public.assistant_notes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  note text not null check (char_length(note) between 2 and 300),
  created_at timestamptz not null default now()
);
create index if not exists assistant_notes_owner on public.assistant_notes (owner_id, created_at);
alter table public.assistant_notes enable row level security;
revoke all on public.assistant_notes from anon;
grant select, insert, delete on public.assistant_notes to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'assistant_notes' and policyname = 'assistant_notes_own_read') then
    create policy assistant_notes_own_read on public.assistant_notes for select to authenticated using (owner_id = (select auth.uid()));
    create policy assistant_notes_own_add on public.assistant_notes for insert to authenticated with check (owner_id = (select auth.uid()) and (select public.is_active_member()));
    create policy assistant_notes_own_del on public.assistant_notes for delete to authenticated using (owner_id = (select auth.uid()));
  end if;
end $$;

-- 비서가 보드를 저장: 버전이 맞을 때만 · 그 시간대 첫 저장 전 그림을 사본으로(AI 연결과 같은 사본 칸 · 되돌리기 화면에 함께 나옴)
create or replace function public.assistant_board_save(p_id uuid, p_scene jsonb, p_version int, p_agent uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cur record; v int; nm text; h timestamptz := date_trunc('hour', now());
begin
  select name into nm from public.profiles where id = p_agent and is_agent;
  if nm is null then raise exception '비서 계정이 아닙니다.' using errcode = '42501'; end if;
  select version, scene into cur from public.project_boards where id = p_id for update;
  if not found then raise exception '보드를 찾을 수 없습니다.' using errcode = '22023'; end if;
  if cur.version <> p_version then return jsonb_build_object('ok', false, 'version', cur.version); end if;
  insert into private.board_ai_backups (board_id, slot, hour, version, scene, key_id)
  values (p_id, (extract(epoch from h)::bigint / 3600 % 8)::int, h, cur.version, cur.scene, null)
  on conflict (board_id, slot) do update set hour = excluded.hour, version = excluded.version, scene = excluded.scene, key_id = excluded.key_id
    where private.board_ai_backups.hour < excluded.hour;
  update public.project_boards set scene = p_scene, version = version + 1, updated_by = null, guest_editor = left('AI · ' || nm, 60), updated_at = now()
   where id = p_id returning version into v;
  return jsonb_build_object('ok', true, 'version', v);
end $$;
revoke all on function public.assistant_board_save(uuid, jsonb, int, uuid) from public, anon, authenticated;
grant execute on function public.assistant_board_save(uuid, jsonb, int, uuid) to service_role;
notify pgrst, 'reload schema';

-- 대화가 쌓이면 스스로 배움: 주인 글이 10통 쌓일 때마다 비서가 최근 대화를 돌아보고 업무 노트를 고침 (어디까지 돌아봤는지 기록)
create table if not exists public.assistant_learning (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  last_message_id bigint not null default 0,
  runs int not null default 0,
  added int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.assistant_learning enable row level security;
revoke all on public.assistant_learning from anon;
grant select on public.assistant_learning to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'assistant_learning' and policyname = 'assistant_learning_own_read') then
    create policy assistant_learning_own_read on public.assistant_learning for select to authenticated using (owner_id = (select auth.uid()));
  end if;
end $$;
