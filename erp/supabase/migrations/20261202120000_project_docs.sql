-- 프로젝트 계약서 · 견적서 보관 (2026-12-02 대표 '계약서와 견적서 저장공간 만들어')
--  협력업체 관리 위 '매출 계약' 줄에서 올림. 파일은 드라이브 수신방(프로젝트 폴더)에 두고 여기에는 이름 · 주소만.
create table if not exists public.project_docs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null check (kind in ('계약서', '견적서')),
  name text not null check (char_length(name) between 1 and 300),
  url text not null check (url like 'https://%'),
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists project_docs_project on public.project_docs (project_id, kind, created_at desc);
alter table public.project_docs enable row level security;
revoke all on public.project_docs from anon;
grant select, insert, delete on public.project_docs to authenticated;
create policy project_docs_read on public.project_docs for select to authenticated using ((select public.is_active_member()));
create policy project_docs_add on public.project_docs for insert to authenticated with check ((select public.is_active_member()) and created_by = (select auth.uid()));
create policy project_docs_remove on public.project_docs for delete to authenticated using ((select public.is_active_member()) and (created_by = (select auth.uid()) or (select public.is_admin())));

-- 예전에 '세금계산서 발행 정보'에서 올린 계약서도 여기에 보이게
insert into public.project_docs (project_id, kind, name, url, created_by)
select p.id, '계약서', coalesce(nullif(p.contract_file_name, ''), '계약서'), p.contract_file_url, null
  from public.projects p
 where p.contract_file_url like 'https://%'
   and not exists (select 1 from public.project_docs d where d.project_id = p.id and d.url = p.contract_file_url);
