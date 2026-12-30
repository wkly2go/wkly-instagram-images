-- 제작이 끝난 편의 검수 확인 알림을 대표에게 (2026-12-30 대표 '피드나 릴스 제작 완료 후 인트라넷 통해 나한테 검수 확인 알람 보내' · 섭외 글도 '나에게 인트라넷 통해서 보고하고 검수 완료시 전송해')
--  - 12/29 '제작소 관련 알람은 대표에게 보내지마'에서 이 알림(제목 '검수 확인: …')만 예외. 실패 · 배포 · 댓글 같은 나머지는 그대로 보내지 않는다
--  - 받는 사람은 content_review_roles 의 quiet 에 있는 검수자(이름과 id 를 적지 않음)
--  - 한 편에 한 번. 수정 요청을 받고 고쳐 온 새 판만 다시 알린다. 올리고 3분이 지난 것만(바로 이어서 '확인하고 배포'를 누른 편은 알릴 것이 없음)
create table if not exists private.review_alerts (ref uuid primary key, version int not null default 1, sent_at timestamptz not null default now());

create or replace function private.notification_is_studio(p_title text, p_link text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_link, '') ~ '^/(review|ads|home-post)([/?#]|$)'
     and coalesce(p_title, '') !~ '^(검수 확인: |\[광고 집행\]|\[광고 자동 운영\]|광고 집행안|광고 승인 요청|이번 주 광고 소재|다음 주 광고 소재)'
$$;

/* 한 건 알리기. 앞에 알린 것이면 아무 일도 하지 않고 false (섭외 DM 처럼 표에 차례가 없는 것도 이것으로) */
create or replace function private.review_alert(p_ref uuid, p_title text, p_body text, p_link text, p_version int default 1, p_maker uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_to uuid;
begin
  insert into private.review_alerts as a (ref, version) values (p_ref, p_version)
  on conflict (ref) do update set version = excluded.version, sent_at = now() where a.version < excluded.version;
  if not found then return false; end if;
  for v_to in select p.id from public.profiles p, public.content_review_roles r
               where p.id = any (r.quiet) and p.id = any (r.reviewers) and p.active and not p.is_agent and p.id is distinct from p_maker loop
    perform public.notify(v_to, '승인', '검수 확인: ' || left(p_title, 100), p_body, p_link);
  end loop;
  return true;
end $$;

create or replace function private.review_alert_tick()
returns int language plpgsql security definer set search_path = '' as $$
declare v record; n int := 0;
begin
  -- 한 주 편성의 '확인 대기': 누르면 그 편의 확인 창이 열림
  for v in select s.id, s.day, s.hm, s.review_id, coalesce(i.title, j.title, '') as title, i.review_id as item_review
             from public.auto_slots s left join public.studio_items i on i.id = s.studio_id left join public.video_edit_jobs j on j.id = s.job_id
            where s.status = '확인 대기' and s.updated_at < now() - interval '3 minutes'
              and not exists (select 1 from private.review_alerts a where a.ref in (s.id, s.review_id, i.review_id))
            order by s.day, s.hm loop
    if private.review_alert(v.id, v.title, to_char(v.day, 'FMMM"월" FMDD"일"') || ' ' || v.hm || '에 올릴 편입니다. 보고 배포를 눌러 주세요.', '/review?s=make&of=' || v.day || '&open=' || v.id) then n := n + 1; end if;
    insert into private.review_alerts (ref) select x from unnest(array[v.review_id, v.item_review]) x where x is not null on conflict (ref) do nothing;
  end loop;
  -- 검수함의 피드 · 릴스 (완성본을 넣은 것)
  for v in select r.id, r.title, r.version, r.kind, r.created_by from public.content_reviews r left join private.review_alerts a on a.ref = r.id
            where r.status = '검수 대기' and r.kind in ('피드', '릴스') and r.removed_at is null and r.updated_at < now() - interval '3 minutes'
              and (a.ref is null or (a.version < r.version and exists (select 1 from public.content_review_notes t where t.review_id = r.id and t.kind = '수정 요청' and t.version >= a.version and t.version < r.version)))
              and not exists (select 1 from public.auto_slots s left join public.studio_items i on i.id = s.studio_id
                               where r.id in (s.review_id, i.review_id) and s.status in ('확인 대기', '만드는 중'))
            order by r.updated_at loop
    if private.review_alert(v.id, v.title, case when v.version > 1 then v.version || '번째 판입니다. ' else '' end || v.kind || ' 제작이 끝났습니다. 그림과 게시 글을 확인해 주세요.', '/review?id=' || v.id, v.version, v.created_by) then n := n + 1; end if;
  end loop;
  -- 섭외 메일: 글과 받는 주소가 준비되어 '배포하기'를 기다리는 것
  for v in select o.popup_id, coalesce(nullif(p.doc ->> 'title', ''), o.subject) as title from public.popup_outreach o join public.popups p on p.id = o.popup_id
            where o.stage = '보낼 준비' and not o.stopped and coalesce(o.needs, '') = '' and coalesce(o.body, '') <> '' and o.updated_at < now() - interval '3 minutes'
              and not exists (select 1 from private.review_alerts a where a.ref = o.popup_id)
            order by o.updated_at loop
    if private.review_alert(v.popup_id, '섭외 메일 ' || v.title, '보내기 전 글입니다. 내용과 받는 주소를 보고 배포하기를 누르면 나갑니다.', '/review?m=outreach&o=' || v.popup_id) then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on table private.review_alerts from public, anon, authenticated;
revoke all on function private.notification_is_studio(text, text), private.review_alert(uuid, text, text, text, int, uuid), private.review_alert_tick() from public, anon, authenticated;

-- 이 기능을 켜기 전에 써 둔 섭외 글은 옛 형식(현장 촬영 부탁 포함)이라 알리지 않음. 새로 쓴 것부터
insert into private.review_alerts (ref) select popup_id from public.popup_outreach where stage = '보낼 준비' and updated_at < timestamptz '2026-12-30 14:00+09' on conflict (ref) do nothing;

-- 오전 9시 ~ 오후 10시, 5분마다
select cron.schedule('review_alert_tick', '*/5 0-12 * * *', 'select private.review_alert_tick()');
