-- 홈페이지 DB(qtfxdqvrqtwuswjriosj) — 제작소에서 저절로 올린 팝업을 일정표(/schedule)에 넣음 (2026-12-27 대표 '홈페이지에 팝업 스케줄 배포하기 중요해')
-- 10분마다 인트라넷의 공개 주소(/popup-feed)를 받아 새 팝업만 넣는다. 이미 있는 줄은 고치거나 지우지 않음. 열쇠를 쓰지 않음
create table if not exists public.wkly_popup_pull (one boolean primary key default true check (one), request_id bigint, asked_at timestamptz, got_at timestamptz, added int not null default 0, error text);
alter table public.wkly_popup_pull enable row level security;
revoke all on public.wkly_popup_pull from public, anon, authenticated;

create or replace function public.wkly_popup_pull_tick() returns void language plpgsql security definer set search_path to '' as $function$
declare w public.wkly_popup_pull; r record; n int := 0;
begin
  insert into public.wkly_popup_pull (one) values (true) on conflict do nothing;
  select * into w from public.wkly_popup_pull for update;
  -- 앞에서 부른 답부터 읽음 (pg_net 은 답이 나중에 옴)
  if w.request_id is not null then
    select status_code, content into r from net._http_response where id = w.request_id;
    if found and r.status_code = 200 then
      insert into public.wkly_popups (slug, title, region, tag, start_date, end_date, hours, district, address, venue, naver_map_url, reservation_url, instagram, image_url, imweb_idx, intro, sources, status)
      select x.slug, x.title, x.region, nullif(x.tag, ''), x.start_date, x.end_date, nullif(x.hours, ''), nullif(x.district, ''), nullif(x.address, ''), nullif(x.venue, ''),
             nullif(x.naver_map_url, ''), nullif(x.reservation_url, ''), nullif(x.instagram, ''), x.image_url, x.imweb_idx, nullif(x.intro, ''), coalesce(x.sources, '{}'), 'published'
        from jsonb_to_recordset(r.content::jsonb) x(slug text, title text, region text, tag text, start_date date, end_date date, hours text, district text, address text, venue text,
             naver_map_url text, reservation_url text, instagram text, image_url text, imweb_idx bigint, intro text, sources text[])
       where x.imweb_idx > 0 and x.slug <> '' and x.title <> '' and x.end_date >= x.start_date and (x.image_url is null or x.image_url like 'https://cdn.imweb.me/%')
         and x.region in ('성수', '여의도', '잠실', '홍대', '용산', '강남', '도심', '페스티벌')
      on conflict do nothing;
      get diagnostics n = row_count;
      update public.wkly_popup_pull set got_at = now(), added = added + n, error = null;
    else update public.wkly_popup_pull set error = coalesce('http ' || r.status_code, 'no answer');
    end if;
  end if;
  update public.wkly_popup_pull set asked_at = now(), request_id = net.http_get('https://wkly-erp.pages.dev/popup-feed', timeout_milliseconds => 10000);
end $function$;
revoke all on function public.wkly_popup_pull_tick() from public, anon, authenticated;
select cron.schedule('wkly-popup-feed', '4,14,24,34,44,54 * * * *', 'select public.wkly_popup_pull_tick()');
