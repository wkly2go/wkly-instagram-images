alter table public.agent_roster add column if not exists home jsonb;
comment on column public.agent_roster.home is 'Designated location of the agent: run (cloud/macmini), claude_project, drive, figma, intranet';;

