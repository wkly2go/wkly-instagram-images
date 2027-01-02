-- 느린 조회 두 곳 · 화면 오류 모으기 · 결제 변경 기록 (2027-01-02 대표 'ai 없이도 최고의 성능으로 사용가능하게 만들어')
--  결제를 지울 수 있는 사람은 그대로 모든 팀원이다 (2026-11-09 대표 '모든 사용자가 삭제할 수 있게' · 0097). 누가 무엇을 지웠는지 남기고 되살릴 수 있게만 한다
set local lock_timeout = '5s';

-- 1. 프로젝트 드라이브 목록: 화면은 '고친 때 늦은 것부터, 빈 것은 뒤로, 그다음 id' 로 읽는데 색인은 빈 것이 앞이라 쓰지 못했다
--    (파일이 6만 개인 프로젝트는 1,000줄을 보려고 6만 줄을 모두 읽었음). 순서를 화면과 똑같이 둔다
create index if not exists drive_index_project_list_idx on public.drive_index (project_id, modified_at desc nulls last, id);
--    앞 색인은 같은 첫 칸이라 더 쓸 곳이 없다(프로젝트로 읽는 곳은 모두 '빈 것은 뒤로'). 쓰기만 무거워지니 뺀다
drop index if exists public.drive_index_project_idx;

-- 2. 프로젝트 '대화 모아 보기': 메일 칸이 모든 메일을 훑던 것 → 프로젝트 색인(gin)을 쓰게 @> 로. 그 밖의 줄은 20261120110000 과 같다
create or replace function public.project_timeline(p_project uuid, p_before timestamptz default null, p_limit int default 60)
returns table (source text, at timestamptz, who text, body text, ref text)
language sql stable set search_path = '' as $$
  with lim as (select least(greatest(coalesce(p_limit, 60), 1), 200) n, coalesce(p_before, 'infinity'::timestamptz) b)
  select * from (
    (select '인트라넷'::text, m.created_at, coalesce(pr.name, ''), left(m.content, 1200), 'chat:' || m.room_id || ':' || m.id
       from public.chat_messages m join public.chat_rooms r on r.id = m.room_id left join public.profiles pr on pr.id = m.user_id, lim
      where r.project_id = p_project and m.created_at < lim.b order by m.created_at desc limit (select n from lim))
    union all
    (select '인트라넷'::text, m.created_at, coalesce(pr.name, '') || ' · ' || coalesce(nullif(r.name, ''), '대화방'), left(m.content, 1200), 'chat:' || m.room_id || ':' || m.id
       from public.chat_message_projects t join public.chat_messages m on m.id = t.message_id join public.chat_rooms r on r.id = m.room_id
       left join public.profiles pr on pr.id = m.user_id, lim
      where t.project_id = p_project and r.project_id is distinct from p_project and m.created_at < lim.b order by m.created_at desc limit (select n from lim))
    union all
    (select '슬랙', s.posted_at, s.user_name, left(s.text, 1200), 'slack:' || s.channel_name
       from public.slack_messages s, lim where s.project_id = p_project and s.posted_at < lim.b order by s.posted_at desc limit (select n from lim))
    union all
    (select '카톡', k.sent_at, k.sender, left(k.content, 1200), 'kakao:' || coalesce(k.import_id::text, '')
       from public.kakao_messages k, lim where k.project_id = p_project and k.sent_at < lim.b order by k.sent_at desc limit (select n from lim))
    union all
    (select '메일', mi.sent_at, coalesce(nullif(mi.from_name, ''), mi.from_addr, ''), left(concat_ws(' — ', nullif(mi.subject, ''), nullif(mi.snippet, '')), 1200), 'mail:' || mi.thread_id
       from public.mail_index mi, lim where mi.project_ids @> array[p_project] and mi.sent_at < lim.b order by mi.sent_at desc limit (select n from lim))
    union all
    (select '협업방', cm.created_at, coalesce(g.name || coalesce(' · ' || g.org, ''), pr.name, ''), left(cm.body, 1200), 'collab:' || cm.room_id
       from public.collab_messages cm join public.collab_rooms cr on cr.id = cm.room_id
       left join public.collab_guests g on g.id = cm.guest_id left join public.profiles pr on pr.id = cm.user_id, lim
      where cr.project_id = p_project and cm.deleted_at is null and cm.created_at < lim.b order by cm.created_at desc limit (select n from lim))
  ) x (source, at, who, body, ref)
  where at is not null
  order by at desc
  limit (select n from lim)
$$;
revoke all on function public.project_timeline(uuid, timestamptz, int) from public, anon;
grant execute on function public.project_timeline(uuid, timestamptz, int) to authenticated;

-- 3. 화면 오류: 같은 날 · 같은 판 · 같은 화면 · 같은 오류는 한 줄에 횟수만. 누구의 화면인지와 적던 글은 남기지 않는다
create table if not exists private.screen_errors (
  day date not null, build text not null, area text not null, note text not null,
  n integer not null default 1, first_at timestamptz not null default now(), last_at timestamptz not null default now(),
  primary key (day, build, area, note)
);
alter table private.screen_errors enable row level security;
revoke all on private.screen_errors from public, anon, authenticated, service_role;

create or replace function public.screen_error_add(p_build text, p_area text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'Asia/Seoul')::date; v_build text := left(coalesce(p_build, ''), 40); v_area text := left(coalesce(nullif(btrim(p_area), ''), '화면'), 40); v_note text := left(coalesce(p_note, ''), 200);
begin
  if public.is_active_member() is not true then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if v_build !~ '^[A-Za-z0-9._-]*$' or v_note = '' then return; end if;
  update private.screen_errors set n = n + 1, last_at = now() where day = v_day and build = v_build and area = v_area and note = v_note;
  if found then return; end if;
  -- 오류가 쏟아져도 하루 300가지까지만 (그 뒤로는 있던 줄의 횟수만 오름)
  if (select count(*) from private.screen_errors where day = v_day) >= 300 then return; end if;
  insert into private.screen_errors (day, build, area, note) values (v_day, v_build, v_area, v_note)
  on conflict (day, build, area, note) do update set n = private.screen_errors.n + 1, last_at = now();
  delete from private.screen_errors where day < v_day - 90;
end $$;
revoke all on function public.screen_error_add(text, text, text) from public, anon;
grant execute on function public.screen_error_add(text, text, text) to authenticated;

-- 4. 결제 변경 기록: 지운 줄은 되살릴 수 있게 통째로, 고친 줄은 바뀐 칸만. 계좌 · 예금주 · 노무비 명세는 바뀌었다는 것만 적는다. 1년 뒤 지운다
create table if not exists private.payments_log (
  id bigint generated always as identity primary key,
  payment_id uuid not null, op text not null check (op in ('고침', '지움', '되살림')),
  changed_by uuid, at timestamptz not null default now(),
  title text, project_id uuid, old jsonb, new jsonb, restored_at timestamptz
);
create index if not exists payments_log_at_idx on private.payments_log (at desc);
create index if not exists payments_log_payment_idx on private.payments_log (payment_id, at desc);
alter table private.payments_log enable row level security;
revoke all on private.payments_log from public, anon, authenticated, service_role;

create or replace function private.payments_log_add() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o jsonb := to_jsonb(old); w jsonb; a jsonb; b jsonb; me uuid := (select auth.uid());
  hide constant text[] := array['account_no', 'account_holder', 'bank_name', 'labor'];
begin
  if tg_op = 'DELETE' then
    insert into private.payments_log (payment_id, op, changed_by, title, project_id, old) values (old.id, '지움', me, old.title, old.project_id, o);
    delete from private.payments_log where at < now() - interval '1 year';
    return null;
  end if;
  w := to_jsonb(new);
  select jsonb_object_agg(k.key, case when k.key = any (hide) then '"(가림)"'::jsonb else k.value end), jsonb_object_agg(k.key, case when k.key = any (hide) then '"(바뀜)"'::jsonb else w -> k.key end)
    into a, b from jsonb_each(o) k where k.key <> 'updated_at' and w -> k.key is distinct from k.value;
  if a is not null then
    insert into private.payments_log (payment_id, op, changed_by, title, project_id, old, new) values (new.id, '고침', me, new.title, new.project_id, a, b);
  end if;
  return null;
end $$;
revoke all on function private.payments_log_add() from public, anon, authenticated;
create or replace trigger payments_log_add after update or delete on public.payments for each row execute function private.payments_log_add();

create or replace function public.payment_restore(p_log bigint) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l private.payments_log;
begin
  if public.is_admin() is not true then raise exception '관리자만 되살릴 수 있습니다.' using errcode = '42501'; end if;
  select * into l from private.payments_log where id = p_log for update;
  if not found or l.op <> '지움' then raise exception '지운 기록을 찾지 못했습니다.' using errcode = '22023'; end if;
  if l.restored_at is not null or exists (select 1 from public.payments where id = l.payment_id) then raise exception '이미 되살린 결제입니다.' using errcode = '22023'; end if;
  begin
    insert into public.payments select (jsonb_populate_record(null::public.payments, l.old)).*;
  exception when foreign_key_violation then
    raise exception '이 결제가 붙어 있던 프로젝트나 거래처가 지워져 되살릴 수 없습니다.' using errcode = '22023';
  end;
  update private.payments_log set restored_at = now() where id = p_log;
  insert into private.payments_log (payment_id, op, changed_by, title, project_id) values (l.payment_id, '되살림', (select auth.uid()), l.title, l.project_id);
  return l.payment_id;
end $$;
revoke all on function public.payment_restore(bigint) from public, anon;
grant execute on function public.payment_restore(bigint) to authenticated;

-- 5. 관리 화면이 읽는 것: 최근 7일 화면 오류 · 최근 30일 지운 결제. 계좌는 돌려주지 않는다
create or replace function public.admin_care() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_admin() is not true then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'errors', coalesce((select jsonb_agg(e) from (select area, note, sum(n)::int n, max(last_at) last_at, (array_agg(build order by last_at desc))[1] build
      from private.screen_errors where day > (now() at time zone 'Asia/Seoul')::date - 7 group by area, note order by sum(n) desc, max(last_at) desc limit 20) e), '[]'::jsonb),
    'deleted', coalesce((select jsonb_agg(d) from (select l.id, l.at, p.name who, l.title, j.name project, l.old ->> 'payee' payee, (l.old ->> 'amount')::bigint amount, l.restored_at is not null restored
      from private.payments_log l left join public.profiles p on p.id = l.changed_by left join public.projects j on j.id = l.project_id
      where l.op = '지움' and l.at > now() - interval '30 days' order by l.at desc limit 30) d), '[]'::jsonb));
end $$;
revoke all on function public.admin_care() from public, anon;
grant execute on function public.admin_care() to authenticated;
notify pgrst, 'reload schema';
