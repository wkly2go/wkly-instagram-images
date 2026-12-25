-- 광고에 써도 되는 사진 목록 (2026-12-25 대표 '시작, 주 1회 승인' · 규칙 ad-creative-week/rules.ts)
--  대관업체가 준 공간 자료와 우리가 실행한 프로젝트 사진만. 취재한 팝업 사진은 넣지 말 것
--  올리고 고치는 것은 관리자만 · 지우지 않고 '쓰지 않음'으로 둠 · 사진 이름은 공개 저장소에 적지 말 것(운영 DB 에만)
create table if not exists public.ad_photos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  source text not null check (source in ('대관 공간', '실행 프로젝트')),
  origin text not null check (origin ~ '^https://' and char_length(origin) <= 500),
  image_url text not null unique check (image_url ~ '^https://' and char_length(image_url) <= 500),
  width integer not null check (width between 300 and 12000),
  height integer not null check (height between 300 and 12000),
  has_text boolean not null default false,
  active boolean not null default true,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists ad_photos_created_by_idx on public.ad_photos (created_by);

alter table public.ad_photos enable row level security;
revoke all on table public.ad_photos from anon, authenticated;
grant select on table public.ad_photos to authenticated;
grant insert (title, source, origin, image_url, width, height, has_text, active), update (title, source, origin, has_text, active) on table public.ad_photos to authenticated;
grant all on table public.ad_photos to service_role;
drop policy if exists ad_photos_read on public.ad_photos;
create policy ad_photos_read on public.ad_photos for select to authenticated using ((select public.is_active_member()));
drop policy if exists ad_photos_add on public.ad_photos;
create policy ad_photos_add on public.ad_photos for insert to authenticated with check ((select public.is_admin()));
drop policy if exists ad_photos_edit on public.ad_photos;
create policy ad_photos_edit on public.ad_photos for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
notify pgrst, 'reload schema';
