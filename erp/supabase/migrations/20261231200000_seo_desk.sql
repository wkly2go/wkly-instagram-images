-- 제작실 › 리서치 › 검색 노출의 '검색 개선' (2026-12-31 대표 '색인과 seo,geo,aeo, 개선 작업하는 개발을 인트라넷 제작실에 넣고')
--  서버 함수 seo-desk 가 매일 아침 글마다 검색 문구를 점검해 고칠 안을 적어 둔다(AI 를 부르지 않음). 홈페이지에 반영하는 것은 검수자가 '적용'을 누른 것만
create table if not exists public.seo_fixes (
  id uuid primary key default gen_random_uuid(),
  url text not null check (url ~ '^https://www\.thewklyn\.com/' and char_length(url) <= 500),
  content_id bigint not null,
  kind text not null check (kind in ('popup', 'space', 'portfolio', 'item', 'interview', 'trend')),
  title text not null check (char_length(title) <= 300),
  issues jsonb not null check (jsonb_typeof(issues) = 'array'),
  before jsonb,
  after jsonb not null,
  changed text[] not null default '{}',
  need text[] not null default '{}',
  weight integer not null default 0,
  mark text not null,
  base_at timestamptz,
  status text not null default '제안' check (status in ('제안', '적용', '그대로 둠', '되돌림')),
  live_at timestamptz,
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists seo_fixes_open on public.seo_fixes (content_id) where status = '제안';
create index if not exists seo_fixes_content on public.seo_fixes (content_id, status);
create index if not exists seo_fixes_decided_by on public.seo_fixes (decided_by);
comment on table public.seo_fixes is '글마다 검색 문구를 고칠 안과 적용 기록 (서버 함수 seo-desk)';
alter table public.seo_fixes enable row level security;
revoke all on public.seo_fixes from public, anon, authenticated;
grant select, insert, update, delete on public.seo_fixes to service_role;

create or replace function public.seo_fix_may()
returns boolean language sql stable security definer set search_path = '' as $$ select coalesce(private.review_is_reviewer((select auth.uid())), false) $$;

-- 점검에 쓰는 자료: 한국어 글 주소와 최근 7일 구글 숫자(받은 날만)
create or replace function public.seo_desk_seen()
returns jsonb language sql stable security definer set search_path = '' as $$
  with d as (select name, sum((metrics ->> 'impressions')::numeric) i, sum((metrics ->> 'clicks')::numeric) c, avg((metrics ->> 'position')::numeric) p
    from public.traffic_metrics where source = 'gsc' and dim = 'page' and day > current_date - 10 group by name)
  select coalesce(jsonb_agg(jsonb_build_object('url', s.url, 'impressions', d.i, 'clicks', d.c, 'position', d.p)), '[]'::jsonb)
  from public.search_index_pages s left join d on d.name = s.url
  where s.lang = 'ko' and s.kind <> 'page' and (s.listed or s.archive) and (s.kind <> 'item' or d.i is not null or s.created_at > now() - interval '14 days')
$$;

-- 새로 점검한 결과로 '제안'만 바꾼다. 이미 사람이 정한 것과 같은 안은 다시 권하지 않는다
create or replace function public.seo_fix_sync(p_rows jsonb, p_scanned integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_open integer;
begin
  if jsonb_typeof(p_rows) <> 'array' or coalesce(p_scanned, 0) < 20 then raise exception '점검한 글이 없습니다.' using errcode = '22023'; end if;
  create temp table if not exists pg_temp.fix_in (url text, content_id bigint, kind text, title text, issues jsonb, before jsonb, after jsonb, changed text[], need text[], weight integer, mark text, base_at timestamptz) on commit drop;
  truncate pg_temp.fix_in;
  insert into pg_temp.fix_in select x.url, x.content_id, x.kind, left(x.title, 300), x.issues, nullif(x.before, 'null'::jsonb), x.after, x.changed, x.need, x.weight, x.mark, x.base_at
    from jsonb_to_recordset(p_rows) x(url text, content_id bigint, kind text, title text, issues jsonb, before jsonb, after jsonb, changed text[], need text[], weight integer, mark text, base_at timestamptz)
    where not exists (select 1 from public.seo_fixes f where f.content_id = x.content_id and f.status <> '제안' and f.mark = x.mark);
  delete from public.seo_fixes f where f.status = '제안' and not exists (select 1 from pg_temp.fix_in i where i.content_id = f.content_id);
  insert into public.seo_fixes as t (url, content_id, kind, title, issues, before, after, changed, need, weight, mark, base_at) select * from pg_temp.fix_in
  on conflict (content_id) where status = '제안' do update set url = excluded.url, title = excluded.title, issues = excluded.issues, before = excluded.before, after = excluded.after,
    changed = excluded.changed, need = excluded.need, weight = excluded.weight, mark = excluded.mark, base_at = excluded.base_at;
  select count(*) into v_open from public.seo_fixes where status = '제안';
  insert into public.app_settings (key, value, updated_at) values ('seo_desk_info', jsonb_build_object('ran_at', now(), 'scanned', p_scanned, 'open', v_open), now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  return v_open;
end $$;

-- 홈페이지에 반영한 뒤(p_words) 또는 되돌린 뒤(p_words null) 적고, 검색 사이트에 다시 알릴 차례로 돌려놓는다. 실제로 보내는 것은 매시간 도는 search-index
create or replace function public.seo_fix_done(p_id uuid, p_user uuid, p_words jsonb, p_live timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text;
begin
  update public.seo_fixes set status = case when p_words is null then '되돌림' else '적용' end, after = coalesce(p_words, after), live_at = p_live, decided_by = p_user, decided_at = now()
  where id = p_id and status = case when p_words is null then '적용' else '제안' end returning url into v_url;
  if v_url is null then raise exception '이미 처리한 글입니다.' using errcode = 'P0002'; end if;
  update public.search_index_pages set naver_sent_at = null, bing_sent_at = null, google_checked_at = null where url = v_url;
end $$;

create or replace function public.seo_fix_keep(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.seo_fix_may() then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.seo_fixes set status = '그대로 둠', decided_by = (select auth.uid()), decided_at = now() where id = p_id and status = '제안';
  if not found then raise exception '이미 처리한 글입니다.' using errcode = 'P0002'; end if;
end $$;

-- 화면 한 번에: 고칠 것 · 적용한 것과 그 뒤의 검색 결과. 구글 숫자는 하루 상위 50쪽만 받으므로 못 받은 글은 null(0 이 아님)
create or replace function public.seo_fix_board()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_active_member()), false) then raise exception '팀원만 볼 수 있습니다.' using errcode = '42501'; end if;
  return jsonb_build_object('may', public.seo_fix_may(), 'info', (select value from public.app_settings where key = 'seo_desk_info'),
    'open', (select coalesce(jsonb_agg(to_jsonb(f) - 'mark' - 'decided_by' order by f.weight desc, f.created_at, f.id), '[]'::jsonb) from public.seo_fixes f where f.status = '제안'),
    'done', (select coalesce(jsonb_agg(x.j order by x.decided_at desc), '[]'::jsonb) from (
      select f.decided_at, to_jsonb(f) - 'mark' - 'decided_by' || jsonb_build_object('who', p.name, 'google_state', s.google_state, 'google_crawled_at', s.google_crawled_at, 'naver_sent_at', s.naver_sent_at, 'bing_sent_at', s.bing_sent_at,
        'was', (select jsonb_build_object('days', count(*), 'impressions', avg((m.metrics ->> 'impressions')::numeric), 'clicks', avg((m.metrics ->> 'clicks')::numeric)) from public.traffic_metrics m
          where m.source = 'gsc' and m.dim = 'page' and m.name = f.url and m.day between k.d - 7 and k.d - 1 having count(*) > 0),
        'now', (select jsonb_build_object('days', count(*), 'impressions', avg((m.metrics ->> 'impressions')::numeric), 'clicks', avg((m.metrics ->> 'clicks')::numeric)) from public.traffic_metrics m
          where m.source = 'gsc' and m.dim = 'page' and m.name = f.url and m.day between k.d + 1 and k.d + 14 having count(*) > 0)) j
      from public.seo_fixes f cross join lateral (select (f.decided_at at time zone 'Asia/Seoul')::date d) k
        left join public.profiles p on p.id = f.decided_by left join public.search_index_pages s on s.url = f.url
      where f.status in ('적용', '되돌림') order by f.decided_at desc limit 60) x));
end $$;

create or replace function private.seo_desk_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not private.db_calm() then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/seo-desk',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key), body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 90000);
end $$;

revoke all on function public.seo_fix_may(), public.seo_desk_seen(), public.seo_fix_sync(jsonb, integer), public.seo_fix_done(uuid, uuid, jsonb, timestamptz), public.seo_fix_keep(uuid), public.seo_fix_board() from public, anon, authenticated;
revoke all on function private.seo_desk_tick() from public, anon, authenticated, service_role;
grant execute on function public.seo_desk_seen(), public.seo_fix_sync(jsonb, integer), public.seo_fix_done(uuid, uuid, jsonb, timestamptz) to service_role;
grant execute on function public.seo_fix_may(), public.seo_fix_keep(uuid), public.seo_fix_board() to authenticated;

-- 한국 06:10
select cron.schedule('seo_desk', '10 21 * * *', 'select private.seo_desk_tick()');
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('seo-desk-apply', '마케팅', 'PC', '검수자', '검색 개선에서 적용한 문구가 검색 결과에 나오는지',
   E'콘텐츠 제작실 › 리서치 › 검색 노출을 엽니다.\n''검색 개선''에서 글 하나를 고르고 ''적용''을 누릅니다.\n열흘쯤 뒤 구글에서 그 글의 제목으로 찾아봅니다.\n''적용한 것''에서 같은 글의 노출과 클릭을 봅니다.',
   '검색 결과에 새 제목이 보이고, 적용한 것에 앞뒤 숫자가 나옵니다.', '/review?s=research', '2026-12-31', 1282)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
