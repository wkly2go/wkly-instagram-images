-- 비서가 AI 없이 답한 기록 (2026-12-30 대표 '인트라넷의 ai 사용을 최소한으로 만들어 인트라넷 자체로 운영 되도록 성능을 올려')
--  - 무엇을 물었는지 글은 적지 않는다. 어떤 종류를 규칙이 맡았는지와 그 답이 맞았는지만 적고 60일 뒤 지운다.
--  - live = 규칙이 답함 (agreed false = 사람이 'AI에게 묻기'를 눌러 다시 물음) · shadow = 쓰는 일에서 규칙의 짐작이 AI 가 한 것과 같았는지
create table if not exists private.chat_rule_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  room_id uuid,
  message_id bigint,
  intent text not null check (char_length(intent) <= 40),
  sure numeric,
  mode text not null check (mode in ('live', 'shadow')),
  agreed boolean
);
create index if not exists chat_rule_log_room on private.chat_rule_log (room_id, id desc);
create index if not exists chat_rule_log_created on private.chat_rule_log (created_at);
alter table private.chat_rule_log enable row level security;
revoke all on private.chat_rule_log from public, anon, authenticated;

create or replace function public.chat_rule_record(p_mode text, p_intent text default null, p_sure numeric default null, p_room uuid default null, p_message bigint default null, p_agreed boolean default null)
returns void language plpgsql security definer set search_path to '' as $$
begin
  if p_mode = 'reask' then
    -- 규칙의 답을 받고 10분 안에 AI 에게 다시 물었으면 그 답은 모자랐던 것
    update private.chat_rule_log set agreed = false
     where id = (select l.id from private.chat_rule_log l where l.room_id = p_room and l.mode = 'live' and l.created_at > now() - interval '10 minutes' order by l.id desc limit 1);
    return;
  end if;
  insert into private.chat_rule_log (room_id, message_id, intent, sure, mode, agreed) values (p_room, p_message, coalesce(p_intent, '?'), p_sure, p_mode, p_agreed);
  delete from private.chat_rule_log where created_at < now() - interval '60 days';
end $$;
revoke all on function public.chat_rule_record(text, text, numeric, uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.chat_rule_record(text, text, numeric, uuid, bigint, boolean) to service_role;

-- 관리자가 보는 종류별 수: 규칙이 답한 것 · 다시 물은 것 · 쓰는 일에서 AI 와 같았던 것
create or replace function public.chat_rule_stats() returns table (mode text, intent text, total bigint, wrong bigint, same bigint, last_at timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception '관리자만 볼 수 있습니다.' using errcode = '42501'; end if;
  return query select l.mode, l.intent, count(*), count(*) filter (where l.agreed is false), count(*) filter (where l.agreed), max(l.created_at) from private.chat_rule_log l group by l.mode, l.intent order by count(*) desc;
end $$;
revoke all on function public.chat_rule_stats() from public, anon;
grant execute on function public.chat_rule_stats() to authenticated, service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('chat-rules', '관리', 'PC', '관리자', '비서가 AI 없이 바로 답하는지',
   E'''내 비서 업무 지시''를 열고 ''오늘 일정'' · ''내 할 일'' · ''오늘 온 메일''을 눌러 봅니다.\n답을 할 일 · 메일 화면과 견줍니다.\n답 아래 ''AI에게 묻기''를 눌러 봅니다.',
   '몇 초 안에 짧은 답과 화면 링크가 나오고 내용이 화면과 같습니다. ''AI에게 묻기''를 누르면 비서가 다시 답합니다.', '/', '2026-12-30', 1300)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
