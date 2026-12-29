-- 제작소 알림을 받지 않을 사람 (2026-12-29 대표 '제작소 관련 알람은 나에게 대표에게 보내지마')
-- 알림을 만드는 곳이 열 군데가 넘어, 알림 표에 들어가는 자리 한 곳에서 거른다. 휴대폰 알림과 비서 채팅 알림도 이 표에서 나가므로 함께 멈춘다.
-- 검수 권한(reviewers)과 배포 순서는 그대로다. 광고비가 나가거나 대표만 승인할 수 있는 광고 알림은 남긴다.
alter table public.content_review_roles add column if not exists quiet uuid[] not null default '{}';
comment on column public.content_review_roles.quiet is '제작소 알림을 받지 않는 사람. 권한은 그대로이고 알림만 가지 않음';

update public.content_review_roles set quiet = array(
  select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin' and p.title = '대표') where one;

create or replace function private.notification_is_studio(p_title text, p_link text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_link, '') ~ '^/(review|ads|home-post)([/?#]|$)'
     and coalesce(p_title, '') !~ '^(\[광고 집행\]|\[광고 자동 운영\]|광고 집행안|광고 승인 요청|이번 주 광고 소재|다음 주 광고 소재)'
$$;

create or replace function private.notification_skip_studio()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if private.notification_is_studio(new.title, new.link)
     and exists (select 1 from public.content_review_roles r where new.user_id = any (r.quiet)) then
    return null;
  end if;
  return new;
end $$;
revoke all on function private.notification_is_studio(text, text), private.notification_skip_studio() from public, anon, authenticated;

-- 이름 차례로 돌므로 묶기(merge · bundle)보다 먼저 걸러진다
create or replace trigger notifications_0_studio_mute before insert on public.notifications
  for each row execute function private.notification_skip_studio();

-- 이미 와 있는 읽지 않은 제작소 알림이 비서 채팅으로 다시 가지 않게 (알림 자체는 그대로 둠)
update public.notifications n set relayed_at = now()
  from public.content_review_roles r
 where n.user_id = any (r.quiet) and n.read_at is null and n.relayed_at is null
   and private.notification_is_studio(n.title, n.link);
