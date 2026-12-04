-- 영업 자동 점검(2분마다 private.sales_ops_pulse) 가볍게 (2026-12-03 대표 지시 '남은 느림 요인도 고쳐')
--  1) 문의 메일 추적 · 서면 인터뷰 메일 확인: 문의(인터뷰)마다 메일 색인을 처음부터 훑던 것을
--     메일 색인을 한 번만 읽어 주소로 짝짓게 바꿈 (결과는 같음 · 1.06초 → 0.06초)
--  2) 단계마다 걸린 시간(last_ms · max_ms)을 남겨 느린 단계를 바로 알 수 있게 함
--  3) 다른 작업이 잡은 자료를 5초 넘게 기다리면 그 단계만 다음 차례로 미룸 (한 번에 70초씩 붙잡던 일 방지)
-- 지금 들어 있는 함수 본문에서 해당 부분만 바꾼다. 이미 바뀌어 있으면 건너뜀.

alter table private.sales_ops_steps add column if not exists last_ms integer, add column if not exists max_ms integer;

do $do$
declare d text; a int; b int;
begin
  -- 문의 메일 응대 추적
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'private' and p.proname = 'sales_inquiry_thread_tick';
  if d is not null and position('mm as materialized' in d) = 0 then
    a := position('seed as (' in d); b := position('msgs as (' in d);
    if a = 0 or b < a then raise exception 'sales_inquiry_thread_tick: 바꿀 자리를 찾지 못함'; end if;
    execute substr(d, 1, a - 1) || $new$mm as materialized (
      select m.thread_id, m.sent_at, lower(m.from_addr) as f, lower(coalesce(m.to_addr, '')) as t, ('SENT' = any (m.labels)) as is_out
      from public.mail_index m
      where m.thread_id is not null and not ('DRAFT' = any (m.labels))
        and m.sent_at >= (select min(i.submitted_at) - interval '2 hours' from inq i)
    ),
    -- 문의한 주소가 보냈거나, 우리가 그 주소로 보낸 메일이 들어 있는 대화
    seed as (
      select i.id, m.thread_id
      from inq i join mm m on m.f = i.email and m.sent_at >= i.submitted_at - interval '2 hours'
      union
      select i.id, m.thread_id
      from inq i join mm m on m.is_out and m.sent_at >= i.submitted_at - interval '2 hours' and position(i.email in m.t) > 0
    ),
    -- 그 대화의 메일 전부 (임시 저장 제외 · 회사 주소에서 받은 메일 제외)
    $new$ || substr(d, b);
  end if;

  -- 서면 인터뷰 메일 확인
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'private' and p.proname = 'sales_interview_mail_tick';
  if d is not null and position('mm as materialized' in d) = 0 then
    a := position('seed as (' in d); b := position('msgs as (' in d);
    if a = 0 or b < a then raise exception 'sales_interview_mail_tick: 바꿀 자리를 찾지 못함'; end if;
    execute substr(d, 1, a - 1) || $new$ive as (
      select iv.id, iv.since, e.e from iv cross join lateral unnest(iv.emails) as e(e)
    ),
    mm as materialized (
      select m.thread_id, m.sent_at, lower(m.from_addr) as f, lower(coalesce(m.to_addr, '')) as t, ('SENT' = any (m.labels)) as is_out
      from public.mail_index m
      where m.thread_id is not null and not ('DRAFT' = any (m.labels))
        and m.sent_at >= (select min(iv.since) from iv)
    ),
    -- 연락처 주소가 보냈거나 우리가 그 주소로 보낸 메일이 들어 있는 대화
    seed as (
      select ive.id, m.thread_id
      from ive join mm m on m.f = ive.e and m.sent_at >= ive.since
      union
      select ive.id, m.thread_id
      from ive join mm m on m.is_out and m.sent_at >= ive.since and position(ive.e in m.t) > 0
    ),
    -- 그 대화의 메일 (임시 저장 · 회사 주소에서 받은 메일 · 자동 응답 제외)
    $new$ || substr(d, b);
  end if;

  -- 2분마다 도는 본체: 단계별 걸린 시간 기록 · 자료 잠금 대기 5초 한도
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
   where ns.nspname = 'private' and p.proname = 'sales_ops_pulse';
  if d is not null and position('last_ms' in d) = 0 then
    if position('slot timestamptz;' in d) = 0 or position($s$execute 'select '||s.call;$s$ in d) = 0
       or position('last_ok_slot=slot,consecutive_fails=0 where' in d) = 0
       or position('then return 0;end if;' in d) = 0 then
      raise exception 'sales_ops_pulse: 바꿀 자리를 찾지 못함';
    end if;
    d := replace(d, 'slot timestamptz;', 'slot timestamptz;t0 timestamptz;');
    d := replace(d, 'then return 0;end if;', $s$then return 0;end if;
 perform set_config('lock_timeout','5s',true);$s$);
    d := replace(d, $s$execute 'select '||s.call;$s$, $s$t0:=clock_timestamp();
   execute 'select '||s.call;$s$);
    d := replace(d, 'last_ok_slot=slot,consecutive_fails=0 where',
      'last_ok_slot=slot,consecutive_fails=0,last_ms=(extract(epoch from clock_timestamp()-t0)*1000)::integer,max_ms=greatest(coalesce(max_ms,0),(extract(epoch from clock_timestamp()-t0)*1000)::integer) where');
    execute d;
  end if;
end $do$;

-- 4) '실행 묶음 준비'(한 번에 3초 남짓)는 5~10분마다 → 30분마다 (단계별 시간 기록으로 확인한 가장 무거운 단계)
update private.sales_ops_steps set every_min = 30, work_every_min = 30 where step = 'execution_material' and every_min = 5;
