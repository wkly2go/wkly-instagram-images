create or replace function public.festival_weekend() returns jsonb language sql stable security definer set search_path to 'public' as $$
  with d as (select (now() at time zone 'Asia/Seoul')::date t),
  w as (select case when extract(isodow from t) in (6,7) then t - (extract(isodow from t)::int - 6) else t + (6 - extract(isodow from t)::int) end sat from d)
  select coalesce(jsonb_agg(x order by o), '[]'::jsonb) from (
    select jsonb_build_object('id',contentid,'t',title,'s',event_start,'e',event_end,'a',regexp_replace(coalesce(addr,''),'\s*\(.*\)$',''),'r',region,'img',image_url) x,
           row_number() over (order by (event_end - event_start) > 60, event_end, event_start desc) o
    from tour_festivals, w
    where region in ('도심','강남','홍대','용산','여의도','성수','잠실')
      and event_start <= w.sat + 1 and event_end >= w.sat
      and image_url is not null and image_url <> ''
      and coalesce(status,'') not in ('숨김','제외')
  ) q where o <= 3 $$;
revoke all on function public.festival_weekend() from public, anon, authenticated;
select public.festival_weekend()::text;;

