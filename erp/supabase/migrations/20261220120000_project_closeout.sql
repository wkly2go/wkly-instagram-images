-- 프로젝트 마감 점검 (2026-12-20 대표 '제안 모두 실행해' — 관리자 보고서 '인트라넷 제안 (12/20)' 3번)
-- 잰 것: 완료 프로젝트 15곳 중 6곳에 안 끝난 수금 줄이 남아 있고 '참고할 점'은 0곳.
-- 화면(components/ProjectCloseout.tsx)이 받을 돈 · 줄 돈 · 계산서 · 남은 할 일 · 준공 사진 · 참고할 점을 계산해 보여 주고,
-- 서버는 ① 확인한 시각 · 사람을 적는 칸 ② 완료로 바뀌면 담당자에게 한 번 알림 ③ 완료에서 되돌리면 확인 표시를 비움 — 만 맡는다.

alter table public.projects
  add column if not exists closeout_at timestamptz,
  add column if not exists closeout_by uuid references public.profiles(id) on delete set null;

comment on column public.projects.closeout_at is '마감 점검을 확인한 시각 (비어 있으면 완료 프로젝트에 마감 점검 칸이 뜸)';

-- 완료 → 다른 상태로 되돌리면 확인 표시를 비움 (다시 완료가 되면 점검 칸이 다시 뜸)
create or replace function private.project_closeout_reset() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.status = '완료' and new.status is distinct from '완료' then
    new.closeout_at := null;
    new.closeout_by := null;
  end if;
  return new;
end $$;
revoke all on function private.project_closeout_reset() from public, anon, authenticated;

create or replace trigger projects_zz_closeout_reset
  before update of status on public.projects
  for each row execute function private.project_closeout_reset();

-- 완료로 바뀌면 담당자(없으면 대표)에게 한 번 알림 — 바꾼 사람 본인에게는 보내지 않음(화면에 점검 칸이 바로 뜸).
-- 알림이 실패해도 상태 저장은 막지 않는다. 제목에 금액 없음. 경영업무(연번 0000)는 제외.
create or replace function private.project_done_notify() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_to uuid;
begin
  if new.status = '완료' and old.status is distinct from '완료' and new.closeout_at is null
     and coalesce(new.code, '') !~ '^[A-Z]{2}0000$' then
    v_to := coalesce(
      (select p.id from public.profiles p where p.id = new.owner_id and p.active and not p.is_agent),
      (select p.id from public.profiles p where p.title = '대표' and p.active and not p.is_agent order by p.created_at limit 1));
    if v_to is not null and v_to is distinct from (select auth.uid()) then
      perform public.notify(v_to, '할 일',
        '마감 점검 · ' || left(coalesce(new.code || ' ', '') || new.name, 60),
        '프로젝트가 완료로 바뀌었습니다. 받을 돈 · 계산서 · 남은 할 일 · 준공 사진 · 참고할 점을 확인하고 마감 확인을 눌러 주세요.',
        '/projects?id=' || new.id);
    end if;
  end if;
  return null;
exception when others then
  return null;
end $$;
revoke all on function private.project_done_notify() from public, anon, authenticated;

create or replace trigger projects_zz_done_closeout
  after update of status on public.projects
  for each row execute function private.project_done_notify();

-- 꼭 봐야 하는 알림에 '마감 점검 · …' 더함 (20분 넘게 안 읽으면 비서가 1:1 방에 전함 · 20261220100000 의 함수를 그대로 두고 한 줄만)
create or replace function private.notification_must_see(p_kind text, p_title text, p_link text, p_user uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_task uuid; v_by uuid;
begin
  if p_kind in ('승인', '멘션') then return true; end if;
  if p_kind = '알람' and (p_title like '문의 답장 필요%' or p_title like '후속 연락 시점%'
       or p_title like '%홈페이지 새 문의%' or p_title like '알람 · %') then
    return true;
  end if;
  -- '○○ 대표 지시 · 비서 전달' 처럼 제목 맨 앞이 대표 지시인 것만 ('AI 지시 완료 · …' 안의 낱말은 아님)
  if p_kind = '할 일' and p_title ~ '^[^ ]+ 대표 지시' then return true; end if;
  if p_kind = '할 일' and p_title like '마감 점검 · %' then return true; end if;
  if p_kind = '할 일' and p_title like '새 할 일 배정%' then
    begin
      v_task := substring(coalesce(p_link, '') from 'task=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')::uuid;
    exception when others then v_task := null; end;
    if v_task is null then return false; end if;
    select t.created_by into v_by from public.tasks t where t.id = v_task;
    return v_by is not null and v_by <> p_user
       and exists (select 1 from public.profiles p where p.id = v_by and not p.is_agent);
  end if;
  return false;
end $$;
revoke all on function private.notification_must_see(text, text, text, uuid) from public, anon, authenticated;
