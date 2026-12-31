-- 회사 자료실 묶음을 화면에서 직접 바꾸기 (2026-12-31 대표 '묶음 구성과 이름을 변경할 수 있도록 만들어')
--  - company_doc_groups: 탭(회사 자료 · 양식 / 사업계획서)마다 묶음 이름과 순서. auto 가 있는 넷은 파일 형식대로 저절로 모이는 기본 묶음(이름 · 순서만 바꾸고 지우지 않음)
--  - company_docs.group_id: 사람이 고른 묶음(비면 형식대로) · group_sort: 묶음 안 차례(비면 맨 앞에 새것부터)
--  - 자료 줄은 그대로라 이미 보낸 공유 링크와 짝 PDF 가 이어진다. 볼 수 있는 자료의 범위도 바뀌지 않는다
create table if not exists public.company_doc_groups (
  id uuid primary key default gen_random_uuid(),
  tab text not null check (tab in ('docs', 'plans')),
  auto text check (auto in ('움직이는 효과 버전', 'PDF', '사진', '문서 파일')),
  name text not null check (length(btrim(name)) between 1 and 40),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (tab, auto)
);
insert into public.company_doc_groups (tab, auto, name, sort)
select t.tab, a.auto, a.auto, a.sort from (values ('docs'), ('plans')) t(tab), (values ('움직이는 효과 버전', 1), ('PDF', 2), ('사진', 3), ('문서 파일', 4)) a(auto, sort)
on conflict (tab, auto) do nothing;

alter table public.company_docs add column if not exists group_id uuid references public.company_doc_groups (id) on delete set null;
alter table public.company_docs add column if not exists group_sort int;
create index if not exists company_docs_group_idx on public.company_docs (group_id) where group_id is not null;

alter table public.company_doc_groups enable row level security;
drop policy if exists company_doc_groups_read on public.company_doc_groups;
drop policy if exists company_doc_groups_admin_insert on public.company_doc_groups;
drop policy if exists company_doc_groups_admin_update on public.company_doc_groups;
drop policy if exists company_doc_groups_admin_delete on public.company_doc_groups;
-- 관리자만 보는 자료뿐인 묶음은 이름도 팀원에게 보이지 않는다 (안쪽 조회에 company_docs 의 읽기 규칙이 그대로 걸림)
create policy company_doc_groups_read on public.company_doc_groups for select to authenticated
  using ((select public.is_admin()) or ((select public.is_active_member()) and (auto is not null or exists (select 1 from public.company_docs d where d.group_id = company_doc_groups.id))));
create policy company_doc_groups_admin_insert on public.company_doc_groups for insert to authenticated with check ((select public.is_admin()));
create policy company_doc_groups_admin_update on public.company_doc_groups for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy company_doc_groups_admin_delete on public.company_doc_groups for delete to authenticated using ((select public.is_admin()) and auto is null);
revoke all on public.company_doc_groups from anon;
grant select, insert, update, delete on public.company_doc_groups to authenticated;

-- 묶음 정리 저장: 한 번에 모두 되거나 모두 안 됨. 부른 사람의 권한으로 돌아 볼 수 없는 자료는 건드리지 못한다
create or replace function public.company_docs_arrange(p_tab text, p_groups jsonb, p_removed uuid[], p_docs jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '묶음은 관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if p_tab is null or p_tab not in ('docs', 'plans') then raise exception '모르는 탭입니다.'; end if;
  insert into public.company_doc_groups (id, tab, name, sort)
  select g.id, p_tab, btrim(g.name), g.sort from jsonb_to_recordset(coalesce(p_groups, '[]')) g(id uuid, name text, sort int)
  on conflict (id) do update set name = excluded.name, sort = excluded.sort where public.company_doc_groups.tab = p_tab;
  update public.company_docs d set group_id = x.group_id, group_sort = x.group_sort, title = coalesce(nullif(btrim(x.title), ''), d.title), updated_at = now()
    from jsonb_to_recordset(coalesce(p_docs, '[]')) x(id uuid, group_id uuid, group_sort int, title text) where d.id = x.id;
  delete from public.company_doc_groups where id = any(coalesce(p_removed, '{}')) and tab = p_tab and auto is null;
end $$;
revoke all on function public.company_docs_arrange(text, jsonb, uuid[], jsonb) from public, anon;
grant execute on function public.company_docs_arrange(text, jsonb, uuid[], jsonb) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('company-doc-groups', '협업·자료', '휴대폰', '관리자', '회사 자료실에서 묶음과 이름을 직접 바꿀 수 있는지',
   E'회사 자료실에서 ''묶음 정리''를 누릅니다.\n''묶음 만들기''를 누르고 이름을 적습니다.\n카드의 ''묶음'' 칸에서 새 묶음을 고릅니다.\n아래 ''저장''을 누릅니다.',
   '새 묶음 아래에 그 카드가 보이고, 이미 보낸 공유 링크도 그대로 열립니다.', '/company', '2026-12-31', 1105)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
