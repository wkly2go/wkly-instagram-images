-- 홈페이지 DB(qtfxdqvrqtwuswjriosj) 함수 — 인트라넷 함수 popup-items 가 부른다 (2026-12-31 팝업 아이템 DB)
-- 공개된 팝업 아이템 글만 읽는다. views 는 올린 뒤 6일 동안 다녀간 사람 수(합계만 · 방문자 번호는 돌려주지 않음)
-- 적용할 때 <열쇠 지문> 을 wkly_auto_week 에 있는 지문과 같은 값으로 바꾼다
create or replace function public.wkly_item_feed(p_key text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> '<열쇠 지문>' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 31 then raise exception 'range' using errcode = '22023'; end if;
  return (select coalesce(jsonb_agg(x order by x.idx), '[]'::jsonb) from (
    select c.idx, c.url, c.title, c.summary, c.category cat, c.thumb, c.photo, c.published_at at, c.start_date "start", c.end_date "end",
      (select count(distinct v.vid) from public.wkly_pageviews v where v.idx = c.idx and v.created_at >= c.published_at and v.created_at < c.published_at + interval '6 days') views
    from public.wkly_contents c
    where c.kind = 'item' and c.hidden is not true and c.idx is not null
      and c.published_at >= p_from::timestamp at time zone 'Asia/Seoul' and c.published_at < (p_to + 1)::timestamp at time zone 'Asia/Seoul') x);
end $function$;
revoke all on function public.wkly_item_feed(text, date, date) from public;
grant execute on function public.wkly_item_feed(text, date, date) to anon, service_role;
