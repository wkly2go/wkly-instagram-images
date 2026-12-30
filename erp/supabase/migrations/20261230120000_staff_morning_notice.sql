-- 팀원 알림은 급한 것만 바로, 나머지는 평일 아침 한 통 (2026-12-30 대표 '위 7가지 모두 개발해' — 팀원 알림)
-- 잰 것: 2주 동안 팀원에게 간 알림 140건 중 126건이 안 읽음. 그런데 비서 1:1 방에 전한 줄은 거의 다 읽었고, 읽어도 알림은 안 읽음으로 남았음.
-- ① 바로 갈지 정하는 곳은 private.notification_must_see 한 곳 (비서 방에 전하기도 같은 함수) · 관리자 규칙은 예전 그대로
-- ② 급하지 않은 것은 목록에 '읽음'으로 조용히 쌓고(held_at · 휴대폰 알림 · 소리 · 숫자 없음), 평일 09:04 에 '아침 알림 · MM.DD · N건' 한 통
-- ③ 비서 방에서 그 줄을 읽으면 알림도 읽음 (사람이 읽은 것이라 read_by_system 은 false)

alter table public.notifications add column if not exists held_at timestamptz;
alter table public.notifications add column if not exists bundled_at timestamptz;
alter table public.notifications add column if not exists relay_room_id uuid;
comment on column public.notifications.held_at is '급하지 않아 바로 알리지 않고 아침 알림으로 미룬 시각 (팀원만)';
comment on column public.notifications.bundled_at is '아침 알림 한 통에 넣은 시각';
comment on column public.notifications.relay_room_id is '비서가 이 알림을 전한 1:1 방 — 그 방을 읽으면 알림도 읽음';

create or replace function private.notification_staff(p_user uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.profiles p where p.id = p_user and p.active and not p.is_agent and p.role <> 'admin')
$$;
revoke all on function private.notification_staff(uuid) from public, anon, authenticated;

-- 바로 봐야 하는 알림인지 (새 알림 종류를 더하면 여기 한 곳만)
create or replace function private.notification_must_see(p_kind text, p_title text, p_link text, p_user uuid)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare v_task uuid; v_by uuid; v_staff boolean := private.notification_staff(p_user);
begin
  if v_staff then
    if p_title like '아침 알림 · %' then return true; end if;
    -- 끝난 일을 알리기만 하는 것: 콘텐츠 승인됨 · 게시됨, 외근 · 재택 신청 승인, 휴대폰 출근 승인 (반려는 바로)
    if p_kind = '승인' and ((p_title ~ '^(승인됨|게시됨):' and coalesce(p_link, '') ~ '^/review')
         or p_title ~ ' 신청 승인 · [0-9]{2}-[0-9]{2}$' or p_title like '휴대폰 출근 승인%') then
      return false;
    end if;
    -- 근태 · 기한 지난 내 일 · 답을 기다리는 고객 · 스스로 맞춰 둔 알림 · 눌러 줘야 이어지는 확인
    if p_title ~ '^(출근 기록이 없습니다|기한 초과|고객 답장 · 회신 필요|인터뷰 섭외 답장|인터뷰 자료 수령 예정일 지남|나중에 보기 · |릴스 멘트 확인|내 비서가 권한을 요청했습니다)' then
      return true;
    end if;
    -- 할 일 알림은 날마다 되풀이되는 안내만 모으고, 비서가 전한 말('3시에 알려 줘' · 다른 팀원이 부탁한 것)은 바로
    if p_kind = '할 일' and p_title not like '새 할 일 배정%' then
      return p_title !~ '^(오늘 확인할 할 일|오늘 마감 미완료|오늘 요약|주간 보고 초안|AI 지시 )';
    end if;
  end if;
  if p_kind in ('승인', '멘션') then return true; end if;
  if p_kind = '알람' and (p_title like '문의 답장 필요%' or p_title like '후속 연락 시점%'
       or p_title like '%홈페이지 새 문의%' or p_title like '알람 · %') then
    return true;
  end if;
  -- '○○ 대표 지시 · 비서 전달' 처럼 제목 맨 앞이 대표 지시인 것만 ('AI 지시 완료 · …' 안의 낱말은 아님)
  if p_kind = '할 일' and p_title ~ '^[^ ]+ 대표 지시' then return true; end if;
  if p_kind = '할 일' and p_title like '마감 점검 · %' then return true; end if;
  if p_kind = '할 일' and p_title like '새 할 일 배정%' then
    begin
      v_task := substring(coalesce(p_link, '') from 'task=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')::uuid;
    exception when others then v_task := null; end;
    -- 팀원: 내가 만든 것만 빼고 모두 바로 (AI 가 맡긴 것 · 만든 사람이 없는 자동 할 일 · 실사용 확인처럼 주소가 다른 것도)
    if v_task is null then return v_staff; end if;
    select t.created_by into v_by from public.tasks t where t.id = v_task;
    if v_staff then return v_by is distinct from p_user; end if;
    return v_by is not null and v_by <> p_user and exists (select 1 from public.profiles p where p.id = v_by and not p.is_agent);
  end if;
  return false;
end $$;
revoke all on function private.notification_must_see(text, text, text, uuid) from public, anon, authenticated;

-- 급하지 않은 팀원 알림은 조용히 쌓아 둠. 같은 안내가 아직 기다리면 그 줄만 새로 고침
create or replace function private.notification_hold()
returns trigger language plpgsql security definer set search_path to '' as $$
declare v_old bigint; v_fam text;
begin
  if not private.notification_staff(new.user_id)
     or private.notification_must_see(new.kind, new.title, new.link, new.user_id) then return new; end if;
  v_fam := private.notification_family(new.kind, new.title);
  select n.id into v_old from public.notifications n
   where n.user_id = new.user_id and n.held_at is not null and n.bundled_at is null and n.kind = new.kind
     and (n.title = new.title or (v_fam is not null and private.notification_family(n.kind, n.title) = v_fam))
   order by n.id desc limit 1;
  if v_old is not null then
    update public.notifications
       set created_at = now(), held_at = now(), title = new.title, body = coalesce(new.body, body), link = coalesce(new.link, link)
     where id = v_old;
    return null;
  end if;
  new.held_at := now();
  new.read_at := now();
  new.read_by_system := true;
  return new;
end $$;
revoke all on function private.notification_hold() from public, anon, authenticated;

-- 같은 제목을 합칠 때 팀원 것은 비서 방에 다시 전할 수 있게 함 (안 읽은 어제 것에 합쳐져 오늘 것이 안 전해지던 것 · 20시간 안의 같은 글은 전하기 쪽이 막음)
create or replace function private.notifications_merge_repeat()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare hit bigint; fam text := private.notification_family(new.kind, new.title); v_staff boolean := private.notification_staff(new.user_id);
begin
  -- 날마다 되풀이되는 안내는 '오늘의 알림 모음'(notifications_n_bundle)이 맡음
  if private.notification_bundled(new.kind, new.title) then return new; end if;
  select id into hit from public.notifications
   where user_id = new.user_id and kind = new.kind and read_at is null
     and created_at > now() - interval '36 hours'
     and (title = new.title or (fam is not null and private.notification_family(kind, title) = fam))
   order by created_at desc limit 1;
  if hit is not null then
    update public.notifications
       set created_at = now(), title = new.title, body = coalesce(new.body, body), link = coalesce(new.link, link),
           relayed_at = case when v_staff then null else relayed_at end,
           relay_room_id = case when v_staff then null else relay_room_id end
     where id = hit;
    return null;
  end if;
  return new;
end $$;
revoke all on function private.notifications_merge_repeat() from public, anon, authenticated;

-- 이름 순서대로 돎: 0_(거르기) → 1_hold → merge_repeat → n_bundle → push
drop trigger if exists notifications_1_hold on public.notifications;
create trigger notifications_1_hold before insert on public.notifications
  for each row execute function private.notification_hold();
drop trigger if exists notifications_merge_repeat on public.notifications;
create trigger notifications_merge_repeat before insert on public.notifications
  for each row when (new.held_at is null) execute function private.notifications_merge_repeat();
drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push after insert on public.notifications
  for each row when (new.held_at is null) execute function private.push_on_notification();

-- '오늘의 알림 모음'은 관리자만 (팀원은 위에서 아침 알림으로 모음)
create or replace function private.notifications_bundle()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_hit record;
  v_line text;
  v_lines text[];
  v_first text := nullif(split_part(coalesce(new.body, ''), E'\n', 1), '');
begin
  if private.notification_staff(new.user_id) then return new; end if;
  if not private.notification_bundled(new.kind, new.title) then return new; end if;
  v_line := '· ' || to_char(now() at time zone 'Asia/Seoul', 'HH24:MI') || ' ' || left(new.title, 70)
            || coalesce(' — ' || left(regexp_replace(v_first, '^[·■\s]+', ''), 60), '');
  select id, body into v_hit from public.notifications
   where user_id = new.user_id and read_at is null and title like '오늘의 알림 모음%'
     and (created_at at time zone 'Asia/Seoul')::date = v_day
   order by id desc limit 1;
  if v_hit.id is not null then
    v_lines := (array_remove(string_to_array(coalesce(v_hit.body, ''), E'\n'), ''))[1:11];
    v_lines := array_prepend(v_line, v_lines);
    update public.notifications
       set title = '오늘의 알림 모음 · ' || (coalesce(nullif(substring(title from '([0-9]+)건'), '')::int, cardinality(v_lines) - 1) + 1) || '건',
           body = array_to_string(v_lines, E'\n'),
           created_at = now()
     where id = v_hit.id;
    return null;
  end if;
  new.kind := '알람';
  new.title := '오늘의 알림 모음 · 1건';
  new.body := v_line;
  new.link := '/my';
  return new;
end $$;
revoke all on function private.notifications_bundle() from public, anon, authenticated;

-- 평일 아침 한 통: 첫 줄은 종류별 건수, 아래로 제목 다섯 개까지. 원래 알림은 목록에 그대로 남음
create or replace function private.notification_morning_tick(p_dry boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_now timestamptz := now();
  v_day date := (now() at time zone 'Asia/Seoul')::date;
  r record; v_n int; v_sum text; v_list text; v_link text; v_ids bigint[];
  n_sent int := 0; n_item int := 0;
begin
  if extract(isodow from v_day) > 5 or exists (select 1 from public.acct_holidays h where h.day = v_day) then
    return jsonb_build_object('sent', 0, 'items', 0, 'dry', p_dry, 'skip', '쉬는 날');
  end if;
  for r in
    select distinct n.user_id from public.notifications n
     where n.held_at is not null and n.bundled_at is null and private.notification_staff(n.user_id)
       -- 그 뒤에 일지를 적었으면 '일지가 없습니다'를 넣지 않음 (아래와 같은 조건)
       and not (n.title like '오늘 업무 일지가 없습니다%' and exists (select 1 from public.work_logs w where w.user_id = n.user_id and w.log_date = (n.held_at at time zone 'Asia/Seoul')::date))
       and not exists (select 1 from public.notifications b where b.user_id = n.user_id and b.title like '아침 알림 · %'
         and (b.created_at at time zone 'Asia/Seoul')::date = v_day)
  loop
    with q as (
      select n.id, n.link, n.held_at, n.title ~ '^오늘 확인할 할 일' as today,
             case when n.kind = '할 일' then '할 일' when n.kind = '승인' then '처리 결과' when n.kind = '일일 보고' then '보고'
                  when n.kind = '결제' then '결제' else '안내' end as grp,
             -- 어제까지의 것은 '오늘' 대신 날짜로
             case when (n.held_at at time zone 'Asia/Seoul')::date = v_day then n.title
                  else to_char(n.held_at at time zone 'Asia/Seoul', 'MM.DD') || ' ' || regexp_replace(n.title, '^오늘 ', '') end as line,
             case when n.title ~ '^오늘 확인할 할 일' then n.body end as more
        from public.notifications n
       where n.user_id = r.user_id and n.held_at is not null and n.bundled_at is null
         and not (n.title like '오늘 업무 일지가 없습니다%' and exists (select 1 from public.work_logs w where w.user_id = n.user_id and w.log_date = (n.held_at at time zone 'Asia/Seoul')::date))
    ), s as (select q.*, row_number() over (order by q.today desc, q.held_at desc) as no from q)
    select count(*), array_agg(s.id),
           (select string_agg(g.grp || ' ' || g.c || '건', ' · ' order by g.c desc, g.grp) from (select grp, count(*) c from s group by grp) g),
           string_agg('· ' || left(s.line, 60) || coalesce(' (' || left(s.more, 40) || ')', ''), E'\n' order by s.no) filter (where s.no <= 5),
           case when count(distinct s.link) = 1 and count(s.link) = count(*) then min(s.link) else '/my' end
      into v_n, v_ids, v_sum, v_list, v_link
      from s;
    n_sent := n_sent + 1; n_item := n_item + v_n;
    if p_dry then continue; end if;
    insert into public.notifications (user_id, kind, title, body, link)
    values (r.user_id, '알람', '아침 알림 · ' || to_char(v_day, 'MM.DD') || ' · ' || v_n || '건',
            v_sum || E'\n' || v_list || case when v_n > 5 then E'\n· 그 밖 ' || (v_n - 5) || '건' else '' end, v_link);
    update public.notifications set bundled_at = v_now where id = any (v_ids);
  end loop;
  return jsonb_build_object('sent', n_sent, 'items', n_item, 'dry', p_dry);
end $$;
revoke all on function private.notification_morning_tick(boolean) from public, anon, authenticated;

-- 비서 1:1 방에 전하기: 어느 방에 전했는지 적고, 아침 알림은 줄을 나눠 전함
create or replace function private.notification_relay_tick(p_dry boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  r record; v_agent uuid; v_key text; v_room uuid; v_body text; v_head text; v_text text; v_dup boolean;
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
       -- 그사이 출근했으면 '출근 기록이 없습니다'를 전하지 않음
       and not (n.title like '출근 기록이 없습니다%' and exists (select 1 from public.attendance a where a.user_id = n.user_id and a.day = v_today))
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
      v_dup := exists (
           select 1 from public.chat_messages m
            where m.room_id = v_room and m.user_id = v_agent and m.created_at > now() - interval '20 hours'
              and split_part(m.content, E'\n', 1) = v_head);
      if v_n >= 12 or v_dup then
        n_skip := n_skip + 1;
        -- 같은 글이 이미 방에 있으면 그 방을 읽을 때 함께 읽음, 하루 몫을 넘겨 못 전한 것은 안 읽음으로 남김
        if not p_dry then update public.notifications set relayed_at = now(), relay_room_id = case when v_dup then v_room end where id = r.id; end if;
        continue;
      end if;
    end if;
    if r.title like '아침 알림 · %' then
      v_text := left(btrim(coalesce(r.body, '')), 600);
      if v_text ~ '[0-9]{1,3}(,[0-9]{3})+|[0-9]{5,}' then v_text := split_part(v_text, E'\n', 1); end if;
    else
      v_text := left(regexp_replace(btrim(coalesce(r.body, '')), '\s*\n\s*', ' · ', 'g'), 180);
      if v_text ~ '[0-9]{1,3}(,[0-9]{3})+|[0-9]{5,}' then v_text := ''; end if;
    end if;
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
    update public.notifications set relayed_at = now(), relay_room_id = v_room where id = r.id;
    n_sent := n_sent + 1;
  end loop;
  return jsonb_build_object('sent', n_sent, 'skipped', n_skip, 'dry', p_dry);
end $$;
revoke all on function private.notification_relay_tick(boolean) from public, anon, authenticated;

-- 비서 방을 읽으면 그 방에 전한 알림도 읽음
create or replace function private.chat_read_marks_notifications()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  update public.notifications set read_at = now()
   where user_id = new.user_id and read_at is null and relay_room_id = new.room_id and relayed_at <= new.last_read_at;
  return null;
end $$;
revoke all on function private.chat_read_marks_notifications() from public, anon, authenticated;
drop trigger if exists chat_reads_mark_notifications on public.chat_reads;
create trigger chat_reads_mark_notifications after insert or update of last_read_at on public.chat_reads
  for each row execute function private.chat_read_marks_notifications();

-- 능력 지표 '알림 읽음': 아침 알림에 모은 낱개는 세지 않음 (한 통으로 셈)
do $$
declare v_def text; v_new text;
begin
  select pg_get_functiondef(p.oid) into v_def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname = 'capability_measure' limit 1;
  if v_def is null or v_def like '%n.held_at is null%' then return; end if;
  v_new := replace(v_def, 'n.user_id where not p.is_agent and n.created_at > now() - interval ''30 days''',
                          'n.user_id where not p.is_agent and n.held_at is null and n.created_at > now() - interval ''30 days''');
  if v_new = v_def then raise notice 'capability_measure: 고칠 줄을 찾지 못함'; else execute v_new; end if;
end $$;

-- 평일 09:04 (09:00 할 일 요약 바로 뒤)
select cron.schedule('notification_morning', '4 0 * * 1-5', 'select private.notification_morning_tick()');

-- 팀원 계정으로만 확인할 수 있는 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('staff-morning-notice', '알림 · 자동', 'PC', '팀원 누구나', '아침 알림이 한 통으로 오는지',
   E'평일 아침 9시 5분이 지난 뒤 위쪽 종 모양 ''알림''을 누릅니다.\n''아침 알림''을 찾아 건수와 제목을 봅니다.\n9시 반쯤 내 비서와의 대화방을 엽니다.\n다시 ''알림''을 눌러 방금 읽은 줄이 읽음으로 바뀌었는지 봅니다.',
   '급하지 않은 알림은 아침에 한 통만 오고, 비서 방에서 읽은 알림은 숫자에서 빠집니다.', '/my', '2026-12-30', 1350)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
