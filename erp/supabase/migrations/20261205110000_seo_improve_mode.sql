-- 검색 노출 '자동 개선' (2026-12-05 대표 지시 '자동 개선 버튼 만들어')
-- 화면 단추가 검색 노출 AI 에게 이번 회차 지시로 개선안 작성을 맡기면, AI 는 agent_seo_save 에 mode 'improve' 로
-- 개선안 보고('검색 노출 개선안 · 날짜')만 저장한다. 측정표 · 알림은 그대로. 홈페이지는 사람이 고친다.

create or replace function public.agent_seo_save(p_token text, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_items jsonb := coalesce(p->'items', '[]'::jsonb);
  v_summary text := left(coalesce(p->>'summary', ''), 600);
  v_body text := coalesce(p->>'body', '');
  v_n int := 0; v_worse int; v_names text; v_id uuid; v_ceo uuid;
begin
  perform public.agent_token_check(p_token, 'task');
  -- 자동 개선안: 화면 '자동 개선' 단추로 맡긴 회차 — 개선안 보고만 남기고 측정표(seo_checks) · 알림은 건드리지 않음
  if p->>'mode' = 'improve' then
    if char_length(v_summary) < 10 or char_length(v_body) < 50 then raise exception 'summary 와 body 를 채워 주세요.'; end if;
    insert into public.agent_reports (job_name, report_date, run_at, verdict, title, summary, body)
    values ('SEO 검색 노출', v_today, now(), '완료', '검색 노출 개선안 · ' || v_today, v_summary, left(v_body, 30000))
    on conflict (job_name, report_date, title) do update set run_at = excluded.run_at, verdict = excluded.verdict, summary = excluded.summary, body = excluded.body
    returning id into v_id;
    return jsonb_build_object('ok', true, 'mode', 'improve', 'report_id', v_id);
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) > 80 then raise exception 'items 는 80개 이하의 목록이어야 합니다.'; end if;
  if char_length(v_summary) < 10 or char_length(v_body) < 50 then raise exception 'summary 와 body 를 채워 주세요.'; end if;

  insert into public.seo_checks (checked_on, kind, item, score, status, value, target, note, source, updated_at)
  select v_today, i->>'kind', left(i->>'item', 120),
         case when (i->>'score') ~ '^\d{1,3}$' and (i->>'score')::int between 0 and 100 then (i->>'score')::int end,
         case when i->>'status' in ('양호', '주의', '미흡', '미측정') then i->>'status' else '미측정' end,
         left(i->>'value', 500), left(i->>'target', 200), left(i->>'note', 800), left(coalesce(i->>'source', '검색 노출 AI'), 300), now()
    from jsonb_array_elements(v_items) i
   where i->>'kind' in ('SEO', 'AEO', 'GEO') and char_length(coalesce(i->>'item', '')) between 1 and 120
  on conflict (checked_on, kind, item) do update set score = excluded.score, status = excluded.status, value = excluded.value,
    target = excluded.target, note = excluded.note, source = excluded.source, updated_at = now()
    where public.seo_checks.source is distinct from '자동 점검 (서버)';
  get diagnostics v_n = row_count;

  insert into public.agent_reports (job_name, report_date, run_at, verdict, title, summary, body)
  values ('SEO 검색 노출', v_today, now(), '완료', '검색 노출 일지 · ' || v_today, v_summary, left(v_body, 30000))
  on conflict (job_name, report_date, title) do update set run_at = excluded.run_at, verdict = excluded.verdict, summary = excluded.summary, body = excluded.body
  returning id into v_id;

  -- 지난 측정보다 나빠진 항목(양호 → 주의 · 미흡, 주의 → 미흡)이 있을 때만 대표에게 알림 (20시간에 한 번 · 제목 고정)
  select count(*), string_agg(t.item, ' · ') into v_worse, v_names from public.seo_checks t
    join lateral (select status from public.seo_checks y where y.kind = t.kind and y.item = t.item and y.checked_on < v_today and y.checked_on >= v_today - 7 order by y.checked_on desc limit 1) y on true
   where t.checked_on = v_today and ((y.status = '양호' and t.status in ('주의', '미흡')) or (y.status = '주의' and t.status = '미흡'));
  if v_worse > 0 then
    select id into v_ceo from public.profiles where role = 'admin' and active and not coalesce(is_agent, false) order by created_at limit 1;
    if v_ceo is not null and not exists (select 1 from public.notifications where user_id = v_ceo and title = '검색 노출 · 나빠진 항목이 있습니다' and created_at > now() - interval '20 hours') then
      perform public.notify(v_ceo, '시스템', '검색 노출 · 나빠진 항목이 있습니다', v_worse || '개 항목 · ' || left(v_names, 160), '/ads?tab=seo');
    end if;
  end if;
  return jsonb_build_object('ok', true, 'saved', v_n, 'worse', v_worse, 'worse_items', left(coalesce(v_names, ''), 400), 'report_id', v_id);
end $$;
revoke all on function public.agent_seo_save(text, jsonb) from public, anon, authenticated;
grant execute on function public.agent_seo_save(text, jsonb) to service_role;
