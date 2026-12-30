-- '검수 확인: …' 알림을 대표에게 보내지 않음 (2026-12-30 대표 '대표에게 검수 확인 알람 보내지마')
--  - 같은 날 넣은 20261230270000 의 예외를 거둔다. 12/29 '제작소 관련 알람은 대표에게 보내지마'가 예외 없이 그대로 선다
--  - 다른 검수자에게 넘기지도 않는다: 그 사람은 '검수 요청: …'을 이미 받고 있어 같은 알림이 두 번 간다
create or replace function private.notification_is_studio(p_title text, p_link text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_link, '') ~ '^/(review|ads|home-post)([/?#]|$)'
     and coalesce(p_title, '') !~ '^(\[광고 집행\]|\[광고 자동 운영\]|광고 집행안|광고 승인 요청|이번 주 광고 소재|다음 주 광고 소재)'
$$;

create or replace function private.notification_skip_studio()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_to uuid[];
begin
  if not private.notification_is_studio(new.title, new.link) then return new; end if;
  select r.quiet_to into v_to from public.content_review_roles r where new.user_id = any (r.quiet) limit 1;
  if not found then return new; end if;
  -- 끝난 일을 알리기만 하는 것과 이미 '검수 요청'으로 받은 것은 넘기지 않음
  if coalesce(new.title, '') !~ '^(승인됨|게시됨|검수 확인: )' then
    insert into public.notifications (user_id, kind, title, body, link)
    select p.id, new.kind, new.title, new.body, new.link
      from public.profiles p, public.content_review_roles r
     where p.id = any (v_to) and p.active and not p.is_agent and not (p.id = any (r.quiet))
       and not exists (select 1 from public.notifications n
         where n.user_id = p.id and n.title = new.title and n.link is not distinct from new.link
           and n.body is not distinct from new.body and n.created_at > now() - interval '10 minutes');
  end if;
  return null;
end $$;
revoke all on function private.notification_is_studio(text, text), private.notification_skip_studio() from public, anon, authenticated;

-- 5분마다 돌던 일도 멈춘다
do $$ begin perform cron.unschedule('review_alert_tick'); exception when others then null; end $$;
