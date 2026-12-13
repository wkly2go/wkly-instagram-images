create or replace function public.gov_overview_for(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_agent uuid; v_today date := (now() at time zone 'Asia/Seoul')::date;
begin
  if not exists (select 1 from public.profiles where id = p_user and role = 'admin' and active and not is_agent) then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  select profile_id into v_agent from public.ai_agents where 'gov_suggest' = any(tools) limit 1;
  return jsonb_build_object(
    'today', v_today,
    'by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from public.gov_programs group by status) s),
    'by_track', (select coalesce(jsonb_object_agg(coalesce(track, '지원'), n), '{}'::jsonb) from (select track, count(*) n from public.gov_programs where status not in ('마감', '탈락') group by track) s),
    'recommended', (select count(*) from public.gov_programs where fit = '추천' and status not in ('마감', '탈락', '보류') and (apply_end is null or apply_end >= v_today)),
    'new_7d', (select count(*) from public.gov_programs where fit = '추천' and first_seen_at > now() - interval '7 days'),
    'deadlines', (select coalesce(jsonb_agg(d order by d->>'apply_end'), '[]'::jsonb) from (
       select jsonb_build_object('id', id, 'title', title, 'org', org, 'apply_end', apply_end, 'd', apply_end - v_today, 'fit', fit, 'fit_company', fit_company, 'status', status, 'track', track) d
       from public.gov_programs
       where apply_end between v_today and v_today + 14 and status not in ('마감', '탈락', '보류') and fit in ('추천', '검토')
       order by apply_end limit 8) x),
    'results', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'status', status, 'updated_at', updated_at::date) order by updated_at desc), '[]'::jsonb)
       from (select * from public.gov_programs where status in ('선정', '탈락', '제출') order by updated_at desc limit 5) r),
    'pending', (select coalesce(jsonb_object_agg(doc_key, n), '{}'::jsonb) from (select doc_key, count(*) n from public.gov_doc_suggestions where status = '대기' group by doc_key) p),
    'agent_id', v_agent,
    'agent_last', (select jsonb_build_object('at', created_at, 'status', status, 'instruction', left(instruction, 120), 'response', left(coalesce(response, ''), 400))
       from public.agent_instructions where agent_id = v_agent order by created_at desc limit 1)
  );
end $$;
revoke all on function public.gov_overview_for(uuid) from public, anon, authenticated;
grant execute on function public.gov_overview_for(uuid) to service_role;

create or replace function public.gov_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return public.gov_overview_for(auth.uid());
end $$;
revoke all on function public.gov_overview() from public, anon;
grant execute on function public.gov_overview() to authenticated;;

