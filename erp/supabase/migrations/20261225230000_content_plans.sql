-- 제작실 › 제작 › 만들 목록 (2026-12-25 대표 '실제 집행 제작실로 만들어 … 지금 기획중인 우리 컨텐츠를 모두 리스트업해')
--  아직 제작실에 작업물이 없는 기획만 여기에 적음. 만들고 있는 것 · 검수 중인 것은 화면이 제작실 자료에서 바로 읽음(옮겨 적지 않음)
--  기획 제목 · 매체 이름은 공개 저장소에 적지 말 것(운영 DB 에만) · 이 표로 제작이나 게시를 저절로 시작하지 말 것
create table if not exists public.content_plans (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  kind text not null check (kind in ('릴스', '캐러셀', '홈페이지 글', '인터뷰', '뉴스레터', '백링크 기사', '광고 소재', '기타')),
  state text not null default '기획' check (state in ('기획', '확인 대기', '보류', '완료')),
  due_on date,
  due_time text check (due_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  due_sure boolean not null default false,
  note text not null default '' check (char_length(note) <= 300),
  link text not null default '' check (link = '' or link ~ '^(https://|/[a-z])' and char_length(link) <= 500),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_on is not null or (due_time is null and not due_sure))
);
create index if not exists content_plans_open on public.content_plans (due_on) where state <> '완료';
create index if not exists content_plans_created_by_idx on public.content_plans (created_by);
create index if not exists content_plans_updated_by_idx on public.content_plans (updated_by);

create or replace function private.content_plans_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end $$;
revoke all on function private.content_plans_touch() from public, anon, authenticated;
drop trigger if exists content_plans_touch on public.content_plans;
create trigger content_plans_touch before update on public.content_plans for each row execute function private.content_plans_touch();

alter table public.content_plans enable row level security;
revoke all on table public.content_plans from anon, authenticated;
grant select on table public.content_plans to authenticated;
grant insert (title, kind, state, due_on, due_time, due_sure, note, link), update (title, kind, state, due_on, due_time, due_sure, note, link) on table public.content_plans to authenticated;
grant all on table public.content_plans to service_role;
drop policy if exists content_plans_read on public.content_plans;
create policy content_plans_read on public.content_plans for select to authenticated using ((select public.is_active_member()));
drop policy if exists content_plans_add on public.content_plans;
create policy content_plans_add on public.content_plans for insert to authenticated with check ((select public.is_active_member()));
drop policy if exists content_plans_edit on public.content_plans;
create policy content_plans_edit on public.content_plans for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
notify pgrst, 'reload schema';
