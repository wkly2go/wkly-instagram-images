-- 프로젝트 상태 '견적 제출' 추가 (2026-12-04 대표 지시 '견적 제출 항목 만들어')
-- 순서: 문의 → 견적 제출 → 진행 → NIC → 완료 · 보류. 문의 · 진행처럼 '열린 프로젝트'(대화방 유지 · 메일 자동 연결 · 영업 파이프라인 '상담 중').
alter table public.projects drop constraint if exists projects_status_check;
alter table public.projects add constraint projects_status_check
  check (status = any (array['상담협의', '문의', '견적 제출', '진행', 'NIC', '완료', '보류']));

-- 열린 상태 목록을 가진 함수 본문에 '견적 제출'을 더함 (지금 운영 본문을 읽어 그 줄만 바꿈 · 이미 들어 있으면 건너뜀)
do $do$
declare r record; v text;
begin
  for r in
    select p.oid, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname, p.proname) in (('private','mail_link'), ('private','project_room_sync'), ('private','sales_inquiry_projects'),
                                      ('public','agent_finance_snapshot'), ('public','agent_snapshot'), ('public','sales_pipeline'))
  loop
    v := pg_get_functiondef(r.oid);
    if v like '%견적 제출%' then continue; end if;
    v := replace(v, $q$('진행', '문의', 'NIC')$q$, $q$('진행', '문의', '견적 제출', 'NIC')$q$);
    v := replace(v, $q$('상담협의', '문의', '진행')$q$, $q$('상담협의', '문의', '견적 제출', '진행')$q$);
    v := replace(v, $q$('상담협의', '문의', '진행', 'NIC')$q$, $q$('상담협의', '문의', '견적 제출', '진행', 'NIC')$q$);
    v := replace(v, $q$('문의', '진행')$q$, $q$('문의', '견적 제출', '진행')$q$);
    v := replace(v, $q$array['진행', '문의', '보류', '완료']$q$, $q$array['진행', '견적 제출', '문의', '보류', '완료']$q$);
    v := replace(v, $q$('문의', 'NIC', '진행')$q$, $q$('문의', '견적 제출', 'NIC', '진행')$q$);
    if r.proname = 'sales_pipeline' then
      v := replace(v, $q$where status = '문의'$q$, $q$where status in ('문의', '견적 제출')$q$);
      v := replace(v, $q$j.status = '문의'$q$, $q$j.status in ('문의', '견적 제출')$q$);
    end if;
    execute v;
  end loop;
end $do$;
