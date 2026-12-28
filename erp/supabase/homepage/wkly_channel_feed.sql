-- 홈페이지 DB(qtfxdqvrqtwuswjriosj) — 홈페이지 글마다 인스타그램 · 유튜브 · 틱톡 주소와 팝업 기사 목록 (2026-12-28 대표 '모든 콘텐츠에 인스타와 유튜브 틱톡을 홈페이지와 연결해')
-- 10분마다 인트라넷의 공개 주소(/channel-feed)를 받아 한 줄(data)에 통째로 둠. 모양이 다르면 앞의 것을 그대로 둠. 열쇠를 쓰지 않음
-- 화면 코드는 wkly_static 의 wk-links (저장소에는 supabase/homepage/wk-links.js 사본)
create table if not exists public.wkly_channels (one boolean primary key default true check (one), data jsonb not null default '{"links":{},"stories":[]}' check (jsonb_typeof(data -> 'links') = 'object' and jsonb_typeof(data -> 'stories') = 'array'), got_at timestamptz);
alter table public.wkly_channels enable row level security;
revoke all on public.wkly_channels from public, anon, authenticated;
grant select on public.wkly_channels to anon, authenticated;
drop policy if exists wkly_channels_read on public.wkly_channels;
create policy wkly_channels_read on public.wkly_channels for select to anon, authenticated using (true);
insert into public.wkly_channels (one) values (true) on conflict do nothing;
create table if not exists public.wkly_channel_pull (one boolean primary key default true check (one), request_id bigint, asked_at timestamptz, error text);
alter table public.wkly_channel_pull enable row level security;
revoke all on public.wkly_channel_pull from public, anon, authenticated;
insert into public.wkly_channel_pull (one) values (true) on conflict do nothing;

create or replace function public.wkly_channel_pull_tick() returns void language plpgsql security definer set search_path to '' as $function$
declare w public.wkly_channel_pull; r record; d jsonb;
begin
  select * into w from public.wkly_channel_pull for update;
  if w.request_id is not null then
    select status_code, content into r from net._http_response where id = w.request_id;
    if found and r.status_code = 200 then
      begin d := r.content::jsonb; exception when others then d := null; end;
      -- 이어진 것이 하나도 없다는 답은 고장으로 보고 앞의 것을 둠
      if jsonb_typeof(d -> 'links') = 'object' and jsonb_typeof(d -> 'stories') = 'array' and d -> 'links' <> '{}'::jsonb then
        update public.wkly_channels set data = d, got_at = now();
        update public.wkly_channel_pull set error = null;
      else update public.wkly_channel_pull set error = 'bad body'; end if;
    else update public.wkly_channel_pull set error = coalesce('http ' || r.status_code, 'no answer');
    end if;
  end if;
  update public.wkly_channel_pull set asked_at = now(), request_id = net.http_get('https://wkly-erp.pages.dev/channel-feed', timeout_milliseconds => 10000);
end $function$;
revoke all on function public.wkly_channel_pull_tick() from public, anon, authenticated;
select cron.schedule('wkly-channel-feed', '7,17,27,37,47,57 * * * *', 'select public.wkly_channel_pull_tick()');
