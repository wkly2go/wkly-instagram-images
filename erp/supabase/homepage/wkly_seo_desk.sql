-- 홈페이지 DB(qtfxdqvrqtwuswjriosj)에 적용하는 함수 — 인트라넷 DB 의 마이그레이션이 아님 (2026-12-31 제작실 '검색 개선')
--  wkly_seo_desk     : 공개한 글의 지금 검색 문구와 글에 적힌 사실을 돌려준다(읽기만). 끝난 팝업은 빼고, 팝업 아이템은 검색 문구가 아예 없는 것만
--  wkly_seo_desk_put : 글 하나의 검색 문구(wkly_seo)를 바꾼다. 화면이 본 뒤에 바뀌었으면 거절하고, 바꾸기 전 줄을 wkly_seo_desk_bak 에 남긴다. 글 본문은 건드리지 않는다
--  <열쇠 지문> = 인트라넷 금고 HOME_TRAFFIC_KEY 의 sha256 (wkly_traffic_day 와 같은 값 · 운영 함수에는 실제 값이 들어 있음)
create table if not exists public.wkly_seo_desk_bak (id bigint generated always as identity primary key, content_id bigint not null, old jsonb, at timestamptz not null default now());
alter table public.wkly_seo_desk_bak enable row level security;
revoke all on public.wkly_seo_desk_bak from public, anon, authenticated;

create or replace function public.wkly_seo_desk(p_key text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> '<열쇠 지문>' then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'idx', c.idx, 'kind', c.kind, 'title', c.title, 'summary', left(c.summary, 700), 'area', c.area, 'addr', c.addr,
      'start', c.start_date, 'end', c.end_date, 'published', c.published_at,
      'seo', case when s.content_id is not null then jsonb_build_object('title', s.title, 'description', s.description, 'keywords', s.keywords, 'faq', s.faq, 'geo_summary', s.geo_summary, 'at', s.updated_at) end)), '[]'::jsonb)
    from public.wkly_contents c left join public.wkly_seo s on s.content_id = c.id
    where c.hidden is false and c.idx is not null and (c.kind in ('trend', 'interview', 'portfolio', 'space')
      or c.kind = 'popup' and c.end_date > (now() at time zone 'Asia/Seoul')::date or c.kind = 'item' and s.content_id is null));
end $function$;

create or replace function public.wkly_seo_desk_put(p_key text, p_id bigint, p_words jsonb, p_base timestamptz)
returns timestamptz language plpgsql security definer set search_path to '' as $function$
declare c record; o public.wkly_seo; v_at timestamptz := clock_timestamp();
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> '<열쇠 지문>' then raise exception 'forbidden' using errcode = '42501'; end if;
  select id, board, idx, kind into c from public.wkly_contents where id = p_id and hidden is false for update;
  if not found then raise exception 'gone' using errcode = 'P0002'; end if;
  select * into o from public.wkly_seo where content_id = p_id for update;
  if o.updated_at is distinct from p_base then raise exception 'changed' using errcode = '40001'; end if;
  insert into public.wkly_seo_desk_bak (content_id, old) values (p_id, case when o.content_id is not null then to_jsonb(o) end);
  -- 처음부터 없던 글을 되돌릴 때
  if p_words is null then delete from public.wkly_seo where content_id = p_id; return null; end if;
  if jsonb_typeof(p_words -> 'faq') is distinct from 'array' or jsonb_typeof(p_words -> 'keywords') is distinct from 'array' or coalesce(char_length(p_words ->> 'title'), 0) not between 1 and 200
    or coalesce(char_length(p_words ->> 'description'), 0) > 400 or coalesce(char_length(p_words ->> 'geo_summary'), 0) > 800 then raise exception 'shape' using errcode = '22023'; end if;
  insert into public.wkly_seo as t (content_id, board, idx, kind, title, description, keywords, faq, geo_summary, model, updated_at)
  values (c.id, c.board, c.idx, c.kind, p_words ->> 'title', p_words ->> 'description', array(select jsonb_array_elements_text(p_words -> 'keywords')), p_words -> 'faq', p_words ->> 'geo_summary', 'desk', v_at)
  on conflict (content_id) do update set title = excluded.title, description = excluded.description, keywords = excluded.keywords, faq = excluded.faq, geo_summary = excluded.geo_summary, model = excluded.model, updated_at = excluded.updated_at;
  return v_at;
end $function$;
revoke all on function public.wkly_seo_desk(text), public.wkly_seo_desk_put(text, bigint, jsonb, timestamptz) from public, authenticated;
grant execute on function public.wkly_seo_desk(text), public.wkly_seo_desk_put(text, bigint, jsonb, timestamptz) to anon;
