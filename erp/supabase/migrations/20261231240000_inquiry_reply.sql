-- 문의에 빨리 답하기 (2026-12-31 대표 '남은 일 작업해' · 승인한 일곱 가지 가운데 4번)
--  - 문의에서 '답장 쓰기'를 누르면 적어 준 것은 다시 묻지 않는 글이 메일 쓰기 창에 채워짐(글은 lib/inquiryReply.ts · AI 없음 · 보내기는 사람이)
--  - 보내면 그 자리에서 '응대 완료'가 되고 기다리는 줄이 사라짐(예전에는 10~20분 뒤) · 프로젝트가 없으면 만들고 거래처와 담당자까지 이음
--  - 거래처를 저절로 만드는 근거는 고객이 양식에 직접 적은 브랜드 이름뿐. 맞는 곳이 둘 이상이거나 비어 있으면 아무것도 하지 않음(사람이 고름)
--  - 이미 있는 문의 프로젝트에 한꺼번에 거래처를 만들지 않음. 새 알림 없음

-- 운영의 함수와 이 저장소의 파일이 달라(상태 이름을 나중에 바꿈) 바탕이 맞을 때만 진행: 앞 = 2026-12-31 운영 본문, 뒤 = 이 파일의 새 본문
do $$
declare v text := (select md5(p.prosrc) from pg_proc p where p.pronamespace = 'private'::regnamespace and p.proname = 'sales_inquiry_projects');
begin
  if coalesce(v, '') not in ('e14e71fd11e079bade755de4bbb70e41', '11addcae43a7a17a693e5e131a5727c3') then
    raise exception 'private.sales_inquiry_projects 의 본문이 알던 것과 다릅니다(%). 바뀐 내용을 먼저 옮겨 주세요.', coalesce(v, '없음');
  end if;
end $$;

-- ── 문의 종류 ── 받는 함수(web_intake)가 '문의 카테고리' 칸을 읽지 않아 비어 있던 것을 채움
create or replace function private.web_inquiry_category() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if nullif(btrim(new.category), '') is null then new.category := nullif(btrim(new.raw -> 'fields' ->> '문의 카테고리'), ''); end if;
  return new;
end $$;
revoke all on function private.web_inquiry_category() from public, anon, authenticated;
create or replace trigger web_inquiries_category before insert on public.web_inquiries for each row execute function private.web_inquiry_category();
update public.web_inquiries w set category = btrim(w.raw -> 'fields' ->> '문의 카테고리')
 where nullif(btrim(w.category), '') is null and nullif(btrim(w.raw -> 'fields' ->> '문의 카테고리'), '') is not null;

-- ── 거래처와 담당자 ──
-- 양식에 적은 사람 이름: '담당자명' 칸 → 문의 내용의 '이름:' 줄
create or replace function private.inquiry_person(p_raw jsonb, p_detail text) returns text language sql immutable set search_path = '' as $$
  select left(coalesce(nullif(btrim(p_raw -> 'fields' ->> '담당자명'), ''), nullif(btrim(substring(p_detail from '(?:^|\n)[ \t]*이름[ \t]*:[ \t]*([^\n\r]+)')), '')), 60)
$$;
create or replace function private.inquiry_firm(p text) returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(lower(coalesce(p, '')), '\(주\)|㈜|주식회사|\s', '', 'g'), '')
$$;
-- 맞는 거래처 모두 (하나일 때만 씀): 같은 메일의 담당자가 있는 곳 → 이름이 같은 곳
create or replace function private.inquiry_clients(p_email text, p_brand text) returns uuid[] language sql stable security definer set search_path = '' as $$
  with a as (select array_agg(distinct c.client_id) v from public.contacts c where lower(btrim(c.email)) = lower(btrim(p_email)) and p_email like '%@%')
  select coalesce(a.v, (select array_agg(c.id) from public.clients c where private.inquiry_firm(c.name) = private.inquiry_firm(p_brand)), '{}') from a
$$;

create or replace function private.inquiry_people_link(p_inquiry uuid) returns void language plpgsql security definer set search_path = '' as $$
declare q public.web_inquiries; v_email text; v_client uuid; v_contact uuid; v_ids uuid[];
begin
  select * into q from public.web_inquiries w where w.id = p_inquiry;
  v_email := lower(btrim(q.email));
  if q.project_id is null or coalesce(q.is_test, false) or coalesce(v_email, '') !~ '^[^@\s]+@[^@\s]+$' or private.mail_own(v_email) then return; end if;
  select p.client_id into v_client from public.projects p where p.id = q.project_id;
  if v_client is null then
    v_ids := private.inquiry_clients(v_email, q.brand);
    if cardinality(v_ids) > 1 then return; end if;
    v_client := v_ids[1];
    if v_client is null then
      if coalesce(private.inquiry_firm(q.brand), '') !~ '[[:alnum:]]' or private.inquiry_firm(q.brand) in ('없음', '개인', '미정', '해당없음') then return; end if;
      insert into public.clients (name, category, companies, memo, created_by)
      values (left(btrim(q.brand), 120), '클라이언트', array[case when q.site = 'AR' then 'AR' else 'TW' end], '홈페이지 문의로 등록', coalesce((select auth.uid()), q.assignee)) returning id into v_client;
    end if;
    update public.projects p set client_id = v_client where p.id = q.project_id and p.client_id is null;
  end if;
  -- 같은 메일의 담당자가 있으면 그 사람 (이 거래처의 사람 먼저)
  select c.id into v_contact from public.contacts c where lower(btrim(c.email)) = v_email order by c.client_id = v_client desc, c.created_at limit 1;
  if v_contact is null then
    insert into public.contacts (client_id, name, phone, email, memo)
    values (v_client, coalesce(private.inquiry_person(q.raw, q.detail), left(nullif(btrim(q.brand), ''), 60) || ' 담당자', split_part(v_email, '@', 1)), nullif(btrim(q.phone), ''), v_email, '홈페이지 문의로 등록') returning id into v_contact;
  end if;
  -- 사람이 '아님'으로 둔 주소는 다시 잇지 않음
  insert into public.project_contacts (project_id, contact_id) select q.project_id, v_contact
   where not exists (select 1 from public.project_contact_skips s where s.project_id = q.project_id and s.email = v_email)
  on conflict do nothing;
end $$;

-- ── 문의 한 건 → 프로젝트 ── 5분마다 도는 것 · 화면의 단추 · 답장을 보낸 뒤가 모두 이 함수를 씀
create or replace function private.inquiry_to_project(p_inquiry uuid, p_dry boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.web_inquiries; v_owner uuid; v_project uuid; v_code text; v_name text; v_kind text; v_cat text; v_ids uuid[];
begin
  -- 같은 문의와 같은 주소를 두 곳에서 한꺼번에 만들지 않게 차례를 기다림
  select * into q from public.web_inquiries w where w.id = p_inquiry for update;
  if q.id is null then raise exception '없는 문의입니다.' using errcode = 'P0002'; end if;
  if q.project_id is not null then
    if not p_dry then perform private.inquiry_people_link(q.id); end if;
    return jsonb_build_object('inquiry', q.id, 'project', q.project_id, 'how', '이미 이어짐');
  end if;
  if coalesce(btrim(q.email), '') <> '' then perform pg_advisory_xact_lock(hashtextextended('inquiry:' || lower(btrim(q.email)), 0)); end if;
  select nullif(s.value #>> '{}', '')::uuid into v_owner from public.app_settings s where s.key = 'inquiry_owner';
  if v_owner is not null and not exists (select 1 from public.profiles p where p.id = v_owner and p.active and not coalesce(p.is_agent, false)) then v_owner := null; end if;

  select w.project_id into v_project from public.web_inquiries w join public.projects p on p.id = w.project_id
   where w.id <> q.id and lower(btrim(w.email)) = lower(btrim(q.email)) and btrim(q.email) <> ''
     and p.status in ('상담협의', '문의', '제안 · 견적', '견적 제출', '진행', 'NIC') and p.created_at > now() - interval '60 days'
   order by p.created_at desc limit 1;
  if v_project is not null then
    if not p_dry then
      update public.web_inquiries w set project_id = v_project, assignee = coalesce(w.assignee, v_owner), updated_at = now() where w.id = q.id;
      perform private.inquiry_people_link(q.id);
    end if;
    return jsonb_build_object('inquiry', q.id, 'project', v_project, 'how', '기존 프로젝트에 붙임');
  end if;

  -- 제목(title)은 양식 이름이라('인터뷰 광고 문의') 문의 종류가 있으면 그것을 씀
  v_kind := coalesce(nullif(btrim(q.category), ''), nullif(btrim(q.title), ''), '문의');
  v_name := left(btrim(coalesce(nullif(btrim(q.brand), ''), nullif(split_part(coalesce(q.email, ''), '@', 2), ''), '웹 문의') || ' · ' || v_kind), 80);
  v_cat := case when v_kind ~ '팝업|스토어|매장|부스|전시' then '팝업' when v_kind ~ '홍보|광고|캠페인|마케팅' then '캠페인' when v_kind ~ '콘텐츠|인터뷰|영상|촬영|매거진' then '콘텐츠' else '기타' end;
  if p_dry then
    v_ids := private.inquiry_clients(q.email, q.brand);
    return jsonb_build_object('inquiry', q.id, 'name', v_name, 'category', v_cat, 'client', case when cardinality(v_ids) = 1 then v_ids[1] end, 'owner', v_owner);
  end if;
  insert into public.projects (name, division, category, status, owner_id, created_by, description)
  values (v_name, case when q.site = 'AR' then 'AR' else 'TW' end, v_cat, '상담협의', v_owner, coalesce(v_owner, (select auth.uid())),
    left(concat_ws(E'\n',
      '[자동] 홈페이지 문의로 만든 상담협의 프로젝트 · ' || to_char(coalesce(q.received_at, q.submitted_at) at time zone 'Asia/Seoul', 'YYYY-MM-DD HH24:MI'),
      '문의 종류: ' || nullif(btrim(q.category), ''),
      '보낸 곳: ' || concat_ws(' · ', nullif(btrim(q.brand), ''), nullif(btrim(q.org_type), ''), nullif(btrim(q.email), ''), nullif(btrim(q.phone), '')),
      nullif(btrim(q.detail), '')), 4000))
  returning id, code into v_project, v_code;
  update public.web_inquiries w set project_id = v_project, assignee = coalesce(w.assignee, v_owner), updated_at = now() where w.id = q.id;
  perform private.inquiry_people_link(q.id);
  -- 이미 답했거나 제외한 문의에는 답장 할 일을 만들지 않음
  if v_owner is not null and coalesce(q.status, '신규') in ('신규', '확인') then
    insert into public.tasks (project_id, title, assignee_id, due_date, status, memo, created_by, origin_ref, phase)
    values (v_project, left('[문의 답장] ' || coalesce(nullif(btrim(q.brand), ''), q.email, '웹 문의') || ' — 24시간 안', 200), v_owner,
      greatest(((coalesce(q.received_at, q.submitted_at) + interval '1 day') at time zone 'Asia/Seoul')::date, (now() at time zone 'Asia/Seoul')::date), '할 일',
      '영업·수주 › 문의함에서 ''답장 쓰기''를 눌러 답장을 보내 주세요. 메일로 답하면 문의가 자동으로 응대 완료됩니다.', v_owner, 'inquiry:' || q.id, '상담');
  end if;
  return jsonb_build_object('inquiry', q.id, 'project', v_project, 'code', v_code);
end $$;

create or replace function private.sales_inquiry_projects(p_dry boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare q record; v jsonb; made int := 0; linked int := 0; out jsonb := '[]'::jsonb;
begin
  for q in
    select w.id from public.web_inquiries w
     where w.kind = '문의' and w.status = '신규' and not coalesce(w.is_test, false) and w.project_id is null
       and coalesce(w.received_at, w.submitted_at) > now() - interval '3 days'
     order by coalesce(w.received_at, w.submitted_at)
     limit 20
  loop
    v := private.inquiry_to_project(q.id, p_dry);
    if v ? 'how' then linked := linked + 1; else made := made + 1; end if;
    out := out || v;
  end loop;
  return jsonb_build_object('made', made, 'linked', linked, 'dry', p_dry, 'items', out);
end $$;
revoke all on function private.sales_inquiry_projects(boolean), private.inquiry_to_project(uuid, boolean), private.inquiry_people_link(uuid), private.inquiry_clients(text, text),
  private.inquiry_person(jsonb, text), private.inquiry_firm(text) from public, anon, authenticated;

-- 화면의 '프로젝트로 만들기' (이미 있으면 그 프로젝트) — 상태나 들어온 날과 상관없이
create or replace function public.inquiry_project(p_inquiry uuid) returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not (select public.is_active_member()) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if not exists (select 1 from public.web_inquiries w where w.id = p_inquiry and w.kind = '문의' and not coalesce(w.is_test, false)) then
    raise exception '프로젝트로 만들 수 없는 문의입니다.' using errcode = 'P0002';
  end if;
  return (private.inquiry_to_project(p_inquiry) ->> 'project')::uuid;
end $$;
revoke all on function public.inquiry_project(uuid) from public, anon;
grant execute on function public.inquiry_project(uuid) to authenticated;

-- 답장을 쓰는 데 필요한 것만 (lib/followApi.ts InquiryBrief 와 같은 칸)
create or replace function public.inquiry_brief(p_inquiry uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not (select public.is_active_member()) then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  select jsonb_build_object('id', w.id, 'site', case when w.site = 'AR' then 'AR' else 'TW' end, 'brand', nullif(btrim(w.brand), ''), 'email', nullif(lower(btrim(w.email)), ''),
      'person', private.inquiry_person(w.raw, w.detail), 'category', nullif(btrim(w.category), ''), 'detail', w.detail,
      'fields', (select coalesce(jsonb_object_agg(f.k, left(f.v, 200)), '{}') from (values
          ('문의 유형', w.raw -> 'fields' ->> '문의 유형'), ('공간 유형', w.raw -> 'fields' ->> '공간 유형'), ('희망 시기', w.raw -> 'fields' ->> '희망 시기'),
          ('운영 기간', w.raw -> 'fields' ->> '운영 기간'), ('장소', coalesce(w.raw -> 'fields' ->> '장소', w.raw -> 'fields' ->> '장소(주소)'))) f (k, v) where btrim(f.v) <> ''),
      'submitted_at', w.submitted_at, 'project_id', w.project_id, 'project_name', p.name, 'state', t.state,
      -- '답장 필요 없음'으로 넘겼으면 그때까지 답한 것으로 (후속 연락을 세는 때와 같게)
      'last_out_at', greatest(t.last_out_at, t.dismissed_in_at),
      -- 네이버에서 온 대화는 회사 메일함에 없어 새 메일로
      'reply_mail', case when t.thread_id not like 'naver-%' then (select m.id from public.mail_index m where m.thread_id = t.thread_id and not ('DRAFT' = any (coalesce(m.labels, '{}')))
          order by not ('SENT' = any (coalesce(m.labels, '{}')) or private.mail_own(lower(btrim(m.from_addr)))) desc, m.sent_at desc nulls last limit 1) end)
    into v
    from public.web_inquiries w left join private.sales_inquiry_threads t on t.inquiry_id = w.id left join public.projects p on p.id = w.project_id
   where w.id = p_inquiry;
  if v is null then raise exception '없는 문의입니다.' using errcode = 'P0002'; end if;
  return v;
end $$;
revoke all on function public.inquiry_brief(uuid) from public, anon;
grant execute on function public.inquiry_brief(uuid) to authenticated;

-- ── 답장을 보내면 바로 ── 메일을 보내는 것이 아니라 보낸 결과만 적음. 어떤 오류도 '보냄' 기록을 막지 않고, 오래 기다리지도 않음(남은 것은 10분마다 도는 추적이 맞춤)
create or replace function private.inquiry_mail_sent() returns trigger language plpgsql security definer set search_path = '' set lock_timeout = '2s' as $$
declare v_at timestamptz := coalesce(new.sent_at, now()); v_ids uuid[]; v_new uuid[]; v_id uuid;
begin
  -- 그 주소에서 먼저 온 문의 (메일 추적 sales_inquiry_thread_tick 과 같은 120일)
  v_ids := array(select w.id from public.web_inquiries w
    where lower(btrim(w.email)) = any (new.to_addrs) and not coalesce(w.is_test, false) and coalesce(w.status, '신규') <> '제외'
      and coalesce(w.submitted_at, w.received_at) between v_at - interval '120 days' and v_at and not private.mail_own(lower(btrim(w.email))));
  if cardinality(v_ids) = 0 then return null; end if;
  -- '응대 완료'가 되면 영업 대상에 오르지 못하니 먼저 올림 (추적과 같은 차례)
  begin perform private.sales_inquiry_prospects();
  exception when others then raise warning 'inquiry_mail_sent 영업 대상: % (%)', sqlerrm, new.id;
  end;

  -- 알림 단계(alert_key)는 추적이 정하므로 건드리지 않음
  insert into private.sales_inquiry_threads as t (inquiry_id, email, state, thread_id, first_out_at, last_out_at, out_count)
  select w.id, lower(btrim(w.email)), '회신 대기', new.gmail_thread, v_at, v_at, 1 from public.web_inquiries w where w.id = any (v_ids)
  on conflict (inquiry_id) do update set state = excluded.state, thread_id = coalesce(excluded.thread_id, t.thread_id), first_out_at = coalesce(t.first_out_at, v_at),
    last_out_at = greatest(t.last_out_at, v_at), out_count = t.out_count + 1, updated_at = now();
  with u as (update public.web_inquiries w set status = '응대 완료', updated_at = now(),
         memo = concat_ws(E'\n', nullif(btrim(w.memo), ''), '[자동] ' || to_char(v_at at time zone 'Asia/Seoul', 'MM-DD HH24:MI') || ' 메일 답장 확인')
   where w.id = any (v_ids) and coalesce(w.status, '신규') in ('신규', '확인') returning w.id)
  select array_agg(u.id) into v_new from u;

  -- 가장 최근 문의만 프로젝트와 거래처로 (메일에 고른 프로젝트가 있으면 거기에)
  select w.id into v_id from public.web_inquiries w where w.id = any (v_ids) and w.kind = '문의' order by coalesce(w.submitted_at, w.received_at) desc limit 1;
  if v_id is not null then
    begin
      update public.web_inquiries w set project_id = new.project_id where w.id = v_id and w.project_id is null and new.project_id is not null;
      -- 예전에 답이 끝난 문의의 주소로 다른 일을 쓴 것이면 프로젝트를 새로 만들지 않음 (화면의 단추로는 만들 수 있음)
      if v_id = any (v_new) or exists (select 1 from public.web_inquiries w where w.id = v_id and w.project_id is not null) then
        perform private.inquiry_to_project(v_id);
      end if;
    exception when others then raise warning 'inquiry_mail_sent 프로젝트: % (%)', sqlerrm, new.id;
    end;
  end if;
  return null;
exception when others then
  raise warning 'inquiry_mail_sent: % (%)', sqlerrm, new.id;
  return null;
end $$;
revoke all on function private.inquiry_mail_sent() from public, anon, authenticated;
create or replace trigger mail_outbox_inquiry after update of status on public.mail_outbox
  for each row when (new.status = '보냄' and old.status is distinct from '보냄') execute function private.inquiry_mail_sent();

-- 사람이 실제로 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('inquiry-reply', '홈페이지', 'PC · 휴대폰', '문의 담당', '문의에서 ''답장 쓰기''로 보내면 기다리는 줄이 바로 사라지는지',
   E'영업 화면의 웹 문의함에서 새 문의를 엽니다.\n''답장 쓰기''를 누르고 이미 적어 준 것을 다시 묻지 않는지 봅니다.\n글을 고쳐 보냅니다.\n홈의 ''나를 기다리는 것''과 그 문의의 프로젝트를 봅니다.',
   '문의가 응대 완료로 바뀌고 기다리는 줄이 사라집니다. 프로젝트에 거래처와 담당자가 이어져 있습니다.', '/sales', '2026-12-31', 1452)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
