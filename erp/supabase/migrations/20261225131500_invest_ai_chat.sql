-- 투자유치 전문 AI 와 채팅 (2026-12-25 대표 지시 '여기에 투자유치 ai도 넣어서 채팅할 수 있게 만들어')
--  1) ai_agents.admin_only: 관리자만 보는 AI. 계정 · 지시와 답 · 예약 · 처리 기록이 다른 팀원에게 안 보임(assistant_hidden 을 쓰는 기존 규칙 그대로)
--  2) 대표의 채팅 목록 '내 비서 · AI 팀원'에 1:1 방을 만들고 첫 인사 한 통
-- 순서: 이 파일 → 함수 agent-chat (함수가 admin_only 칸을 읽음)

alter table public.ai_agents add column if not exists admin_only boolean not null default false;
comment on column public.ai_agents.admin_only is '관리자만 보고 대화하는 AI (투자유치 전문 AI) — 여러 사람이 보는 방에서는 답하지 않음';
update public.ai_agents set admin_only = true where 'gov_suggest' = any (tools) and not admin_only;

create or replace function public.assistant_hidden(p_profile uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ai_agents a where a.profile_id = p_profile
    and ((a.private and a.owner_id is distinct from (select auth.uid())) or (a.admin_only and not (select public.is_admin()))));
$$;

alter policy ai_agents_private on public.ai_agents
  using ((not private or owner_id = (select auth.uid())) and (not admin_only or (select public.is_admin())))
  with check ((not private or owner_id = (select auth.uid())) and (not admin_only or (select public.is_admin())));

-- 대표와의 1:1 방 (이미 있으면 그대로 · 인사는 빈 방에만)
do $$
declare v_agent uuid; v_owner uuid; v_key text; v_room uuid;
begin
  select a.profile_id, a.owner_id into v_agent, v_owner
    from public.ai_agents a
    join public.profiles p on p.id = a.profile_id and p.active
    join public.profiles o on o.id = a.owner_id and o.active and o.role = 'admin'
   where a.admin_only and 'gov_suggest' = any (a.tools) limit 1;
  if v_agent is null then return; end if;
  v_key := least(v_owner::text, v_agent::text) || ':' || greatest(v_owner::text, v_agent::text);
  insert into public.chat_rooms (name, description, members, dm_key, created_by)
  values ('dm:' || v_key, null, array[v_owner, v_agent], v_key, v_owner)
  on conflict (dm_key) do nothing;
  select r.id into v_room from public.chat_rooms r where r.dm_key = v_key;
  if not exists (select 1 from public.chat_messages m where m.room_id = v_room) then
    insert into public.chat_messages (room_id, user_id, content) values (v_room, v_agent,
      E'투자유치 전문 AI입니다. 이 방에서 바로 물어보시면 됩니다. 이 대화는 대표님만 봅니다.\n\n■ 이렇게 물어보세요\n· 우리에게 맞는 투자사를 찾아서 이유와 함께 정리해 줘\n· 투자 소개서 목차와 장마다 넣을 내용을 써 줘\n· 투자자가 물어볼 질문과 답을 준비해 줘\n· 투자유치 계획에서 지금 어디까지 왔는지 정리해 줘\n\n회사 숫자는 인트라넷 투자유치 자료에 있는 것만 말하고, 없으면 모른다고 답합니다. 투자자에게 연락하거나 메일을 보내지는 않습니다.');
  end if;
end $$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('invest-ai-chat', '내 비서', 'PC', '대표', '투자유치 전문 AI 와 채팅', E'채팅을 열고 ''내 비서 · AI 팀원''에서 투자유치 전문 AI 를 누릅니다.\n''투자유치 계획에서 지금 어디까지 왔는지 정리해 줘''라고 보냅니다.\n자료에 없을 숫자를 하나 물어봅니다.', '자료 이름을 밝히며 답하고, 자료에 없는 숫자는 모른다고 답합니다. 다른 팀원의 채팅 목록에는 이 AI 가 보이지 않습니다.', '/chat', '2026-12-25', 905)
on conflict (key) do update set title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path;
