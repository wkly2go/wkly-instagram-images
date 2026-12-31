-- 외부 협업방 고도화 (2026-12-31 대표 지시 '인트라넷 외부인 연결 테스트하고 고도화시켜 위클리보드 공유하고 채팅기능 사용')
--  1) 읽음: 팀원이 어디까지 읽었는지(collab_staff_reads) · 안 읽은 외부인 글 수(collab_unread)
--  2) 초대 링크 하나로 같은 사람의 기기 두 대까지(카카오톡 안 브라우저 → 크롬 · 사파리) — 두 번째는 처음 연 뒤 3일 안에만
--  3) 접속이 끊긴 외부인(해제 · 기간 끝 · 방 닫힘 · 기기 끊기)이 보드의 실시간 커서를 더 듣지 못하게 열쇠를 새로 만듦
--  4) 요청 수 제한(private.collab_hits) — 사람 · 주소마다 짧은 시간의 횟수만 세고 하루 지나면 지움. 주소는 해시만
--  5) 외부인이 글을 남기면 팀원 휴대폰이 울림: 제목이 '외부 협업방 · ' 로 시작하는 알림만 (새 종류 없음)
-- 함수(collab · collab-board)보다 이 파일을 먼저 적용할 것.

-- ── 1) 읽음 ─────────────────────────────────────────────────────────────
create table if not exists public.collab_staff_reads (
  room_id uuid not null references public.collab_rooms (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  upto bigint not null default 0 check (upto >= 0),
  at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists collab_staff_reads_user_idx on public.collab_staff_reads (user_id);
comment on table public.collab_staff_reads is '외부 협업방: 팀원이 어디까지 읽었는지(upto = 글 번호)와 마지막으로 방을 본 때(at)';
alter table public.collab_staff_reads enable row level security;
drop policy if exists collab_staff_reads_select on public.collab_staff_reads;
create policy collab_staff_reads_select on public.collab_staff_reads for select to authenticated using ((select public.is_active_member()));
drop policy if exists collab_staff_reads_insert on public.collab_staff_reads;
create policy collab_staff_reads_insert on public.collab_staff_reads for insert to authenticated
  with check ((select public.is_active_member()) and user_id = (select auth.uid()));
drop policy if exists collab_staff_reads_update on public.collab_staff_reads;
create policy collab_staff_reads_update on public.collab_staff_reads for update to authenticated
  using ((select public.is_active_member()) and user_id = (select auth.uid()))
  with check ((select public.is_active_member()) and user_id = (select auth.uid()));
revoke all on table public.collab_staff_reads from public, anon, authenticated;
grant select, insert, update on table public.collab_staff_reads to authenticated;

create index if not exists collab_messages_gone_idx on public.collab_messages (room_id, deleted_at) where deleted_at is not null;

/* 읽음을 적을 때: 뒤로 가지 않음 · 그 방의 마지막 글을 넘지 않음 · 다 읽었으면 이 방 알림도 함께 읽음으로 */
create or replace function private.collab_read_keep() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_top bigint;
begin
  select coalesce(max(m.id), 0) into v_top from public.collab_messages m where m.room_id = new.room_id;
  new.upto := least(new.upto, v_top);
  if tg_op = 'UPDATE' then new.upto := greatest(new.upto, old.upto); end if;
  new.at := now();
  if new.upto >= v_top then
    update public.notifications n set read_at = now()
     where n.user_id = new.user_id and n.read_at is null and n.title like '외부 협업방 · %' and n.link like '%collab=' || new.room_id::text || '%';
  end if;
  return new;
end $$;
revoke all on function private.collab_read_keep() from public, anon, authenticated;
drop trigger if exists collab_staff_reads_keep on public.collab_staff_reads;
create trigger collab_staff_reads_keep before insert or update on public.collab_staff_reads
  for each row execute function private.collab_read_keep();

/* 방마다 내가 안 읽은 외부인 글 수 (0 인 방은 빠짐 · 내가 답한 글 앞은 읽은 것으로 · 닫힌 방 제외) */
create or replace function public.collab_unread() returns table (room_id uuid, unread int)
language sql stable security invoker set search_path = '' as $$
  select m.room_id, count(*)::int
    from public.collab_messages m
    join public.collab_rooms r on r.id = m.room_id and r.closed_at is null
    left join public.collab_staff_reads s on s.room_id = m.room_id and s.user_id = (select auth.uid())
   where (select public.is_active_member())
     and m.guest_id is not null and m.deleted_at is null
     and m.id > coalesce(s.upto, 0)
     and m.id > coalesce((select max(o.id) from public.collab_messages o where o.room_id = m.room_id and o.user_id = (select auth.uid())), 0)
   group by m.room_id
$$;
revoke all on function public.collab_unread() from public, anon;
grant execute on function public.collab_unread() to authenticated;

-- 외부인이 들어오며 이름을 고치면, 초대할 때 적은 이름을 남겨 팀원이 바뀐 것을 알아봄 (고치기는 서버 함수만)
alter table public.collab_guests add column if not exists invited_name text check (invited_name is null or char_length(invited_name) <= 40);
alter table public.collab_guests add column if not exists renamed_at timestamptz;

-- ── 2) 초대 링크 하나로 기기 두 대까지 ─────────────────────────────────
alter table public.collab_links add column if not exists uses_left smallint not null default 2 check (uses_left between 0 and 2);
comment on column public.collab_links.uses_left is '이 초대 링크로 더 들어올 수 있는 기기 수 (같은 외부인의 기기 두 대까지 · 두 번째는 처음 연 뒤 3일 안)';

/* 초대 링크 → 기기 열쇠. 줄을 잠그고 세므로 여러 기기가 한꺼번에 열어도 두 대까지만. 서버 함수 collab 만 부름 */
create or replace function public.collab_redeem(p_invite_hash text, p_session_hash text, p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare l public.collab_links; g public.collab_guests; v_closed timestamptz;
begin
  if p_invite_hash !~ '^[0-9a-f]{64}$' or p_session_hash !~ '^[0-9a-f]{64}$' then return jsonb_build_object('ok', false, 'code', 'bad'); end if;
  select * into l from public.collab_links where invite_hash = p_invite_hash for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'used'); end if;
  if l.revoked_at is not null then return jsonb_build_object('ok', false, 'code', 'revoked'); end if;
  if l.uses_left <= 0 or (l.redeemed_at is not null and l.redeemed_at < now() - interval '3 days') then
    update public.collab_links set invite_hash = null, uses_left = 0 where id = l.id;
    return jsonb_build_object('ok', false, 'code', 'used');
  end if;
  if l.invite_expires_at < now() then return jsonb_build_object('ok', false, 'code', 'expired'); end if;
  select * into g from public.collab_guests where id = l.guest_id;
  if not found or g.revoked_at is not null then return jsonb_build_object('ok', false, 'code', 'revoked'); end if;
  if g.expires_at < now() then return jsonb_build_object('ok', false, 'code', 'guest_expired'); end if;
  select r.closed_at into v_closed from public.collab_rooms r where r.id = g.room_id;
  if v_closed is not null then return jsonb_build_object('ok', false, 'code', 'closed'); end if;
  if l.redeemed_at is null then
    update public.collab_links
       set session_hash = p_session_hash, device = left(p_device, 80), redeemed_at = now(), last_seen_at = now(),
           uses_left = l.uses_left - 1, invite_hash = case when l.uses_left > 1 then invite_hash end
     where id = l.id;
  else
    -- 두 번째 기기는 같은 외부인의 새 줄로 (팀원이 기기마다 끊을 수 있게)
    insert into public.collab_links (guest_id, invite_expires_at, session_hash, device, created_by, redeemed_at, last_seen_at, uses_left)
    values (l.guest_id, l.invite_expires_at, p_session_hash, left(p_device, 80), l.created_by, now(), now(), 0);
    update public.collab_links set invite_hash = null, uses_left = 0 where id = l.id;
  end if;
  update public.collab_guests set last_seen_at = now() where id = g.id;
  return jsonb_build_object('ok', true, 'guest_id', g.id, 'room_id', g.room_id);
end $$;
revoke all on function public.collab_redeem(text, text, text) from public, anon, authenticated;
grant execute on function public.collab_redeem(text, text, text) to service_role;

-- ── 3) 끊긴 사람이 실시간 커서를 더 듣지 못하게 ────────────────────────
create or replace function private.collab_rotate_room(p_room uuid) returns void
language sql security definer set search_path = '' as $$
  update public.project_boards b
     set live_key = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
   where b.id in (select s.board_id from public.collab_room_boards s where s.room_id = p_room)
$$;
revoke all on function private.collab_rotate_room(uuid) from public, anon, authenticated;

alter table public.collab_guests add column if not exists cut_at timestamptz;
comment on column public.collab_guests.cut_at is '기간이 끝나 실시간 열쇠를 새로 만든 때 (기간을 늘리면 비움)';

create or replace function private.collab_guest_cut() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.expires_at > now() then new.cut_at := null;
  elsif old.expires_at > now() then new.cut_at := now(); perform private.collab_rotate_room(new.room_id);
  end if;
  if old.revoked_at is null and new.revoked_at is not null then perform private.collab_rotate_room(new.room_id); end if;
  return new;
end $$;
revoke all on function private.collab_guest_cut() from public, anon, authenticated;
drop trigger if exists collab_guests_cut on public.collab_guests;
create trigger collab_guests_cut before update of revoked_at, expires_at on public.collab_guests
  for each row execute function private.collab_guest_cut();

create or replace function private.collab_room_cut() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.closed_at is null and new.closed_at is not null then perform private.collab_rotate_room(new.id); end if;
  return null;
end $$;
revoke all on function private.collab_room_cut() from public, anon, authenticated;
drop trigger if exists collab_rooms_cut on public.collab_rooms;
create trigger collab_rooms_cut after update of closed_at on public.collab_rooms
  for each row execute function private.collab_room_cut();

create or replace function private.collab_link_cut() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.revoked_at is null and new.revoked_at is not null and new.session_hash is not null then
    perform private.collab_rotate_room((select g.room_id from public.collab_guests g where g.id = new.guest_id));
  end if;
  return null;
end $$;
revoke all on function private.collab_link_cut() from public, anon, authenticated;
drop trigger if exists collab_links_cut on public.collab_links;
create trigger collab_links_cut after update of revoked_at on public.collab_links
  for each row execute function private.collab_link_cut();

/* 기간이 저절로 끝난 사람: 한 시간마다 한 번만 */
create or replace function private.collab_expire_cut() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in
    with done as (update public.collab_guests set cut_at = now() where expires_at <= now() and cut_at is null returning room_id)
    select distinct room_id from done
  loop
    perform private.collab_rotate_room(r.room_id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function private.collab_expire_cut() from public, anon, authenticated;
select cron.schedule('collab_expire_cut', '23 * * * *', 'select private.collab_expire_cut()');

-- ── 4) 요청 수 제한 ─────────────────────────────────────────────────────
create table if not exists private.collab_hits (k text primary key, n int not null, since timestamptz not null default now());
revoke all on table private.collab_hits from public, anon, authenticated;
/* p_secs 초 동안 p_max 번까지 true. 서버 함수만 부름 */
create or replace function public.collab_hit(p_key text, p_max int, p_secs int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  insert into private.collab_hits as h (k, n, since) values (left(p_key, 120), 1, now())
  on conflict (k) do update
    set n = case when h.since < now() - make_interval(secs => p_secs) then 1 else least(h.n + 1, 1000000) end,
        since = case when h.since < now() - make_interval(secs => p_secs) then now() else h.since end
  returning h.n into v_n;
  if random() < 0.02 then delete from private.collab_hits where since < now() - interval '1 day'; end if;
  return v_n <= p_max;
end $$;
revoke all on function public.collab_hit(text, int, int) from public, anon, authenticated;
grant execute on function public.collab_hit(text, int, int) to service_role;

-- ── 5) 외부인 글은 휴대폰이 울림 ('외부 협업방 · ' 만 따로 정하고, 나머지는 지금 운영 함수 그대로) ──
/* 알림마다 휴대폰을 마지막으로 울린 때 */
create table if not exists private.collab_rings (notification_id bigint primary key references public.notifications (id) on delete cascade, at timestamptz not null default now());
revoke all on table private.collab_rings from public, anon, authenticated;

create or replace function private.push_on_notification() returns trigger
language plpgsql security definer set search_path = '' as $function$
declare v_room uuid; v_rung bigint;
begin
  if coalesce(new.title, '') like '외부 협업방 · %' then
    v_room := substring(coalesce(new.link, '') from 'collab=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')::uuid;
    -- 지금 그 방을 보고 있으면 종에만 남김: 화면이 12초마다 알리므로(collabStaff.ts READ_BEAT) 20초 안에 알린 사람
    if exists (select 1 from public.collab_staff_reads s where s.room_id = v_room and s.user_id = new.user_id and s.at > now() - interval '20 seconds') then return null; end if;
    -- 이어지는 글은 앞 알림에 합쳐짐 → 마지막으로 울린 지 5분이 지났을 때만 한 번 더
    insert into private.collab_rings as r (notification_id, at) values (new.id, now())
    on conflict (notification_id) do update set at = now() where r.at < now() - interval '5 minutes'
    returning r.notification_id into v_rung;
    if v_rung is null then return null; end if;
  elsif new.kind = '멘션' or coalesce(new.title, '') ~ '^오늘의 알림 모음' then
    return null;
  end if;
  perform private.push_send(jsonb_build_object('type', 'notify', 'id', new.id, 'user_id', new.user_id, 'title', new.title, 'body', new.body, 'link', new.link));
  return null;
end; $function$;
-- 같은 사람의 다음 글은 앞 알림에 합쳐져(새 줄이 안 생김) 위 함수가 불리지 않으므로 합쳐질 때도 부름
drop trigger if exists notifications_push_collab on public.notifications;
create trigger notifications_push_collab after update of created_at on public.notifications
  for each row when (new.title like '외부 협업방 · %' and new.read_at is null and new.held_at is null and new.created_at > old.created_at)
  execute function private.push_on_notification();

create or replace function private.notification_must_see(p_kind text, p_title text, p_link text, p_user uuid)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_task uuid; v_by uuid; v_staff boolean := private.notification_staff(p_user);
begin
  if p_title like '외부 협업방 · %' then return true; end if;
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
end
$function$;
revoke all on function private.push_on_notification(), private.notification_must_see(text, text, text, uuid) from public, anon, authenticated;

-- ── 실제 기기로 확인할 것 ───────────────────────────────────────────────
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('guest-invite-kakao', '외부 협업방', '휴대폰', '누구나', '카카오톡에서 초대 링크 열기',
   E'외부 협업방에서 ''초대''를 눌러 만든 링크를 내 카카오톡에 붙여 보냅니다.\n카카오톡에서 그 링크를 누르고 ''크롬 · 사파리로 열기''를 누릅니다.\n이름을 확인하고 들어갑니다.\n같은 링크를 PC 에서도 한 번 열어 봅니다.',
   '휴대폰과 PC 두 곳에서 같은 이름으로 들어오고, 세 번째 기기에서는 열리지 않습니다.', '/projects', '2026-12-31', 1352),
  ('guest-chat-push', '외부 협업방', '휴대폰', '누구나', '외부인 글에 휴대폰이 울리고 보드 옆에서 대화하기',
   E'초대 링크로 들어온 화면에서 글을 남기고, 팀원 휴대폰은 화면을 꺼 둡니다.\n외부인 휴대폰에서 위클리 보드를 열고 ''대화''를 눌러 글을 적습니다.\n팀원이 답하고 그 글을 지워 봅니다.',
   '팀원 휴대폰이 바로 울리고, 자판이 글 칸을 가리지 않으며, 지운 글은 외부인 화면에서도 ''삭제된 메시지''로 바뀝니다.', '/projects', '2026-12-31', 1353)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
