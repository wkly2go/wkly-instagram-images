-- 인트라넷에서 메일 보내기 (2026-12-31 · 대표 지시 묶음 5)
--  - 나가는 것은 사람(활성 팀원)이 마지막 화면에서 보고 '보내기'를 누른 메일뿐. 예약 · 트리거 · AI · 비서가 보내는 길을 만들지 말 것 (review_mails 도 읽지 않음)
--  - 보내기는 함수 mail-send 하나: mail_send_take(잠그고 다시 확인) → 지메일에 한 번 → mail_send_done(결과). 갔는지 모르면 '확인 필요'로 두고 다시 보내지 않음
--  - 본 것 = 나가는 것: 임시 저장의 번호(rev) · 첨부의 고친 때 · 화면이 보여 준 주의(p_seen)가 하나라도 다르면 멈춤
--  - 알림에는 제목 · 본문 · 금액을 넣지 않음
--  고친 함수의 바탕(md5(prosrc)) — 운영과 같은지 적용 전에 확인:
--    private.notification_must_see 31ba6cad9a2f708aa230100c0f86068a (20261231150000_collab_chat_reads.sql)
--    private.mail_decide e15f1545256146d56e395f13b7bdaac0 · private.mail_link_refresh 02da8a26df0f6dc697f05bbbc8bb8a61 (20261230160000_mail_auto_project.sql)
--    private.rule_mail_watch a55f20b258813ce2f870dc9a9eaf1cf6 (20261230210000_rule_reports.sql)

-- ── 표 ──
-- 주민등록번호 막기(표 둘과 mail_draft_save 가 같은 식): 앞 여섯 자리가 날짜이고 뒤 첫 자리가 태어난 해와 맞는 것만 — 계좌 · 바코드 번호는 지나가게
-- 주민등록번호처럼 보이는 숫자가 있는지 (화면 mailRules.ts hasRrn 과 같은 규칙 · 서명 표의 제약도 쓰니 팀원에게 실행을 엶)
--  태어난 날과 뒤 첫 자리가 맞는 것만. 법인등록번호(서울 주식회사는 110111 로 시작해 날짜처럼 보임)는 먼저 빼고 봄
create or replace function public.mail_has_rrn(p text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce(regexp_replace(regexp_replace(p, '법인[[:space:]]*(등록)?[[:space:]]*번호[[:space:]]*[:：]?[[:space:]]*[0-9]{6}[[:space:]]*[-–]?[[:space:]]*[0-9]{7}', '', 'g'),
    '(^|[^0-9])11011[1-5][[:space:]]*[-–]?[[:space:]]*[0-9]{7}([^0-9]|$)', '\1 \2', 'g') ~ '(^|[^0-9])([0-9]{2}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])[[:space:]]*[-–]?[[:space:]]*[1256]|[0-2][0-9](0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])[[:space:]]*[-–]?[[:space:]]*[3478])[0-9]{6}([^0-9]|$)', false)
$$;
revoke all on function public.mail_has_rrn(text) from public, anon;
grant execute on function public.mail_has_rrn(text) to authenticated, service_role;

create table if not exists public.mail_outbox (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid references public.projects (id) on delete set null,
  client_id uuid references public.clients (id) on delete set null,
  company text not null default 'TW' check (company in ('AR', 'TW')),
  to_addrs text[] not null default '{}',
  cc_addrs text[] not null default '{}',
  bcc_addrs text[] not null default '{}',
  subject text not null default '' check (char_length(subject) <= 200 and subject !~ '[\u0001-\u001f\u007f-\u009f\u2028\u2029]'),
  body text not null default '' check (char_length(body) <= 30000),
  sign text not null default '' check (char_length(sign) <= 1000),
  files jsonb not null default '[]' check (jsonb_typeof(files) = 'array' and jsonb_array_length(files) <= 10),
  reply_mail text check (char_length(reply_mail) <= 300),
  status text not null default '작성 중' check (status in ('작성 중', '보내는 중', '보냄', '보내지 못함', '확인 필요')),
  rev integer not null default 1,
  error text,
  asked_at timestamptz,
  sent_at timestamptz,
  gmail_id text,
  gmail_thread text,
  attempt uuid,
  from_addr text,
  save_win text check (char_length(save_win) <= 64),
  save_seq bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mail_outbox_addrs_check check (cardinality(to_addrs) + cardinality(cc_addrs) + cardinality(bcc_addrs) <= 20),
  constraint mail_outbox_no_rrn check (not public.mail_has_rrn(subject || E'\n--\n' || body || E'\n--\n' || sign))
);
comment on table public.mail_outbox is '인트라넷에서 쓰고 보낸 메일. 고치기와 보내기는 함수로만 (mail_draft_save · mail_send_take · mail_send_done)';
comment on column public.mail_outbox.rev is '저장할 때마다 1씩 — 보낼 때 화면이 본 번호와 같아야 함';
comment on column public.mail_outbox.attempt is '보내기를 누를 때마다 새 번호 — 앞선 시도의 늦은 답이 지금 시도의 결과를 바꾸지 못하게';
comment on column public.mail_outbox.from_addr is '보내기를 누를 때의 회사 메일 계정 — 확인할 때 같은 메일함인지 견줌';
comment on column public.mail_outbox.save_win is '마지막으로 저장한 창과 그 창의 차례(save_seq) — 저장은 됐는데 답만 끊겼을 때 같은 창이 이어 저장하게';
create index if not exists mail_outbox_author on public.mail_outbox (author_id, status, updated_at desc);
create index if not exists mail_outbox_project on public.mail_outbox (project_id) where project_id is not null;
create index if not exists mail_outbox_client on public.mail_outbox (client_id) where client_id is not null;
create index if not exists mail_outbox_asked on public.mail_outbox (asked_at) where asked_at is not null;
create index if not exists mail_outbox_thread on public.mail_outbox (gmail_thread) where gmail_thread is not null;
create index if not exists mail_outbox_gmail on public.mail_outbox (gmail_id) where gmail_id is not null;

alter table public.mail_outbox enable row level security;
drop policy if exists mail_outbox_read on public.mail_outbox;
-- 쓰는 중인 글은 본인만, 보내기를 누른 뒤의 것은 관리자도
create policy mail_outbox_read on public.mail_outbox for select to authenticated using ((select public.is_active_member())
  and (author_id = (select auth.uid()) or (status <> '작성 중' and (select public.is_admin()))));
revoke all on public.mail_outbox from public, anon, authenticated;
grant select on public.mail_outbox to authenticated;
grant select on public.mail_outbox to service_role;

create table if not exists public.mail_signs (
  profile_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  company text not null check (company in ('AR', 'TW')),
  body text not null default '',
  updated_at timestamptz not null default now(),
  primary key (profile_id, company),
  constraint mail_signs_body_check check (char_length(body) <= 1000 and not public.mail_has_rrn(body))
);
comment on table public.mail_signs is '메일 서명 (사람 · 회사마다 하나 · 본인만)';
alter table public.mail_signs enable row level security;
drop policy if exists mail_signs_own on public.mail_signs;
drop policy if exists mail_signs_read on public.mail_signs;
drop policy if exists mail_signs_insert on public.mail_signs;
drop policy if exists mail_signs_update on public.mail_signs;
drop policy if exists mail_signs_delete on public.mail_signs;
create policy mail_signs_read on public.mail_signs for select to authenticated using ((select public.is_active_member()) and profile_id = (select auth.uid()));
create policy mail_signs_insert on public.mail_signs for insert to authenticated with check ((select public.is_active_member()) and profile_id = (select auth.uid()));
create policy mail_signs_update on public.mail_signs for update to authenticated using ((select public.is_active_member()) and profile_id = (select auth.uid()))
  with check ((select public.is_active_member()) and profile_id = (select auth.uid()));
create policy mail_signs_delete on public.mail_signs for delete to authenticated using ((select public.is_active_member()) and profile_id = (select auth.uid()));
revoke all on public.mail_signs from public, anon, authenticated;
grant select, insert, update, delete on public.mail_signs to authenticated;

-- ── 작은 도구 ──
-- 주소 목록 다듬기: 앞뒤 빈칸 · 큰 글자 · 겹친 것 · 앞 칸에 이미 있는 것(p_skip)을 뺌. 모양이 틀리면 멈춤 (줄 바꿈으로 머리말을 끼워 넣는 것도 여기서 막힘)
create or replace function private.mail_addrs(p jsonb, p_skip text[]) returns text[] language plpgsql immutable set search_path = '' as $$
declare v text; v_out text[] := '{}';
begin
  if p is null or jsonb_typeof(p) = 'null' then return v_out; end if;
  if jsonb_typeof(p) <> 'array' then raise exception '받는 사람을 다시 골라 주세요.' using errcode = '22023'; end if;
  for v in select lower(btrim(x)) from jsonb_array_elements_text(p) x loop
    continue when coalesce(v, '') = '';
    if char_length(v) > 254 or v !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]{1,64}@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z][a-z0-9-]*[a-z0-9]$' then
      raise exception '메일 주소를 확인해 주세요: %', left(regexp_replace(v, '\s+', ' ', 'g'), 80) using errcode = '22023';
    end if;
    if v <> all (v_out) and v <> all (coalesce(p_skip, '{}')) then v_out := v_out || v; end if;
  end loop;
  return v_out;
end $$;

-- 붙일 파일이 지금도 보내도 되는 것인지 · 화면(mail_files_check)과 보내기 직전(mail_send_take)이 같은 규칙
--  드라이브 = 이 프로젝트 폴더의 파일만 · 회사 자료 = 모두가 보는 것만('관리자만' 자료는 못 붙임) · 못 붙이는 파일의 이름과 크기는 돌려주지 않음
create or replace function private.mail_files_look(p_project uuid, p_files jsonb)
returns table (id text, name text, size bigint, mime text, modified_at timestamptz, ok boolean, warns text[], src text, url text, path text)
language sql stable security definer set search_path = '' as $$
  select f.id, normalize(left(coalesce(i.name, c.file_name, f.name, ''), 300), NFC), coalesce(i.size, c.file_size), coalesce(i.mime_type, c.mime),
         coalesce(i.modified_at, c.updated_at), i.id is not null or c.id is not null,
         case when i.id is null and c.id is null then '{}'::text[] else array_remove(array[
           -- 확정한 뒤 파일이 바뀐 것도 대표가 보지 않은 파일
           case when d.kind in ('견적서', '제안서') and (d.status <> '확정' or (d.confirmed_mark is not null and not private.doc_same_time(d.confirmed_mark, i.modified_at)))
             -- 차수 목록에 아직 없는 견적서 · 제안서도 대표가 본 적이 없는 파일
             or d.kind is null and i.id is not null and g.name ~ '견적|제안서|입찰' and g.name !~ '요청|공고|실행|원가|정산' and g.path !~ '업체|참고' then '대표 확인 전' end,
           case when not d.is_latest then '지난 차수' end,
           -- 폴더 이름까지 봄 ('실행내역/최종.xlsx'). 견적서로 치지 않는 말(submitDocs.ts NOT_QUOTE)과 같은 줄기 — 넓게 묻고, 맞으면 사람이 확인하고 보냄
           case when g.path || '/' || g.name ~ '원가|실행|발주(?!처)|내부\s*(검토|용)|정산|급여|노무|이윤|마진|소득|매입|하도급' then '내부용으로 보임' end,
           case when g.path ~ '업체|참고' then '업체 자료로 보임' end], null) end,
         f.src, coalesce(i.url, c.drive_url, case when i.id is not null then 'https://drive.google.com/file/d/' || i.id || '/view' end), c.file_path
    from (select x ->> 'src' as src, x ->> 'id' as id, x ->> 'name' as name, n
            from jsonb_array_elements(case when jsonb_typeof(p_files) = 'array' then p_files else '[]' end) with ordinality e(x, n)) f
    left join public.drive_index i on f.src = 'drive' and i.id = f.id and i.project_id = p_project
         -- 폴더 · 바로가기 · 설문은 메일에 붙일 파일이 아님
         and (coalesce(i.mime_type, '') not like 'application/vnd.google-apps.%' or i.mime_type ~ '\.(document|spreadsheet|presentation)$')
    left join public.company_docs c on f.src = 'company' and c.id::text = f.id and not c.admin_only
    cross join lateral (select normalize(coalesce(i.name, c.file_name, ''), NFC) as name, normalize(coalesce(i.path, ''), NFC) as path) g
    left join lateral (select o.kind, o.status, o.is_latest, o.confirmed_mark from public.project_documents o
                        where o.drive_id = i.id order by o.is_latest desc, o.created_at desc, o.id limit 1) d on true
   order by f.n
$$;

create or replace function private.mail_outside(p_addrs text[]) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from unnest(p_addrs) a where not private.mail_own(a))
$$;
-- 알림에 쓰는 이름: 프로젝트, 없으면 거래처, 그것도 없으면 첫 받는 주소
create or replace function private.mail_about(o public.mail_outbox) returns text language sql stable security definer set search_path = '' as $$
  select left(coalesce((select p.name from public.projects p where p.id = o.project_id), (select c.name from public.clients c where c.id = o.client_id), o.to_addrs[1], '메일'), 80)
$$;
-- 제목에 받는 분(보낸 분)까지: 한 프로젝트의 두 통이 같은 제목이 되면 앞의 안 읽은 알림이 덮임 (notifications_merge_repeat)
create or replace function private.mail_note_title(p_head text, o public.mail_outbox, p_who text) returns text language sql stable security definer set search_path = '' as $$
  select p_head || ' · ' || a.about || case when w.who <> '' and w.who <> a.about then ' · ' || w.who else '' end
    from (select private.mail_about(o) as about) a, (select left(btrim(coalesce(p_who, (select c.name from public.contacts c where lower(btrim(c.email)) = o.to_addrs[1] order by c.created_at limit 1), o.to_addrs[1], '')), 40) as who) w
$$;
-- 알림을 누르면 그 메일이 바로 열리게 (프로젝트도 거래처도 없는 메일은 이 주소로만 다시 찾을 수 있음)
create or replace function private.mail_link_to(o public.mail_outbox, p_open boolean default false) returns text language sql immutable set search_path = '' as $$
  select case when o.project_id is not null then '/projects?id=' || o.project_id || case when p_open then '&mail=' || o.id else '' end
              when o.client_id is not null then '/clients?id=' || o.client_id || case when p_open then '&mail=' || o.id else '' end
              else '/my?mail=' || o.id end
$$;

-- ── 쓰는 사람이 부르는 것 ──
-- 임시 저장. p 에 없는 칸은 그대로 둠
--  새 메일의 번호(p_id)는 화면이 정함(p_rev 0): 저장은 됐는데 답이 끊겨 다시 저장해도 두 통이 되지 않게
--  같은 창(save_win)의 더 뒤 차례(save_seq)면 저장 번호가 하나 밀렸어도 이어 저장 — 다른 창이 고친 것은 덮지 않음
create or replace function public.mail_draft_save(p_id uuid, p_rev integer, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_ctl constant text := '[\u0001-\u001f\u007f-\u009f\u2028\u2029]+';
  v_files jsonb;
  v_win text := nullif(p ->> 'save_win', '');
  v_seq bigint := case when p ->> 'save_seq' ~ '^[0-9]{1,15}$' then (p ->> 'save_seq')::bigint end;
  v_new boolean := p_id is null;
  o public.mail_outbox;
begin
  if not private.doc_person(v_uid) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then raise exception '저장할 내용이 없습니다.' using errcode = '22023'; end if;
  if p_id is null or p_rev = 0 then
    -- 두 창에서 함께 새로 써도 30통을 넘지 않게
    perform pg_advisory_xact_lock(hashtextextended('mail_draft:' || v_uid, 0));
    v_new := p_id is null or not exists (select 1 from public.mail_outbox m where m.id = p_id);
  end if;
  if v_new then
    if (select count(*) from public.mail_outbox m where m.author_id = v_uid and m.status in ('작성 중', '보내지 못함')) >= 30 then
      raise exception '임시 저장은 30통까지입니다. 안 쓰는 것을 지워 주세요.' using errcode = 'P0001';
    end if;
    o.id := coalesce(p_id, gen_random_uuid()); o.author_id := v_uid; o.rev := 0;
    o.to_addrs := '{}'; o.cc_addrs := '{}'; o.bcc_addrs := '{}'; o.subject := ''; o.body := ''; o.sign := ''; o.files := '[]'; o.created_at := now();
  else
    select * into o from public.mail_outbox m where m.id = p_id and m.author_id = v_uid for update;
    if not found then raise exception '메일을 찾지 못했습니다. 지워졌을 수 있습니다.' using errcode = 'P0002'; end if;
    if o.status not in ('작성 중', '보내지 못함') then raise exception '이미 보냈거나 보내는 중인 메일이라 고칠 수 없습니다.' using errcode = 'P0001'; end if;
    if p_rev is distinct from o.rev and not coalesce(v_win = o.save_win and v_seq > o.save_seq, false) then raise exception '다른 창에서 고친 메일입니다. 다시 열어 주세요.' using errcode = 'P0001'; end if;
  end if;
  if v_win is not null then o.save_win := left(v_win, 64); o.save_seq := v_seq; end if;

  if p ? 'project_id' then
    o.project_id := nullif(p ->> 'project_id', '')::uuid;
    if o.project_id is not null and not exists (select 1 from public.projects x where x.id = o.project_id) then raise exception '프로젝트를 찾지 못했습니다.' using errcode = 'P0002'; end if;
  end if;
  if p ? 'client_id' then
    o.client_id := nullif(p ->> 'client_id', '')::uuid;
    if o.client_id is not null and not exists (select 1 from public.clients x where x.id = o.client_id) then raise exception '거래처를 찾지 못했습니다.' using errcode = 'P0002'; end if;
  end if;
  o.company := coalesce(nullif(p ->> 'company', ''), o.company, case when (select x.code from public.projects x where x.id = o.project_id) like 'AR%' then 'AR' else 'TW' end);
  if o.company not in ('AR', 'TW') then raise exception '보내는 회사를 다시 골라 주세요.' using errcode = '22023'; end if;
  -- 받는 사람 · 참조 · 숨은 참조에 같은 주소가 있으면 앞 칸에만
  if p ?| array['to_addrs', 'to'] then o.to_addrs := private.mail_addrs(coalesce(p -> 'to_addrs', p -> 'to'), '{}'); end if;
  o.cc_addrs := private.mail_addrs(case when p ?| array['cc_addrs', 'cc'] then coalesce(p -> 'cc_addrs', p -> 'cc') else to_jsonb(o.cc_addrs) end, o.to_addrs);
  o.bcc_addrs := private.mail_addrs(case when p ?| array['bcc_addrs', 'bcc'] then coalesce(p -> 'bcc_addrs', p -> 'bcc') else to_jsonb(o.bcc_addrs) end, o.to_addrs || o.cc_addrs);
  if cardinality(o.to_addrs) + cardinality(o.cc_addrs) + cardinality(o.bcc_addrs) > 20 then raise exception '받는 사람은 참조까지 모두 20명까지입니다.' using errcode = '22023'; end if;
  if p ? 'subject' then o.subject := btrim(regexp_replace(coalesce(p ->> 'subject', ''), v_ctl, ' ', 'g')); end if;
  if p ? 'body' then o.body := regexp_replace(replace(coalesce(p ->> 'body', ''), E'\r\n', E'\n'), '[\u0001-\u0008\u000b-\u001f\u007f-\u009f]', '', 'g'); end if;
  if p ? 'sign' then o.sign := regexp_replace(replace(coalesce(p ->> 'sign', ''), E'\r\n', E'\n'), '[\u0001-\u0008\u000b-\u001f\u007f-\u009f]', '', 'g'); end if;
  if char_length(o.subject) > 200 then raise exception '제목은 200자까지입니다.' using errcode = '22023'; end if;
  if char_length(o.body) > 30000 then raise exception '본문은 30,000자까지입니다.' using errcode = '22023'; end if;
  if char_length(o.sign) > 1000 then raise exception '서명은 1,000자까지입니다.' using errcode = '22023'; end if;
  if p ? 'files' then
    v_files := case when jsonb_typeof(p -> 'files') = 'array' then p -> 'files' else '[]' end;
    if exists (select 1 from jsonb_array_elements(v_files) x where not coalesce(case x ->> 'src' when 'drive' then x ->> 'id' ~ '^[A-Za-z0-9_-]{10,200}$'
        when 'company' then x ->> 'id' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' else false end, false)) then
      raise exception '첨부 파일을 다시 골라 주세요.' using errcode = '22023';
    end if;
    -- 같은 파일은 한 번만 · 고친 때는 화면이 본 그대로 둠 (보낼 때 견줌)
    select coalesce(jsonb_agg(jsonb_build_object('src', y.x ->> 'src', 'id', y.x ->> 'id', 'name', normalize(left(coalesce(y.x ->> 'name', ''), 300), NFC),
        'size', case when jsonb_typeof(y.x -> 'size') = 'number' then (y.x ->> 'size')::numeric::bigint end, 'mime', left(y.x ->> 'mime', 200),
        'modified_at', nullif(y.x ->> 'modified_at', '')::timestamptz) order by y.n), '[]') into o.files
      from (select distinct on (x ->> 'id') x, n from jsonb_array_elements(v_files) with ordinality e(x, n) order by x ->> 'id', n) y;
    if jsonb_array_length(o.files) > 10 then raise exception '첨부는 10개까지입니다.' using errcode = '22023'; end if;
  end if;
  if p ? 'reply_mail' and nullif(p ->> 'reply_mail', '') is distinct from o.reply_mail then
    o.reply_mail := nullif(p ->> 'reply_mail', '');
    if o.reply_mail is not null and not exists (select 1 from public.mail_index x where x.id = o.reply_mail) then raise exception '답장할 메일을 찾지 못했습니다.' using errcode = 'P0002'; end if;
  end if;
  if public.mail_has_rrn(concat_ws(E'\n--\n', o.subject, o.body, o.sign))
     or exists (select 1 from jsonb_array_elements(o.files) x where x ->> 'name' ~ '[0-9]{6}[[:space:]]*[-–][[:space:]]*[0-9]{7}' and public.mail_has_rrn(x ->> 'name')) then
    raise exception '주민등록번호는 메일에 넣을 수 없습니다. 지우고 다시 저장해 주세요.' using errcode = '22023';
  end if;

  o.rev := o.rev + 1; o.status := '작성 중'; o.error := null; o.updated_at := now();
  if v_new then insert into public.mail_outbox select o.*;
  else
    update public.mail_outbox m set project_id = o.project_id, client_id = o.client_id, company = o.company, to_addrs = o.to_addrs, cc_addrs = o.cc_addrs, bcc_addrs = o.bcc_addrs,
      subject = o.subject, body = o.body, sign = o.sign, files = o.files, reply_mail = o.reply_mail, status = o.status, rev = o.rev, error = null, updated_at = o.updated_at,
      save_win = o.save_win, save_seq = o.save_seq where m.id = o.id;
  end if;
  return jsonb_build_object('id', o.id, 'rev', o.rev);
end $$;

-- 쓰던 것 지우기 (보냈거나 갔는지 모르는 것은 기록이라 못 지움)
create or replace function public.mail_draft_drop(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_status text;
begin
  if not private.doc_person(v_uid) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  select m.status into v_status from public.mail_outbox m where m.id = p_id and m.author_id = v_uid for update;
  if not found then raise exception '메일을 찾지 못했습니다. 지워졌을 수 있습니다.' using errcode = 'P0002'; end if;
  if v_status not in ('작성 중', '보내지 못함') then raise exception '보낸 메일은 지울 수 없습니다.' using errcode = 'P0001'; end if;
  delete from public.mail_outbox m where m.id = p_id;
end $$;

create or replace function public.mail_files_check(p_project uuid, p_files jsonb)
returns table (id text, name text, size bigint, mime text, modified_at timestamptz, ok boolean, warns text[]) language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.doc_person((select auth.uid())) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  return query select f.id, f.name, f.size, f.mime, f.modified_at, f.ok, f.warns from private.mail_files_look(p_project, p_files) f limit 50;
end $$;

-- 이미 주고받은 적이 있거나 거래처 · 담당자에 있는 주소 (나머지는 화면이 '처음 보내는 주소'로 알림)
create or replace function public.mail_known(p_addrs text[]) returns text[] language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.doc_person((select auth.uid())) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  return coalesce((select array_agg(a order by a) from (select distinct lower(btrim(x)) a from unnest(p_addrs[1:60]) x) s
    where a <> '' and (private.mail_own(a)
      or exists (select 1 from public.mail_index m where private.mail_other(m.from_addr, m.to_addr) = a) -- 색인 mail_index_other
      or exists (select 1 from public.contacts c where lower(btrim(c.email)) = a)
      or exists (select 1 from public.clients k where lower(btrim(k.email)) = a or lower(btrim(k.tax_email)) = a)
      -- 메일 목록에는 첫 받는 사람만 남으니 함께 받은 사람은 보낸 기록에서 (숨은 참조는 보지 않음)
      or exists (select 1 from public.mail_outbox o where o.status = '보냄' and a = any (o.to_addrs || o.cc_addrs)))), '{}');
end $$;

-- ── 함수 mail-send 만 부르는 것 ──
-- 모두에게 답장할 때 뺄 우리 주소 (다른 팀원이 연결한 개인 계정까지 private.mail_own 한 곳의 규칙으로)
create or replace function public.mail_own_among(p_addrs text[]) returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct a), '{}') from unnest(p_addrs[1:200]) a where private.mail_own(a)
$$;
-- 보내기 직전: 잠그고, 본 그대로인지 다시 보고, '보내는 중'으로. 두 번 눌러도 둘째는 여기서 막힘
create or replace function public.mail_send_take(p_user uuid, p_id uuid, p_rev integer, p_seen text[]) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_day timestamptz := date_trunc('day', now() at time zone 'Asia/Seoul') at time zone 'Asia/Seoul';
  v_all text[];
  v_files jsonb;
  v_same boolean;
  v_warned boolean;
  v_size numeric;
  o public.mail_outbox;
begin
  if not private.doc_person(p_user) then raise exception '팀원만 보낼 수 있습니다.' using errcode = '42501'; end if;
  -- 하루 통수와 '방금 같은 메일'은 한 사람이 두 창에서 눌러도 맞게 셈
  perform pg_advisory_xact_lock(hashtextextended('mail_send_take', 0));
  select * into o from public.mail_outbox m where m.id = p_id and m.author_id = p_user for update;
  if not found then raise exception '메일을 찾지 못했습니다.' using errcode = 'P0002'; end if;
  if o.status not in ('작성 중', '보내지 못함') then raise exception '이미 보냈거나 보내는 중인 메일입니다.' using errcode = 'P0001'; end if;
  if p_rev is distinct from o.rev then raise exception '다른 창에서 고친 메일입니다. 다시 열어 주세요.' using errcode = 'P0001'; end if;
  if cardinality(o.to_addrs) = 0 then raise exception '받는 사람을 넣어 주세요.' using errcode = '22023'; end if;
  if btrim(o.subject) = '' then raise exception '제목을 적어 주세요.' using errcode = '22023'; end if;
  if o.body !~ '[^[:space:]]' then raise exception '본문을 적어 주세요.' using errcode = '22023'; end if;
  v_all := o.to_addrs || o.cc_addrs || o.bcc_addrs;

  -- 이름 · 크기 · 자리는 화면이 준 값이 아니라 지금 표의 값으로
  select coalesce(jsonb_agg(jsonb_build_object('src', f.src, 'id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'modified_at', f.modified_at) || case when f.src = 'company' then jsonb_build_object('path', f.path) else '{}' end order by f.n), '[]'),
         coalesce(bool_and(f.ok and f.modified_at is not null and private.doc_same_time(f.modified_at, (f.x ->> 'modified_at')::timestamptz) and f.name = coalesce(f.x ->> 'name', '')), true),
         coalesce(bool_or(exists (select 1 from unnest(f.warns) w where f.id || '|' || w <> all (coalesce(p_seen, '{}')))), false),
         coalesce(sum(f.size), 0)
    into v_files, v_same, v_warned, v_size
    from (select l.*, e.x, l.n0 as n from (select k.*, row_number() over () n0 from private.mail_files_look(o.project_id, o.files) k) l
            join jsonb_array_elements(o.files) with ordinality e(x, n) on e.n = l.n0) f;
  if not v_same then raise exception '첨부 파일이 바뀌었거나 이 프로젝트의 파일이 아닙니다. 빼고 다시 붙여 주세요.' using errcode = 'P0001'; end if;
  if v_warned and private.mail_outside(v_all) then raise exception '첨부 파일을 다시 확인해 주세요.' using errcode = 'P0001'; end if;
  if v_size > 18 * 1024 * 1024 then raise exception '첨부는 모두 합쳐 18MB까지 보낼 수 있습니다.' using errcode = 'P0001'; end if;

  if (select count(*) from public.mail_outbox m where m.author_id = p_user and m.asked_at >= v_day and m.status in ('보내는 중', '보냄', '확인 필요')) >= 50 then
    raise exception '하루에 보낼 수 있는 50통을 모두 보냈습니다. 내일 다시 보내 주세요.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.mail_outbox m where m.asked_at >= v_day and m.status in ('보내는 중', '보냄', '확인 필요')) >= 200 then
    raise exception '오늘 회사에서 보낼 수 있는 200통을 모두 보냈습니다. 내일 다시 보내 주세요.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.mail_outbox m where m.author_id = p_user and m.id <> o.id and m.status in ('보내는 중', '보냄', '확인 필요') and m.asked_at > now() - interval '10 minutes'
       and m.subject = o.subject and m.body = o.body and (m.to_addrs || m.cc_addrs || m.bcc_addrs) @> v_all and v_all @> (m.to_addrs || m.cc_addrs || m.bcc_addrs)) then
    raise exception '방금 같은 메일을 보냈습니다.' using errcode = 'P0001';
  end if;

  update public.mail_outbox m set status = '보내는 중', asked_at = now(), sent_at = null, gmail_id = null, gmail_thread = null, error = null, updated_at = now(), attempt = gen_random_uuid(),
         from_addr = lower(btrim(nullif((select s.value ->> 'email' from public.app_settings s where s.key = 'google_drive_account'), ''))),
         files = (select coalesce(jsonb_agg(x - 'path' order by n), '[]') from jsonb_array_elements(v_files) with ordinality e(x, n))
   where m.id = o.id returning * into o;
  return to_jsonb(o) || jsonb_build_object('files', v_files,
    'author_name', (select x.name from public.profiles x where x.id = o.author_id),
    'project', (select jsonb_build_object('id', x.id, 'code', x.code, 'name', x.name) from public.projects x where x.id = o.project_id),
    -- 네이버에서 온 메일은 지메일 대화가 아니라 새 대화로 나감
    'reply', (select jsonb_build_object('id', x.id, 'thread_id', case when x.thread_id not like 'naver-%' then x.thread_id end, 'subject', x.subject) from public.mail_index x where x.id = o.reply_mail));
end $$;

-- 보낸 결과. '보냄'이 된 뒤의 정리(메일 목록 · 프로젝트 · 주고받은 자료 · 차수 상태)는 하나가 실패해도 '보냄'은 남음
--  p_attempt = mail_send_take 가 준 attempt. 앞선 시도의 늦은 '못 보냄 · 모름'은 지금 시도를 건드리지 못하고,
--  '보냄'(지메일 번호가 있는 것)은 어느 시도의 것이든 남김 — 이미 나간 메일을 다시 보낼 수 있게 두지 않음
create or replace function public.mail_send_done(p_id uuid, p_outcome text, p_gmail text default null, p_thread text default null, p_error text default null, p_attempt uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.mail_outbox;
  v_outside boolean;
  v_names text[];
  v_client uuid;
  v_contact uuid;
  v_old boolean;
  r record;
begin
  if p_outcome is null or p_outcome not in ('sent', 'rejected', 'unknown') then raise exception '알 수 없는 결과입니다.' using errcode = '22023'; end if;
  select * into o from public.mail_outbox m where m.id = p_id for update;
  if not found then raise exception '메일을 찾지 못했습니다.' using errcode = 'P0002'; end if;
  -- 같은 결과를 다시 알려도 그대로 · 한 번 '보냄'이면 무엇이 와도 되돌리지 않음
  if o.status = '보냄' or (o.status = '보내지 못함' and p_outcome = 'rejected') or (o.status = '확인 필요' and p_outcome = 'unknown') then
    return jsonb_build_object('status', o.status, 'again', true);
  end if;
  v_old := p_attempt is distinct from o.attempt;
  if p_outcome <> 'sent' and v_old then return jsonb_build_object('status', o.status, 'again', true); end if;
  if o.status not in ('보내는 중', '확인 필요') and not (p_outcome = 'sent' and nullif(p_gmail, '') is not null and o.attempt is not null) then raise exception '보내는 중인 메일이 아닙니다.' using errcode = 'P0001'; end if;

  if p_outcome = 'rejected' then
    update public.mail_outbox m set status = '보내지 못함', error = left(coalesce(nullif(btrim(p_error), ''), '보내지 못했습니다. 다시 보내 주세요.'), 500), updated_at = now() where m.id = o.id;
    return jsonb_build_object('status', '보내지 못함', 'again', false);
  elsif p_outcome = 'unknown' then
    update public.mail_outbox m set status = '확인 필요', error = left(coalesce(nullif(btrim(p_error), ''), '보냈는지 확인하지 못했습니다.'), 500), updated_at = now() where m.id = o.id;
    begin
      perform public.notify(o.author_id, '알람', private.mail_note_title('메일 발송 확인 필요', o, null), '보냈는지 아직 모릅니다. ‘보냈는지 확인’을 눌러 주세요. 확인하기 전에는 다시 보내지 마세요.', private.mail_link_to(o, true));
    exception when others then raise warning 'mail_send_done 알림: % (%)', sqlerrm, o.id;
    end;
    return jsonb_build_object('status', '확인 필요', 'again', false);
  end if;

  -- 나중에 확인해 알게 된 것은 보내기를 누른 때를 보낸 때로 (그 사이의 답장이 앞선 것으로 보이지 않게)
  update public.mail_outbox m set status = '보냄', sent_at = case when o.status <> '보내는 중' or o.asked_at < now() - interval '2 minutes' then o.asked_at else now() end,
         gmail_id = nullif(p_gmail, ''), gmail_thread = coalesce(nullif(p_thread, ''), nullif(p_gmail, '')), error = null, updated_at = now()
   where m.id = o.id returning * into o;

  -- '보냄'으로 적히기 전에 먼저 와 있던 답장 · 반송 (들어올 때는 우리 메일인지 몰라 알리지 못한 것)
  if o.gmail_thread is not null then
    begin
      for r in select x.* from public.mail_index x where x.thread_id = o.gmail_thread and x.sent_at > o.asked_at and x.id is distinct from o.gmail_id
           and private.mail_reply_owner(x.id, o.id) is distinct from o.author_id order by x.sent_at limit 20 loop
        perform private.mail_reply_tell(o, r.from_addr, r.from_name, r.subject, r.labels);
      end loop;
    exception when others then raise warning 'mail_send_done 답장 알림: % (%)', sqlerrm, o.id;
    end;
  end if;

  -- (가) 프로젝트 화면의 메일 목록에 바로 (10분마다 도는 동기화를 기다리지 않게 · 이미 들어와 있으면 그대로)
  if o.gmail_id is not null then
    begin
      select array_agg(normalize(x ->> 'name', NFC) || case when x ->> 'mime' like 'application/vnd.google-apps.%' and x ->> 'name' !~* '\.pdf$' then '.pdf' else '' end order by n) into v_names from jsonb_array_elements(o.files) with ordinality e(x, n);
      insert into public.mail_index (id, thread_id, from_name, from_addr, to_addr, subject, snippet, sent_at, labels, has_attachment, attachments, synced_at, files_done_at)
      values (o.gmail_id, o.gmail_thread, case o.company when 'AR' then '아트리어디자인스튜디오' else '더위클리' end || coalesce(' ' || (select x.name from public.profiles x where x.id = o.author_id), ''),
        coalesce(o.from_addr, 'info@thewklyn.com'),
        o.to_addrs[1], o.subject, left(btrim(regexp_replace(o.body, '\s+', ' ', 'g')), 200), o.sent_at, array['SENT'], v_names is not null, coalesce(v_names, '{}'), now(), now())
      on conflict (id) do nothing;
    exception when others then raise warning 'mail_send_done 메일 목록: % (%)', sqlerrm, o.id;
    end;
    -- 쓴 사람이 고른 프로젝트에 붙임 (mail_project_set 과 같은 방식 · 이 메일 한 통만 · 답장은 '같은 대화' 규칙이 따라 붙임)
    --  저절로 짐작한 다른 프로젝트(같은 거래처 · 비슷한 이름)는 남기지 않고, 연번 · 같은 대화처럼 분명한 것만 함께 둠
    if o.project_id is not null then
      begin
        if exists (select 1 from public.mail_index x where x.id = o.gmail_id) then
          insert into public.mail_project_overrides (mail_id, project_id, action, created_by) values (o.gmail_id, o.project_id, 'add', o.author_id)
          on conflict (mail_id, project_id) do nothing; -- 그사이 사람이 뗀 것은 그대로
          update public.mail_index x set project_ids = private.mail_apply_overrides(x.id, case when x.link_how in ('code', 'thread', 'person') then x.project_ids else '{}' end),
                 link_maybe = array_remove(x.link_maybe, o.project_id), link_how = 'person', link_why = null
           where x.id = o.gmail_id and exists (select 1 from public.mail_project_overrides v where v.mail_id = x.id and v.project_id = o.project_id and v.action = 'add');
        end if;
      exception when others then raise warning 'mail_send_done 프로젝트: % (%)', sqlerrm, o.id;
      end;
    end if;
  end if;

  if jsonb_array_length(o.files) = 0 then return jsonb_build_object('status', '보냄', 'again', false); end if;
  begin v_outside := private.mail_outside(o.to_addrs || o.cc_addrs || o.bcc_addrs);
  exception when others then raise warning 'mail_send_done 받는 사람: % (%)', sqlerrm, o.id; v_outside := false;
  end;
  if not v_outside then return jsonb_build_object('status', '보냄', 'again', false); end if;

  -- (나) 거래처에 보낸 자료 기록
  begin
    select c.id, c.client_id into v_contact, v_client from unnest(o.to_addrs || o.cc_addrs) with ordinality a(v, n) join public.contacts c on lower(btrim(c.email)) = a.v
     where not private.mail_own(a.v) order by a.n, c.created_at limit 1;
    v_client := coalesce(o.client_id, (select x.client_id from public.projects x where x.id = o.project_id), v_client);
    insert into public.exchange_files (client_id, contact_id, project_id, direction, name, url, size, mime, file_date, source, created_by)
    select v_client, v_contact, o.project_id, '보냄', left(f.name, 200), coalesce(f.url, 'https://wkly-erp.pages.dev/company'), f.size, f.mime, (o.sent_at at time zone 'Asia/Seoul')::date, '메일', o.author_id
      from private.mail_files_look(o.project_id, o.files) f where f.name <> '';
  exception when others then raise warning 'mail_send_done 자료 기록: % (%)', sqlerrm, o.id;
  end;
  -- (다) 처음 보낸 차수는 '초안' → '제출' ('협의중' · '확정' · 확인 요청은 건드리지 않음)
  begin
    update public.project_documents d set status = '제출' where d.status = '초안' and d.project_id = o.project_id
       and d.drive_id in (select x ->> 'id' from jsonb_array_elements(o.files) x where x ->> 'src' = 'drive');
  exception when others then raise warning 'mail_send_done 차수: % (%)', sqlerrm, o.id;
  end;
  return jsonb_build_object('status', '보냄', 'again', false);
end $$;

-- ── 답장이 오면 보낸 사람에게 ── (어떤 일이 있어도 메일 동기화를 막지 않음)
create or replace function private.mail_reply_tell(o public.mail_outbox, p_from text, p_name text, p_subject text, p_labels text[]) returns void language plpgsql security definer set search_path = '' as $$
declare v_from text := lower(btrim(coalesce(p_from, ''))); v_who text;
begin
  if v_from = '' or coalesce(p_labels, '{}') && array['SENT', 'DRAFT'] then return; end if;
  if v_from ~ '^(mailer-daemon|postmaster)@' then
    -- '늦어지고 있음' 안내는 아직 못 간 것이 아님
    if coalesce(p_subject, '') ~* '\(delay\)|지연' then return; end if;
    perform public.notify(o.author_id, '알람', private.mail_note_title('메일이 전달되지 않았습니다', o, null), '받는 사람 주소가 맞는지 확인하고 다시 보내 주세요.', private.mail_link_to(o));
  elsif not private.mail_own(v_from) then
    v_who := left(coalesce(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), ''), v_from), 60);
    perform public.notify(o.author_id, '알람', private.mail_note_title('메일 답장 도착', o, v_who), v_who || '님이 답장했습니다.', private.mail_link_to(o));
  end if;
end $$;
-- 이 메일이 누가 보낸 메일의 답장인지 (같은 대화에서 가장 나중에 보낸 사람 · p_skip = 빼고 볼 메일)
create or replace function private.mail_reply_owner(p_mail text, p_skip uuid default null) returns uuid language sql stable security definer set search_path = '' as $$
  select o.author_id from public.mail_index x join public.mail_outbox o on o.gmail_thread = x.thread_id and o.status = '보냄' and o.asked_at < x.sent_at
   where x.id = p_mail and o.id is distinct from p_skip order by o.asked_at desc limit 1
$$;
create or replace function private.mail_reply_notice() returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.mail_outbox;
begin
  if new.sent_at is null or coalesce(new.labels, '{}') && array['SENT', 'DRAFT'] then return null; end if;
  -- 보내기를 누른 때와 견줌: '받는 사람 없음' 같은 반송은 '보냄'으로 적히기 전에 올 만큼 빠름
  select * into o from public.mail_outbox m where m.gmail_thread = new.thread_id and m.status = '보냄' and m.asked_at < new.sent_at order by m.asked_at desc limit 1;
  if found then perform private.mail_reply_tell(o, new.from_addr, new.from_name, new.subject, new.labels); end if;
  return null;
exception when others then
  raise warning 'mail_reply_notice: % (%)', sqlerrm, new.id;
  return null;
end $$;
create or replace trigger mail_index_reply_notice after insert on public.mail_index for each row execute function private.mail_reply_notice();

-- ── 보내며 저절로 붙은 프로젝트를 배우지 않게 ── (사람이 메일 화면에서 붙인 것만 '이 상대 · 이 양식은 이 프로젝트'로 봄)
create or replace function private.mail_decide(p_id text, p_thread text, p_from text, p_from_name text, p_to text, p_subject text, p_snippet text, p_files text[], p_sent timestamptz,
  out pids uuid[], out how text, out why text, out maybe uuid[])
language plpgsql stable security definer set search_path to '' as $$
declare
  v_other text := private.mail_other(p_from, p_to);
  v_kind text := private.mail_kind(private.mail_other(p_from, p_to), p_subject);
  v_text text := ' ' || private.mail_bare(p_subject) || ' ' || lower(coalesce(array_to_string(p_files, ' '), '')) || ' ';
  v_flat text := regexp_replace(v_text, '\s+', '', 'g');
  v_side text := ' ' || lower(concat_ws(' ', p_from_name, p_snippet)) || ' ';
  -- 제휴 · 협업 제안 메일은 프로젝트 이름이 들어 있어도 후보로만 (공간 · 크루 섭외가 그 이름의 프로젝트에 붙던 것)
  v_offer boolean := private.mail_form(p_subject) ~ '(공간제휴|협업제안|제휴제안|파트너제안|협력제안)';
  v_offs uuid[]; v_offt uuid[]; v_ids uuid[]; v_one uuid; v_src text; v_rule text; v_dom text := split_part(v_other, '@', 2);
  r record;
begin
  pids := '{}'; maybe := '{}';
  if v_kind in ('알림', '광고', '영수증', '개인') then how := 'skip'; why := v_kind; return; end if;
  -- 사람이 뗀 것: 같은 대화에서는 어떤 근거로도, 같은 상대에게는 주소만 보고는 다시 붙이지 않음
  v_offt := coalesce((select array_agg(distinct o.project_id) from public.mail_project_overrides o join public.mail_index m on m.id = o.mail_id where o.action = 'remove' and (m.id = p_id or m.thread_id = p_thread)), '{}');

  -- ① 연번
  v_ids := coalesce((select array_agg(distinct p.id) from public.projects p where p.code ~ '-[0-9]+$' and position(lower(p.code) in v_text) > 0 and v_text ~ ('[^a-z0-9]' || lower(p.code) || '[^0-9]') and p.id <> all (v_offt)), '{}');
  if cardinality(v_ids) = 1 then pids := v_ids; how := 'code'; why := (select p.code from public.projects p where p.id = v_ids[1]); return; end if;
  maybe := v_ids;

  -- ② 같은 대화: 사람이 붙인 것은 모두, 아니면 하나일 때만
  if p_thread is not null then
    v_ids := coalesce((select array_agg(distinct o.project_id) from public.mail_project_overrides o join public.mail_index m on m.id = o.mail_id where o.action = 'add' and m.thread_id = p_thread and m.id <> p_id and o.project_id <> all (v_offt)), '{}');
    if cardinality(v_ids) = 0 and v_kind is null then
      v_ids := coalesce((select array_agg(distinct x) from public.mail_index m, unnest(m.project_ids) x where m.thread_id = p_thread and m.id <> p_id and x <> all (v_offt)), '{}');
      if cardinality(v_ids) > 1 then maybe := maybe || v_ids; v_ids := '{}'; end if;
    end if;
    if cardinality(v_ids) > 0 then pids := v_ids; how := 'thread'; why := '같은 대화'; return; end if;
  end if;
  select x.project_id, x.action into v_one, v_rule from public.mail_sender_rules x where x.addr = v_other and (x.project_id is null or x.project_id <> all (v_offt));
  if v_kind is not null then
    -- 취재 요청 · 영업 제안이라도 사람이 이 상대의 프로젝트를 정해 두었으면 그 프로젝트로
    if v_rule = 'project' then pids := array[v_one]; how := 'rule'; why := '상대 규칙'; maybe := '{}'; return; end if;
    how := 'skip'; why := v_kind; maybe := '{}'; return;
  end if;

  -- ③ 사람이 붙인 것과 같은 양식 제목 (우리가 여러 곳에 보내는 제안 메일)
  select f.project_id into v_one from private.mail_forms f
   where right(private.mail_form(p_subject), length(f.form)) = f.form and f.project_id <> all (v_offt) order by length(f.form) desc limit 1;
  if v_one is not null then pids := array[v_one]; how := 'form'; why := '같은 양식 제목'; maybe := '{}'; return; end if;

  -- ④ 이름: 의뢰처 이름(드문 말)이 있거나, 드문 낱말 두 개 넘게 · 둘째 프로젝트와 뚜렷이 벌어질 때만
  for r in
    with hit as (
      select w.project_id, w.word, w.weight,
             w.strong and w.weight >= 4.9 as strong, w.client,
             case when w.word ~ '[가-힣]' then position(w.word in v_flat) > 0 and (length(w.word) >= 5 or v_text ~ ('[^가-힣]' || replace(w.word, '.', '\.')))
                  else position(w.word in v_text) > 0 and v_text ~ ('[^a-z0-9]' || replace(w.word, '.', '\.') || '[^a-z0-9]') end as main,
             w.strong and w.weight >= 4.9 and length(w.word) >= 4 and position(w.word in v_side) > 0 and v_side ~ ('[^a-z0-9가-힣]' || replace(w.word, '.', '\.')) as side
        from private.mail_words w where w.weight >= 2.5 and (position(w.word in v_flat) > 0 or position(w.word in v_side) > 0)
    ), sum1 as (
      select h.project_id, sum(h.weight) filter (where h.main or h.side) + case when bool_or(h.strong and (h.main or (h.side and h.client))) then 5 else 0 end as score,
             count(*) filter (where h.main) as n, bool_or(h.strong and (h.main or (h.side and h.client))) as strong,
             string_agg(h.word, ', ' order by h.weight desc) filter (where h.main or h.side) as words
        from hit h where (h.main or h.side) and h.project_id <> all (v_offt) group by 1
    )
    select s.*, row_number() over (order by s.score desc) as rn, coalesce(lead(s.score) over (order by s.score desc), 0) as next from sum1 s order by s.score desc limit 4
  loop
    if not v_offer and r.rn = 1 and (r.strong or r.n >= 2) and r.score >= 9 and r.score - r.next >= 3 then
      pids := array[r.project_id]; how := 'name'; why := left(r.words, 80); maybe := '{}'; return;
    end if;
    if r.score >= 5 then maybe := maybe || r.project_id; end if;
  end loop;

  -- ⑤ 사람이 이 상대에게 정한 프로젝트
  select x.project_id into v_one from public.mail_sender_rules x where x.addr = v_other and x.action = 'project' and x.project_id <> all (v_offt);
  if v_one is not null then pids := array[v_one]; how := 'rule'; why := '상대 규칙'; return; end if;
  if v_rule = 'ignore' then maybe := '{}'; return; end if; -- 사람이 '프로젝트 메일 아님'으로 둔 상대는 주소만 보고 붙이지 않음

  v_offs := v_offt || coalesce((select array_agg(distinct o.project_id) from public.mail_index m join public.mail_project_overrides o on o.mail_id = m.id and o.action = 'remove' where private.mail_other(m.from_addr, m.to_addr) = v_other), '{}');
  -- ⑥ 답장이 새 대화로 갈라진 것: 같은 상대 · 같은 제목
  if length(private.mail_bare(p_subject)) >= 10 then
    v_ids := coalesce((select array_agg(distinct x) from public.mail_index m, unnest(m.project_ids) x
      where private.mail_other(m.from_addr, m.to_addr) = v_other and m.id <> p_id and private.mail_bare(m.subject) = private.mail_bare(p_subject) and x <> all (v_offs)), '{}');
    if cardinality(v_ids) = 1 then pids := v_ids; how := 'thread'; why := '같은 상대 · 같은 제목'; return; end if;
  end if;
  -- ⑦ 사람이 이 상대의 다른 메일을 붙인 프로젝트
  v_ids := coalesce((select array_agg(distinct o.project_id) from public.mail_index m join public.mail_project_overrides o on o.mail_id = m.id and o.action = 'add' where private.mail_other(m.from_addr, m.to_addr) = v_other and o.project_id <> all (v_offs)
    -- 인트라넷에서 보내며 저절로 붙은 것은 '이 상대는 이 프로젝트'라는 뜻이 아님 (2026-12-31 · 같은 대화의 답장은 ②가 붙임)
    and not exists (select 1 from public.mail_outbox b where b.gmail_id = m.id and b.project_id = o.project_id)), '{}');
  v_one := private.mail_one_open(v_ids, maybe, p_sent);
  if v_one is not null then pids := array[v_one]; how := 'same'; why := '사람이 붙인 상대'; return; end if;
  maybe := maybe || v_ids;
  -- ⑧ 거래처 · 문의 주소 (주소가 같거나, 회사 도메인이 같거나)
  select coalesce(array_agg(distinct a.project_id), '{}'), min(a.src) into v_ids, v_src from private.mail_people a where a.addr = v_other and a.project_id <> all (v_offs);
  if cardinality(v_ids) = 0 and not private.mail_free_domain(v_dom) then
    select coalesce(array_agg(distinct a.project_id), '{}'), min(a.src) into v_ids, v_src from private.mail_people a where split_part(a.addr, '@', 2) = v_dom and a.project_id <> all (v_offs);
  end if;
  v_one := private.mail_one_open(v_ids, maybe, p_sent);
  if v_one is not null then pids := array[v_one]; how := 'contact'; why := v_src; return; end if;
  maybe := maybe || v_ids;
  maybe := coalesce((select array_agg(q.x) from (select t.x from (select u.x, min(u.i) i from unnest(maybe) with ordinality u(x, i) group by u.x) t order by t.i limit 4) q), '{}');
end $$;

create or replace function private.mail_link_refresh()
returns void language plpgsql security definer set search_path to '' as $$
declare v_n numeric;
  v_common jsonb := '{"weak": [], "skip": []}'::jsonb || coalesce((select value from public.app_settings where key = 'mail_common_words'), '{}');
begin
  create temp table if not exists mail_subj (o text, c text, s text) on commit drop;
  truncate mail_subj;
  insert into mail_subj
  select o, string_agg(regexp_replace(t, '\s+', '', 'g'), ' '), ' ' || string_agg(t, ' ') || ' '
  from (select private.mail_other(m.from_addr, m.to_addr) as o, private.mail_bare(m.subject) || ' ' || lower(array_to_string(m.attachments, ' ')) as t
          from public.mail_index m where m.sent_at > now() - interval '365 days') x
  where private.mail_is_trade(o) group by o;
  select count(*) + 1 into v_n from mail_subj;

  delete from private.mail_words;
  insert into private.mail_words (project_id, word, weight, strong, client)
  with seg as (
    select p.id, p.name, case when p.name ~ '인터뷰 광고 문의$' then split_part(p.name, '·', 1)
                              when p.name ~ '\s-\s' then regexp_replace(p.name, '^.*\s-\s', '')
                              when btrim(p.name) !~ '\s' then p.name else '' end as client,
           coalesce(lower(substring(p.name from '^[^\s·,()\[\]/_&-]+')), '') as first -- 괄호로 시작하는 이름은 첫 낱말이 없음
      from public.projects p where coalesce(p.code, '') !~ '0000$'
  ), cut as (
    select s.id, w.t, bool_or(s.name ~ '인터뷰 광고 문의$') as ad, bool_or(position(w.t in lower(s.client)) > 0) as client, bool_or(left(s.first, length(w.t)) = w.t) as first
      from seg s cross join lateral regexp_split_to_table(lower(regexp_replace(regexp_replace(s.name, '([가-힣])([A-Za-z])', '\1 \2', 'g'), '([A-Za-z])([가-힣])', '\1 \2', 'g')), '[\s·,()\[\]/_&&-]+') as w(t)
     where w.t !~ '^[0-9]*$' and case when w.t ~ '[가-힣]' then length(w.t) >= 2 else length(w.t) >= 3 end
     group by 1, 2
  ), uniq as (select t from cut group by t having count(*) = 1)
  select c.id, c.t,
         round(ln(v_n / (1 + (select count(*) from mail_subj m where case when c.t ~ '[가-힣]' then position(c.t in m.c) > 0 else position(c.t in m.s) > 0 and m.s ~ ('[^a-z0-9]' || c.t || '[^a-z0-9]') end))), 2),
         -- 의뢰처 이름으로 보는 말: 이름의 ' - ' 뒤, 또는 한 프로젝트에만 있는 첫 낱말이나 다섯 글자 넘는 말
         (c.client or (exists (select 1 from uniq u where u.t = c.t) and (c.first or length(c.t) >= 5))) and o.ok, c.client and o.ok and not c.ad
    from cut c cross join lateral (select length(c.t) >= 3 and c.t not in ('대행사', '주식회사', '브랜드', '코리아', '스토어', '중개법인', '캐릭터', '플래그십', '플래그십스토어', '전시팝업', '팝업부스', '복합문화공간', '팝업스토어', '인테리어', '크리에이터', '라이프스타일', '엘리베이터', '넷플릭스', '유튜브', '인스타그램', '틱톡', '카카오', '네이버', 'pinterest', 'artist', 'awards', 'asia') and not v_common->'weak' ? c.t as ok) o
   where c.t ~ '^[a-z0-9가-힣.]+$'
     and not exists (select 1 from public.profiles r where lower(replace(r.name, ' ', '')) = c.t)
     -- 곳 이름 · 흔한 행사 말은 어느 프로젝트인지 가리지 못함
     and c.t not in ('성수','성수동','서울','강남','홍대','한남','한남동','명동','을지로','용산','광화문','잠실','여의도','신촌','판교','분당','하남','수원','안산','부산','대구','인천','광주','대전','울산','동대문','코엑스','킨텍스','ddp','더현대','백화점','신세계','롯데','현대백화점','롯데백화점','서울역','일본','국내','한국','글로벌','대한민국','지역','야외','외국인',
       '크리스마스','연말','시즌','체험','체험형','오픈','콘서트','축제','박람회','페스타','뷰티','뷰티브랜드','패션','커피','카페','콘텐츠','마케팅','협업','대관','공간대관','크루','파트너','파트너스','제휴','사업','릴스','sns','채널','캐러셀','홈페이지','홍보','검색','노출','뉴스레터','대형','이전','활용','용역','선정','개발','제안','입찰','운영','공간디자인','공간','디자인','브랜드존','리모델링','쇼룸','인터뷰','오프라인','프라이빗','라이브','the','with','and','live','build','store','studio')
     and not v_common->'skip' ? c.t; -- 우리 프로젝트에만 흔한 말은 운영 설정에(이 저장소는 공개)

  delete from private.mail_people;
  insert into private.mail_people (addr, project_id, src)
  select x.addr, x.project_id, min(x.src) from (
    select lower(btrim(w.email)) as addr, w.project_id, '홈페이지 문의' as src from public.web_inquiries w where w.project_id is not null
    union all select lower(e[1]), p.id, '프로젝트 설명' from public.projects p, regexp_matches(coalesce(p.description, ''), '([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})', 'g') e
    union all select lower(btrim(c.email)), pc.project_id, '프로젝트 연락처' from public.project_contacts pc join public.contacts c on c.id = pc.contact_id
    union all select lower(btrim(c.email)), p.id, '거래처' from public.projects p join public.contacts c on c.client_id = p.client_id
    union all select lower(btrim(e.v)), p.id, '거래처' from public.projects p join public.clients k on k.id = p.client_id cross join lateral (values (k.email), (k.tax_email)) e(v)
    union all select lower(btrim(t.partner_email)), t.project_id, '세금계산서' from public.tax_invoices t where t.project_id is not null
    -- 결제 · 발주 업체: 업체 이름이 거래처와 똑같을 때 그 거래처의 주소
    union all select lower(btrim(e.v)), y.project_id, '업체'
      from (select project_id, payee as nm from public.payments where project_id is not null and payee is not null union select project_id, vendor_name from public.project_order_lines where vendor_name is not null) y
      join public.clients k on lower(regexp_replace(k.name, '\(주\)|㈜|주식회사|\s', '', 'g')) = lower(regexp_replace(y.nm, '\(주\)|㈜|주식회사|\s', '', 'g')) and length(regexp_replace(k.name, '\(주\)|㈜|주식회사|\s', '', 'g')) >= 2
      cross join lateral (select k.email as v union select k.tax_email union select c.email from public.contacts c where c.client_id = k.id) e
  ) x
  where x.addr ~ '^[^@[:space:]]+@[^@[:space:]]+$' and not private.mail_own(x.addr) and private.mail_is_trade(x.addr)
  group by 1, 2 on conflict do nothing;

  delete from private.mail_forms;
  insert into private.mail_forms (form, project_id)
  select z.form, (array_agg(distinct z.pid))[1] from (
    select private.mail_form(m.subject) as form, o.project_id as pid, private.mail_other(m.from_addr, m.to_addr) as who
      from public.mail_project_overrides o join public.mail_index m on m.id = o.mail_id join public.projects p on p.id = o.project_id
     where o.action = 'add' and p.status in ('진행', '문의', '제안 · 견적', '견적 제출', '상담협의')
       -- 인트라넷에서 보내며 저절로 붙은 것은 양식으로 배우지 않음 (2026-12-31 · '견적서 보내드립니다'가 한 프로젝트의 양식이 되지 않게)
       and not exists (select 1 from public.mail_outbox b where b.gmail_id = o.mail_id and b.project_id = o.project_id)
    union select private.mail_form(m.subject), r.project_id, r.addr
      from public.mail_sender_rules r join public.mail_index m on private.mail_other(m.from_addr, m.to_addr) = r.addr join public.projects p on p.id = r.project_id
     where r.action = 'project' and p.status in ('진행', '문의', '제안 · 견적', '견적 제출', '상담협의')
  ) z where length(z.form) >= 14 group by z.form having count(distinct z.pid) = 1 and count(distinct z.who) >= 2;
  insert into public.app_settings (key, value, updated_at) values ('mail_link_words', jsonb_build_object('at', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

-- ── '새 메일' 알림에서 내가 보낸 메일의 답장은 뺌 ──
create or replace function private.rule_mail_watch(p_dry boolean default false) returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_now timestamp := now() at time zone 'Asia/Seoul';
  v_today date := v_now::date;
  v_from timestamptz := (private.rule_last_workday(v_today) + time '18:30') at time zone 'Asia/Seoul';
  v_old jsonb; v_seen text[]; v_ids text[]; v_fresh text[]; r record; a record; n_sent int := 0;
begin
  if private.rule_day_off(v_today) or extract(hour from v_now) not between 9 and 18 then return jsonb_build_object('sent', 0, 'skip', '쉬는 때'); end if;
  perform pg_advisory_xact_lock(hashtext('rule_mail_watch'));
  select value into v_old from public.app_settings where key = 'rule_mail_watch';
  v_seen := coalesce((select array_agg(e) from jsonb_array_elements_text(v_old -> 'ids') e), '{}');
  -- 최근 이레(연휴 다음 날까지) 받은 메일 가운데 볼 것. 늦게 프로젝트에 붙은 메일도 잡으려고 시각이 아니라 번호로 견준다. 사람이 직접 붙인 것은 이미 본 것
  create temp table if not exists rule_mail_tmp (id text primary key, k text, ref uuid, name text, who text, at timestamptz) on commit drop;
  truncate pg_temp.rule_mail_tmp;
  insert into pg_temp.rule_mail_tmp
  select distinct on (m.id) m.id, x.k, x.ref, x.name, coalesce(nullif(btrim(m.from_name), ''), split_part(m.from_addr, '@', 1)), m.sent_at
    from public.mail_index m
    cross join lateral (
      select 1 as o, 'project' as k, pj.id as ref, pj.name from public.projects pj where pj.id = any (m.project_ids) and pj.status in ('문의', '제안 · 견적', '견적 제출', '진행') and coalesce(m.link_how, '') <> 'person'
      -- 담당자가 있는 인터뷰는 sales_interview_mail_tick 이 알린다
      union all select 2, 'interview', i.id, i.brand from public.sales_interviews i where i.owner_id is null and i.stage not in ('업로드 완료', '불가', '보류') and lower(coalesce(m.from_addr, '')) = any (i.emails)
      -- 읽고 정리한 섭외 답은 섭외 화면이 알린다
      union all select 3, 'outreach', null::uuid, '섭외 답' from public.popup_outreach u where u.thread_id = m.thread_id and u.replied_at is null and not u.stopped) x
   where m.sent_at > now() - interval '7 days' and not (m.labels && array['SENT', 'DRAFT', 'SPAM', 'TRASH'])
     and split_part(lower(coalesce(m.from_addr, '')), '@', 2) <> 'thewklyn.com'
     and coalesce(m.from_addr, '') !~* '^(no-?reply|donotreply|notifications?|mailer-daemon|postmaster)@'
     -- 문의 답장은 '고객 답장 · 회신 필요'가 이미 알린다
     and not exists (select 1 from private.sales_inquiry_threads q where q.thread_id = m.thread_id)
   order by m.id, x.o;
  select coalesce(array_agg(t.id), '{}'), coalesce(array_agg(t.id) filter (where t.id <> all (v_seen)), '{}') into v_ids, v_fresh from pg_temp.rule_mail_tmp t;

  -- 처음 도는 때는 기준만 적는다
  if v_old is not null and cardinality(v_fresh) > 0 then
    for a in select p.id from public.profiles p where p.role = 'admin' and p.active and not p.is_agent loop
      for r in
        select z.k, count(*) as names, min(z.ref::text) as ref, (array_agg(z.name order by z.at desc))[1] as first,
               string_agg('· ' || private.rule_title(z.name, 30) || ' — ' || z.who || case when z.c > 1 then ' ' || z.c || '통' else '' end, E'\n' order by z.at desc) filter (where z.o <= 5) as lines
          from (select y.*, row_number() over (partition by y.k order by y.at desc) as o from (
                  select t.k, t.ref, t.name, private.rule_title(string_agg(distinct t.who, ', '), 30) as who, count(*) as c, max(t.at) as at from pg_temp.rule_mail_tmp t
                   where t.id = any (v_fresh)
                     -- 내가 인트라넷에서 보낸 메일의 답장은 '메일 답장 도착'이 이미 알림 (2026-12-31)
                     and private.mail_reply_owner(t.id) is distinct from a.id
                     -- 아침 정리에서 이미 말한 밤사이 프로젝트 메일은 빼고. 그 앞에 와서 늦게 붙은 것과, 아침 정리 때 아직 못 받았을 수 있는 것(메일은 10분마다 받음)은 여기서 말한다
                     and not (t.k = 'project' and t.at >= v_from and t.at < (v_today + time '08:15') at time zone 'Asia/Seoul' and private.rule_brief_sent(a.id, v_today))
                   group by t.k, t.ref, t.name) y) z
         group by z.k
      loop
        n_sent := n_sent + 1;
        if p_dry then continue; end if;
        perform public.notify(a.id, '알람', '새 메일 · ' || private.rule_title(r.first, 30) || case when r.names > 1 then ' 외 ' || (r.names - 1) || '곳' else '' end, r.lines,
          case r.k when 'project' then case when r.names = 1 then '/projects?id=' || r.ref else '/projects' end
                   when 'interview' then case when r.names = 1 then '/sales?interview=' || r.ref else '/sales' end else '/review?m=outreach' end);
      end loop;
    end loop;
  end if;
  if not p_dry then
    insert into public.app_settings (key, value) values ('rule_mail_watch', jsonb_build_object('at', now(), 'ids', to_jsonb(v_ids)))
      on conflict (key) do update set value = excluded.value;
  end if;
  return jsonb_build_object('sent', n_sent, 'new', case when v_old is null then 0 else cardinality(v_fresh) end, 'dry', p_dry);
end $$;

-- ── 바로 봐야 하는 알림 ──
create or replace function private.notification_must_see(p_kind text, p_title text, p_link text, p_user uuid)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare v_task uuid; v_by uuid; v_staff boolean := private.notification_staff(p_user);
begin
  if p_title like '외부 협업방 · %' then return true; end if;
  -- 내가 보낸 메일의 답장 · 못 간 메일 · 갔는지 모르는 메일은 바로 (2026-12-31)
  if p_kind = '알람' and p_title ~ '^(메일 답장 도착|메일이 전달되지 않았습니다|메일 발송 확인 필요) · ' then return true; end if;
  if v_staff then
    if p_title like '아침 알림 · %' then return true; end if;
    -- 끝난 일을 알리기만 하는 것: 콘텐츠 승인됨 · 게시됨, 외근 · 재택 신청 승인, 휴대폰 출근 승인 (반려는 바로)
    if p_kind = '승인' and ((p_title ~ '^(승인됨|게시됨):' and coalesce(p_link, '') ~ '^/review')
         or p_title ~ ' 신청 승인 · [0-9]{2}-[0-9]{2}$' or p_title like '휴대폰 출근 승인%') then
      return false;
    end if;
    -- 근태 · 기한 지난 내 일 · 답을 기다리는 고객 · 스스로 맞춰 둔 알림 · 눌러 줘야 이어지는 확인
    if p_title ~ '^(출근 기록이 없습니다|기한 초과|고객 답장 · 회신 필요|인터뷰 섭외 답장|인터뷰 자료 수령 예정일 지남|나중에 보기 · |릴스 멘트 확인|내 비서가 권한을 요청했습니다)' then
      return true;
    end if;
    -- 할 일 알림은 날마다 되풀이되는 안내만 모으고, 비서가 전한 말('3시에 알려 줘' · 다른 팀원이 부탁한 것)은 바로
    if p_kind = '할 일' and p_title not like '새 할 일 배정%' then
      return p_title !~ '^(오늘 확인할 할 일|오늘 마감 미완료|오늘 요약|주간 보고 초안|AI 지시 )';
    end if;
  end if;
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
    -- 팀원: 내가 만든 것만 빼고 모두 바로 (AI 가 맡긴 것 · 만든 사람이 없는 자동 할 일 · 실사용 확인처럼 주소가 다른 것도)
    if v_task is null then return v_staff; end if;
    select t.created_by into v_by from public.tasks t where t.id = v_task;
    if v_staff then return v_by is distinct from p_user; end if;
    return v_by is not null and v_by <> p_user and exists (select 1 from public.profiles p where p.id = v_by and not p.is_agent);
  end if;
  return false;
end
$function$;
revoke all on function private.notification_must_see(text, text, text, uuid) from public, anon, authenticated;

-- ── 권한 ──
revoke all on function private.mail_addrs(jsonb, text[]), private.mail_files_look(uuid, jsonb), private.mail_outside(text[]), private.mail_about(public.mail_outbox),
  private.mail_link_to(public.mail_outbox, boolean), private.mail_note_title(text, public.mail_outbox, text), private.mail_reply_tell(public.mail_outbox, text, text, text, text[]),
  private.mail_reply_owner(text, uuid), private.mail_reply_notice() from public, anon, authenticated;
revoke all on function public.mail_draft_save(uuid, integer, jsonb), public.mail_draft_drop(uuid), public.mail_files_check(uuid, jsonb), public.mail_known(text[]) from public, anon;
grant execute on function public.mail_draft_save(uuid, integer, jsonb), public.mail_draft_drop(uuid), public.mail_files_check(uuid, jsonb), public.mail_known(text[]) to authenticated;
revoke all on function public.mail_own_among(text[]), public.mail_send_take(uuid, uuid, integer, text[]), public.mail_send_done(uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.mail_own_among(text[]), public.mail_send_take(uuid, uuid, integer, text[]), public.mail_send_done(uuid, text, text, text, text, uuid) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('mail-send-first', '프로젝트', 'PC', '팀원', '인트라넷에서 내 메일 주소로 한 통 보내 보기',
   E'프로젝트를 열고 ''메일 쓰기''를 누릅니다.\n받는 사람에 내 개인 메일 주소를 넣고, 이름이 한글인 파일을 하나 붙입니다.\n''보내기''를 누르고 마지막 화면에서 한 번 더 ''보내기''를 누릅니다.\n내 메일함에서 받은 메일을 엽니다.',
   '보낸 사람이 회사 이름과 내 이름으로 보이고, 첨부 파일의 한글 이름과 맨 아래 서명이 그대로입니다. 메일은 한 통만 와 있습니다.', '/projects', '2026-12-31', 1430),
  ('mail-reply-thread', '프로젝트', 'PC', '팀원', '답장이 같은 대화로 이어지고 알림이 오는지',
   E'인트라넷에서 보낸 메일에 받은 쪽에서 답장합니다.\n10분쯤 뒤 인트라넷 알림을 봅니다.\n그 프로젝트의 메일에서 ''답장''을 눌러 한 통 더 보냅니다.',
   '''메일 답장 도착'' 알림이 오고, 받은 쪽 메일함에서 주고받은 메일이 한 대화로 묶여 보입니다.', '/projects', '2026-12-31', 1431),
  ('mail-send-phone', '프로젝트', '휴대폰', '팀원', '휴대폰에서 메일 쓰고 보내기',
   E'휴대폰에서 프로젝트를 열고 ''메일 쓰기''를 누릅니다.\n받는 사람과 제목, 본문을 적고 ''프로젝트 자료''에서 파일을 하나 붙입니다.\n''보내기''를 누르고 마지막 화면을 끝까지 내려 봅니다.\n''보내기''를 누른 뒤 5초 안에 ''취소''를 누릅니다.',
   '글자나 단추가 잘리지 않고 모두 눌리며, 취소한 메일은 나가지 않고 임시 저장에 남아 있습니다.', '/projects', '2026-12-31', 1432)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
