-- 팝업 아이템 DB (2026-12-31 대표 '한주간에 팝업 아이템들을 정리하는 개념으로 만들어 db화 할 수 있게 만들어')
--  홈페이지에 올린 팝업 아이템 글을 서버 함수 popup-items 가 저절로 모은다. HOW TO 위클리(auto-make)와 제작실 › 팝업 아이템의 찾기가 이 표를 읽는다
--  홈페이지 글을 고치지 않는다. 원본 사진 주소는 홈페이지 DB 가 아니라 여기에만 적는다(거기에 적으면 홈페이지 대표 사진이 바뀜)
create table if not exists public.popup_items (
  idx bigint primary key,
  url text not null check (url ~ '^https://www\.thewklyn\.com/' and char_length(url) <= 500),
  title text not null,
  popup text not null,
  cat text not null default '',
  heading text check (char_length(heading) between 1 and 200),
  body text not null default '',
  credit text not null default '',
  place text not null default '',
  starts date,
  ends date,
  posted_on date not null,
  week date not null check (extract(isodow from week) = 1),
  photo text check (photo ~ '^https://cdn\.imweb\.me/upload/'),
  thumb text,
  tags text[] not null default '{}',
  views integer not null default 0,
  summary text not null default '',
  read_at timestamptz,
  tries smallint not null default 0,
  updated_at timestamptz not null default now()
);
comment on table public.popup_items is '홈페이지 팝업 아이템 모음 (서버 함수 popup-items). heading · photo 가 비면 아직 글 화면을 읽지 못한 것';
create index if not exists popup_items_week on public.popup_items (week desc, cat);
create index if not exists popup_items_posted on public.popup_items (posted_on desc, idx desc);
create index if not exists popup_items_unread on public.popup_items (idx desc) where read_at is null and tries < 3;
alter table public.popup_items enable row level security;
drop policy if exists popup_items_read on public.popup_items;
create policy popup_items_read on public.popup_items for select to authenticated using ((select public.is_active_member()));
revoke all on public.popup_items from public, anon, authenticated;
grant select on public.popup_items to authenticated;
grant select, insert, update, delete on public.popup_items to service_role;

-- 한 구간을 홈페이지와 맞춘다. 글이 바뀌었으면 글 화면을 다시 읽고, 내린 글은 뺀다. 빈 목록으로는 지우지 않는다
create or replace function public.popup_items_put(p_rows jsonb, p_from date, p_to date)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or p_from is null or p_to is null or p_to < p_from then raise exception '형식이 다릅니다.' using errcode = '22023'; end if;
  insert into public.popup_items as t (idx, url, title, popup, cat, summary, body, credit, place, starts, ends, posted_on, week, photo, thumb, tags, views)
    select x.idx, x.url, x.title, x.popup, x.cat, x.summary, x.body, x.credit, x.place, x.starts, x.ends, x.posted_on, x.week, x.photo, x.thumb, coalesce(x.tags, '{}'), coalesce(x.views, 0)
    from jsonb_to_recordset(p_rows) x(idx bigint, url text, title text, popup text, cat text, summary text, body text, credit text, place text, starts date, ends date, posted_on date, week date, photo text, thumb text, tags text[], views integer)
  on conflict (idx) do update set url = excluded.url, title = excluded.title, popup = excluded.popup, cat = excluded.cat, place = excluded.place, starts = excluded.starts, ends = excluded.ends,
    posted_on = excluded.posted_on, week = excluded.week, thumb = excluded.thumb, tags = excluded.tags, views = greatest(t.views, excluded.views), photo = coalesce(excluded.photo, t.photo), summary = excluded.summary,
    heading = case when t.summary = excluded.summary then t.heading end, body = case when t.summary = excluded.summary then t.body else excluded.body end, credit = case when t.summary = excluded.summary then t.credit else excluded.credit end,
    read_at = case when t.summary = excluded.summary then t.read_at end, tries = case when t.summary = excluded.summary then t.tries else 0 end, updated_at = now();
  get diagnostics v_n = row_count;
  if v_n > 0 then
    delete from public.popup_items t where t.posted_on between p_from and p_to and not exists (select 1 from jsonb_array_elements(p_rows) x where (x ->> 'idx')::bigint = t.idx);
  end if;
  -- 제작실에서 만든 아이템은 적은 이름과 설명을 그대로 안다
  update public.popup_items t set heading = i.heading, body = i.body, photo = coalesce(t.photo, i.img), read_at = case when coalesce(t.photo, i.img) is not null then now() end
    from (select distinct on (1) substring(l.value from '[?&]idx=(\d{1,15})')::bigint idx, btrim(e ->> 'heading') heading, btrim(e ->> 'body') body, case when e ->> 'img' ~ '^https://cdn\.imweb\.me/upload/' then e ->> 'img' end img
      from public.popups p cross join lateral jsonb_each_text(p.links) l cross join lateral jsonb_array_elements(p.doc -> 'items') e
      where p.removed_at is null and e ->> 'id' = l.key and l.value ~ '[?&]idx=\d{1,15}' and char_length(btrim(e ->> 'heading')) between 1 and 200 and btrim(e ->> 'body') <> '' order by 1, p.updated_at desc) i
    where i.idx = t.idx and t.heading is null and t.posted_on between p_from and p_to;
  return v_n;
end $$;

-- 글 화면을 읽을 차례. 새 글부터, 세 번까지
create or replace function public.popup_items_next(p_n integer)
returns table (idx bigint, url text, summary text) language sql security definer set search_path = '' as $$
  update public.popup_items t set tries = t.tries + 1
    where t.idx in (select x.idx from public.popup_items x where x.read_at is null and x.tries < 3 order by x.idx desc limit least(greatest(p_n, 1), 30) for update skip locked)
  returning t.idx, t.url, t.summary
$$;

-- 찾기 화면의 주 · 분류별 개수와 HOW TO 에 쓴 것
create or replace function public.popup_items_info()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.is_active_member()) then raise exception '팀원만 볼 수 있습니다.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'counts', (select coalesce(jsonb_agg(jsonb_build_array(c.week, c.cat, c.n) order by c.week desc, c.n desc), '[]'::jsonb) from (select week, cat, count(*) n from public.popup_items group by 1, 2) c),
    'used', (select coalesce(jsonb_object_agg(u.k, u.day), '{}'::jsonb) from (select k, max(s.day) as day from public.auto_slots s cross join lateral unnest(s.used) k where s.line = 'howto' and s.status <> '쉼' group by k) u),
    'left', (select count(*) from public.popup_items where read_at is null and tries < 3),
    'at', (select value -> 'at' from public.app_settings where key = 'popup_items_info'));
end $$;

create or replace function private.popup_items_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not private.db_calm() then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/popup-items',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key), body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 90000);
end $$;

revoke all on function public.popup_items_put(jsonb, date, date), public.popup_items_next(integer), public.popup_items_info() from public, anon, authenticated;
revoke all on function private.popup_items_tick() from public, anon, authenticated, service_role;
grant execute on function public.popup_items_put(jsonb, date, date), public.popup_items_next(integer) to service_role;
grant execute on function public.popup_items_info() to authenticated;

-- 한국 07 ~ 21시, 20분마다. 한 번에 글 20개까지 읽는다
select cron.schedule('popup_items', '14,34,54 22,23,0-12 * * *', 'select private.popup_items_tick()');
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('howto-weekly', '마케팅', 'PC', '검수자', '하우투가 앞 주의 팝업 아이템을 모아 저절로 만들어지는지',
   E'월요일 낮에 콘텐츠 제작실 › 제작을 엽니다.\nHOW TO 카드 네 편을 하나씩 눌러 모든 장을 봅니다.\n아이템 이름, 설명, 팝업 이름을 홈페이지 글과 견줍니다.',
   '표지에 ''1월 1째주 팝업하우투''처럼 올리는 달과 주가 보이고, 표지부터 마지막 장까지 열 장이며, 장마다 홈페이지 팝업 아이템의 사진과 글이 맞게 들어 있습니다.', '/review?s=make', '2026-12-31', 1321),
  ('howto-month-end', '마케팅', 'PC', '검수자', '월말 결산이 그 달의 팝업 아이템으로 만들어지는지',
   E'1월 31일 오전에 콘텐츠 제작실 › 제작을 엽니다.\n그날의 HOW TO 월말 결산을 눌러 모든 장을 봅니다.\n분류별 아이템 이름과 팝업 이름을 홈페이지 글과 견줍니다.',
   '표지에 1월 결산이 보이고, 홈페이지의 여덟 분류마다 1월에 올린 아이템이 하나씩 맞게 들어 있습니다.', '/review?s=make', '2026-12-31', 1323),
  ('popup-item-db', '마케팅', 'PC', '팀원', '홈페이지 팝업 아이템이 인트라넷에 저절로 모이는지',
   E'콘텐츠 제작실 › 제작 › 팝업 아이템을 엽니다.\n''팝업 아이템 찾기''에서 이번 주를 고릅니다.\n오늘 홈페이지에 올린 아이템을 눌러 봅니다.',
   '올린 지 한 시간 안에 사진과 이름이 보이고, 누르면 홈페이지의 그 글이 열립니다.', '/review?m=item', '2026-12-31', 1322)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
-- 번호 자리를 누르던 예전 확인은 위클리로 바뀌어 없앤다
delete from public.usage_checks where key = 'howto-rule';
