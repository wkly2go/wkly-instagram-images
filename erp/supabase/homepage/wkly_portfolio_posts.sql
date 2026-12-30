-- 홈페이지 DB(qtfxdqvrqtwuswjriosj) 함수 — 인트라넷 함수 portfolio-update 가 부른다 (2026-12-27 포트폴리오 '자동 업데이트')
-- 홈페이지 '포트폴리오' 게시판에 공개된 글만 읽는다. p_idx 를 주면 그 글의 설명까지, 없으면 목록만
create or replace function public.wkly_portfolio_posts(p_key text, p_idx bigint[] default null)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> 'ee7e8ecdadffcec43715e688440270d216c66bd63c1345ad6cfad59e2eafaa1f' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if cardinality(p_idx) > 20 then raise exception 'range' using errcode = '22023'; end if;
  return (select coalesce(jsonb_agg(x order by x.idx desc), '[]'::jsonb) from (
    select c.idx, c.title, c.category, c.url, coalesce(c.photo, c.thumb) thumb, c.published_at at, m.client, m.period, m.place, m.scope,
      case when p_idx is not null then m.story end story, case when p_idx is not null then left(c.body, 6000) end body
    from public.wkly_contents c left join public.wkly_portfolio_meta m on m.idx = c.idx
    where c.kind = 'portfolio' and c.hidden is not true and (p_idx is null or c.idx = any (p_idx)) order by c.idx desc limit 500) x);
end $function$;
revoke all on function public.wkly_portfolio_posts(text, bigint[]) from public;
grant execute on function public.wkly_portfolio_posts(text, bigint[]) to anon, service_role;
