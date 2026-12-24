-- 제작실 이전 버전 (2026-12-24 대표 '인트라넷 제작소를 켄바처럼 완벽하게 개발시켜')
--  - 제작 중인 콘텐츠를 고쳐 저장할 때, 마지막으로 남긴 지 10분이 지났으면 고치기 전 모양을 한 벌 남김(콘텐츠마다 최근 40벌).
--  - 저장 함수(studio_item_save)는 그대로 두고 표에 붙인 트리거가 남김 → 어느 화면에서 고쳐도 빠지지 않음.
--  - 되돌리기는 화면이 그 모양을 불러와 평소처럼 저장(저장 번호 확인도 그대로). 여기에는 쓰는 권한을 주지 않음.
create table if not exists public.studio_versions (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.studio_items (id) on delete cascade,
  title text not null,
  doc jsonb not null,
  saved_at timestamptz not null,
  saved_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists studio_versions_item_idx on public.studio_versions (item_id, id desc);
create index if not exists studio_versions_saved_by_idx on public.studio_versions (saved_by);
alter table public.studio_versions enable row level security;
revoke all on table public.studio_versions from anon, authenticated;
grant select on table public.studio_versions to authenticated;
grant all on table public.studio_versions to service_role;
create policy studio_versions_read on public.studio_versions for select to authenticated using ((select public.is_active_member()));

create or replace function private.studio_version_keep()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.studio_versions v where v.item_id = old.id and v.created_at > now() - interval '10 minutes') then return null; end if;
  insert into public.studio_versions (item_id, title, doc, saved_at, saved_by) values (old.id, old.title, old.doc, old.updated_at, old.updated_by);
  delete from public.studio_versions v where v.item_id = old.id
    and v.id not in (select k.id from public.studio_versions k where k.item_id = old.id order by k.id desc limit 40);
  return null;
end $$;
revoke all on function private.studio_version_keep() from public;
create or replace trigger studio_items_keep_version after update of doc on public.studio_items
  for each row when (old.doc is distinct from new.doc) execute function private.studio_version_keep();

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-canvas-phone', '마케팅', '휴대폰', '제작 담당', '휴대폰에서 캐러셀을 손가락으로 고치기',
   E'콘텐츠 제작실 › 제작 › 캐러셀에서 작성 중인 콘텐츠를 엽니다.\n글을 두 번 눌러 고치고, 사진을 끌어 옮깁니다.\n사진을 고르고 ''보정''에서 ''밝게''를 누릅니다.',
   '누른 것이 바로 골라지고, 글과 사진이 고친 대로 저장됩니다.', '/review?m=carousel', '2026-12-25', 1277),
  ('studio-reel-cuts', '마케팅', 'PC', '제작 담당', '릴스 컷을 고친 대로 완성본이 나오는지',
   E'콘텐츠 제작실 › 제작 › 촬영 영상 편집에서 완성된 릴스의 ''직접 고치기''를 누릅니다.\n컷 시간표에서 컷 하나를 끌어 순서를 바꾸고, 끝을 끌어 길이를 줄입니다.\n''이대로 만들기''를 누르고 완성본을 재생합니다.',
   '완성본의 컷 순서와 길이가 편집 화면에서 본 것과 같습니다.', '/review?m=video', '2026-12-25', 1278)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
