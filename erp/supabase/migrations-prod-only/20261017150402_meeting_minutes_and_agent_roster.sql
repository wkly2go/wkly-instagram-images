create table if not exists public.meeting_minutes (
  id uuid primary key default gen_random_uuid(),
  meeting_date date not null,
  title text not null,
  kind text not null default '전체 회의',
  attendee_ids uuid[] default '{}',
  agenda text,
  decisions text,
  action_items jsonb default '[]'::jsonb,
  approval_ids uuid[] default '{}',
  links jsonb default '[]'::jsonb,
  status text not null default '확정' check (status in ('초안','확정','승인 대기','승인 완료')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists meeting_minutes_date_idx on public.meeting_minutes(meeting_date desc);
alter table public.meeting_minutes enable row level security;
create policy meeting_minutes_read on public.meeting_minutes for select to authenticated using (true);
create policy meeting_minutes_admin_write on public.meeting_minutes for all to authenticated using ((select is_admin())) with check ((select is_admin()));

create table if not exists public.agent_roster (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  group_name text not null,
  owner_id uuid references public.profiles(id),
  assistant_ids uuid[] default '{}',
  duties text,
  schedule text,
  model text,
  approval_rule text,
  trigger_id text,
  phase int default 1,
  active boolean default true,
  sort int,
  updated_at timestamptz default now()
);
alter table public.agent_roster enable row level security;
create policy agent_roster_read on public.agent_roster for select to authenticated using (true);
create policy agent_roster_admin_write on public.agent_roster for all to authenticated using ((select is_admin())) with check ((select is_admin()));;

