-- 견적서 · 제안서 · 계약서 대표 확인 (2026-12-31 대표 '대표 확인 개발')
--  - '확정'은 대표(또는 관리자가 정한 확인 담당)가 열어 본 그 파일(드라이브 id + 고친 때)에만 붙음. 파일이 바뀌면 저절로 풀림
--  - 새 결재함을 만들지 않고 approvals 에 종류 '제출 자료' 하나를 더함. 올리기 · 확인 · 고칠 것은 함수 doc_confirm_* 로만 (화면 · AI · 예약이 직접 승인하지 못함)
--  - 금액은 알림 · 결재 제목 · 채팅 카드에 넣지 않음
--  고친 함수의 바탕(운영 정의 md5(prosrc) · 2026-12-31): approvals_guard 33ee036babe4a05eaefcda4f55e54441 · approvals_notify f9436d834f8d570926d1e9bd1f62b32b
--   tasks_notify_assignee 8a33629bb10b2c4ccaf69d28b2c1950b · project_document_replace 54c79497547bf53c068dfe536d3342ed · project_document_add ce6cafaeb0cf21b91430b69ff9423f06
--  이 거래 안에서만 쓰는 표시: app.doc_confirm(함수 안) · app.doc_keep(자리를 이어받은 줄 id) · app.task_quiet(할 일 배정 알림을 따로 보냄) — REST 로는 넣을 수 없음

alter table public.approvals drop constraint if exists approvals_kind_check;
alter table public.approvals add constraint approvals_kind_check check (kind in ('업무 보고', '일일 보고', '회의록', '메일 발송', '홍보 게시', '회의 결정', '제안', '구매 · 계약', '프로젝트', '거래처', '할 일', '지출', '기타', '제출 자료')) not valid;
-- 부재 시 대리: 결재 화면의 '승인 담당'에서 정함
alter table public.approval_routes drop constraint if exists approval_routes_kind_check;
alter table public.approval_routes add constraint approval_routes_kind_check check (kind in ('업무 보고', '일일 보고', '회의록', '메일 발송', '홍보 게시', '회의 결정', '제안', '구매 · 계약', '프로젝트', '거래처', '할 일', '지출', '기타', '제출 자료'));

alter table public.project_documents
  add column if not exists confirmed_by uuid references public.profiles(id) on delete set null,
  add column if not exists confirmed_at timestamptz,
  add column if not exists confirmed_mark timestamptz;
comment on column public.project_documents.confirmed_mark is '확정한 파일의 고친 때(drive_index.modified_at) — 이와 달라지면(앞이든 뒤든) 확정이 풀림';
create index if not exists project_documents_confirmed_idx on public.project_documents (drive_id) where status = '확정';
create index if not exists approvals_doc_idx on public.approvals (target_id) where kind = '제출 자료';

-- ── 작은 도구 ──
create or replace function private.doc_person(p uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = p and active and not is_agent)
$$;
create or replace function private.doc_pending(p_doc uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.approvals where kind = '제출 자료' and target_id = p_doc and status = '대기')
$$;
create or replace function private.doc_due_text(p jsonb) returns text language sql stable set search_path = '' as $$
  select to_char((p ->> 'due')::timestamptz at time zone 'Asia/Seoul', 'MM.DD HH24:MI')
$$;
-- 같은 문서(프로젝트 + 종류 + 제목 열쇠)의 차수들 · n = 새것부터 (순서는 project_doc_latest 와 같은 규칙)
create or replace function private.doc_group(p_doc uuid) returns table (id uuid, n bigint) language sql stable security definer set search_path = '' as $$
  with x as (
    select d.id, d.status, d.doc_date, d.created_at, coalesce(substring(d.version from '^20\d{6}'), substring(d.version from '^\d{1,2}(차)')) form,
      (select array_agg(m[1]::numeric order by i) from regexp_matches(d.version, '\d+', 'g') with ordinality r(m, i)) no
      from public.project_documents d, public.project_documents me
     where me.id = p_doc and d.project_id = me.project_id and d.kind = me.kind and private.project_doc_key(d.title) = private.project_doc_key(me.title)
  ), y as (
    select *, case when form is null then created_at else max(created_at) over (partition by doc_date, form order by no) end at from x
  )
  select y.id, row_number() over (order by y.status = '폐기', y.doc_date desc, y.at desc, case when y.form is not null then y.no end desc nulls last, y.created_at desc, y.id) from y
$$;
-- 드라이브의 고친 때는 천분의 1초까지 — 화면을 거치며 뒷자리가 잘려도 같은 것으로
create or replace function private.doc_same_time(a timestamptz, b timestamptz) returns boolean language sql immutable set search_path = '' as $$
  select date_trunc('milliseconds', a) is not distinct from date_trunc('milliseconds', b)
$$;

-- 주소가 여는 파일이 그 drive_id 인지: 주소 어딘가에 글자가 들어 있는 것이 아니라, 파일 자리(/d/<id> 또는 첫 id=)가 같아야 함
create or replace function private.doc_url_ok(p_url text, p_drive text) returns boolean language sql immutable set search_path = '' as $$
  select p_drive is null or coalesce(p_drive = coalesce(
    substring(p_url from '^https://(?:drive|docs)\.google\.com/(?:a/[^/?#]+/)?(?:file|document|spreadsheets|presentation|drawings)/(?:u/\d+/)?d/([A-Za-z0-9_-]+)(?:[/?#]|$)'),
    substring(p_url from '^https://drive\.google\.com/(?:open|uc)\?id=([A-Za-z0-9_-]+)(?:&(?!id=)[^&#]*)*$')), false)
$$;
-- 지금 이 요청을 확인할 사람: 정한 담당, 없으면 관리자들 (올린 사람은 뺌)
create or replace function private.doc_deciders(a public.approvals) returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p where p.active and not p.is_agent and p.id is distinct from a.requested_by
     and case when private.doc_person(a.approver_id) then p.id = a.approver_id else p.role = 'admin' end
$$;

-- ── 결재(approvals) 막음 ──
create or replace function public.approvals_guard()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  v_uid        uuid    := auth.uid();
  v_requester  boolean;
  v_decider    boolean;
  v_old        jsonb   := to_jsonb(old) - 'updated_at';
  v_new        jsonb   := to_jsonb(new) - 'updated_at';
begin
  -- '제출 자료'(대표 확인)는 함수 doc_confirm_* 로만 — 로그인이 없는 서버 · 예약도 승인하지 못함. 여기서 되는 것은 취소와 처리 의견 고치기뿐
  if '제출 자료' in (old.kind, new.kind) then
    if new.kind is distinct from old.kind then
      raise exception '결재 종류는 바꿀 수 없습니다. 취소하고 다시 올려 주세요.' using errcode = '42501';
    end if;
    if coalesce(current_setting('app.doc_confirm', true), '') = 'on' then return new; end if;
    if new.status is distinct from old.status and not (old.status = '대기' and new.status = '취소') then
      raise exception '파일을 열어 보고 확인해 주세요.' using errcode = '42501';
    end if;
    -- 사람을 지우면 그 칸만 비워짐(외래 키)
    if v_new - array['status', 'decision_comment', 'requested_by', 'approver_id', 'decided_by'] is distinct from v_old - array['status', 'decision_comment', 'requested_by', 'approver_id', 'decided_by']
       or new.requested_by <> coalesce(old.requested_by, '00000000-0000-0000-0000-000000000000') or new.approver_id <> coalesce(old.approver_id, '00000000-0000-0000-0000-000000000000')
       or new.decided_by <> coalesce(old.decided_by, '00000000-0000-0000-0000-000000000000') then
      raise exception '올린 확인 요청은 바꿀 수 없습니다. 취소하고 다시 올려 주세요.' using errcode = '42501';
    end if;
  end if;

  if v_uid is null then
    if new.status in ('승인', '반려') and old.status = '대기' and new.decided_at is null then
      new.decided_at := now();
    end if;
    return new;
  end if;

  v_requester := old.requested_by = v_uid;
  v_decider   := public.is_admin() or (public.is_active_member() and old.approver_id = v_uid);

  -- 승인된 보고서를 나중에 반려
  if old.status = '승인' and new.status = '반려' then
    if old.kind = '지출' then
      raise exception '승인된 지출은 반려할 수 없습니다. 결제 대장에서 지급을 취소하세요.'
        using errcode = '42501';
    end if;
    if not v_decider then
      raise exception '이 보고서를 반려할 권한이 없습니다.'
        using errcode = '42501';
    end if;
    if v_requester and not public.is_admin() then
      raise exception '본인이 올린 보고서는 직접 반려할 수 없습니다.'
        using errcode = '42501';
    end if;
    if v_new - array['status', 'decided_by', 'decided_at', 'decision_comment']
       is distinct from
       v_old - array['status', 'decided_by', 'decided_at', 'decision_comment'] then
      raise exception '반려할 때는 상태와 처리 의견만 변경할 수 있습니다.'
        using errcode = '42501';
    end if;
    new.decided_by := v_uid;
    new.decided_at := now();
    return new;
  end if;

  -- 처리 완료된 요청
  if old.status <> '대기' then
    if new.status is distinct from old.status then
      raise exception '이미 처리된 요청(%)은 상태를 변경할 수 없습니다.', old.status
        using errcode = '42501';
    end if;
    if v_new - 'decision_comment' is distinct from v_old - 'decision_comment' then
      raise exception '이미 처리된 요청은 수정할 수 없습니다.'
        using errcode = '42501';
    end if;
    if new.decision_comment is distinct from old.decision_comment
       and old.decided_by is distinct from v_uid then
      raise exception '처리 의견은 해당 요청을 처리한 사람만 수정할 수 있습니다.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- 대기 중 → 대기 (내용 수정)
  if new.status = '대기' then
    if not v_requester then
      raise exception '대기 중인 요청은 요청자만 수정할 수 있습니다.'
        using errcode = '42501';
    end if;
    if v_new - array['title', 'content', 'payload', 'amount', 'approver_id', 'kind', 'target_id']
       is distinct from
       v_old - array['title', 'content', 'payload', 'amount', 'approver_id', 'kind', 'target_id'] then
      raise exception '요청자는 제목·내용·첨부 데이터·금액·승인자·종류·대상만 수정할 수 있습니다.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- 대기 → 취소
  if new.status = '취소' then
    if not v_requester then
      raise exception '요청 취소는 요청자만 할 수 있습니다.'
        using errcode = '42501';
    end if;
    if v_new - 'status' is distinct from v_old - 'status' then
      raise exception '취소할 때는 다른 항목을 함께 변경할 수 없습니다.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- 대기 → 승인 / 반려
  if not v_decider then
    raise exception '이 요청을 승인하거나 반려할 권한이 없습니다.'
      using errcode = '42501';
  end if;
  if v_requester and not public.is_admin() then
    raise exception '본인이 올린 요청은 직접 승인하거나 반려할 수 없습니다.'
      using errcode = '42501';
  end if;
  if v_new - array['status', 'decided_by', 'decided_at', 'decision_comment']
     is distinct from
     v_old - array['status', 'decided_by', 'decided_at', 'decision_comment'] then
    raise exception '승인/반려할 때는 상태와 처리 의견만 변경할 수 있습니다.'
      using errcode = '42501';
  end if;

  new.decided_by := v_uid;
  new.decided_at := now();
  return new;
end;
$function$;

create or replace function private.approvals_doc_only() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('app.doc_confirm', true), '') <> 'on' then
    raise exception '견적서 · 제안서 · 계약서는 프로젝트 화면의 ‘대표 확인 받기’로 올려 주세요.' using errcode = '42501';
  end if;
  if not private.doc_person(new.approver_id) then new.approver_id := null; end if;
  return new;
end $$;
-- 이름 순서로 approvals_apply_route(담당 채우기) 뒤에 돎
create or replace trigger approvals_doc_only before insert on public.approvals for each row when (new.kind = '제출 자료') execute function private.approvals_doc_only();

-- 알림: '제출 자료'는 제목에 '확인 요청 · 확인됨 · 고칠 것 있음', 본문에 마감 (다른 종류는 그대로)
create or replace function public.approvals_notify()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  v_kind   text := case when new.kind = '일일 보고' then '일일 보고' else '승인' end;
  v_title  text;
  v_name   text;
  v_doc    boolean := new.kind = '제출 자료';
  v_body   text;
  r        record;
begin
  if tg_op = 'INSERT' then
    if new.status <> '대기' then
      return null;
    end if;
    select coalesce(nullif(btrim(p.name), ''), '누군가') into v_name from public.profiles p where p.id = new.requested_by;
    v_title := new.title || case when v_doc then ' 확인 요청' else ' · ' || coalesce(nullif(new.kind, ''), '결재') end;
    v_body := coalesce(v_name, '누군가') || ' 요청' || case when v_doc then coalesce(' · 마감 ' || private.doc_due_text(new.payload), '') else '' end;
    if new.approver_id is not null then
      if new.approver_id is distinct from new.requested_by then
        perform public.notify(new.approver_id, v_kind, v_title, v_body, '/approvals?id=' || new.id);
      end if;
    else
      for r in
        select p.id from public.profiles p
        where p.role = 'admin' and p.active and not p.is_agent and p.id is distinct from new.requested_by
      loop
        perform public.notify(r.id, v_kind, v_title, v_body, '/approvals?id=' || new.id);
      end loop;
    end if;
    return null;
  end if;
  -- 처리했거나 거둔 확인 요청의 알림은 읽음으로: 안 읽은 채 남으면 같은 제목의 다음 요청이 그 알림에 합쳐져 휴대폰이 울리지 않음
  if v_doc and old.status = '대기' and new.status <> '대기' then
    update public.notifications set read_at = now(), read_by_system = true where link = '/approvals?id=' || new.id and read_at is null;
  end if;
  if old.status in ('대기', '승인')
        and new.status in ('승인', '반려')
        and new.status is distinct from old.status
        and new.requested_by is distinct from new.decided_by then
    select coalesce(nullif(btrim(p.name), ''), '누군가') into v_name from public.profiles p where p.id = new.decided_by;
    v_title := new.title || case when v_doc then ' ' else ' · ' end || case
                 when v_doc then case when new.status = '승인' then '확인됨' else '고칠 것 있음' end
                 when new.status = '반려' and old.status = '승인' then '승인 후 반려됨'
                 when new.status = '반려' then '반려됨'
                 when new.kind = '일일 보고' then '확인됨'
                 else '승인됨'
               end;
    perform public.notify(
      new.requested_by, '승인', v_title,
      coalesce(nullif(btrim(new.decision_comment), ''), coalesce(v_name, '누군가') || case when v_doc then '님이 확인했어요' else '님이 처리했어요' end),
      '/approvals?view=mine&id=' || new.id
    );
  end if;
  return null;
end;
$function$;

-- 할 일 배정 알림을 만드는 함수가 따로 보낼 때는 조용히 (다른 할 일은 그대로)
create or replace function public.tasks_notify_assignee()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if new.assignee_id is null or new.assignee_id is not distinct from auth.uid() then
    return null;
  end if;
  -- 저절로 만드는 묶음은 만드는 함수가 알림을 한 통만 따로 보냄
  if coalesce(current_setting('app.task_quiet', true), '') = 'on' then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    if new.assignee_id is not distinct from old.assignee_id then
      return null;
    end if;
  end if;

  select coalesce(nullif(btrim(p.name), ''), '누군가') into v_name
  from public.profiles p where p.id = coalesce(auth.uid(), new.created_by);

  perform public.notify(
    new.assignee_id, '할 일',
    '새 할 일 배정 · ' || new.title,
    coalesce(v_name, '누군가') || '님이 배정했어요',
    '/projects?task=' || new.id
  );

  return null;
end;
$$;
create or replace trigger tasks_card after insert on public.tasks for each row
  when (new.project_id is not null and coalesce(new.origin_ref, '') !~ '^(studio|docfix|bid|invoice):') execute function private.task_card();
-- 문서 · 회차 이름에 '현장 · 설치'가 들어 있어도 저절로 만든 할 일이 근무 계획(현장 직출)을 만들지 않게
create or replace trigger tasks_field_plans after insert or update of start_date, due_date, assignee_id, title, phase, status on public.tasks for each row
  when (coalesce(new.origin_ref, '') !~ '^(docfix|bid|invoice):') execute function private.task_field_plans();

-- ── 차수 기록(project_documents) 막음 ──
create or replace function private.project_document_confirm_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_admin boolean := coalesce(public.is_admin() and private.doc_person(v_uid), false);
begin
  if tg_op = 'INSERT' then
    -- 자리를 이어받은 줄(project_document_replace)은 확정도 그대로
    if coalesce(current_setting('app.doc_keep', true), '') = new.id::text then
      perform set_config('app.doc_keep', '', true);
      return new;
    end if;
    new.confirmed_by := null; new.confirmed_at := null; new.confirmed_mark := null;
    -- 로그인 없는 바깥 자동화가 '확정'으로 넣는 줄은 그대로 · 사람은 관리자만
    if new.status = '확정' and v_uid is not null and not (v_admin and private.doc_url_ok(new.url, new.drive_id)) then new.status := '초안'; end if;
    if new.status = '확정' and v_admin then
      new.confirmed_by := v_uid; new.confirmed_at := now();
      select modified_at into new.confirmed_mark from public.drive_index where id = new.drive_id;
    end if;
    return new;
  end if;
  if coalesce(current_setting('app.doc_confirm', true), '') = 'on' then return new; end if;

  -- 누가 언제 확정했는지는 직접 못 고침 (사람을 지우면 그 칸만 비워짐)
  if new.confirmed_by is not null or exists (select 1 from public.profiles where id = old.confirmed_by) then new.confirmed_by := old.confirmed_by; end if;
  new.confirmed_at := old.confirmed_at; new.confirmed_mark := old.confirmed_mark;

  if old.status = '확정' then
    if v_uid is not null and not v_admin and (new.status <> '확정' or new.url is distinct from old.url or new.drive_id is distinct from old.drive_id or new.kind <> old.kind
        or new.version is distinct from old.version or new.project_id <> old.project_id
        or (old.amount_supply is not null and new.amount_supply is distinct from old.amount_supply) or (old.amount_read is not null and new.amount_read is distinct from old.amount_read)) then
      raise exception '확정된 자료는 관리자만 바꿀 수 있습니다. 고친 파일은 새 차수로 올려 주세요.' using errcode = '42501';
    end if;
    -- 다른 파일이 되면 확정이 풀림 (주소만 바꿔 다른 파일을 여는 것도)
    if new.status = '확정' and (new.drive_id is distinct from old.drive_id or (new.url is distinct from old.url and (new.drive_id is null or not private.doc_url_ok(new.url, new.drive_id)))) then new.status := '초안'; end if;
    if new.status <> '확정' then new.confirmed_by := null; new.confirmed_at := null; new.confirmed_mark := null; end if;
  elsif new.status = '확정' then
    if private.doc_pending(new.id) then
      raise exception '확인 요청이 올라와 있습니다. ‘확인하기’를 눌러 주세요.' using errcode = 'P0001';
    end if;
    if not v_admin then
      raise exception '확정은 대표 확인을 받아야 합니다. ‘대표 확인 받기’를 눌러 주세요.' using errcode = '42501';
    end if;
    if not private.doc_url_ok(new.url, new.drive_id) then raise exception '자료 주소가 파일과 맞지 않습니다. 파일을 다시 올려 주세요.' using errcode = 'P0001'; end if;
    new.confirmed_by := v_uid; new.confirmed_at := now();
    new.confirmed_mark := (select modified_at from public.drive_index where id = new.drive_id);
  end if;
  return new;
end $$;
-- 이름 순서로 project_documents_replace(자리 내주기) 뒤에 돎
create or replace trigger project_documents_zz_confirm before insert or update on public.project_documents
  for each row execute function private.project_document_confirm_guard();

-- 자료를 지우거나 폐기하면 기다리던 확인 요청도 거둠
create or replace function private.doc_confirm_drop() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_was text := coalesce(current_setting('app.doc_confirm', true), '');
begin
  if v_was = 'on' and tg_op = 'DELETE' then return null; end if; -- 같은 id 로 다시 들어옴
  perform set_config('app.doc_confirm', 'on', true);
  update public.approvals set status = '취소', decision_comment = case tg_op when 'DELETE' then '자료가 지워짐' else '폐기한 자료' end
   where kind = '제출 자료' and target_id = old.id and status = '대기';
  perform set_config('app.doc_confirm', v_was, true);
  return null;
end $$;
create or replace trigger project_documents_drop_request after delete on public.project_documents for each row execute function private.doc_confirm_drop();
create or replace trigger project_documents_void_request after update of status on public.project_documents
  for each row when (new.status = '폐기' and old.status <> '폐기') execute function private.doc_confirm_drop();

-- 새 차수가 확정되면(관리자가 상태를 바로 고른 것도) 앞 차수의 기다리던 요청은 거둠 — 남겨 두면 마감 알림이 가고, 승인하면 두 차수가 함께 확정됨
create or replace function private.doc_confirm_older() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_was text := coalesce(current_setting('app.doc_confirm', true), '');
begin
  perform set_config('app.doc_confirm', 'on', true);
  update public.approvals set status = '취소', decision_comment = '새 차수로 확정'
   where kind = '제출 자료' and status = '대기' and target_id in (select o.id from private.doc_group(new.id) me join private.doc_group(new.id) o on o.n > me.n where me.id = new.id);
  perform set_config('app.doc_confirm', v_was, true);
  return null;
end $$;
create or replace trigger project_documents_confirmed_newer after insert or update of status on public.project_documents
  for each row when (new.status = '확정') execute function private.doc_confirm_older();

create or replace function private.project_document_replace() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r public.project_documents;
  v_hand text;
  v_kept boolean;
begin
  if new.file_name is null and new.drive_id is not null then
    select left(name, 400) into new.file_name from public.drive_index where id = new.drive_id;
  end if;
  select title into v_hand from public.project_documents where project_id = new.project_id and kind = new.kind and title_by_hand
    and (drive_id = new.drive_id or private.project_doc_stem(file_name) = private.project_doc_stem(new.file_name) or private.project_doc_name_key(file_name) = private.project_doc_name_key(new.file_name))
    order by coalesce(drive_id = new.drive_id, false) desc, doc_date desc, created_at desc limit 1;
  if v_hand is not null then new.title := v_hand; new.title_by_hand := true; end if;
  -- 확정했거나 확인을 기다리는 줄: 같은 파일이면 아래에서 그 id 와 확정을 이어받고, 다른 파일이면 지우지 않고 둠
  perform set_config('app.doc_confirm', 'on', true);
  for r in delete from public.project_documents d where d.source is not null
      and ((d.status <> '확정' and not private.doc_pending(d.id)) or (d.drive_id = new.drive_id and d.project_id = new.project_id and d.kind = new.kind))
      and (d.drive_id = new.drive_id or d.id in (select s.id from (
          select s.id, x.same_ext, private.project_doc_copy(s.drive_id, new.drive_id, s.doc_date = new.doc_date) copy, row_number() over (partition by x.same_ext order by s.created_at desc) n
          from public.project_documents s, lateral (select private.project_doc_ext(s.file_name) is not distinct from private.project_doc_ext(new.file_name) same_ext) x
          where s.source is not null and s.project_id = new.project_id and s.kind = new.kind and s.version is not distinct from new.version
            and private.project_doc_stem(s.file_name) = private.project_doc_stem(new.file_name)
            and (x.same_ext or (s.doc_date = new.doc_date and coalesce(abs(coalesce(s.amount_read, s.amount_supply) - coalesce(new.amount_supply, new.amount_read)) <= 10, true)))
        ) s where case when same_ext then copy else n = 1 end)) returning d.* loop
    v_kept := r.status = '확정' or private.doc_pending(r.id);
    -- 같은 파일이면 id 도 이어받음 (지난 의견과 요청이 끊기지 않게)
    if r.drive_id = new.drive_id and r.project_id = new.project_id and r.kind = new.kind then new.id := r.id; end if;
    if v_kept then
      new.url := r.url; new.status := r.status; new.created_by := coalesce(new.created_by, r.created_by);
      new.confirmed_by := r.confirmed_by; new.confirmed_at := r.confirmed_at; new.confirmed_mark := r.confirmed_mark;
      perform set_config('app.doc_keep', r.id::text, true);
    elsif r.status <> '초안' and new.status = '초안' then new.status := r.status; end if;
    new.amount_supply := case when v_kept then coalesce(r.amount_supply, new.amount_supply) else coalesce(new.amount_supply, r.amount_supply) end;
    new.amount_read := coalesce(new.amount_read, r.amount_read);
    new.note := coalesce(new.note, r.note);
    if v_hand is null and r.project_id = new.project_id and r.kind = new.kind then
      if exists (select 1 from public.project_documents where project_id = r.project_id and kind = r.kind and source is null and private.project_doc_key(title) = private.project_doc_key(r.title)) then
        new.title := r.title;
      else
        update public.project_documents set title = new.title where project_id = r.project_id and kind = r.kind and private.project_doc_key(title) = private.project_doc_key(r.title);
      end if;
    end if;
    perform private.project_doc_latest(r.project_id, r.kind, r.title);
  end loop;
  perform set_config('app.doc_confirm', '', true);
  return new;
end $$;

create or replace function public.project_document_add(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_project uuid := (p->>'project_id')::uuid;
  v_kind text := p->>'kind';
  v_title text := left(btrim(coalesce(p->>'title', '')), 200);
  v_version text := nullif(left(btrim(coalesce(p->>'version', '')), 40), '');
  v_drive text := nullif(p->>'drive_id', '');
  v_file text := nullif(left(btrim(coalesce(p->>'file_name', '')), 400), '');
  v_read bigint := (p->>'amount_read')::bigint;
  v_source text := coalesce(nullif(p->>'source', ''), case when (select auth.uid()) is null then '드라이브' else '올림' end);
  v_key text := coalesce(nullif(p->>'key', ''), private.project_doc_key(p->>'title'));
  v_name_key text := private.project_doc_name_key(p->>'file_name');
  v_ext text := private.project_doc_ext(v_file);
  v_stem text := private.project_doc_stem(v_file);
  v_hand boolean := false;
  v_day date := coalesce(nullif(p->>'doc_date', '')::date, (now() at time zone 'Asia/Seoul')::date);
  v_client uuid;
  r public.project_documents;
  v_id uuid;
begin
  if not coalesce((select public.is_active_member()), false) and coalesce((select auth.role()), '') <> 'service_role' then
    raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501';
  end if;
  select client_id into v_client from public.projects where id = v_project;
  if not found then raise exception '프로젝트를 찾지 못했습니다.' using errcode = 'P0002'; end if;
  -- 화면과 5분 동기화가 같은 파일을 함께 넣어도 한 줄만
  perform pg_advisory_xact_lock(hashtextextended('project_document_add', 0));

  if v_drive is not null then
    select * into r from public.project_documents where drive_id = v_drive order by source nulls first limit 1;
    if found then
      if r.project_id <> v_project then
        -- 바깥 자동화가 다른 프로젝트에 적은 줄은 그대로 두고 비워 돌려줌 (화면이 알림) · 저절로 만든 줄은 파일을 따라 옮김
        if r.source is null then return null; end if;
        perform set_config('app.doc_confirm', 'on', true); -- 확정된 줄도 파일을 따라감
        update public.project_documents set project_id = v_project, client_id = v_client, title = coalesce((select o.title from public.project_documents o
            where o.project_id = v_project and o.kind = r.kind and private.project_doc_key(o.title) = private.project_doc_key(r.title) order by o.doc_date desc, o.created_at desc limit 1), title)
         where id = r.id returning title into v_title;
        perform set_config('app.doc_confirm', '', true);
        perform private.project_doc_latest(r.project_id, r.kind, r.title);
        perform private.project_doc_latest(v_project, r.kind, v_title);
      end if;
      update public.project_documents set amount_read = coalesce(amount_read, v_read), file_name = coalesce(file_name, v_file)
       where id = r.id and ((amount_read is null and v_read is not null) or (file_name is null and v_file is not null));
      return r.id;
    end if;
  end if;

  -- 같은 문서의 앞 차수가 있으면 그 제목 그대로
  select * into r from public.project_documents
   where project_id = v_project and kind = v_kind
     and (private.project_doc_key(title) = v_key or private.project_doc_name_key(file_name) = v_name_key)
   order by (private.project_doc_key(title) = v_key) desc, doc_date desc, created_at desc limit 1;
  if found then v_title := r.title; v_hand := r.title_by_hand; end if;

  -- 같은 차수 = 파일 이름이 같거나, 제목과 차수 글이 같음 (한쪽 이름에만 연번이 든 것) — 화면 submitDocs.ts rowFinder 와 같은 규칙
  -- 형식까지 같은 파일: 내용이 같은 사본이면 그 줄, 고친 파일이면 새 줄 (앞 줄의 파일 · 상태 · 금액은 그대로)
  select * into r from public.project_documents d
   where project_id = v_project and kind = v_kind
     and (private.project_doc_stem(file_name) = v_stem or (version = v_version and private.project_doc_key(title) = private.project_doc_key(v_title)))
     and private.project_doc_ext(file_name) is not distinct from v_ext
     and private.project_doc_copy(d.drive_id, v_drive, d.doc_date = v_day and v_source = '드라이브') and coalesce(d.amount_read = v_read, true)
   order by source nulls first, created_at limit 1;
  if found then
    update public.project_documents set amount_read = v_read where id = r.id and amount_read is null and v_read is not null;
    return r.id;
  end if;
  -- 형식만 다른 파일(PDF 와 PPT)은 문서 날짜가 같고 금액이 어긋나지 않을 때만 한 줄 (PDF 가 있으면 PDF 를 엶) · 아니면 고친 파일이라 새 줄
  select * into r from public.project_documents
   where project_id = v_project and kind = v_kind
     and (private.project_doc_stem(file_name) = v_stem or (version = v_version and private.project_doc_key(title) = private.project_doc_key(v_title)))
     and private.project_doc_ext(file_name) is distinct from v_ext
     and doc_date = v_day and coalesce(abs(coalesce(amount_read, amount_supply) - v_read) <= 10, true)
   order by coalesce(private.project_doc_stem(file_name) = v_stem, false) desc, created_at desc limit 1;
  if found then
    -- 확정했거나 확인을 기다리는 줄의 파일은 바꾸지 않음
    if r.source is not null and v_drive is not null and v_ext = 'pdf' and r.status <> '확정' and not private.doc_pending(r.id) then
      update public.project_documents set url = p->>'url', drive_id = v_drive, file_name = v_file, amount_read = coalesce(v_read, amount_read) where id = r.id;
    elsif r.amount_read is null and v_read is not null then
      update public.project_documents set amount_read = v_read where id = r.id;
    end if;
    return r.id;
  end if;

  -- created_at = 드라이브에 바로 넣은 파일은 그 파일이 고쳐진 때 (지난 자료를 나중에 적어도 앞뒤가 바뀌지 않게)
  insert into public.project_documents (project_id, client_id, kind, title, title_by_hand, version, doc_date, status, url, drive_id, file_name, amount_read, source, created_at)
  values (v_project, v_client, v_kind, v_title, v_hand, v_version, v_day, '초안', p->>'url', v_drive, v_file, v_read, v_source,
    least(clock_timestamp(), case when v_source = '드라이브' then (select modified_at from public.drive_index where id = v_drive) end))
  returning id into v_id;
  perform private.project_doc_latest(v_project, v_kind, v_title);
  return v_id;
end $$;

-- ── 올리기 ──
create or replace function public.doc_confirm_request(p_doc uuid, p_due timestamptz default null, p_note text default null, p_label text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
  v_label text := nullif(btrim(left(regexp_replace(coalesce(p_label, ''), '[^0-9A-Za-z가-힣 .]', '', 'g'), 20)), '');
  v_group uuid[];
  d public.project_documents;
  a public.approvals;
  v_same public.approvals;
  v_prev jsonb;
  v_ask jsonb;
  v_id uuid;
begin
  if not (private.doc_person(v_uid) or (v_uid is null and coalesce((select auth.role()), '') = 'service_role')) then
    raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501';
  end if;
  -- 잠그는 순서는 어디서나: 차수 기록 열쇠 → 문서 → 결재 (project_document_add 와 서로 기다리지 않게)
  perform pg_advisory_xact_lock(hashtextextended('project_document_add', 0));
  select * into d from public.project_documents where id = p_doc for update;
  if not found then raise exception '자료를 찾지 못했습니다. 화면을 새로 고쳐 주세요.' using errcode = 'P0002'; end if;
  if d.status = '폐기' then raise exception '폐기한 자료는 확인을 받을 수 없습니다.' using errcode = 'P0001'; end if;
  if d.status = '확정' then raise exception '이미 확정된 자료입니다.' using errcode = 'P0001'; end if;
  if not private.doc_url_ok(d.url, d.drive_id) then raise exception '자료 주소가 파일과 맞지 않습니다. 파일을 다시 올려 주세요.' using errcode = 'P0001'; end if;
  select array_agg(g.id) into v_group from private.doc_group(p_doc) g;

  perform set_config('app.doc_confirm', 'on', true);
  for a in select * from public.approvals where kind = '제출 자료' and status = '대기' and target_id = any (v_group) order by id for update loop
    if a.target_id = d.id and a.payload ->> 'drive_id' is not distinct from d.drive_id and (d.drive_id is not null or a.payload ->> 'url' = d.url) then
      v_same := a;
    else
      update public.approvals set status = '취소', decision_comment = '새 차수로 다시 올림' where id = a.id;
    end if;
  end loop;

  if p_due <= now() and p_due is distinct from (v_same.payload ->> 'due')::timestamptz then
    raise exception '이미 지난 시각입니다. 언제까지인지 다시 골라 주세요.' using errcode = '22023';
  end if;
  -- reminded = 이미 지난 알림 자리 (올리자마자 마감 알림이 또 가지 않게)
  v_ask := jsonb_build_object('due', to_char(p_due at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'note', v_note, 'reminded',
    case when p_due <= now() + interval '3 hours' then '["24","3"]' when p_due <= now() + interval '24 hours' then '["24"]' else '[]' end::jsonb);

  if v_same.id is not null then
    -- 이미 기다리는 요청: 올린 사람과 관리자만 기한 · 한마디를 고침
    if v_same.requested_by is not distinct from v_uid or public.is_admin() then
      if v_same.payload -> 'due' is not distinct from v_ask -> 'due' then v_ask := v_ask - 'reminded'; end if;
      update public.approvals set payload = payload || v_ask where id = v_same.id;
    end if;
    perform set_config('app.doc_confirm', '', true);
    return v_same.id;
  end if;

  select jsonb_build_object('document_id', x.target_id, 'comment', x.decision_comment) into v_prev from public.approvals x
   where x.kind = '제출 자료' and x.status = '반려' and x.target_id = any (v_group) order by x.decided_at desc nulls last limit 1;
  -- 앞의 결과를 보고 다시 올린 것이니 그 알림은 읽음으로 (안 읽은 채면 다음 '고칠 것 있음'이 합쳐져 휴대폰이 울리지 않음)
  update public.notifications set read_at = now(), read_by_system = true where read_at is null and user_id = v_uid
     and (link in (select '/approvals?view=mine&id=' || x.id from public.approvals x where x.kind = '제출 자료' and x.target_id = any (v_group)) or title = '확정한 뒤 파일이 바뀌었습니다 · ' || d.title);
  insert into public.approvals (kind, title, target_id, requested_by, approver_id, status, payload)
  values ('제출 자료', left(concat_ws(' ', d.kind, v_label) || ' · ' || d.title, 200), d.id, v_uid,
    (select r.approver_id from public.approval_routes r where r.kind = '제출 자료' and private.doc_person(r.approver_id) and r.approver_id is distinct from v_uid), '대기',
    v_ask || jsonb_build_object('document_id', d.id, 'project_id', d.project_id, 'doc_kind', d.kind, 'title', d.title, 'nth_label', v_label, 'version', d.version, 'file_name', d.file_name,
      'url', d.url, 'drive_id', d.drive_id, 'mark', (select modified_at from public.drive_index where id = d.drive_id), 'prev', v_prev))
  returning id into v_id;
  perform set_config('app.doc_confirm', '', true);
  -- 다시 올렸으니 앞의 '[고칠 것]' 할 일은 끝난 것
  update public.tasks set status = '완료' where status <> '완료' and origin_ref in (select 'docfix:' || x.id from public.approvals x where x.kind = '제출 자료' and x.target_id = any (v_group));
  return v_id;
end $$;

-- ── 확인 · 고칠 것 ──  p_seen_* = 화면이 보여 준 그 파일과 금액 (doc_confirm_look 이 준 drive_id · mark · 공급가 또는 읽은 금액 그대로)
create or replace function public.doc_confirm_decide(p_id uuid, p_ok boolean, p_comment text default null, p_seen_drive text default null, p_seen_mark timestamptz default null, p_seen_amount bigint default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_admin boolean := public.is_admin();
  v_say text := nullif(btrim(coalesce(p_comment, '')), '');
  v_doc uuid;
  v_mark timestamptz;
  a public.approvals;
  d public.project_documents;
begin
  select target_id into v_doc from public.approvals where id = p_id and kind = '제출 자료';
  if not found then raise exception '확인 요청을 찾지 못했습니다.' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended('project_document_add', 0));
  select * into d from public.project_documents where id = v_doc for update;
  select * into a from public.approvals where id = p_id for update;
  if not private.doc_person(v_uid) or not (v_admin or coalesce(a.approver_id = v_uid, false)) then
    raise exception '확인은 관리자나 확인 담당만 할 수 있습니다.' using errcode = '42501';
  end if;
  if a.requested_by = v_uid and not v_admin then
    raise exception '본인이 올린 요청은 직접 확인할 수 없습니다.' using errcode = '42501';
  end if;
  if char_length(v_say) > 1000 then raise exception '의견은 1,000자까지 적을 수 있습니다.' using errcode = '22023'; end if;
  if a.status not in ('대기', '승인') or (a.status = '승인' and coalesce(p_ok, false)) then
    raise exception '이미 처리된 요청입니다. 화면을 새로 고쳐 주세요.' using errcode = 'P0001';
  end if;

  if coalesce(p_ok, false) then
    if d.id is null then raise exception '자료가 지워졌습니다.' using errcode = 'P0002'; end if;
    if d.status = '폐기' then raise exception '폐기한 자료입니다.' using errcode = 'P0001'; end if;
    select modified_at into v_mark from public.drive_index where id = d.drive_id;
    if p_seen_drive is distinct from d.drive_id or not private.doc_same_time(p_seen_mark, v_mark) or not private.doc_url_ok(d.url, d.drive_id) or (d.drive_id is null and d.url is distinct from a.payload ->> 'url') then
      raise exception '파일이 바뀌었습니다. 다시 열어 보고 확인해 주세요.' using errcode = 'P0001';
    end if;
    if p_seen_amount is distinct from coalesce(d.amount_supply, d.amount_read) then raise exception '공급가가 바뀌었습니다. 다시 보고 확인해 주세요.' using errcode = 'P0001'; end if;
    perform set_config('app.doc_confirm', 'on', true);
    update public.project_documents set status = '확정', confirmed_by = v_uid, confirmed_at = now(), confirmed_mark = v_mark where id = d.id;
    update public.approvals set status = '승인', decided_by = v_uid, decided_at = now(), decision_comment = v_say where id = a.id;
    perform set_config('app.doc_confirm', '', true);
    return;
  end if;

  if v_say is null then raise exception '고칠 것을 적어 주세요.' using errcode = '22023'; end if;
  if a.status = '승인' and exists (select 1 from public.approvals x where x.kind = '제출 자료' and x.target_id = a.target_id and x.status <> '취소' and x.created_at > a.created_at) then
    raise exception '이 자료는 뒤에 다시 올린 요청이 있습니다. 그 요청에서 처리해 주세요.' using errcode = 'P0001';
  end if;
  perform set_config('app.doc_confirm', 'on', true);
  update public.project_documents set status = '협의중', confirmed_by = null, confirmed_at = null, confirmed_mark = null where id = d.id and status = '확정';
  update public.approvals set status = '반려', decided_by = v_uid, decided_at = now(), decision_comment = v_say where id = a.id;
  perform set_config('app.doc_confirm', '', true);
  if private.doc_person(a.requested_by) then
    -- 의견이 보이는 '고칠 것 있음' 알림이 이미 갔으니 배정 알림은 보내지 않음 · 할 일을 못 만들어도 의견은 저장됨
    begin
      perform set_config('app.task_quiet', 'on', true);
      insert into public.tasks (project_id, title, memo, assignee_id, due_date, status, created_by, origin_ref)
      values (coalesce(d.project_id, (a.payload ->> 'project_id')::uuid), left('[고칠 것] ' || a.title, 200), v_say, a.requested_by,
        greatest((now() at time zone 'Asia/Seoul')::date, ((a.payload ->> 'due')::timestamptz at time zone 'Asia/Seoul')::date), '할 일', v_uid, 'docfix:' || a.id);
    exception when others then raise warning 'doc_confirm_decide: % (approval %)', sqlerrm, a.id;
    end;
    perform set_config('app.task_quiet', '', true);
  end if;
end $$;

-- ── 확인 화면이 읽는 것 ──  '제출 자료'가 아니면 비워 돌려줌 (다른 결재의 내용은 여기로 보이지 않음)
create or replace function public.doc_confirm_look(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  a public.approvals;
  d public.project_documents;
  v_mark timestamptz;
  v_n bigint;
begin
  if not coalesce(public.is_active_member(), false) then raise exception '팀원만 볼 수 있습니다.' using errcode = '42501'; end if;
  select * into a from public.approvals where id = p_id and kind = '제출 자료';
  if not found then return null; end if;
  select * into d from public.project_documents where id = a.target_id;
  select modified_at into v_mark from public.drive_index where id = d.drive_id;
  select g.n into v_n from private.doc_group(d.id) g where g.id = d.id;
  return jsonb_build_object(
    'approval', to_jsonb(a) || jsonb_build_object('can_decide', private.doc_person(v_uid) and (public.is_admin() or (coalesce(a.approver_id = v_uid, false) and a.requested_by is distinct from v_uid))),
    'doc', case when d.id is not null then to_jsonb(d) end,
    'mark', v_mark,
    'changed_since_request', coalesce(d.id is not null and (a.payload ->> 'drive_id' is distinct from d.drive_id or (d.drive_id is null and a.payload ->> 'url' is distinct from d.url)
      or coalesce(date_trunc('milliseconds', v_mark) <> date_trunc('milliseconds', (a.payload ->> 'mark')::timestamptz), v_mark > a.created_at)), false),
    'newer', exists (select 1 from private.doc_group(d.id) g join public.project_documents o on o.id = g.id where g.n < v_n and o.status <> '폐기'),
    'prev', coalesce((select jsonb_agg(to_jsonb(p) - 'n' order by p.n) from (
      select g.n, o.id, o.version, o.doc_date, o.amount_supply, o.amount_read, o.status, o.url, o.note from private.doc_group(d.id) g join public.project_documents o on o.id = g.id
       where g.n > v_n and o.status <> '폐기' order by g.n limit 3) p), '[]'::jsonb),
    'last_comment', (select x.decision_comment from public.approvals x where x.kind = '제출 자료' and x.status = '반려' and x.created_at <= a.created_at
      and (x.id = a.id or x.target_id in (select g.id from private.doc_group(d.id) g)) order by x.decided_at desc nulls last limit 1),
    'project', (select jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name, 'division', p.division) from public.projects p where p.id = coalesce(d.project_id, public.payload_uuid(a.payload, 'project_id'))));
end $$;

-- 프로젝트 화면의 차수 줄이 읽는 것: 그 프로젝트의 확인 요청(취소 제외 · 새것부터) — approvals 는 올린 사람 · 담당 · 관리자만 읽어, 동료에게도 '확인 대기 · 고칠 것'이 보이게
create or replace function public.doc_confirm_list(p_project uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.is_active_member(), false) then raise exception '팀원만 볼 수 있습니다.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id) from (
    select a.id, a.status, a.target_id document_id, a.payload ->> 'due' due, a.payload ->> 'note' note, a.decision_comment comment, a.requested_by, a.approver_id, a.decided_by, a.decided_at, a.created_at
      from public.approvals a where a.kind = '제출 자료' and a.status <> '취소' and a.target_id in (select d.id from public.project_documents d where d.project_id = p_project)
      order by a.created_at desc, a.id limit 300) x), '[]'::jsonb);
end $$;

-- ── 확정한 뒤 파일이 바뀜 ──  p_old = 앞에 알던 고친 때 · p_renamed = 이름만 바뀜(크기가 같음)
--  고친 때가 확정한 때와 다르면 앞이든 뒤든 바뀐 것 (PC 의 예전 파일로 덮으면 고친 때가 오히려 앞으로 감)
create or replace function private.doc_confirm_file(p_drive text, p_new timestamptz, p_old timestamptz, p_renamed boolean) returns void language plpgsql security definer set search_path = '' as $$
declare d public.project_documents; v_same boolean; v_was text := coalesce(current_setting('app.doc_confirm', true), ''); v_ask uuid;
begin
  if p_new is null then return; end if;
  -- 누가 쥐고 있는 줄은 기다리지 않고 넘어감 (10분 점검 doc_confirm_due_tick 이 다시 봄)
  for d in select * from public.project_documents where drive_id = p_drive and status = '확정' for update skip locked loop
    v_same := case
      when d.confirmed_mark is not null then private.doc_same_time(p_new, d.confirmed_mark) or (p_renamed and private.doc_same_time(p_old, d.confirmed_mark))
      -- 확정할 때 고친 때를 몰랐던 줄(드라이브 목록에 없던 파일 · 바깥 자동화): 확정 전부터 있던 그대로면 이제 적음
      else coalesce(p_old, p_new) <= coalesce(d.confirmed_at, 'infinity') and (p_old is null or p_renamed or private.doc_same_time(p_new, p_old)) end;
    perform set_config('app.doc_confirm', 'on', true);
    if v_same then
      update public.project_documents set confirmed_mark = p_new where id = d.id and confirmed_mark is distinct from p_new;
      perform set_config('app.doc_confirm', v_was, true);
    else
      update public.project_documents set status = '협의중', confirmed_by = null, confirmed_at = null, confirmed_mark = null where id = d.id;
      perform set_config('app.doc_confirm', v_was, true);
      select requested_by into v_ask from public.approvals where kind = '제출 자료' and target_id = d.id and status <> '취소' order by created_at desc limit 1;
      perform public.notify((select u from unnest(array[v_ask, d.created_by, d.confirmed_by]) with ordinality t(u, i) where private.doc_person(u) order by i limit 1),
        '승인', '확정한 뒤 파일이 바뀌었습니다 · ' || d.title, '확정이 풀렸습니다. 대표 확인을 다시 받아 주세요.', '/projects?id=' || d.project_id);
    end if;
  end loop;
end $$;
create or replace function private.drive_index_confirmed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- 5분 동기화의 큰 저장이 느려지지 않게: 확정된 줄이 없으면 바로 끝 · 무슨 일이 나도 동기화는 그대로
  if not exists (select 1 from public.project_documents where drive_id = new.id and status = '확정') then return null; end if;
  begin
    perform private.doc_confirm_file(new.id, new.modified_at, old.modified_at, coalesce(new.name <> old.name and new.size = old.size, false));
  exception when others then raise warning 'drive_index_confirmed: % (file %)', sqlerrm, new.id;
  end;
  return null;
end $$;
create or replace trigger drive_index_confirmed after update of modified_at on public.drive_index
  for each row when (new.modified_at is distinct from old.modified_at) execute function private.drive_index_confirmed();

-- ── 확인 담당을 바꾸면 ──  기다리던 요청도 새 담당에게 (부재 직전에 정해도 됨) · 뺀 담당은 더 확인하지 못함
create or replace function private.doc_route_follow() returns trigger language plpgsql security definer set search_path = '' as $$
declare a public.approvals; v_was uuid; u uuid;
  v_who uuid := (select r.approver_id from public.approval_routes r where r.kind = '제출 자료' and private.doc_person(r.approver_id));
begin
  for a in select * from public.approvals where kind = '제출 자료' and status = '대기' and approver_id is distinct from nullif(v_who, requested_by) order by id for update loop
    v_was := a.approver_id;
    a.approver_id := nullif(v_who, a.requested_by);
    perform set_config('app.doc_confirm', 'on', true);
    update public.approvals set approver_id = a.approver_id where id = a.id;
    perform set_config('app.doc_confirm', '', true);
    update public.notifications set read_at = now(), read_by_system = true where user_id = v_was and link = '/approvals?id=' || a.id and read_at is null;
    for u in select private.doc_deciders(a) loop
      perform public.notify(u, '승인', a.title || ' 확인 요청', coalesce((select nullif(btrim(name), '') from public.profiles where id = a.requested_by), '누군가') || ' 요청' || coalesce(' · 마감 ' || private.doc_due_text(a.payload), ''), '/approvals?id=' || a.id);
    end loop;
  end loop;
  return null;
end $$;
create or replace trigger approval_routes_doc_follow after insert or update or delete on public.approval_routes for each statement execute function private.doc_route_follow();

-- ── 10분마다 ──  ① 마감 하루 안 · 세 시간 안에 아직 기다리면 확인하는 사람에게 한 번씩 ② 위에서 놓친 파일 바뀜
create or replace function private.doc_confirm_due_tick() returns integer language plpgsql security definer set search_path = '' as $$
declare a public.approvals; f record; r record; v_key text; v_sent int := 0;
begin
  for a in select * from public.approvals where kind = '제출 자료' and status = '대기' and (payload ->> 'due')::timestamptz > now() and (payload ->> 'due')::timestamptz <= now() + interval '24 hours'
      order by id for update skip locked loop
    v_key := case when (a.payload ->> 'due')::timestamptz <= now() + interval '3 hours' then '3' else '24' end;
    if coalesce(a.payload -> 'reminded', '[]'::jsonb) ? v_key then continue; end if;
    perform set_config('app.doc_confirm', 'on', true);
    update public.approvals set payload = payload || jsonb_build_object('reminded', case v_key when '3' then '["24","3"]' else '["24"]' end::jsonb) where id = a.id;
    perform set_config('app.doc_confirm', '', true);
    for r in select x.id from private.doc_deciders(a) x(id) loop
      perform public.notify(r.id, '승인', '확인 마감 ' || case v_key when '3' then '3시간 전' else '하루 전' end || ' · ' || a.title, '마감 ' || private.doc_due_text(a.payload), '/approvals?id=' || a.id);
      v_sent := v_sent + 1;
    end loop;
  end loop;
  for f in select distinct i.id, i.modified_at from public.project_documents d join public.drive_index i on i.id = d.drive_id
      where d.status = '확정' and d.confirmed_at is not null and i.modified_at is not null and (d.confirmed_mark is null or not private.doc_same_time(d.confirmed_mark, i.modified_at)) loop
    perform private.doc_confirm_file(f.id, f.modified_at, null, false);
  end loop;
  return v_sent;
end $$;
select cron.schedule('doc_confirm_due', '3-59/10 * * * *', $$select private.doc_confirm_due_tick() where exists (select 1 from public.approvals where kind = '제출 자료' and status = '대기') or exists (select 1 from public.project_documents where status = '확정' and confirmed_at is not null)$$);

revoke all on function private.doc_person(uuid), private.doc_pending(uuid), private.doc_due_text(jsonb), private.doc_group(uuid), private.doc_same_time(timestamptz, timestamptz), private.doc_url_ok(text, text), private.doc_deciders(public.approvals), private.approvals_doc_only(),
  private.doc_confirm_older(), private.doc_route_follow(),
  private.project_document_confirm_guard(), private.doc_confirm_drop(), private.project_document_replace(), private.doc_confirm_file(text, timestamptz, timestamptz, boolean), private.drive_index_confirmed(),
  private.doc_confirm_due_tick() from public, anon, authenticated;
revoke all on function public.approvals_guard(), public.approvals_notify(), public.tasks_notify_assignee() from public, anon, authenticated;
revoke all on function public.doc_confirm_request(uuid, timestamptz, text, text), public.doc_confirm_decide(uuid, boolean, text, text, timestamptz, bigint), public.doc_confirm_look(uuid), public.doc_confirm_list(uuid), public.project_document_add(jsonb) from public, anon;
grant execute on function public.doc_confirm_request(uuid, timestamptz, text, text), public.project_document_add(jsonb) to authenticated, service_role;
grant execute on function public.doc_confirm_decide(uuid, boolean, text, text, timestamptz, bigint), public.doc_confirm_look(uuid), public.doc_confirm_list(uuid) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('doc-confirm-phone', '프로젝트', '휴대폰', '대표', '휴대폰에서 견적서를 열어 보고 승인하기',
   E'팀원이 올린 ''확인 요청'' 알림을 휴대폰에서 누릅니다.\n펼쳐진 PDF 를 마지막 쪽까지 내려 봅니다.\n''승인''을 누릅니다.\n프로젝트의 ''제출 · 계약 자료''를 엽니다.',
   'PDF 의 모든 쪽이 보이고, 승인한 차수에 ''확정''과 날짜가 보입니다.', '/approvals', '2026-12-31', 1410),
  ('doc-confirm-notice', '프로젝트', '휴대폰', '대표 · 팀원', '확인 요청과 결과 알림이 한 통씩 오는지',
   E'팀원이 견적서의 ''대표 확인 받기''를 누르고 언제까지인지 골라 보냅니다.\n대표가 휴대폰에 온 알림을 열어 ''고칠 것''에 의견을 적고 보냅니다.\n팀원이 휴대폰 알림을 봅니다.',
   '대표에게는 ''확인 요청''이 마감과 함께 한 통, 팀원에게는 의견이 적힌 ''고칠 것 있음''이 한 통 옵니다. 팀원의 할 일에 ''[고칠 것]''이 생깁니다.', '/approvals', '2026-12-31', 1411)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
