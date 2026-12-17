-- 팀장 AI 구조 (2026-10-18 대표 승인)
-- 1층: 동적 지침 — 팀장 AI가 팀원 AI에게 주는 지시. 팀원은 실행 시작 시 읽어 적용한다.
create table if not exists public.agent_directives (
  id uuid primary key default gen_random_uuid(),
  agent_code text not null,                 -- 대상 팀원 AI 코드 (agent_roster.code) 또는 '*' = 팀 전체
  team text not null,                       -- 팀 이름 (agent_roster.group_name)
  directive text not null check (char_length(directive) <= 2000),
  priority int not null default 5,          -- 1 높음 … 9 낮음
  active boolean not null default true,
  expires_at timestamptz,                   -- null = 무기한
  set_by text not null,                     -- 팀장 AI 코드 또는 사람 이름
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.agent_directives is '팀장 AI → 팀원 AI 동적 지침 (실행 시작 시 읽어 적용). 승인·발송·게시·야간·결제·개인정보·금액 규칙은 바꿀 수 없음';
create index if not exists agent_directives_lookup on public.agent_directives (agent_code, active, priority);

-- 2층: 고정 지침(예약 작업 프롬프트) 수정 큐 — update_trigger 가 거부됐을 때 기록, 총괄이 재시도
create table if not exists public.agent_prompt_edits (
  id uuid primary key default gen_random_uuid(),
  trigger_id text not null,
  agent_code text,
  team text,
  old_text text,
  new_text text not null,
  reason text,
  requested_by text not null,
  status text not null default '대기' check (status in ('대기','반영','거절','취소')),
  applied_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);
comment on table public.agent_prompt_edits is '팀장 AI 의 팀원 지침 수정 요청 큐. 거부된 update_trigger 를 총괄 06:13 학습 실행이 재시도';

alter table public.agent_directives enable row level security;
alter table public.agent_prompt_edits enable row level security;
-- 읽기: 활성 구성원 전원. 쓰기: 관리자 + 에이전트 계정(AI 팀원) 
create policy agent_directives_read on public.agent_directives for select to authenticated using (public.is_active_member());
create policy agent_directives_write on public.agent_directives for all to authenticated
  using (public.is_admin() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_agent))
  with check (public.is_admin() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_agent));
create policy agent_prompt_edits_read on public.agent_prompt_edits for select to authenticated using (public.is_active_member());
create policy agent_prompt_edits_write on public.agent_prompt_edits for all to authenticated
  using (public.is_admin() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_agent))
  with check (public.is_admin() or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_agent));

-- 명부: 팀장 표시 · 소속 팀장 코드
alter table public.agent_roster add column if not exists is_lead boolean not null default false;
alter table public.agent_roster add column if not exists lead_code text;

-- 팀원 AI 가 호출: 내 활성 지시를 우선순위 순으로
create or replace function public.agent_directives_for(p_code text, p_team text)
returns table (id uuid, directive text, priority int, set_by text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, d.directive, d.priority, d.set_by, d.expires_at
  from public.agent_directives d
  where d.active and (d.expires_at is null or d.expires_at > now())
    and (d.agent_code = p_code or (d.agent_code = '*' and d.team = p_team))
  order by d.priority, d.created_at
$$;;

