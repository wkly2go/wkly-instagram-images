-- 2026-11-29 개발 요청 2건 (대표 지시 11/22 '메뉴별 팀장' · 11/23 '의미없는 알람이나 보고 올리지않게').
-- 1) Each API agent names the menu it is responsible for (shown with its owner on the AI screen).
alter table public.api_agents add column if not exists menu text not null default '';

-- 2) Daily summary alerts whose numbers did not change since the last one are not sent again.
--    Only the repeating system summaries below; reminders, approvals and chat are never skipped.
create or replace function private.notification_skip_unchanged()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.title ~ '^(업무 쏠림|오늘 확인할 할 일|지급 예정|기한 초과|재무 확인)' and exists (
    select 1 from public.notifications n
     where n.user_id = new.user_id and n.title = new.title
       and coalesce(n.body, '') = coalesce(new.body, '')
       and n.created_at > now() - interval '30 hours'
  ) then
    return null;
  end if;
  return new;
end $$;
revoke all on function private.notification_skip_unchanged() from public, anon, authenticated;

do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'notifications_0_skip_unchanged' and tgrelid = 'public.notifications'::regclass) then
    create trigger notifications_0_skip_unchanged before insert on public.notifications
      for each row execute function private.notification_skip_unchanged();
  end if;
end $$;
