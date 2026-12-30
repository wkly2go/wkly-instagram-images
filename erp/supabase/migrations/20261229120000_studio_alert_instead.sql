-- 대표에게 보내지 않는 제작소 알림을 대신 받을 사람 (2026-12-29 대표가 카드에서 고름 · 앞 파일 20261229110000)
-- 대표만 받던 것(영상 편집 완료 · 실패, 채널 올리기 실패, 광고 일일 보고 등)이 아무에게도 안 가지 않게 한다. 이미 같은 알림을 받은 사람에게는 두 번 보내지 않는다.
alter table public.content_review_roles add column if not exists quiet_to uuid[] not null default '{}';
comment on column public.content_review_roles.quiet_to is 'quiet 에 있는 사람 대신 제작소 알림을 받는 사람';

-- 대표를 뺀 지금의 검수자 (이름은 적지 않음)
update public.content_review_roles set quiet_to = array(select r from unnest(reviewers) r where not (r = any (quiet))) where one;

create or replace function private.notification_skip_studio()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_to uuid[];
begin
  if not private.notification_is_studio(new.title, new.link) then return new; end if;
  select r.quiet_to into v_to from public.content_review_roles r where new.user_id = any (r.quiet) limit 1;
  if not found then return new; end if;
  -- 끝난 일을 알리기만 하는 것은 넘기지 않음
  if coalesce(new.title, '') !~ '^(승인됨|게시됨)' then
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
revoke all on function private.notification_skip_studio() from public, anon, authenticated;
