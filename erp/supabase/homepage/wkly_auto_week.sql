-- 홈페이지 DB(qtfxdqvrqtwuswjriosj) 함수 — 인트라넷 함수 auto-make 가 부른다 (2026-12-26 한 주 콘텐츠 자동 생성)
-- 공개된 글과 팝업 일정, 혼잡도만 읽는다. 브랜드 연락처(contact_email) · 답장 메모(reply_note)는 돌려주지 않는다
create or replace function public.wkly_auto_week(p_key text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> 'ee7e8ecdadffcec43715e688440270d216c66bd63c1345ad6cfad59e2eafaa1f' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 31 then raise exception 'range' using errcode = '22023'; end if;
  return jsonb_build_object(
    'popups', (select coalesce(jsonb_agg(x order by x."end"), '[]'::jsonb) from (
      select slug, title, region, start_date "start", end_date "end", hours, address, venue, image_url image, instagram, lat, lng
      from public.wkly_popups where status = 'published' and start_date <= p_to and end_date >= p_from order by end_date limit 200) x),
    'spaces', (select coalesce(jsonb_agg(x order by x.idx desc), '[]'::jsonb) from (
      select c.idx, c.title, left(c.summary, 1500) summary, array_remove(array_prepend(c.photo, array(select u from unnest(coalesce(c.images, '{}')) u where u is distinct from c.photo limit 6)), null) images,
        coalesce(s.guide -> 'points', '[]'::jsonb) points, coalesce(s.guide -> 'apply', '[]'::jsonb) apply
      from public.wkly_contents c left join public.wkly_seo s on s.idx = c.idx and s.board = c.board
      where c.hidden is not true and c.kind = 'space' and c.published_at >= now() - interval '90 days' order by c.idx desc limit 60) x),
    'items', (select coalesce(jsonb_agg(x order by x.idx desc), '[]'::jsonb) from (
      select idx, title, left(summary, 700) summary, category cat, array_remove(array_prepend(photo, array(select u from unnest(coalesce(images, '{}')) u where u is distinct from photo limit 3)), null) images
      from public.wkly_contents
      where hidden is not true and kind = 'item' and published_at >= now() - interval '60 days' and (photo is not null or cardinality(coalesce(images, '{}')) > 0) order by idx desc limit 200) x),
    'congest', (select jsonb_build_object('at', v::jsonb -> 'ts', 'areas', v::jsonb -> 'areas') from public.wkly_kv where k = 'congest_now' and at > now() - interval '3 hours'));
end $function$;
revoke all on function public.wkly_auto_week(text, date, date) from public;
grant execute on function public.wkly_auto_week(text, date, date) to anon, service_role;
