-- 2026-12-19 점검에서 찾은 서버 오류 두 가지
-- 1) payments_shared_rows: 결제 표에 칸(proof_url · proof_name · card_paid)이 늘면서 'return type mismatch' 로 매번 실패
--    → 칸을 하나씩 적지 않고 줄 전체에서 계좌 칸만 비움(앞으로 칸이 늘어도 깨지지 않음)
-- 2) agent_client_report_save: 작성자로 적던 '리서치팀장 (AI)' 계정이 11/28 삭제되어 그 뒤 거래처 리포트 저장이 매번 실패
--    (research_items_created_by_fkey) → 있는 AI 계정(WKLY 총괄)으로, 없으면 대표로
create or replace function public.payments_shared_rows() returns setof public.payments
language sql stable security definer set search_path = public as $$
  select (jsonb_populate_record(null::public.payments, to_jsonb(p) - 'bank_name' - 'account_no' - 'account_holder')).*
  from public.payments p where public.is_active_member()
$$;

create or replace function public.agent_client_report_save(p_token text, p_client_id uuid, p_task_id uuid, p_company text, p_summary text, p_body text, p_tags text[] default null::text[], p_source_url text default null::text, p_brand text default null::text, p_verdict text default '완료'::text)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_owner uuid := 'd6ec347b-766a-427d-9aae-7957e830797f';
  v_agent uuid;
  v_title text := left(trim(p_company), 120) || ' 리서치 보고서';
  v_id uuid;
  v_new boolean := false;
  v_proj uuid;
begin
  perform public.agent_token_check(p_token, 'task');
  if coalesce(trim(p_company), '') = '' or coalesce(length(p_body), 0) < 200 then
    raise exception '회사 이름과 200자 이상의 본문이 필요합니다.' using errcode = '22023';
  end if;
  if p_body ~ '\d{6}\s*-\s*[1-4]\d{6}' then
    raise exception '주민등록번호 형식이 들어 있어 저장하지 않습니다.' using errcode = '22023';
  end if;
  -- 작성자: 지금 있는 AI 계정(API 에이전트 실행기의 주인) → 없으면 대표
  select p.id into v_agent from public.profiles p where p.is_agent and p.active and p.name = 'WKLY 총괄' limit 1;
  v_agent := coalesce(v_agent, v_owner);
  select ri.id into v_id from public.research_items ri
    where ri.kind = '거래처 리포트' and ((p_client_id is not null and ri.client_id = p_client_id) or ri.title = v_title)
    order by ri.updated_at desc limit 1;
  select p.id into v_proj from public.projects p where p.client_id = p_client_id order by p.updated_at desc limit 1;
  if v_id is null then
    insert into public.research_items (kind, title, summary, body, tags, source_url, source_name, brand_name, client_id, project_id, section, biz, status, shared_to, collected_by_agent, created_by)
    values ('거래처 리포트', v_title, left(p_summary, 1000), left(p_body, 60000), coalesce(p_tags, array['거래처 리포트']), p_source_url, 'AI 리서치', coalesce(p_brand, trim(p_company)), p_client_id, v_proj, '사업 기회', '공통', '새 자료', v_owner, v_agent, v_agent)
    returning id into v_id;
    v_new := true;
  else
    update public.research_items set title = v_title, summary = left(p_summary, 1000), body = left(p_body, 60000),
      tags = coalesce(p_tags, tags), source_url = coalesce(p_source_url, source_url), brand_name = coalesce(p_brand, brand_name),
      client_id = coalesce(client_id, p_client_id), project_id = coalesce(v_proj, project_id), status = '새 자료', updated_at = now()
    where id = v_id;
  end if;
  if p_task_id is not null then
    update public.tasks set status = '완료', completed_at = now(), updated_at = now(),
      memo = coalesce(memo, '') || E'\n리포트 작성 완료 (리서치 메뉴 · ' || v_title || ')'
    where id = p_task_id and title like '[거래처 리포트]%';
  end if;
  insert into public.agent_reports (job_name, report_date, run_at, verdict, title, summary, body)
  values ('WKLY-거래처 리포트 작성', (now() at time zone 'Asia/Seoul')::date, now(),
    case when p_verdict in ('완료', '일부 실패') then p_verdict else '완료' end,
    'WKLY-거래처 리포트 · ' || left(trim(p_company), 60),
    case when v_new then '새로 작성' else '갱신' end || ' · ' || v_title, left(p_summary, 2000))
  on conflict (job_name, report_date, title) do update set run_at = excluded.run_at, summary = excluded.summary, body = excluded.body, verdict = excluded.verdict;
  return jsonb_build_object('ok', true, 'id', v_id, 'new', v_new, 'title', v_title);
end $function$;
