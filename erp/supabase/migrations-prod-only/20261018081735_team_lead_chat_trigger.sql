create or replace function private.agent_on_chat_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_members uuid[];
  v_compact text := regexp_replace(coalesce(new.content, ''), '\s+', '', 'g');
begin
  if new.user_id is null or exists (select 1 from public.profiles p where p.id = new.user_id and p.is_agent) then
    return null;
  end if;
  select r.members into v_members from public.chat_rooms r where r.id = new.room_id;
  if exists (
    select 1 from public.profiles a
    where a.is_agent and a.active
      and ((v_members is not null and a.id = any (v_members)) or strpos(new.content, '@' || a.name) > 0)
  ) or exists (
    select 1 from public.agent_roster r
    where r.is_lead and r.active and coalesce(r.home ->> 'mention', '') <> ''
      and strpos(v_compact, '@' || (r.home ->> 'mention')) > 0
  ) then
    perform private.agent_call(jsonb_build_object('type', 'chat', 'message_id', new.id));
  end if;
  return null;
end;
$$;;

