create table if not exists public.assistant_learning (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  last_message_id bigint not null default 0,
  runs int not null default 0,
  added int not null default 0,
  updated_at timestamptz not null default now()
);
alter table public.assistant_learning enable row level security;
revoke all on public.assistant_learning from anon;
grant select on public.assistant_learning to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'assistant_learning' and policyname = 'assistant_learning_own_read') then
    create policy assistant_learning_own_read on public.assistant_learning for select to authenticated using (owner_id = (select auth.uid()));
  end if;
end $$;
-- start from now: do not re-read the whole history on the first run, only the latest stretch
insert into public.assistant_learning (owner_id, last_message_id)
select a.owner_id, greatest(0, coalesce((select max(m.id) from public.chat_messages m), 0) - 0) from public.ai_agents a where a.private and a.owner_id is not null
on conflict (owner_id) do nothing;
notify pgrst, 'reload schema';;

