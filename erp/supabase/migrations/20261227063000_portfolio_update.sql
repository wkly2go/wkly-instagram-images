-- 포트폴리오 '자동 업데이트' (2026-12-27 대표 '새로운 프로젝트를 업데이트 할 수 있도록 자동 업데이트 버튼을 넣어서 자동으로 제작되고 수정되게 만들어')
--  - 홈페이지 포트폴리오 글 → 후보 → AI 가 쓴 글을 관리자가 확인 → 맥 처리기가 효과 버전과 PDF 를 다시 만들어 같은 카드의 파일만 바꾼다
--  - 두 표는 서버 함수 portfolio-update 만 읽고 쓴다(화면에 권한을 주지 않음 · 함수가 관리자인지 먼저 확인)
create table if not exists public.portfolio_posts (
  idx bigint primary key,
  title text not null default '',
  url text not null default '',
  info jsonb not null default '{}'::jsonb,
  state text not null default '후보' check (state in ('후보', '있음', '빼기', '넣음')),
  draft jsonb,
  draft_state text not null default '' check (draft_state in ('', '쓰는 중', '준비', '실패')),
  note text not null default '',
  updated_at timestamptz not null default now()
);
create table if not exists public.portfolio_jobs (
  id uuid primary key default gen_random_uuid(),
  status text not null default '대기' check (status in ('대기', '만드는 중', '완료', '실패', '취소')),
  items jsonb not null default '[]'::jsonb,
  step text not null default '',
  error text not null default '',
  result jsonb not null default '{}'::jsonb,
  tries int not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 한 번에 하나만 만든다
create unique index if not exists portfolio_jobs_one on public.portfolio_jobs ((true)) where status in ('대기', '만드는 중');
alter table public.portfolio_posts enable row level security;
alter table public.portfolio_jobs enable row level security;
revoke all on public.portfolio_posts, public.portfolio_jobs from public, anon, authenticated;
grant all on public.portfolio_posts, public.portfolio_jobs to service_role;

-- 이미 포트폴리오에 있는 글과 다시 넣지 않을 글(같은 현장을 두 번 올린 글 · 개인 주택). 글 번호만 적는다
insert into public.portfolio_posts (idx, state)
select i, '있음' from unnest(array[175524026, 175087512, 175087509, 175087508, 175087505, 175087504, 175087503, 175087502, 175087501, 172606067, 172605671, 172604058, 172603386, 172602455,
  172600140, 172599267, 172599119, 172599008, 172598835, 172598708, 172598286, 172583133, 172582586, 172564606, 172608464, 172555766, 172555397, 172554894, 172543776, 172543424, 172542887, 172542311,
  172541106, 172534496, 172530984, 172478874, 171304226]::bigint[]) i
union all select i, '빼기' from unnest(array[172539629, 172624171, 172623493, 172622748]::bigint[]) i
on conflict (idx) do nothing;

-- 맥 처리기가 1분마다 묻는 가벼운 확인: 만들 것이 있는가 (한 시간 넘게 멈춘 것도 다시)
create or replace function public.agent_portfolio_pending(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform public.agent_token_check(p_token, 'video_worker');
  return exists (select 1 from public.portfolio_jobs where status = '대기' or (status = '만드는 중' and updated_at < now() - interval '1 hour'));
end $$;
revoke all on function public.agent_portfolio_pending(text) from public;
grant execute on function public.agent_portfolio_pending(text) to anon, authenticated, service_role;

-- 하나를 맡는다. 세 번째에도 멈추면 실패로 둔다
create or replace function public.portfolio_job_take() returns setof public.portfolio_jobs
language plpgsql security definer set search_path = '' as $$
begin
  update public.portfolio_jobs set status = '실패', error = '만드는 도중 두 번 멈췄습니다. 맥미니가 켜져 있는지 확인하고 다시 눌러 주세요.', updated_at = now()
    where status = '만드는 중' and updated_at < now() - interval '1 hour' and tries >= 2;
  return query update public.portfolio_jobs j set status = '만드는 중', tries = j.tries + 1, step = '파일을 받는 중', error = '', updated_at = now()
    where j.id = (select k.id from public.portfolio_jobs k where k.status = '대기' or (k.status = '만드는 중' and k.updated_at < now() - interval '1 hour') limit 1 for update skip locked)
    returning j.*;
end $$;
revoke all on function public.portfolio_job_take() from public, anon, authenticated;
grant execute on function public.portfolio_job_take() to service_role;

-- 다 만든 파일로 한꺼번에 바꾼다: 카드 여섯 줄 · 넣은 글 · 일이 함께 끝나거나 함께 그대로
create or replace function public.portfolio_job_finish(p_id uuid, p_docs jsonb, p_result jsonb) returns text[]
language plpgsql security definer set search_path = '' as $$
declare v_old text[]; v_items jsonb; v_n int;
begin
  select items into v_items from public.portfolio_jobs where id = p_id and status = '만드는 중' for update;
  if not found then raise exception '만드는 중인 일이 아닙니다.'; end if;
  -- 드라이브에 사본이 있는 예전 파일만 보관함에서 지울 수 있다
  select coalesce(array_agg(d.file_path) filter (where d.drive_file_id is not null), '{}') into v_old
    from public.company_docs d join jsonb_array_elements(p_docs) x on d.id = (x ->> 'id')::uuid;
  update public.company_docs d set title = x ->> 'title', note = x ->> 'note', file_name = x ->> 'file_name', file_path = x ->> 'file_path', file_size = (x ->> 'file_size')::bigint,
      drive_file_id = x ->> 'drive_file_id', drive_url = case when x ->> 'drive_file_id' is not null then 'https://drive.google.com/file/d/' || (x ->> 'drive_file_id') || '/view' end, updated_at = now()
    from jsonb_array_elements(p_docs) x where d.id = (x ->> 'id')::uuid and not d.admin_only;
  get diagnostics v_n = row_count;
  if v_n <> jsonb_array_length(p_docs) then raise exception '그사이 카드가 지워져 바꾸지 못했습니다.'; end if;
  update public.portfolio_posts p set state = '넣음', updated_at = now() from jsonb_array_elements(v_items) x where p.idx = (x ->> 'idx')::bigint;
  update public.portfolio_jobs set status = '완료', step = '', error = '', result = result || p_result, updated_at = now() where id = p_id;
  return v_old;
end $$;
revoke all on function public.portfolio_job_finish(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.portfolio_job_finish(uuid, jsonb, jsonb) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('portfolio-auto-update', '협업·자료', 'PC', '관리자', '포트폴리오 자동 업데이트로 새 현장이 들어가는지',
   E'회사 자료실에서 ''포트폴리오 자동 업데이트''를 누릅니다.\n넣을 현장의 글과 사진을 확인하고 ''이대로 만들기''를 누릅니다.\n끝났다고 나오면 카드의 ''보기''와 ''내려받기''를 누릅니다.\n내려받은 PDF 첫 장의 ''움직이는 버전 보기''를 누릅니다.',
   '효과 버전과 PDF 모두에 새 현장이 보이고, 전에 보낸 공유 링크도 새 버전으로 열립니다.', '/company', '2026-12-27', 1102)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
