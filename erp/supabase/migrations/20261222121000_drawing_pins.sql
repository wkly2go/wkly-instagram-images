-- 도면 핀 (2026-12-22): 도면 그림 위에 번호 핀으로 하자 · 질의 · 지시를 남김
--   자리는 도면 그림의 0..1 비율(x, y) + 쪽 번호 — 화면 폭이 달라져도 같은 자리.
--   file_key = 도면을 가리키는 변하지 않는 이름(지금은 현장 도면 site_plans.path).
--   사진 첨부 없음(파일은 드라이브 규칙을 따라야 해서 이 판에서는 글만).
--   알림 · 예약 · 할 일 자동 생성 없음 — 화면을 열 때 읽고, 누를 때만 씀.
create table if not exists public.drawing_pins (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  file_key text not null check (length(file_key) between 1 and 1000),
  page int not null default 1 check (page >= 1),
  x numeric not null check (x >= 0 and x <= 1),
  y numeric not null check (y >= 0 and y <= 1),
  kind text not null check (kind in ('하자', '질의', '지시')),
  note text not null check (length(note) between 1 and 500),
  status text not null default '열림' check (status in ('열림', '해결')),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles(id) on delete set null
);

create index if not exists drawing_pins_project_file_idx on public.drawing_pins (project_id, file_key);
create index if not exists drawing_pins_created_by_idx on public.drawing_pins (created_by);
create index if not exists drawing_pins_resolved_by_idx on public.drawing_pins (resolved_by);

alter table public.drawing_pins enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'drawing_pins' and policyname = 'drawing_pins_read') then
    create policy drawing_pins_read on public.drawing_pins for select to authenticated using ((select public.is_active_member()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'drawing_pins' and policyname = 'drawing_pins_insert') then
    create policy drawing_pins_insert on public.drawing_pins for insert to authenticated with check ((select public.is_active_member()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'drawing_pins' and policyname = 'drawing_pins_update') then
    create policy drawing_pins_update on public.drawing_pins for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'drawing_pins' and policyname = 'drawing_pins_delete') then
    create policy drawing_pins_delete on public.drawing_pins for delete to authenticated
      using ((select public.is_active_member()) and (created_by = (select auth.uid()) or (select public.is_admin())));
  end if;
end $$;

-- 해결 시각 · 해결한 사람은 서버가 적는다(화면이 보낸 값을 믿지 않음) · 만든 사람은 바꾸지 못함
create or replace function public.drawing_pins_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
    new.created_at := now();
    if new.status = '해결' then
      new.resolved_at := now();
      new.resolved_by := auth.uid();
    else
      new.resolved_at := null;
      new.resolved_by := null;
    end if;
    return new;
  end if;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if new.status = '해결' and old.status is distinct from '해결' then
    new.resolved_at := now();
    new.resolved_by := auth.uid();
  elsif new.status = '열림' then
    new.resolved_at := null;
    new.resolved_by := null;
  else
    new.resolved_at := old.resolved_at;
    new.resolved_by := old.resolved_by;
  end if;
  return new;
end $$;

revoke all on function public.drawing_pins_stamp() from public, anon, authenticated;

drop trigger if exists drawing_pins_stamp on public.drawing_pins;
create trigger drawing_pins_stamp before insert or update on public.drawing_pins
  for each row execute function public.drawing_pins_stamp();
