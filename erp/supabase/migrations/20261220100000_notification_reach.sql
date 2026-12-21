-- 2026-12-20 알림이 팀원에게 닿게 · 밀린 일 정리 (대표 지시 '제안 모두 실행해' — 관리자 보고서 '인트라넷 제안 (12/20)' 1 · 4번)
--
-- 잰 것: 팀원 4명은 10월부터 받은 알림 960건을 한 건도 읽음 처리하지 않았고(안 읽은 알림 188 ~ 320건씩),
-- 휴대폰에 푸시를 켠 사람은 0명. 반대로 비서 1:1 방 글은 90% 읽음(최근 3주 104건 중 안 읽음 10건).
-- → 알림함에만 기대던 '문의 답장 · 결재 · 멘션'이 대표에게만 닿고 있었음.
--
-- ① 20분 넘게 안 읽은 '꼭 봐야 하는 알림'은 그 사람 비서가 1:1 방에 한 줄로 전함 (10분마다 · AI 호출 없음)
-- ② 14일 넘게 안 읽은 알림은 읽음으로 (지우지 않음 · 사람이 읽은 것과 구분해 능력 지표는 부풀리지 않음)
-- ③ 문의가 '응대 완료' · '제외'가 되면 '[문의 답장]' 할 일도 끝냄
-- ④ AI 가 만든 할 일이 2주 넘게 그대로면 월요일 아침 비서 방에 '밀린 일 정리' 링크 한 줄
-- DROP · DELETE · unschedule 문장은 쓰지 않는다 (Supabase 확인 질문에 멈추지 않게).

-- ── 표 칸 ────────────────────────────────────────────────────────────────
alter table public.notifications add column if not exists read_by_system boolean not null default false;
alter table public.notifications add column if not exists relayed_at timestamptz;
comment on column public.notifications.read_by_system is '시스템이 읽음 처리함(14일 넘게 안 읽은 알림). 사람이 읽은 것이 아니므로 읽음 통계에는 세지 않는다.';
comment on column public.notifications.relayed_at is '비서 1:1 방에 전했거나 전하지 않기로 한 시각 (notification_relay_tick)';
-- 화면은 read_at 만 고칠 수 있다 (칸 단위 권한 · 새 칸은 서버만)

-- ── ② 묵은 알림 읽음 처리 ────────────────────────────────────────────────
create or replace function private.notifications_expire(p_days int default 14)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  update public.notifications set read_at = now(), read_by_system = true
   where read_at is null and created_at < now() - make_interval(days => greatest(p_days, 3));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.notifications_expire(int) from public, anon, authenticated;

-- ── ① 꼭 봐야 하는 알림인지 ──────────────────────────────────────────────
-- 결재 · 멘션 · 문의(새 문의 · 답장 필요 · 후속 연락) · 맞춰 둔 알람 · 대표 지시 · 사람이 맡긴 새 할 일.
-- 날마다 되풀이되는 안내(오늘 확인할 할 일 · 업무 일지 없음 · 기한 초과 · 주간 보고 초안 · AI 보고)는 넣지 않는다 — 저녁 정리 글에 나옴.
create or replace function private.notification_must_see(p_kind text, p_title text, p_link text, p_user uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_task uuid; v_by uuid;
begin
  if p_kind in ('승인', '멘션') then return true; end if;
  if p_kind = '알람' and (p_title like '문의 답장 필요%' or p_title like '후속 연락 시점%'
       or p_title like '%홈페이지 새 문의%' or p_title like '알람 · %') then
    return true;
  end if;
  -- '○○ 대표 지시 · 비서 전달' 처럼 제목 맨 앞이 대표 지시인 것만 ('AI 지시 완료 · …' 안의 낱말은 아님)
  if p_kind = '할 일' and p_title ~ '^[^ ]+ 대표 지시' then return true; end if;
  if p_kind = '할 일' and p_title like '새 할 일 배정%' then
    -- 사람이 맡긴 일만 (AI 가 만든 일은 수가 많아 저녁 정리 · 월요일 정리에서 다룸)
    begin
      v_task := substring(coalesce(p_link, '') from 'task=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')::uuid;
    exception when others then v_task := null; end;
    if v_task is null then return false; end if;
    select t.created_by into v_by from public.tasks t where t.id = v_task;
    return v_by is not null and v_by <> p_user
       and exists (select 1 from public.profiles p where p.id = v_by and not p.is_agent);
  end if;
  return false;
end $$;
revoke all on function private.notification_must_see(text, text, text, uuid) from public, anon, authenticated;

-- ── ① 안 읽은 중요 알림을 비서 1:1 방에 전함 ─────────────────────────────
-- 바로 읽는 사람(대표)에게는 가지 않는다: 20분 넘게 안 읽은 것만. 하루 12줄까지 · 같은 제목은 20시간에 한 번.
-- 비서가 쓴 글이라 agent-chat 이 다시 답하지 않는다(agent_on_chat_message 가 AI 글은 건너뜀).
-- 본문에 금액처럼 보이는 숫자가 있으면 본문은 옮기지 않는다(채팅 푸시에 글이 보이므로).
create or replace function private.notification_relay_tick(p_dry boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r record; v_agent uuid; v_key text; v_room uuid; v_body text; v_head text; v_text text;
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  n_sent int := 0; n_skip int := 0; v_n int;
begin
  for r in
    select n.id, n.user_id, n.kind, n.title, n.body, n.link
      from public.notifications n join public.profiles p on p.id = n.user_id
     where n.read_at is null and n.relayed_at is null
       and n.created_at < now() - interval '20 minutes' and n.created_at > now() - interval '24 hours'
       and p.active and not p.is_agent
       and private.notification_must_see(n.kind, n.title, n.link, n.user_id)
     order by n.created_at
     limit 40
  loop
    v_room := null;
    select a.profile_id into v_agent from public.ai_agents a where a.owner_id = r.user_id and a.private order by a.created_at limit 1;
    if v_agent is null then
      n_skip := n_skip + 1;
      if not p_dry then update public.notifications set relayed_at = now() where id = r.id; end if;
      continue;
    end if;
    v_key := least(r.user_id::text, v_agent::text) || ':' || greatest(r.user_id::text, v_agent::text);
    select c.id into v_room from public.chat_rooms c where c.dm_key = v_key;
    v_head := '[알림] ' || btrim(r.title);
    if v_room is not null then
      select count(*) into v_n from public.chat_messages m
       where m.room_id = v_room and m.user_id = v_agent and m.content like '[알림] %'
         and (m.created_at at time zone 'Asia/Seoul')::date = v_today;
      if v_n >= 12 or exists (
           select 1 from public.chat_messages m
            where m.room_id = v_room and m.user_id = v_agent and m.created_at > now() - interval '20 hours'
              and split_part(m.content, E'\n', 1) = v_head) then
        n_skip := n_skip + 1;
        if not p_dry then update public.notifications set relayed_at = now() where id = r.id; end if;
        continue;
      end if;
    end if;
    v_text := left(regexp_replace(btrim(coalesce(r.body, '')), '\s*\n\s*', ' · ', 'g'), 180);
    if v_text ~ '[0-9]{1,3}(,[0-9]{3})+|[0-9]{5,}' then v_text := ''; end if;
    v_body := v_head
      || case when v_text <> '' then E'\n' || v_text else '' end
      || case when r.link like '/%' then E'\n[열기](https://wkly-erp.pages.dev' || r.link || ')' else '' end;
    if p_dry then n_sent := n_sent + 1; continue; end if;
    if v_room is null then
      insert into public.chat_rooms (name, description, members, dm_key, created_by)
      values ('dm:' || v_key, null, array[r.user_id, v_agent], v_key, r.user_id)
      on conflict (dm_key) do nothing returning id into v_room;
      if v_room is null then select c.id into v_room from public.chat_rooms c where c.dm_key = v_key; end if;
    end if;
    insert into public.chat_messages (room_id, user_id, content) values (v_room, v_agent, left(v_body, 1200));
    update public.notifications set relayed_at = now() where id = r.id;
    n_sent := n_sent + 1;
  end loop;
  return jsonb_build_object('sent', n_sent, 'skipped', n_skip, 'dry', p_dry);
end $$;
revoke all on function private.notification_relay_tick(boolean) from public, anon, authenticated;

-- ── ③ 문의가 끝나면 '[문의 답장]' 할 일도 끝냄 ───────────────────────────
-- 문의 → 프로젝트 자동(inquiry_projects)이 만든 할 일은 origin_ref 'inquiry:<문의 id>'.
-- 메일 추적이 자동으로 '응대 완료'로 바꿀 때도 같이 닫힌다. 할 일 쪽이 실패해도 문의 저장은 막지 않는다.
create or replace function private.inquiry_done_closes_task()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('응대 완료', '제외') and new.status is distinct from old.status then
    begin
      update public.tasks set status = '완료'
       where origin_ref = 'inquiry:' || new.id::text and status <> '완료';
    exception when others then null;
    end;
  end if;
  return new;
end $$;
revoke all on function private.inquiry_done_closes_task() from public, anon, authenticated;
create or replace trigger web_inquiries_close_task
  after update of status on public.web_inquiries
  for each row execute function private.inquiry_done_closes_task();

-- 이미 답이 끝난 문의의 할 일(12/20 기준 4건)을 닫고, 일지 · 완료 시각은 문의가 끝난 날로 맞춤
update public.tasks t set status = '완료'
  from public.web_inquiries w
 where t.origin_ref = 'inquiry:' || w.id::text and t.status <> '완료' and w.status in ('응대 완료', '제외');
update public.work_logs wl set log_date = (w.updated_at at time zone 'Asia/Seoul')::date
  from public.tasks t join public.web_inquiries w on t.origin_ref = 'inquiry:' || w.id::text
 where wl.task_id = t.id and wl.created_at > now() - interval '10 minutes'
   and wl.log_date = (now() at time zone 'Asia/Seoul')::date and w.status in ('응대 완료', '제외')
   and (w.updated_at at time zone 'Asia/Seoul')::date < wl.log_date;
update public.tasks t set completed_at = w.updated_at
  from public.web_inquiries w
 where t.origin_ref = 'inquiry:' || w.id::text and t.status = '완료'
   and t.completed_at > now() - interval '10 minutes' and w.updated_at < t.completed_at;

-- ── ④ 월요일 아침: AI 가 만든 할 일이 2주 넘게 그대로면 정리 링크 한 줄 ──
-- 저절로 지우거나 날짜를 바꾸지 않는다. 사람이 /overdue?only=auto 에서 한 번에 고른다.
create or replace function private.assistant_stale_tasks_digest(p_dry boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  p record; v_agent uuid; v_key text; v_room uuid; v_body text;
  v_all int; v_auto int; v_stale int; v_list text;
  n_sent int := 0; n_skip int := 0;
begin
  for p in
    select pr.id, pr.name from public.profiles pr
     where pr.active and not pr.is_agent
       and exists (select 1 from public.ai_agents a where a.owner_id = pr.id and a.private)
  loop
    select count(*), count(*) filter (where x.auto), count(*) filter (where x.auto and x.stale),
           string_agg('- ' || x.title || ' (' || to_char(x.due_date, 'MM.DD') || ')', E'\n' order by x.due_date)
             filter (where x.auto and x.stale and x.rn <= 5)
      into v_all, v_auto, v_stale, v_list
      from (
        select y.*, row_number() over (partition by (y.auto and y.stale) order by y.due_date) as rn
          from (
            select t.title, t.due_date,
                   (case when t.created_by is null then t.origin_ref is not null else coalesce(c.is_agent, false) end) as auto,
                   (t.updated_at < now() - interval '14 days') as stale
              from public.tasks t left join public.profiles c on c.id = t.created_by
             where coalesce(t.assignee_id, t.created_by) = p.id and t.status <> '완료' and t.due_date < v_today
          ) y
      ) x;
    if coalesce(v_stale, 0) = 0 then n_skip := n_skip + 1; continue; end if;

    select a.profile_id into v_agent from public.ai_agents a where a.owner_id = p.id and a.private order by a.created_at limit 1;
    v_key := least(p.id::text, v_agent::text) || ':' || greatest(p.id::text, v_agent::text);
    select c.id into v_room from public.chat_rooms c where c.dm_key = v_key;
    if v_room is not null and exists (select 1 from public.chat_messages m where m.room_id = v_room and m.user_id = v_agent
        and m.content like '[밀린 일 정리]%' and m.created_at > now() - interval '6 days') then
      n_skip := n_skip + 1; continue;
    end if;

    v_body := '[밀린 일 정리] ' || p.name || '님, 기한이 지난 할 일이 ' || v_all || '건입니다.' || E'\n'
      || 'AI 가 만든 일 ' || v_auto || '건 · 그중 2주 넘게 그대로인 일 ' || v_stale || '건' || E'\n'
      || coalesce(v_list, '') || case when v_stale > 5 then E'\n- 외 ' || (v_stale - 5) || '건' else '' end || E'\n\n'
      || '옮기기 · 끝냄 · 지우기를 한 번에 고를 수 있습니다. 저절로 바뀌는 것은 없습니다.' || E'\n'
      || '[밀린 일 정리 열기](https://wkly-erp.pages.dev/overdue?only=auto)';

    if p_dry then n_sent := n_sent + 1; continue; end if;
    if v_room is null then
      insert into public.chat_rooms (name, description, members, dm_key, created_by)
      values ('dm:' || v_key, null, array[p.id, v_agent], v_key, p.id)
      on conflict (dm_key) do nothing returning id into v_room;
      if v_room is null then select c.id into v_room from public.chat_rooms c where c.dm_key = v_key; end if;
    end if;
    insert into public.chat_messages (room_id, user_id, content) values (v_room, v_agent, left(v_body, 2000));
    n_sent := n_sent + 1;
  end loop;
  return jsonb_build_object('sent', n_sent, 'skipped', n_skip, 'dry', p_dry);
end $$;
revoke all on function private.assistant_stale_tasks_digest(boolean) from public, anon, authenticated;

-- ── 능력 지표: 시스템이 읽음 처리한 알림은 '읽음'으로 세지 않는다 ─────────
-- 계산식(기준선)은 그대로 두고, 사람이 읽은 것만 세도록 두 곳만 바꾼다. 다시 돌려도 한 번만 바뀐다.
do $$
declare d text := pg_get_functiondef('private.capability_measure'::regproc); d2 text;
begin
  if position('read_by_system' in d) > 0 then return; end if;
  d2 := replace(d,
    $a$(select count(*) from public.notifications where read_at > now() - interval '30 days')$a$,
    $b$(select count(*) from public.notifications where read_at > now() - interval '30 days' and not read_by_system)$b$);
  d2 := replace(d2,
    'filter (where n.read_at is not null) / nullif(count(*), 0), 0) into v3',
    'filter (where n.read_at is not null and not n.read_by_system) / nullif(count(*), 0), 0) into v3');
  if d2 = d then raise exception 'capability_measure: 바꿀 곳을 찾지 못했습니다'; end if;
  execute d2;
end $$;

-- ── 지금 쌓인 묵은 알림 한 번 정리 (12/20 기준 895건) ────────────────────
select private.notifications_expire(14);

-- ── 예약 (정각 · 5분 단위를 피함 · 같은 이름이면 덮어씀) ─────────────────
select cron.schedule('notification_relay', '7,17,27,37,47,57 * * * *', 'select private.notification_relay_tick()');
select cron.schedule('notifications_expire', '17 19 * * *', 'select private.notifications_expire()');           -- 매일 04:17 KST
select cron.schedule('assistant_stale_tasks', '52 23 * * 0', 'select private.assistant_stale_tasks_digest()');  -- 월요일 08:52 KST
