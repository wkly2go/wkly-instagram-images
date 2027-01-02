-- 관리자만 Workers Free 확인을 기록한다. 시각, 경로, 유효 기간은 클라이언트가 정할 수 없다.
create or replace function public.ai_meta_free_plan(p_plan text, p_no_overage boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare stamp timestamptz;
begin
  if public.is_admin() is not true or not exists (select 1 from public.profiles where id = auth.uid() and active and not is_agent) then
    raise exception '관리자만 확인할 수 있습니다.' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_spare_open'));
  if p_plan = 'stop' and p_no_overage is false then
    delete from private.ai_team_free_proof where endpoint='wkly-erp.pages.dev/ai-spare';
    update private.ai_team_members set use=false where provider='meta';
  elsif p_plan = 'workers_free' and p_no_overage is true then
    stamp := clock_timestamp();
    insert into private.ai_team_free_proof(endpoint, plan, overage_disabled, verified_at, valid_until)
      values('wkly-erp.pages.dev/ai-spare','workers_free',true,stamp,stamp+interval '1 hour')
    on conflict(endpoint) do update set verified_at=excluded.verified_at,valid_until=excluded.valid_until;
    update private.ai_team_members set use=true where provider='meta';
  else
    raise exception '초과 과금이 차단된 Workers Free 계정만 확인할 수 있습니다.' using errcode='22023';
  end if;
  return public.ai_talk_status();
end $$;
revoke all on function public.ai_meta_free_plan(text,boolean) from public, anon, service_role;
grant execute on function public.ai_meta_free_plan(text,boolean) to authenticated;

-- 금액을 분리하지 않은 이전 요청은 직접 받을 수 없다. 확인 단위는 미사용 잔액이다.
revoke all on function public.wkly_grant_confirm(text,numeric,boolean,boolean) from public,anon,authenticated,service_role;
create or replace function public.wkly_free_grant_confirm(
  p_provider text, p_free numeric, p_paid numeric, p_total numeric, p_billing_off boolean,
  p_paid_blocked boolean, p_new_grant boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if public.is_admin() is not true or not exists (select 1 from public.profiles where id=auth.uid() and active and not is_agent) then
    raise exception '관리자만 확인할 수 있습니다.' using errcode='42501';
  end if;
  if (p_free between 0 and 999999.99 and p_paid between 0 and 999999.99 and p_total between 0 and 999999.99
      and p_free=round(p_free,2) and p_paid=round(p_paid,2) and p_total=p_free+p_paid) is not true then
    raise exception '무료 지급 잔액과 구매 잔액의 합이 현재 총 잔액과 일치해야 합니다.' using errcode='22023';
  end if;
  if p_paid_blocked is not true or p_billing_off is not true then
    raise exception '구매분 사용과 추가 결제 차단을 모두 확인해야 합니다.' using errcode='22023';
  end if;
  -- 기존 확인의 시범 기간, 모델, 사용량, 정산, 예약 잠금을 그대로 쓴다.
  perform pg_advisory_xact_lock(hashtext('wkly_grant_hold'));
  perform public.wkly_grant_confirm(p_provider,p_free,p_billing_off,p_new_grant);
  if p_provider='chatgpt' then
    update private.wkly_gpt_approval a set hard_limit_usd=least(a.hard_limit_usd,p.limit_usd)
      from private.wkly_editor_policy p where p.provider='chatgpt' and p.limit_usd>0 and a.singleton;
  end if;
  return public.wkly_grant_status();
end $$;
revoke all on function public.wkly_free_grant_confirm(text,numeric,numeric,numeric,boolean,boolean,boolean) from public,anon,service_role;
grant execute on function public.wkly_free_grant_confirm(text,numeric,numeric,numeric,boolean,boolean,boolean) to authenticated;

-- 예전 GPT 확인에는 구매분이 섞여 있었다. 이력은 그대로 두고 분리 확인 전까지 중지한다.
update private.wkly_gpt_approval set enabled=false where singleton;
-- 함께 만들기의 Claude만 활성화한다. 매 차례 기존 지급분 확인과 공동 한도를 다시 적용한다.
update private.ai_team_members set use=true where provider='claude'
  and not shared and error is null and private.wkly_other_block() is null;
insert into public.usage_checks(key,area,device,who,title,steps,expect,path,since,sort) values
('ai-free-partners','AI','PC','관리자','무료 협업 경로와 차단 확인',
 '공개 예시로 Meta, Gemini, Grok을 각각 선택합니다. 무료 조건을 확인할 수 없으면 요청을 중단합니다.',
 'Meta는 Workers Free 확인과 한도 예약이 필요합니다. Gemini 기기 실행과 Grok 웹 의견은 유료 API를 호출하지 않습니다.',
 '/review?s=pair','2027-01-02',1110) on conflict(key) do nothing;
