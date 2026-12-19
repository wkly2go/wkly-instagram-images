-- 알림 묶기 (2026-12-19 대표 '너의 제안을 모두 실행해')
-- 알림을 읽는 비율이 49% — 날마다 되풀이되는 안내(오늘 확인할 할 일 · 업무 일지 없음 · 주간 보고 초안 · 비서 마감 점검 ·
-- 오늘 요약 · 업무 쏠림 · 드라이브 새 프로젝트 · AI 지시 완료 · 근무 신청 결과)는 사람마다 하루 한 통 '오늘의 알림 모음'으로 합치고
-- 휴대폰 · PC 알림(푸시)도 울리지 않는다. 결재 요청 · 멘션 · 기한 초과 · 출근 기록 · 결제 · 문의 · 시스템 실패는 예전처럼 바로.
-- notifications_merge_repeat(같은 제목 합치기) 뒤에 돈다(트리거 이름 순서: …merge_repeat < …n_bundle).

create or replace function private.notification_bundled(p_kind text, p_title text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_title, '') !~ '^오늘의 알림 모음'
     and (
       p_title ~ '^(오늘 확인할 할 일|오늘 업무 일지가 없습니다|주간 보고 초안이 준비됐습니다|오늘 마감 미완료|오늘 요약|업무 쏠림|드라이브에서 새 프로젝트|AI 지시 완료)'
       or (p_kind = '승인' and p_title ~ '신청 (승인|반려)')
     )
$$;

create or replace function private.notifications_bundle()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'Asia/Seoul')::date;
  v_hit record;
  v_line text;
  v_lines text[];
  v_first text := nullif(split_part(coalesce(new.body, ''), E'\n', 1), '');
begin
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

create or replace trigger notifications_n_bundle before insert on public.notifications
  for each row execute function private.notifications_bundle();

-- 모음은 휴대폰 · PC 알림을 울리지 않음 (알림창 종 숫자로만)
create or replace function private.push_on_notification()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind <> '멘션' and coalesce(new.title, '') !~ '^오늘의 알림 모음' then
    perform private.push_send(jsonb_build_object('type', 'notify', 'id', new.id, 'user_id', new.user_id, 'title', new.title, 'body', new.body, 'link', new.link));
  end if;
  return null;
end; $$;

revoke all on function private.notification_bundled(text, text) from public, anon, authenticated;
revoke all on function private.notifications_bundle() from public, anon, authenticated;

-- 같은 제목 합치기(notifications_merge_repeat)는 모음에 들어갈 안내를 건드리지 않음 — 그보다 먼저 돌기 때문
create or replace function private.notifications_merge_repeat()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare hit bigint; fam text := private.notification_family(new.kind, new.title);
begin
  if private.notification_bundled(new.kind, new.title) then return new; end if;
  select id into hit from public.notifications
   where user_id = new.user_id and kind = new.kind and read_at is null
     and created_at > now() - interval '36 hours'
     and (title = new.title or (fam is not null and private.notification_family(kind, title) = fam))
   order by created_at desc limit 1;
  if hit is not null then
    update public.notifications
       set created_at = now(), title = new.title, body = coalesce(new.body, body), link = coalesce(new.link, link)
     where id = hit;
    return null;
  end if;
  return new;
end $function$;
