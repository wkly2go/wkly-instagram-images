create or replace function public.design_g2b_item_classes(p_after text, p_limit integer) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(code || '|' || name order by code), '{}') from (
    select c.code, c.name from design.g2b_classes c
    where c.level = 8 and c.use_yn and c.code ~ '^(30|39|40|56)' and c.code > coalesce(p_after, '')
    order by c.code limit least(greatest(coalesce(p_limit, 6), 1), 20)) t
$$;
revoke all on function public.design_g2b_item_classes(text, integer) from public, anon, authenticated;
grant execute on function public.design_g2b_item_classes(text, integer) to service_role;;

