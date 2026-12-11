-- 프로젝트 상태 '제안서 작성' + '견적 제출' → '제안 · 견적' 하나로 (2026-12-11 대표 지시 '둘을 합쳐')
-- 순서: 문의 → 제안 · 견적 → 진행 → NIC → 완료 · 보류. 열린 프로젝트.
-- 예전 화면 · AI 비서가 예전 이름을 보내도 저장할 때 바꿈(기획 · 상담협의 → 문의 와 같은 트리거).
alter table public.projects drop constraint if exists projects_status_check;
alter table public.projects add constraint projects_status_check
  check (status = any (array['상담협의', '문의', '견적 진행', '제안서 작성', '견적 제출', '제안 · 견적', '진행', 'NIC', '완료', '보류']));

create or replace function private.project_status_alias()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status in ('기획', '상담협의') then new.status := '문의'; end if;
  if new.status in ('견적 진행', '제안서 작성', '견적 제출') then new.status := '제안 · 견적'; end if;
  return new;
end $$;

update public.projects set status = '제안 · 견적', updated_at = now() where status in ('제안서 작성', '견적 제출', '견적 진행');

-- 상태 목록이 들어 있는 함수 본문의 '제안서 작성'만 새 이름으로 (운영 본문을 읽어 바꿈 · '견적 제출'은 목록에 남아도 해가 없음)
do $do$
declare r record; v text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname, p.proname) in (('private','mail_link'), ('private','project_room_sync'), ('private','sales_inquiry_projects'),
                                      ('public','agent_finance_snapshot'), ('public','agent_snapshot'), ('public','sales_pipeline'))
  loop
    v := pg_get_functiondef(r.oid);
    if v not like '%제안서 작성%' then continue; end if;
    execute replace(v, $q$'제안서 작성'$q$, $q$'제안 · 견적'$q$);
  end loop;
end $do$;
