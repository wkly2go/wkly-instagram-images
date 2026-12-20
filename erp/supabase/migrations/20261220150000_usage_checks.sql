-- 실사용 확인 목록 (2026-12-20 대표 '제안 모두 실행해' — 관리자 보고서 '인트라넷 제안 (12/20)' 8번)
-- 개발 환경(리눅스 · 체험 모드)에서는 실제 휴대폰 · 회사 계정 · 바깥 프로그램으로 해 볼 수 없어 '시험은 아직'으로 남긴 메모가 50개 가까이 쌓였다.
-- 한 건 2분짜리 확인으로 모아 사람은 '됨' / '안 됨'만 누른다. 팀원에게 맡기면 할 일이 생기고, 결과를 적으면 그 할 일이 끝난다(→ 업무 일지).
-- '안 됨'은 개발 세션이 다음 작업 때 이 표에서 먼저 읽는다.

create table if not exists public.usage_checks (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  area text not null,
  title text not null,
  device text not null default 'PC',
  who text not null default '누구나',
  steps text not null,
  expect text not null,
  path text,
  since date,
  status text not null default '대기',
  note text,
  checked_by uuid references public.profiles (id) on delete set null,
  checked_at timestamptz,
  assignee_id uuid references public.profiles (id) on delete set null,
  task_id uuid references public.tasks (id) on delete set null,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint usage_checks_status_check check (status in ('대기', '됨', '안 됨', '해당 없음')),
  constraint usage_checks_key_check check (key ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  constraint usage_checks_text_check check (char_length(title) <= 120 and char_length(steps) <= 1200 and char_length(expect) <= 400 and char_length(coalesce(note, '')) <= 600)
);

alter table public.usage_checks enable row level security;
revoke all on table public.usage_checks from anon;

-- 읽기는 활성 팀원 모두. 상태 · 담당은 아래 함수로만 바꾸고, 항목 자체를 넣고 고치는 것은 관리자(개발 세션은 마이그레이션으로).
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'usage_checks' and policyname = 'usage_checks_read') then
    create policy usage_checks_read on public.usage_checks for select to authenticated using ((select public.is_active_member()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'usage_checks' and policyname = 'usage_checks_admin_insert') then
    create policy usage_checks_admin_insert on public.usage_checks for insert to authenticated with check ((select public.is_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'usage_checks' and policyname = 'usage_checks_admin_update') then
    create policy usage_checks_admin_update on public.usage_checks for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
  end if;
end $$;

create or replace trigger set_updated_at before update on public.usage_checks
  for each row execute function public.set_updated_at();

-- 결과 적기: 됨 · 안 됨 · 해당 없음 · (되돌리기) 대기. '안 됨'은 무엇이 안 됐는지 한 줄이 있어야 한다.
create or replace function public.usage_check_mark(p_id uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  r public.usage_checks;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 600), '');
  v_ceo uuid;
begin
  if not public.is_active_member() then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('대기', '됨', '안 됨', '해당 없음') then
    raise exception '상태가 올바르지 않습니다.' using errcode = '22023';
  end if;
  if p_status = '안 됨' and char_length(coalesce(v_note, '')) < 4 then
    raise exception '무엇이 안 됐는지 한 줄 적어 주세요.' using errcode = '22023';
  end if;
  select * into r from public.usage_checks where id = p_id for update;
  if not found then
    raise exception '확인 항목을 찾지 못했습니다.' using errcode = 'P0002';
  end if;
  update public.usage_checks
     set status = p_status,
         note = case when p_status = '대기' then null else v_note end,
         checked_by = case when p_status = '대기' then null else v_me end,
         checked_at = case when p_status = '대기' then null else now() end
   where id = p_id;
  -- 맡긴 할 일이 있으면 같이 끝냄 (결과를 적었으니 그 일은 끝난 것 → 업무 일지에도 남음)
  if p_status <> '대기' and r.task_id is not null then
    update public.tasks set status = '완료' where id = r.task_id and status <> '완료';
  end if;
  -- 안 됨: 대표에게 한 통 (대표 본인이 적은 것은 보내지 않음 · 제목에 금액 없음)
  if p_status = '안 됨' and r.status is distinct from '안 됨' then
    for v_ceo in select p.id from public.profiles p where p.active and not p.is_agent and p.title = '대표' and p.id is distinct from v_me loop
      perform public.notify(v_ceo, '시스템', left('실사용 확인 · 안 됨 — ' || r.title, 80), left(v_note, 300), '/checks?id=' || p_id);
    end loop;
  end if;
end $$;

-- 맡기기: 그 사람 할 일로 만든다(이미 열린 할 일이 있으면 담당 · 마감만 바꿈). 관리자는 누구에게나, 팀원은 자기에게만.
create or replace function public.usage_check_assign(p_id uuid, p_user uuid, p_due date default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  r public.usage_checks;
  v_task uuid;
  v_due date := coalesce(p_due, (now() at time zone 'Asia/Seoul')::date + 3);
  v_memo text;
begin
  if not public.is_active_member() then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if p_user is null or not exists (select 1 from public.profiles p where p.id = p_user and p.active and not p.is_agent) then
    raise exception '맡길 팀원을 골라 주세요.' using errcode = '22023';
  end if;
  if p_user is distinct from v_me and not public.is_admin() then
    raise exception '다른 사람에게 맡기는 것은 관리자만 할 수 있습니다.' using errcode = '42501';
  end if;
  if v_due < (now() at time zone 'Asia/Seoul')::date then
    raise exception '마감일은 오늘부터 고를 수 있습니다.' using errcode = '22023';
  end if;
  select * into r from public.usage_checks where id = p_id for update;
  if not found then
    raise exception '확인 항목을 찾지 못했습니다.' using errcode = 'P0002';
  end if;
  if r.status <> '대기' then
    raise exception '이미 결과가 적힌 항목입니다. 다시 해 보려면 먼저 대기로 되돌려 주세요.' using errcode = '22023';
  end if;
  if r.task_id is not null and exists (select 1 from public.tasks t where t.id = r.task_id and t.status <> '완료') then
    update public.tasks set assignee_id = p_user, due_date = v_due,
           start_date = case when start_date is not null and start_date > v_due then v_due else start_date end
     where id = r.task_id;
    v_task := r.task_id;
  else
    v_memo := '실제 기기 · 계정으로 한 번 해 보는 확인입니다(2분 안팎). 해 본 뒤 확인 화면에서 ''됨'' / ''안 됨''만 눌러 주세요.' || E'\n'
      || '확인 화면: https://wkly-erp.pages.dev/checks?id=' || r.id || E'\n\n'
      || '순서' || E'\n' || r.steps || E'\n\n'
      || '이렇게 되면 됨: ' || r.expect;
    insert into public.tasks (title, assignee_id, due_date, memo, origin_ref)
    values (left('[실사용 확인] ' || r.title, 120), p_user, v_due, left(v_memo, 2000), 'usecheck:' || r.id)
    returning id into v_task;
  end if;
  update public.usage_checks set assignee_id = p_user, task_id = v_task where id = p_id;
  -- 할 일 배정 알림(tasks_notify_assignee)이 할 일 창을 가리키므로, 이 건은 확인 화면으로 바로 가게 고침
  update public.notifications set link = '/checks?id=' || p_id
   where user_id = p_user and link = '/projects?task=' || v_task and read_at is null;
  return v_task;
end $$;

revoke all on function public.usage_check_mark(uuid, text, text) from public, anon;
revoke all on function public.usage_check_assign(uuid, uuid, date) from public, anon;
grant execute on function public.usage_check_mark(uuid, text, text) to authenticated;
grant execute on function public.usage_check_assign(uuid, uuid, date) to authenticated;

-- 처음 넣는 항목: 인계 문서의 '실제 기기 · 계정 시험은 아직' 메모를 사람이 따라 할 순서로 옮긴 것.
-- 새로 '실제로는 못 해 봄'이 생기면 여기처럼 한 줄 넣는다(key 는 안 바뀌는 영문 이름). 다시 돌려도 글만 고치고 결과(상태 · 메모 · 담당)는 건드리지 않는다.
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('cam-project-photo', '휴대폰 촬영 · 현장 사진', '휴대폰', '누구나', '휴대폰으로 찍은 현장 사진이 프로젝트 현장사진 폴더에 들어가는지', E'휴대폰 아래 메뉴 ''촬영'' › ''사진''을 누릅니다.\n''저장할 곳''에서 프로젝트를 고르고 한 장 찍어 저장합니다.\n''현장'' › ''현장 사진'' 탭에서 그 프로젝트의 오늘 날짜 줄을 봅니다.', '오늘 날짜 줄에 방금 사진이 보이고, 드라이브 그 프로젝트의 ''03.현장일보 › 01.현장사진 › 오늘날짜_현장사진'' 폴더에 파일이 있습니다.', '/site', '2026-12-13', 10),
  ('cam-album', '휴대폰 촬영 · 현장 사진', '휴대폰', '누구나', '앨범에서 여러 장을 골라 한 번에 올리기', E'''촬영'' › ''앨범''을 누르고 이미 찍어 둔 사진을 3장 이상 고릅니다.\n올리는 중 ''2/3'' 같은 표시가 끝날 때까지 기다립니다.\n''현장'' › ''현장 사진'' 탭에서 찍은 날짜마다 묶여 보이는지 봅니다.', '고른 사진이 모두 보이고, 찍은 날이 다르면 날짜 줄이 나뉘며, 누워 보이는 사진이 없습니다.', '/site', '2026-12-12', 20),
  ('cam-video', '휴대폰 촬영 · 현장 사진', '휴대폰', '누구나', '휴대폰 영상을 올리고 인트라넷에서 바로 재생', E'''촬영'' › ''영상''으로 10초쯤 찍어 저장합니다(올라가는 동안 화면을 켜 둡니다).\nPC 에서 ''현장'' › ''현장 사진'' 탭을 열어 그 영상을 누릅니다.', '영상이 그 자리에서 재생됩니다(아이폰으로 찍은 영상도).', '/site', '2026-12-11', 30),
  ('cam-multi', '휴대폰 촬영 · 현장 사진', '휴대폰', '누구나', '연속 촬영으로 여러 장 찍기 · 사진 방향', E'''촬영'' › ''사진''으로 한 장 저장한 뒤 저장 칸의 ''연속 촬영''을 누릅니다.\n휴대폰을 가로로 들고 셔터를 3번 누른 뒤 ''3장 저장''을 누릅니다.\n''현장 사진'' 탭에서 방금 3장이 바로 서 있는지 봅니다.', '3장이 모두 저장되고 누워 있지 않습니다. 누워 있으면 ''안 됨''으로 하고 휴대폰 기종을 적어 주세요.', '/site', '2026-12-12', 40),
  ('cam-two-people', '휴대폰 촬영 · 현장 사진', '휴대폰', '두 사람', '두 사람이 같은 날 같은 프로젝트를 찍으면 한 묶음으로', E'두 사람이 각자 휴대폰에서 같은 프로젝트를 골라 한 장씩 찍어 올립니다.\n''현장 사진'' 탭에서 오늘 날짜 줄을 엽니다.', '오늘 날짜가 한 줄이고 두 사람 사진이 모두 있으며, 올린 사람 이름이 둘 다 보입니다.', '/site', '2026-12-13', 50),
  ('cam-popup', '휴대폰 촬영 · 현장 사진', '휴대폰', '누구나', '프로젝트 없이 찍은 것은 팝업 취재 자료로', E'''촬영'' › ''사진'' › ''저장할 곳''에서 ''팝업 취재 자료''를 고르고 한 장 찍습니다.\nPC 에서 ''드라이브'' 맨 위 ''취재 자료 올리기'' 칸의 목록을 봅니다.', '취재 자료 목록에 보이고, 프로젝트 현장 사진에는 섞이지 않습니다.', '/drive', '2026-12-13', 60),
  ('field-view', '휴대폰 촬영 · 현장 사진', 'PC', '누구나', '현장 사진 크게 보기 · 돌리기', E'''현장'' › ''현장 사진'' 탭에서 프로젝트를 고르고 날짜 줄을 엽니다.\n사진을 누르면 왼쪽에 작은 사진들, 오른쪽에 큰 사진이 뜨는지 봅니다.\n누운 사진이 있으면 ''왼쪽'' · ''오른쪽'' 단추로 돌려 봅니다.', '작은 사진이 모두 뜨고(글자만 보이는 칸 없음) 큰 사진이 선명하며, 돌린 방향이 다시 열어도 그대로입니다.', '/site', '2026-12-13', 70),
  ('slack-photo', '휴대폰 촬영 · 현장 사진', 'PC', '누구나', '슬랙 사진을 프로젝트 화면에서 바로 보기', E'슬랙이 연결된 프로젝트를 열어 ''대화 모아 보기'' › ''슬랙''을 누릅니다.\n사진이 있는 날짜를 펼쳐 사진을 누릅니다.', '사진이 작은 그림으로 보이고, 누르면 그 자리에서 크게 열립니다.', '/projects', '2026-12-17', 80),
  ('phone-push', '휴대폰 · 아이패드 앱', '휴대폰', '누구나', '휴대폰 알림 켜기', E'휴대폰에서 홈을 열어 맨 위 ''이 휴대폰으로 알림 받기''의 ''알림 켜기''를 누릅니다(아이폰은 먼저 홈 화면 앱으로 설치).\n다른 사람이 채팅에서 나를 @로 부릅니다.', '휴대폰에 알림이 뜨고, 누르면 그 대화가 열립니다.', '/', '2026-12-20', 90),
  ('phone-install', '휴대폰 · 아이패드 앱', '휴대폰', '누구나', '휴대폰 홈 화면에 앱으로 설치', E'휴대폰 홈 맨 위 설치 줄(없으면 ''더보기'' › ''앱 설치'')의 안내대로 설치합니다.\n홈 화면에 생긴 아이콘으로 엽니다.', '주소창 없이 앱처럼 열리고 로그인이 유지됩니다.', '/', '2026-12-14', 100),
  ('ipad-install', '휴대폰 · 아이패드 앱', '아이패드', '누구나', '아이패드에 앱으로 설치', E'아이패드에서 위쪽 ''앱 설치''를 눌러 안내대로 설치합니다(크롬이면 ''Safari 로 열어 설치 파일 받기'').\n홈 화면 아이콘으로 엽니다.', '앱처럼 열리고, 위쪽에 ''이전 화면'' · 새로고침 · 촬영 단추가 있으며 아래 메뉴는 없습니다.', '/', '2026-12-14', 110),
  ('ipad-feel', '휴대폰 · 아이패드 앱', '아이패드', '누구나', '아이패드에서 앱처럼 쓰기', E'홈 화면 앱으로 연 뒤 프로젝트 › 프로젝트 하나 › 다른 메뉴로 옮겨 다닙니다.\n위쪽 ''이전 화면''으로 돌아가 보고, 화면을 위아래 끝까지 밀어 봅니다.', '화면 전체가 고무줄처럼 끌려가지 않고, 두 번 눌러도 확대되지 않으며, ''이전 화면''이 제대로 돌아갑니다.', '/', '2026-12-14', 120),
  ('pc-chrome-app', '휴대폰 · 아이패드 앱', 'PC', '누구나', 'PC 크롬에 앱으로 설치', E'PC 크롬에서 위쪽 바 ''휴대폰 앱''을 눌러 맨 위 ''이 PC 의 크롬에 앱으로 설치''의 단추를 누릅니다.', '설치 창이 뜨고, 설치하면 따로 창으로 열립니다.', '/', '2026-12-14', 130),
  ('phone-board', '휴대폰 · 아이패드 앱', '휴대폰', '누구나', '휴대폰에서 화이트보드 보기', E'휴대폰에서 프로젝트를 열어 화이트보드 하나를 누릅니다.\n왼쪽 위 ''‹ 1 / 3 ›''로 슬라이드를 넘기고 ''도구''를 눌러 봅니다.', '보드가 화면 가득 열리고 첫 슬라이드가 화면 폭에 맞으며, 도구가 화면 밖으로 잘리지 않습니다.', '/projects', '2026-12-19', 140),
  ('phone-account-copy', '휴대폰 · 아이패드 앱', '휴대폰', '누구나', '휴대폰에서 계좌번호 복사 · 팝업 창 위치', E'휴대폰에서 프로젝트 › 협력업체 관리의 ''운영비''(또는 노무비) 줄을 펼칩니다.\n계좌번호를 눌러 복사하고, ''자세히''를 눌러 창을 엽니다.', '''복사했습니다''가 뜨고, 자세히 창이 지금 보는 화면 안에 열립니다(한참 아래에 열리지 않음).', '/projects', '2026-12-18', 150),
  ('submit-upload', '드라이브 · 문서', 'PC', '누구나', '제출 · 계약 자료 올리기', E'프로젝트 화면 맨 위 ''제출 · 계약 자료''의 ''디자인 시안''(또는 기타 제출) 칸에 파일을 끌어다 놓습니다.\n드라이브에서 그 프로젝트의 ''01.협의자료 › 02.발신'' 폴더를 엽니다.', '칸에 파일이 바로 보이고, 드라이브에 ''오늘날짜 - 디자인 시안'' 폴더와 파일이 생깁니다.', '/projects', '2026-12-17', 160),
  ('inbox-drop', '드라이브 · 문서', 'PC', '누구나', '프로젝트 화면에 파일 끌어다 놓기 → 수신방', E'프로젝트 화면 ''구글 드라이브 자료'' 칸에 파일 하나를 끌어다 놓습니다.', '올렸다는 알림이 뜨고, 수신방 오늘 날짜 폴더에 그 파일이 보입니다.', '/projects', '2026-11-01', 170),
  ('company-drive', '드라이브 · 문서', 'PC', '누구나', '회사 자료실에 올린 파일이 드라이브에도 저장되는지', E'''회사 자료실''에서 파일 하나를 올립니다(''관리자만 보기''는 끄고).', '목록의 그 파일에 ''드라이브'' 표시가 붙고, 누르면 드라이브에서 열립니다.', '/company', '2026-12-13', 180),
  ('board-to-drive', '드라이브 · 문서', 'PC', '누구나', '화이트보드를 드라이브에 PDF 로 저장', E'프로젝트의 화이트보드를 열어 ''도구'' › ''드라이브에 저장''을 누릅니다.', '저장했다는 알림이 뜨고, 프로젝트 수신방에 ''날짜_보드이름_화이트보드.pdf''가 생깁니다.', '/boards', '2026-12-13', 190),
  ('drive-to-board', '드라이브 · 문서', 'PC', '누구나', '드라이브 문서를 화이트보드에서 열기', E'드라이브에서 워드 · 엑셀 · PPT 파일 하나를 눌러 원본 보기 창을 엽니다.\n''화이트보드에서 열기''를 누릅니다.', '새 화이트보드가 열리고 문서 내용이 슬라이드로 들어옵니다.', '/drive', '2026-12-11', 200),
  ('quote-read', '드라이브 · 문서', 'PC', '누구나', '실제 견적서 파일이 발주 리스트로 읽히는지', E'협력업체 관리에서 업체 줄 견적서 칸 ''올리기''로 실제 업체 견적서(엑셀 · PDF · 한글 · 워드 · 사진 중 하나)를 올립니다.\n위 ''발주 리스트''의 ''열기''를 누릅니다.', '견적서의 품목 줄(품명 · 수량 · 금액)이 발주 리스트에 들어와 있습니다. 안 읽히면 ''안 됨''으로 하고 어떤 파일인지 적어 주세요.', '/projects', '2026-12-04', 210),
  ('tax-proof', '결제 · 정산', 'PC', '누구나', '세금계산서 파일 올리기', E'협력업체 관리에서 결제가 있는 업체의 세금계산서 칸 ''올리기''로 계산서 PDF 를 올립니다.', '체크가 켜지고 ''열기''로 바뀌며, 누르면 그 파일이 열립니다.', '/projects', '2026-12-13', 220),
  ('receipt-drop', '결제 · 정산', 'PC', '누구나', '영수증을 끌어다 놓으면 자동 기입', E'실제 영수증 사진이나 PDF 를 협력업체 관리의 ''운영비'' 줄에 끌어다 놓습니다.', '날짜 · 금액 · 가게가 맞게 읽혀 줄이 하나 생깁니다. 금액이 틀리면 ''안 됨''으로 하고 어떤 영수증인지 적어 주세요.', '/projects', '2026-12-14', 230),
  ('purchase-list', '결제 · 정산', 'PC', '누구나', '쿠팡 · 네이버 주문 목록 파일 올리기', E'쿠팡(또는 네이버)의 주문 목록을 엑셀로 내려받습니다.\n그 파일을 협력업체 관리의 ''인터넷 구매'' 줄에 끌어다 놓습니다.', '주문 줄마다 날짜 · 상품 · 금액이 들어오고, 같은 파일을 한 번 더 놓아도 두 번 들어가지 않습니다.', '/projects', '2026-12-14', 240),
  ('bankbook', '결제 · 정산', 'PC', '누구나', '통장사본 올리기 · 다른 프로젝트에서 열기', E'업체 줄을 펼쳐 ''통장사본'' 칸에 파일을 올립니다.\n같은 업체가 있는 다른 프로젝트에서 계좌 옆 ''통장''을 누릅니다.', '두 프로젝트 모두에서 같은 통장사본이 열립니다.', '/projects', '2026-12-10', 250),
  ('closeout', '결제 · 정산', 'PC', '누구나', '끝난 프로젝트 마감 점검', E'상태가 ''완료''인 프로젝트를 열어 맨 위에 뜨는 ''마감 점검''을 봅니다.\n''자료로 초안 채우기''를 누르고, 남은 것이 없으면 ''마감 확인''을 누릅니다.', '여섯 줄이 실제와 맞고, 마감 확인 뒤 그 칸이 사라집니다.', '/projects', '2026-12-20', 260),
  ('quote-version', '결제 · 정산', 'PC', '누구나', '견적 차수 상태 바꾸기', E'견적서를 낸 프로젝트의 ''제출 · 계약 자료'' › ''최종 견적서'' 칸 ''차수 이력''에서 상태를 바꿉니다.', '상태가 저장되고, ''확정'' 합계가 매출 계약과 다르면 ''매출 계약에 넣기''가 나옵니다.', '/projects', '2026-12-20', 270),
  ('ledger-close', '결제 · 정산', 'PC', '대표', '통장 파일을 올리면 받은 돈이 저절로 ''완료''로', E'''입출금 장부'' › ''회계 자료''에 최근 통장 거래내역 파일을 올립니다.\n계산서를 발행한 수금 건의 입금이 그 파일에 들어 있는지 봅니다.', '''입금 확인 · 수금 줄 자동 완료'' 알림이 오고, 결제 대장의 그 줄이 ''완료''가 됩니다.', '/ledger?tab=folder', '2026-12-20', 280),
  ('board-hwpx', '화이트보드', '바깥 프로그램', '누구나', '화이트보드 ''한글'' 내보내기 파일이 한글에서 열리는지', E'화이트보드 ''도구'' › ''한글''로 파일을 받습니다.\n한글 프로그램으로 엽니다.', '슬라이드마다 제목 · 본문 글이 들어 있는 문서가 열립니다.', '/boards', '2026-12-11', 290),
  ('board-pptx', '화이트보드', '바깥 프로그램', '누구나', '화이트보드 ''PPT'' 내보내기 파일이 파워포인트에서 열리는지', E'화이트보드 ''도구'' › ''PPT''로 파일을 받아 파워포인트(또는 키노트)로 엽니다.', '슬라이드 수가 같고 글을 고칠 수 있습니다.', '/boards', '2026-11-28', 300),
  ('board-ppt-import', '화이트보드', 'PC', '누구나', '실제 제안서 PPT 불러오기', E'화이트보드 ''도구'' › ''PPT 불러오기''로 회사 제안서 PPT 를 고릅니다.', '슬라이드마다 페이지가 생기고 글 · 사진이 제자리에 있습니다(표 · 차트는 빠질 수 있음).', '/boards', '2026-11-28', 310),
  ('board-together', '화이트보드', 'PC', '두 사람', '두 사람이 같은 화이트보드를 동시에 고치기', E'두 사람이 같은 보드를 열고 각자 도형을 하나씩 그립니다.', '서로의 마우스 위치와 이름이 보이고, 몇 초 안에 상대가 그린 것이 내 화면에도 나타납니다.', '/boards', '2026-11-28', 320),
  ('board-guest', '화이트보드', 'PC', '누구나', '외부 협업방에서 화이트보드 함께 고치기', E'프로젝트 ''외부 협업방'' › ''화이트보드'' 탭에서 보드를 ''함께 고칠 수 있음''으로 공유하고 초대 링크를 만듭니다.\n그 링크를 로그인하지 않은 다른 기기(휴대폰 등)에서 열어 보드에 글을 하나 씁니다.', '바깥 기기에서 보드가 열리고, 쓴 글이 인트라넷 화면에도 나타납니다.', '/projects', '2026-11-27', 330),
  ('board-ai', '화이트보드', '바깥 프로그램', '대표', 'Claude · ChatGPT 앱에서 화이트보드 연결', E'''AI 팀·비용'' › ''Claude Console · 연결'' › ''AI 화이트보드 연결''에서 연결을 만들어 주소를 복사합니다.\nClaude(또는 ChatGPT) 앱의 커넥터 추가에 그 주소를 넣고 "보드 목록 보여 줘"라고 합니다.', 'AI 가 보드 목록을 읽어 오고, 쓰기 연결이면 보드에 도형을 넣습니다.', '/agents?tab=console', '2026-11-29', 340),
  ('ast-photo', '내 비서', 'PC', '누구나', '비서가 캡처 사진을 읽고 답하는지', E'''내 비서'' 창 입력 칸에 화면 캡처를 붙여 넣습니다(Ctrl+V).\n"이 사진에 뭐가 적혀 있어?"라고 묻습니다.', '비서가 사진 속 글 · 내용을 맞게 답합니다.', null, '2026-11-29', 350),
  ('ast-file', '내 비서', 'PC', '누구나', '비서에게 문서 파일을 주고 요약 받기', E'''내 비서'' 창에 PDF · 엑셀 · 워드 · 한글 파일 하나를 끌어다 놓습니다.\n"이 파일 요약해 줘"라고 합니다.', '파일 내용을 읽고 요약합니다. ''못 읽었습니다''가 나오면 ''안 됨''으로 하고 파일 형식을 적어 주세요.', null, '2026-12-04', 360),
  ('ast-leave', '내 비서', 'PC', '누구나', '비서에게 말로 휴가 · 외근 신청', E'내 비서에게 "다음 주 금요일 연차 신청해 줘"(또는 외근)라고 합니다.\n''업무·근태'' › ''휴가'' 탭에서 신청이 들어갔는지 봅니다.', '''신청'' 상태로 들어가 있고 관리자에게 승인 요청이 갑니다. 시험으로 넣은 것이면 신청을 취소해 주세요.', '/team?tab=leave', '2026-12-19', 370),
  ('ast-summary', '내 비서', 'PC', '누구나', '채팅방 ''요약'' 단추', E'글이 여러 통 있는 채팅방 머리의 ''요약''을 누릅니다.', '내 비서 방에 결정 · 할 일 · 답 없는 질문으로 정리한 요약이 옵니다.', '/chat', '2026-12-19', 380),
  ('ast-relay', '내 비서', 'PC', '누구나', '안 읽은 결재 · 멘션 알림을 비서가 전해 주는지', E'다른 사람이 나를 @로 부른 뒤 20분 넘게 알림을 읽지 않고 둡니다.\n내 비서 방을 엽니다.', '비서 방에 ''[알림] …'' 글과 ''열기'' 링크가 와 있고, 링크를 누르면 새 탭이 아니라 화면 안에서 그 자리로 갑니다.', null, '2026-12-20', 390),
  ('ast-doc-save', '내 비서', 'PC', '대표', '비서에게 계약서 · 견적서 저장 시키기', E'내 비서 창에 계약서 파일을 올리고 "이 파일 ○○ 프로젝트 계약서 칸에 저장해"라고 합니다.', '그 프로젝트 ''제출 · 계약 자료''의 계약서 칸에 파일이 보입니다.', null, '2026-12-04', 400),
  ('ast-drive', '내 비서', 'PC', '대표', '비서에게 드라이브 정리 시키기', E'내 비서에게 "수신방의 ○○ 파일을 △△ 폴더로 옮겨 줘"처럼 한 건만 시킵니다.', '옮긴 결과와 되돌리는 방법을 알려 주고, 드라이브에서 실제로 옮겨져 있습니다.', null, '2026-12-06', 410),
  ('ast-personal', '내 비서', 'PC', '대표', '개인 구글 계정을 넣고 일정 브리핑 받기', E'내 비서 설정(톱니) › ''내 개인 계정'' › ''구글 계정 넣기''로 개인 계정을 넣습니다.\n비서에게 "이번 주 일정 알려 줘"라고 합니다.', '회사 일정과 개인 일정이 함께 나옵니다.', null, '2026-12-20', 420),
  ('ast-print', '내 비서', 'PC 프로그램', '대표', '비서가 묻지 않고 바로 출력', E'PC 프로그램(1.31.0 이상)에서 내 비서에게 "오늘 할 일 정리해서 출력해"라고 합니다.', '단추를 누르지 않아도 기본 프린터로 A4 한 장이 나옵니다.', null, '2026-12-04', 430),
  ('ast-pc', '내 비서', 'PC 프로그램', '대표', '비서의 PC 화면 보기', E'PC 프로그램에서 비서에게 "PC 화면 보기 권한 허용해"라고 합니다.\n"지금 내 화면 캡처해서 봐 줘"라고 합니다.', 'PC 에서 한 번 묻고, 비서 방에 ''[PC 결과]'' 사진이 올라오며 비서가 화면 내용을 말합니다.', null, '2026-11-28', 440),
  ('weekly-digest', '알림 · 자동', 'PC', '대표', '월요일 아침 주간 보고 취합 알림', E'월요일 09:10 뒤 알림함에서 ''지난주 주간 보고 취합''을 엽니다.', '팀원마다 기록 · 끝낸 일 · 기록한 날이 한 줄씩 있고, 누르면 그 주 주간 보고가 열립니다.', '/team?tab=weekly', '2026-12-20', 450),
  ('menu-fold', '알림 · 자동', 'PC', '대표', '안 쓰는 메뉴 접기', E'''관리'' › ''메뉴 접기''에서 안 쓰는 메뉴를 체크하고 ''저장''을 누릅니다.', '왼쪽 메뉴 맨 아래 ''접어 둔 메뉴''로 옮겨지고, 다른 팀원 화면에도 같게 보입니다.', '/admin', '2026-12-20', 460),
  ('notif-click', '알림 · 자동', 'PC', '누구나', 'PC 알림 창을 누르면 읽음 처리', E'PC 화면 구석에 뜨는 알림 창을 눌러 인트라넷으로 들어옵니다.', '그 알림이 알림함에서 읽음으로 바뀌어 있습니다.', null, '2026-12-20', 470),
  ('team-dash', '알림 · 자동', 'PC', '대표', '업무·근태 ''현황''이 실제와 맞는지', E'''업무·근태'' › ''현황'' 탭을 엽니다.', '오늘 출근 수 · 미출근 이름 · 오늘 일지 쓴 사람이 실제와 같습니다.', '/team', '2026-11-29', 480),
  ('desk-install-mac', 'PC 프로그램', 'PC 프로그램', '누구나', '맥 한 줄 설치', E'내려받기 화면의 ''설치가 막힐 때 — 한 줄 설치''에서 맥 명령을 복사합니다.\n터미널을 열어 붙여 넣고 Enter 를 누릅니다.', '''손상되었습니다'' 창 없이 설치되어 프로그램이 열립니다.', '/download', '2026-12-11', 490),
  ('desk-install-win', 'PC 프로그램', 'PC 프로그램', '누구나', '윈도우 한 줄 설치', E'내려받기 화면의 ''설치가 막힐 때 — 한 줄 설치''에서 윈도우 명령을 복사합니다.\nPowerShell 을 열어 붙여 넣고 Enter 를 누릅니다.', '''PC 보호'' 창 없이 설치되어 프로그램이 열립니다.', '/download', '2026-12-11', 500),
  ('desk-chrome-link', 'PC 프로그램', 'PC 프로그램', '누구나', 'PC 프로그램의 바깥 링크가 크롬으로 열리는지', E'PC 프로그램(1.31.1 이상)에서 채팅 글 속 바깥 사이트 링크를 누릅니다.', '기본 브라우저가 아니라 크롬에서 열립니다(크롬이 없으면 기본 브라우저).', null, '2026-12-19', 510),
  ('meta-ad', '바깥 연결 · 광고', 'PC', '대표', '메타 광고 만들기(멈춤 상태로)', E'''광고·콘텐츠'' › ''자동 운영''에서 월 · 하루 한도를 넣습니다.\n''캠페인 준비''에서 준비 완료한 캠페인의 ''메타에 광고로 올리기''를 누릅니다.', '메타 광고 관리자에 캠페인이 ''멈춤''으로 생깁니다(켜기 전에는 돈이 나가지 않음).', '/ads?tab=autopilot', '2026-11-21', 520),
  ('naver-ad', '바깥 연결 · 광고', 'PC', '대표', '네이버 검색광고 연결', E'''광고·콘텐츠'' › ''자동 운영'' › ''네이버 검색광고 연결''에 열쇠와 고객 번호를 넣습니다.\n다음 날 아침 ''자동 운영'' 화면을 봅니다.', '네이버 캠페인 목록과 어제 수치가 보입니다.', '/ads?tab=autopilot', '2026-11-21', 530),
  ('video-edit', '바깥 연결 · 광고', 'PC', '누구나', '영상 편집 요청', E'''광고·콘텐츠'' › ''영상 편집''에서 촬영 폴더 · 틀 · 길이를 골라 요청합니다(맥 작업 처리기가 켜져 있어야 합니다).', '''영상 편집 완료'' 알림이 오고 미리보기가 재생됩니다.', '/ads?tab=video', '2026-11-27', 540),
  ('sketchup', '바깥 연결 · 광고', '바깥 프로그램', '누구나', '설계 평면을 스케치업으로 내보내기', E'''설계 프로젝트''의 평면 화면에서 ''내보내기'' › ''스케치업 스크립트 (.rb)''를 받습니다.\n스케치업의 루비 콘솔에서 그 파일을 실행합니다.', '평면의 벽 · 문 · 창이 스케치업에 그려집니다.', '/design', '2026-11-17', 550)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
