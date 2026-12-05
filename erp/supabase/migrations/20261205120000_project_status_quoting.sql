-- 프로젝트 상태 '견적 진행' 추가 (2026-12-05 대표 지시 '견적중 버튼 만들어' → 이름 '견적 진행')
-- 순서: 문의 → 견적 진행 → 견적 제출 → 진행 → NIC → 완료 · 보류. 문의 · 견적 제출처럼 '열린 프로젝트'.
alter table public.projects drop constraint if exists projects_status_check;
alter table public.projects add constraint projects_status_check
  check (status = any (array['상담협의', '문의', '견적 진행', '견적 제출', '진행', 'NIC', '완료', '보류']));

-- '견적 제출'이 들어 있는 함수 본문에 '견적 진행'을 바로 앞에 더함 (운영 본문을 읽어 그 낱말만 바꿈 · 이미 들어 있으면 건너뜀)
do $do$
declare r record; v text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname, p.proname) in (('private','mail_link'), ('private','project_room_sync'), ('private','sales_inquiry_projects'),
                                      ('public','agent_finance_snapshot'), ('public','agent_snapshot'), ('public','sales_pipeline'))
  loop
    v := pg_get_functiondef(r.oid);
    if v like '%견적 진행%' or v not like '%견적 제출%' then continue; end if;
    v := replace(v, $q$'견적 제출'$q$, $q$'견적 진행', '견적 제출'$q$);
    execute v;
  end loop;
end $do$;
