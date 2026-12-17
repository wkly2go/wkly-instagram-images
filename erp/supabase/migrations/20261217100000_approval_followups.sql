-- 결재 승인 → 그 결재를 올린 에이전트가 바로 후속 작업 (2026-12-17 대표 지시
-- '에이전트들이 올린 결재를 내가 승인하면 바로 작업을 할 수 있도록 · 모든 에이전트 공통')
--
-- 대표가 AI 가 올린 결재를 '승인'하면 트리거가 그 결재를 낸 에이전트를 찾아 곧바로 일을 맡긴다.
--   ① 인트라넷 API 에이전트(api_agents) — payload.agent_code, 또는 결재 종류(payload.type)로 찾음
--      → 함수 api-agents 'assist_run'(예약 열쇠)으로 지금 한 회차 실행 · 이번 회차 지시 = 결재 내용
--   ② 채팅 AI 팀원(요청자가 AI 계정) → agent_instructions 지시 → agent-chat 이 바로 처리
--      (답은 기존 트리거가 결재 기록에 'AI 답변'으로 붙임)
--   ③ 맥미니 예약 작업(payload.source = 작업 이름 · 요청자 없음) — 서버가 사용자 컴퓨터의 작업을
--      깨울 길이 없어 '대기'로 남김 → 그 작업이 다음 실행 때 맨 먼저 이 표의 자기 몫을 처리
-- 결과는 표 approval_followups 와 결재 기록(AI 답변)에 남는다. 발송 · 게시 · 결제 금지 규칙은 그대로.

create table if not exists public.approval_followups (
  id             uuid primary key default gen_random_uuid(),
  approval_id    uuid not null unique references public.approvals (id) on delete cascade,
  target         text not null check (target in ('api', 'chat', 'routine')),
  agent_code     text,
  agent_profile  uuid references public.profiles (id) on delete set null,
  source         text,
  status         text not null default '대기' check (status in ('대기', '실행 중', '완료', '실패')),
  note           text check (note is null or char_length(note) <= 2000),
  request_id     bigint,
  attempts       int not null default 0,
  run_id         uuid,
  instruction_id uuid,
  result         text check (result is null or char_length(result) <= 4000),
  created_at     timestamptz not null default now(),
  started_at     timestamptz,
  finished_at    timestamptz
);
create index if not exists approval_followups_open on public.approval_followups (status, target) where status in ('대기', '실행 중');

alter table public.approval_followups enable row level security;
create policy approval_followups_read on public.approval_followups for select to authenticated
  using ((select public.is_admin()));
revoke all on public.approval_followups from anon;
grant select on public.approval_followups to authenticated;

-- 결재 종류 → API 에이전트 (payload.agent_code 가 없을 때)
create or replace function private.approval_agent_code(p_payload jsonb)
returns text language sql immutable set search_path = '' as $$
  select coalesce(nullif(p_payload ->> 'agent_code', ''),
    case p_payload ->> 'type'
      when 'interview_report_plan' then 'IV'
      when 'ad_plan' then 'AD'
      when 'ad_assets' then 'AD'
      when 'seo_improve' then 'SEO'
    end)
$$;

-- 이번 회차 지시 글
create or replace function private.approval_followup_note(a public.approvals)
returns text language sql stable set search_path = '' as $$
  select left(format(
    E'[결재 승인 · 바로 실행] 내가 올린 결재 "%s"(%s · 결재 id %s)를 대표가 %s 승인했습니다.%s\n'
    'payload: %s\n\n이 승인 내용대로 지금 할 수 있는 후속 작업을 바로 처리하세요. 승인은 결재에 적힌 범위까지만이며 발송 · 게시 · 결제 금지 등 기존 규칙과 도구 범위는 그대로입니다. 할 수 없는 부분은 이유와 남은 일을 적고, 마지막에 무엇을 했는지 짧게 보고하세요.\n\n결재 내용:\n%s',
    a.title, a.kind, a.id, to_char(coalesce(a.decided_at, now()) at time zone 'Asia/Seoul', 'MM-DD HH24:MI'),
    case when nullif(btrim(coalesce(a.decision_comment, '')), '') is not null then E'\n대표 의견: ' || btrim(a.decision_comment) else '' end,
    left(coalesce(a.payload, '{}'::jsonb)::text, 300),
    left(coalesce(a.content, ''), 1200)), 2000)
$$;

-- API 에이전트 실행 요청 보내기 (예약 열쇠 · 비동기)
create or replace function private.approval_followup_post(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare f public.approval_followups%rowtype; v_key text; v_req bigint; v_by uuid;
begin
  select * into f from public.approval_followups where id = p_id;
  if not found or f.target <> 'api' then return; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then
    update public.approval_followups set status = '실패', result = '예약 열쇠가 없어 실행하지 못했습니다.', finished_at = now() where id = p_id;
    return;
  end if;
  select decided_by into v_by from public.approvals where id = f.approval_id;
  v_req := net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/api-agents',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := jsonb_build_object('action', 'assist_run', 'code', f.agent_code, 'note', f.note, 'requested_by', v_by),
    timeout_milliseconds := 10000
  );
  update public.approval_followups set request_id = v_req, attempts = attempts + 1, status = '실행 중', started_at = coalesce(started_at, now()) where id = p_id;
end $$;
revoke all on function private.approval_followup_post(uuid) from public;

-- 승인되는 순간 맡기기
create or replace function private.approval_followup_dispatch()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_code text; v_agent boolean; v_note text; v_id uuid; v_ins uuid;
begin
  if new.status <> '승인' or old.status = '승인' then return null; end if;
  if exists (select 1 from public.approval_followups where approval_id = new.id) then return null; end if;
  v_note := private.approval_followup_note(new);
  v_code := private.approval_agent_code(new.payload);
  if v_code is not null and exists (select 1 from public.api_agents where code = v_code) then
    insert into public.approval_followups (approval_id, target, agent_code, note) values (new.id, 'api', v_code, v_note) returning id into v_id;
    perform private.approval_followup_post(v_id);
    return null;
  end if;
  select p.is_agent into v_agent from public.profiles p where p.id = new.requested_by;
  if coalesce(v_agent, false) then
    insert into public.agent_instructions (agent_id, instruction, created_by)
    values (new.requested_by, v_note, coalesce(new.decided_by, auth.uid())) returning id into v_ins;
    insert into public.approval_followups (approval_id, target, agent_profile, note, instruction_id, status, started_at)
    values (new.id, 'chat', new.requested_by, v_note, v_ins, '실행 중', now());
    -- AI 의 답을 결재 기록에 붙이도록 (private.approval_agent_reply 가 ref_id 로 찾음)
    update public.approval_activity set ref_id = v_ins
      where id = (select x.id from public.approval_activity x where x.approval_id = new.id and x.kind = '승인' and x.ref_id is null order by x.created_at desc limit 1);
    return null;
  end if;
  if nullif(btrim(coalesce(new.payload ->> 'source', '')), '') is not null then
    insert into public.approval_followups (approval_id, target, source, note) values (new.id, 'routine', btrim(new.payload ->> 'source'), v_note);
  end if;
  return null;
exception when others then
  raise warning 'approval_followup_dispatch: %', sqlerrm;
  return null;
end $$;
-- approvals_log(승인 기록) 다음에 돌도록 이름을 뒤로
create or replace trigger approvals_zz_followup after update of status on public.approvals
  for each row execute function private.approval_followup_dispatch();

-- 진행 확인 (2분마다 · 할 일이 있을 때만): 요청 실패는 다시 보내고, 끝난 실행은 결과를 결재 기록에 붙임
create or replace function private.approval_followup_tick()
returns void language plpgsql security definer set search_path = '' as $$
declare f record; v_code int; v_body text; v_run uuid; r record; i record;
begin
  for f in select * from public.approval_followups where status = '실행 중' and target = 'api' order by created_at limit 20 loop
    if f.run_id is null then
      select status_code, content into v_code, v_body from net._http_response where id = f.request_id;
      if v_code is null then
        if f.started_at < now() - interval '10 minutes' then perform private.approval_followup_post(f.id); end if;
        continue;
      end if;
      if v_code = 202 then
        begin v_run := (v_body::jsonb ->> 'run_id')::uuid; exception when others then v_run := null; end;
        update public.approval_followups set run_id = v_run where id = f.id;
      elsif f.attempts < 8 then
        perform private.approval_followup_post(f.id); -- 그 에이전트가 다른 회차를 도는 중(409) 등 → 다시
      else
        update public.approval_followups set status = '실패', finished_at = now(), result = left('실행을 시작하지 못했습니다: ' || coalesce(v_body, ''), 4000) where id = f.id;
        insert into public.approval_activity (approval_id, user_id, kind, body) values (f.approval_id, null, 'AI 답변', left('[후속 실행 실패] ' || f.agent_code || ' 에이전트를 시작하지 못했습니다. ' || coalesce(v_body, ''), 4000));
      end if;
    else
      select * into r from public.api_agent_runs where id = f.run_id;
      if r.finished_at is not null then
        update public.approval_followups set status = case when r.status = '완료' then '완료' else '실패' end, finished_at = r.finished_at,
          result = left(coalesce(nullif(r.result, ''), r.error, r.status), 4000) where id = f.id;
        insert into public.approval_activity (approval_id, user_id, kind, body)
        values (f.approval_id, null, 'AI 답변', left(format('[%s 에이전트 · 승인 후속 %s] %s', f.agent_code, r.status, coalesce(nullif(r.result, ''), r.error, '')), 4000));
      end if;
    end if;
  end loop;
  for f in select * from public.approval_followups where status = '실행 중' and target = 'chat' limit 20 loop
    select * into i from public.agent_instructions where id = f.instruction_id;
    if not found then
      update public.approval_followups set status = '실패', finished_at = now(), result = '지시가 지워졌습니다.' where id = f.id;
    elsif i.status in ('완료', '보류') then
      update public.approval_followups set status = case when i.status = '완료' then '완료' else '실패' end, finished_at = coalesce(i.responded_at, now()), result = left(i.response, 4000) where id = f.id;
    end if;
  end loop;
end $$;
revoke all on function private.approval_followup_tick() from public;

do $$
begin
  perform cron.schedule('approval_followups', '2,7,12,17,22,27,32,37,42,47,52,57 * * * *',
    $c$select private.approval_followup_tick() where exists (select 1 from public.approval_followups where status = '실행 중')$c$);
end $$;

-- 맥미니 예약 작업이 자기 몫을 처리할 때 쓰는 함수 (Supabase 연결로 부름 · service_role)
--   select * from public.agent_approval_followups('AR-WKLY-경영 홈페이지 일일 점검');  -- 대기 목록
--   select public.agent_approval_followup_done('<id>', '완료', '한 일 요약');
create or replace function public.agent_approval_followups(p_source text)
returns table (id uuid, approval_id uuid, title text, kind text, content text, payload jsonb, decision_comment text, decided_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.id, a.id, a.title, a.kind, a.content, a.payload, a.decision_comment, a.decided_at
  from public.approval_followups f join public.approvals a on a.id = f.approval_id
  where f.target = 'routine' and f.status = '대기' and f.source = p_source
  order by a.decided_at
$$;
create or replace function public.agent_approval_followup_done(p_id uuid, p_status text, p_result text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_app uuid;
begin
  if p_status not in ('완료', '실패') then raise exception 'status 는 완료 · 실패만'; end if;
  update public.approval_followups set status = p_status, result = left(p_result, 4000), started_at = coalesce(started_at, now()), finished_at = now()
    where id = p_id returning approval_id into v_app;
  if v_app is not null then
    insert into public.approval_activity (approval_id, user_id, kind, body) values (v_app, null, 'AI 답변', left('[승인 후속 ' || p_status || '] ' || coalesce(p_result, ''), 4000));
  end if;
end $$;
revoke all on function public.agent_approval_followups(text) from public, anon, authenticated;
revoke all on function public.agent_approval_followup_done(uuid, text, text) from public, anon, authenticated;
grant execute on function public.agent_approval_followups(text) to service_role;
grant execute on function public.agent_approval_followup_done(uuid, text, text) to service_role;

-- 최근 3일 안에 승인됐지만 아무도 이어 받지 않은 예약 작업 결재는 대기열에 넣어 둠
insert into public.approval_followups (approval_id, target, source, note)
select a.id, 'routine', btrim(a.payload ->> 'source'), private.approval_followup_note(a)
from public.approvals a
where a.status = '승인' and a.decided_at > now() - interval '3 days' and a.requested_by is null
  and nullif(btrim(coalesce(a.payload ->> 'source', '')), '') is not null
on conflict (approval_id) do nothing;
