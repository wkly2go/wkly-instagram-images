-- 홈페이지 DB(qtfxdqvrqtwuswjriosj)에 2026-12-25 적용한 함수 — 인트라넷 DB 의 마이그레이션이 아님. 글마다 조회와 본 사람의 합계만 돌려준다(방문자 번호는 내보내지 않음)
--  since = 방문 기록이 시작한 때. 그 전에 올린 글은 값이 모자라므로 부르는 쪽이 쓰지 않는다
--  <열쇠 지문> = 인트라넷 금고 HOME_TRAFFIC_KEY 의 sha256 (wkly_traffic_day 와 같은 값 · 운영 함수에는 실제 값이 들어 있음)
create index if not exists wkly_pageviews_idx_idx on public.wkly_pageviews (idx) where idx is not null;
create or replace function public.wkly_post_views(p_key text, p_ids bigint[])
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> '<열쇠 지문>' then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object('since', (select min(created_at) from public.wkly_pageviews), 'posts', (
    select coalesce(jsonb_agg(jsonb_build_object('idx', i.id, 'views', v.views, 'visitors', v.visitors)), '[]'::jsonb)
    from (select distinct unnest(p_ids[1:1000]) id) i
    cross join lateral (select count(*) views, count(distinct p.vid) visitors from public.wkly_pageviews p where p.idx = i.id) v));
end $function$;
revoke all on function public.wkly_post_views(text, bigint[]) from public, authenticated;
grant execute on function public.wkly_post_views(text, bigint[]) to anon;
