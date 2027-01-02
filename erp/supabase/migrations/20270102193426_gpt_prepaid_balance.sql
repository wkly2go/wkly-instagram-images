-- OpenAI owns debit order. Retain separate evidence for existing prepaid funds.
-- No change to the grant-only RPC, service role access, or any existing approval.
alter table private.wkly_grant_checks
  add column gpt_prepaid_usd numeric,
  add constraint wkly_prepaid_split check (gpt_prepaid_usd is null or
    (provider='chatgpt' and gpt_prepaid_usd between 0 and balance_usd
      and gpt_prepaid_usd=round(gpt_prepaid_usd,2) and billing_off));

create or replace function public.wkly_credit_status()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare state jsonb; last_check private.wkly_grant_checks;
begin
  if public.is_admin() is not true or not exists (
    select 1 from public.profiles where id=auth.uid() and active and not is_agent
  ) then raise exception '관리자만 확인할 수 있습니다.' using errcode='42501'; end if;
  state := public.wkly_grant_status();
  select * into last_check from private.wkly_grant_checks
    where provider='chatgpt' order by checked_at desc,id desc limit 1;
  if last_check.gpt_prepaid_usd is not null
     and last_check.checked_at=(state #>> '{checks,chatgpt,at}')::timestamptz then
    state := jsonb_set(state,'{checks,chatgpt,prepaid}',to_jsonb(last_check.gpt_prepaid_usd));
  end if;
  return state;
end $$;
revoke all on function public.wkly_credit_status() from public,anon,service_role;
grant execute on function public.wkly_credit_status() to authenticated;

-- This is a manual check, not a purchase. The original promotional ceiling is
-- never rewritten with purchased credit. All requests still use wkly_grant_hold.
create or replace function public.wkly_gpt_balance_confirm(
  p_free numeric, p_paid numeric, p_total numeric, p_billing_off boolean,
  p_prepaid_only boolean, p_use_existing boolean, p_new_grant boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a private.wkly_gpt_approval; p private.wkly_editor_policy; last_check private.wkly_grant_checks;
  stamp timestamptz; prior_paid numeric; prior_free numeric; spent numeric;
begin
  if public.is_admin() is not true or not exists (
    select 1 from public.profiles where id=auth.uid() and active and not is_agent
  ) then raise exception '관리자만 확인할 수 있습니다.' using errcode='42501'; end if;
  if (p_free between 0 and 999999.99 and p_paid between 0 and 999999.99
      and p_total between 0 and 999999.99 and p_free=round(p_free,2)
      and p_paid=round(p_paid,2) and p_total=p_free+p_paid) is not true then
    raise exception '무료 잔액과 기존 구매 잔액의 합이 현재 총 잔액과 일치해야 합니다.' using errcode='22023';
  end if;
  if p_billing_off is not true or p_prepaid_only is not true then
    raise exception '자동 충전이 꺼져 있고 추가 청구가 없는 선불 계정만 사용할 수 있습니다.' using errcode='22023';
  end if;
  if p_paid>0 and p_use_existing is not true then
    raise exception '기존 구매 잔액 사용 동의가 필요합니다.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('wkly_grant_hold'));
  select * into a from private.wkly_gpt_approval where singleton for update;
  select * into p from private.wkly_editor_policy where provider='chatgpt' for update;
  if a.singleton is null or p.provider is null then
    raise exception '승인된 GPT 연결이 없습니다.' using errcode='22023';
  end if;
  if exists(select 1 from private.wkly_editor_jobs where provider='chatgpt' and state in ('held','unknown')) then
    raise exception '처리 중이거나 결과가 불확실한 GPT 요청의 사용량 확인이 필요합니다.' using errcode='22023';
  end if;
  select * into last_check from private.wkly_grant_checks where provider='chatgpt'
    order by checked_at desc,id desc limit 1;
  select gpt_prepaid_usd into prior_paid from private.wkly_grant_checks
    where provider='chatgpt' and gpt_prepaid_usd is not null order by checked_at desc,id desc limit 1;
  if prior_paid is not null and p_paid>prior_paid then
    raise exception '기존 구매 잔액보다 늘어난 구매분은 사용할 수 없습니다.' using errcode='22023';
  end if;
  prior_free := coalesce(last_check.balance_usd-coalesce(last_check.gpt_prepaid_usd,0),a.promotional_usd);
  spent := private.wkly_grant_used('chatgpt',p.confirmed_at);
  if (p_free>prior_free or p_free>greatest(0,prior_free-spent+greatest(1,spent*0.1))) and p_new_grant is not true then
    raise exception '기록보다 많이 남아 있습니다. 무료 지급분 증가를 확인해 주세요.' using errcode='22023';
  end if;
  stamp := clock_timestamp();
  -- Neither the cumulative pilot limit nor the deadline can be raised by a recheck.
  update private.wkly_editor_policy set available_usd=p_total,
    pilot_from=coalesce(pilot_from,confirmed_at), confirmed_at=stamp where provider='chatgpt';
  update private.wkly_gpt_approval set checked_at=stamp, valid_until=stamp+interval '24 hours',
    billing_off=true, hard_limit_usd=least(hard_limit_usd,p.limit_usd), enabled=p_total>0 where singleton;
  insert into private.wkly_grant_checks(provider,balance_usd,gpt_prepaid_usd,billing_off,new_grant,checked_by,checked_at,valid_until)
    values('chatgpt',p_total,p_paid,true,coalesce(p_new_grant,false),auth.uid(),stamp,stamp+interval '24 hours');
  return public.wkly_credit_status();
end $$;
revoke all on function public.wkly_gpt_balance_confirm(numeric,numeric,numeric,boolean,boolean,boolean,boolean)
  from public,anon,service_role;
grant execute on function public.wkly_gpt_balance_confirm(numeric,numeric,numeric,boolean,boolean,boolean,boolean)
  to authenticated;
