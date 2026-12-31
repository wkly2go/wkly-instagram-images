-- 홈페이지 DB(qtfxdqvrqtwuswjriosj) 함수 — 인트라넷 함수 letter-week 가 부른다 (2026-12-25 뉴스레터 제작)
-- 정한 기간에 새로 올라온 글과 곧 열고 닫는 팝업만 읽는다. 구독자는 광고 메일에 동의한 사람 수만 주고 주소는 주지 않는다.
-- 팝업은 보내는 날(p_to 다음 날 · 월요일)부터 이레 안에 열거나 닫는 곳만 (2026-12-31 월요일 발송)
create or replace function public.wkly_letter_week(p_key text, p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
begin
  if encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') <> 'ee7e8ecdadffcec43715e688440270d216c66bd63c1345ad6cfad59e2eafaa1f' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 31 then raise exception 'range' using errcode = '22023'; end if;
  return jsonb_build_object(
    'posts', (select coalesce(jsonb_agg(x order by x.at desc), '[]'::jsonb) from (
      select idx::text idx, kind, title, category, url, coalesce(photo, thumb) photo, summary, start_date "start", end_date "end", (published_at at time zone 'Asia/Seoul')::date::text at
      from public.wkly_contents
      where hidden is not true and kind in ('trend', 'interview', 'item', 'space', 'portfolio')
        and published_at >= (p_from::timestamp at time zone 'Asia/Seoul') and published_at < ((p_to + 1)::timestamp at time zone 'Asia/Seoul')
      order by published_at desc limit 200) x),
    'popups', (select coalesce(jsonb_agg(x order by x."start", x."end"), '[]'::jsonb) from (
      select idx::text idx, title, url, summary, start_date "start", end_date "end"
      from public.wkly_contents
      where hidden is not true and kind = 'popup' and (start_date between p_to + 1 and p_to + 7 or end_date between p_to + 1 and p_to + 7)
      order by start_date desc limit 60) x),
    'readers', (select count(*) from public.wkly_subscribers where status = '구독' and ad_consent),
    -- 어디서 신청했는지: 이름만 있는 묶음별 사람 수 (주소는 주지 않음)
    'sources', (select coalesce(jsonb_agg(x order by x.n desc, x.source), '[]'::jsonb) from (
      select coalesce(nullif(source, ''), 'main') source, count(*) n, count(*) filter (where ad_consent) ok, count(*) filter (where created_at >= now() - interval '7 days') week
      from public.wkly_subscribers where status = '구독' group by 1 limit 100) x));
end $function$;
revoke all on function public.wkly_letter_week(text, date, date) from public;
grant execute on function public.wkly_letter_week(text, date, date) to anon, service_role;
