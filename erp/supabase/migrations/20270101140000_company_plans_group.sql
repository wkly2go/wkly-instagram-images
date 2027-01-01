-- 사업계획서를 '회사 자료' 안으로, 문서 양식은 따로 둔 '양식' 탭으로 (2027-01-01 대표 '사업계획서를 회사 양식에 포함시켜' · '양식은 별도로 사업계획서 자리로 이동시켜, 문서 양식들은 별도로 보관할거야')
--  - 분류가 '사업계획서'인 자료가 저절로 모이는 기본 묶음을 회사 자료에 더한다. 이름은 대표가 사업계획서 탭에 지어 둔 것을 그대로 쓴다
--  - 자료 줄 · 볼 수 있는 사람(관리자만) · 다른 묶음의 이름과 순서는 바꾸지 않는다. 예전 탭의 묶음 줄도 남겨 둔다(열어 둔 예전 화면용). '사진' 묶음도 줄은 두고 화면에서만 뺀다(groupsOfTab)
--  - 양식 탭(forms)은 묶음을 따로 가진다
alter table public.company_doc_groups drop constraint if exists company_doc_groups_auto_check;
alter table public.company_doc_groups add constraint company_doc_groups_auto_check check (auto in ('움직이는 효과 버전', 'PDF', '사진', '문서 파일', '사업계획서'));
insert into public.company_doc_groups (tab, auto, name, sort)
select 'docs', '사업계획서',
  coalesce((select p.name from public.company_doc_groups p where p.tab = 'plans' and p.auto = 'PDF' and p.name <> 'PDF'
    and not exists (select 1 from public.company_doc_groups d where d.tab = 'docs' and d.name = p.name)), '사업계획서'),
  (select coalesce(max(sort), 0) + 1 from public.company_doc_groups where tab = 'docs')
on conflict (tab, auto) do nothing;
update public.usage_checks set path = '/company', steps = replace(steps, '협업·자료 › 회사 자료실 › 사업계획서를 엽니다.', '협업·자료 › 회사 자료실을 열고 자료 카드 아래 팀별 계획으로 내려갑니다.') where key = 'business-plans';

alter table public.company_doc_groups drop constraint if exists company_doc_groups_tab_check;
alter table public.company_doc_groups add constraint company_doc_groups_tab_check check (tab in ('docs', 'plans', 'forms'));
insert into public.company_doc_groups (tab, auto, name, sort) values ('forms', 'PDF', 'PDF', 1), ('forms', '문서 파일', '문서 파일', 2) on conflict (tab, auto) do nothing;
create or replace function public.company_docs_arrange(p_tab text, p_groups jsonb, p_removed uuid[], p_docs jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '묶음은 관리자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  if p_tab is null or p_tab not in ('docs', 'plans', 'forms') then raise exception '모르는 탭입니다.'; end if;
  insert into public.company_doc_groups (id, tab, name, sort)
  select g.id, p_tab, btrim(g.name), g.sort from jsonb_to_recordset(coalesce(p_groups, '[]')) g(id uuid, name text, sort int)
  on conflict (id) do update set name = excluded.name, sort = excluded.sort where public.company_doc_groups.tab = p_tab;
  update public.company_docs d set group_id = x.group_id, group_sort = x.group_sort, title = coalesce(nullif(btrim(x.title), ''), d.title), updated_at = now()
    from jsonb_to_recordset(coalesce(p_docs, '[]')) x(id uuid, group_id uuid, group_sort int, title text) where d.id = x.id;
  delete from public.company_doc_groups where id = any(coalesce(p_removed, '{}')) and tab = p_tab and auto is null;
end $$;
revoke all on function public.company_docs_arrange(text, jsonb, uuid[], jsonb) from public, anon;
grant execute on function public.company_docs_arrange(text, jsonb, uuid[], jsonb) to authenticated;

notify pgrst, 'reload schema';
