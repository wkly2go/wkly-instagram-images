-- 도면 핀 마무리 (2026-12-27): 핀에 사진 · 도면을 지우면 그 도면의 핀도 정리
--   사진은 현장 실측 사진(site_photos) 한 줄을 핀에 이음 → 이미 있는 10분 자동 저장으로 프로젝트 드라이브에 들어감
--   (핀을 지워도 사진은 남고 이음만 풀림)
alter table public.site_photos add column if not exists pin_id uuid references public.drawing_pins(id) on delete set null;
create index if not exists site_photos_pin_idx on public.site_photos (pin_id) where pin_id is not null;

-- 도면을 지우면 그 위의 핀도 함께(주인 없는 핀이 남지 않게). 같은 그림을 쓰는 다른 도면 줄이 있으면 그대로
create or replace function public.site_plans_drop_pins()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.drawing_pins d
   where d.file_key = old.path and d.project_id = old.project_id
     and not exists (select 1 from public.site_plans s where s.path = old.path and s.project_id = old.project_id);
  return null;
end $$;
revoke all on function public.site_plans_drop_pins() from public, anon, authenticated;
drop trigger if exists site_plans_drop_pins on public.site_plans;
create trigger site_plans_drop_pins after delete on public.site_plans
  for each row execute function public.site_plans_drop_pins();

-- 도면을 지우면 다른 사람이 놓은 핀까지 사라지므로, 지우기는 올린 사람과 관리자만
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'site_plans' and policyname = 'site_plans_delete_own') then
    create policy site_plans_delete_own on public.site_plans as restrictive for delete to authenticated
      using (created_by = (select auth.uid()) or (select public.is_admin()));
  end if;
end $$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort)
values
  ('drawing-pin-photo', '현장', '휴대폰', '누구나', '도면 핀에 하자 사진을 붙이고 PDF 도면을 올릴 수 있는지',
   E'현장 › ''도면''에서 ''도면 올리기''로 PDF 도면을 고릅니다.\n''하자 · 질의 · 지시 핀''에서 ''핀 놓기''를 누르고 도면을 누릅니다.\n내용을 적고 ''사진 찍기''로 찍은 뒤 ''핀 저장''을 누릅니다.\n목록에서 그 핀을 누릅니다.',
   'PDF 가 쪽마다 도면 한 장으로 올라가고, 핀을 누르면 붙인 사진이 보입니다. 사진은 1시간 안에 프로젝트 드라이브의 실측사진 폴더에, 도면 원본은 수신방의 도면 폴더에 있습니다.',
   '/site', '2026-12-27', 1111)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
