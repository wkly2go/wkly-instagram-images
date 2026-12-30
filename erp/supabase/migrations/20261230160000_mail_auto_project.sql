-- 메일 → 프로젝트 → 드라이브 자동 (2026-12-30 대표 '자동으로 메일을 프로젝트에 가져오고 인트라넷과 구글 드라이브 연동을 시켜')
-- 잰 것: 낱말 하나만 같아도 붙던 규칙 때문에 '인터뷰' · '오프라인' 같은 말로 엉뚱한 프로젝트에 붙은 메일이 수백 통이고, 정작 프로젝트 메일은 안 붙어 있었음.
-- 바꾼 것
--  ① 붙이는 근거를 한 함수(private.mail_decide)로: 연번 → 같은 대화 → 사람이 붙인 것과 같은 양식 제목 → 제목 · 첨부 이름(의뢰처 이름, 또는 드문 낱말 두 개 넘게) → 사람이 정한 상대 → 거래처 · 문의 주소
--     둘 넘게 맞으면 붙이지 않고 후보(link_maybe)로 남김 · 알림 · 광고 · 영수증 · 취재 요청 · 영업 제안 · 개인 메일은 붙이지 않음
--  ② 왜 붙었는지(link_how · link_why)를 남김 · 사람이 떼거나 붙인 것(mail_project_overrides)이 늘 이김
--  ③ 15분마다 안 붙은 메일을 조금씩 다시 봄(새 프로젝트 · 새 거래처가 생기면 지난 메일도 붙음)
--  ④ 붙은 메일의 첨부는 프로젝트 드라이브 폴더 '01.협의자료/01.수신'에 사본 하나씩(drive-auto-save 가 10분마다 · 새 파일만)
-- 메일 본문은 지금처럼 미리보기만 둠.

-- ------------------------------------------------------------------ 칸과 표
alter table public.mail_index add column if not exists link_how text;
alter table public.mail_index add column if not exists link_why text;
alter table public.mail_index add column if not exists link_maybe uuid[] not null default '{}';
alter table public.mail_index add column if not exists link_at timestamptz;
comment on column public.mail_index.link_how is '프로젝트에 붙은 근거: person · code · thread · name · rule · same · contact · form / skip = 프로젝트 메일이 아님';
create index if not exists mail_index_other on public.mail_index (private.mail_other(from_addr, to_addr));
-- 색인에 쓴 함수는 메일을 넣는 쪽(서버 함수 = service_role)의 권한으로 불림 — 이 권한이 없으면 메일 가져오기가 모두 'permission denied' 로 멈춤
grant execute on function private.mail_other(text, text) to authenticated, service_role;
create index if not exists mail_index_recheck on public.mail_index (link_at nulls first) where cardinality(project_ids) = 0;

-- 프로젝트 이름 낱말과 드문 정도(그 말을 제목에 쓴 상대가 적을수록 큼)
create table if not exists private.mail_words (
  project_id uuid not null references public.projects (id) on delete cascade,
  word text not null, weight numeric not null,
  strong boolean not null default false, -- 의뢰처 이름이거나 이 프로젝트에만 있는 말
  client boolean not null default false, -- 그중 의뢰처 이름(보낸 사람 이름 · 미리보기에서도 찾음)
  primary key (project_id, word)
);
-- 상대 주소 → 프로젝트 (홈페이지 문의 · 거래처 · 프로젝트 연락처 · 세금계산서 · 결제 업체)
create table if not exists private.mail_people (
  addr text not null, project_id uuid not null references public.projects (id) on delete cascade, src text not null,
  primary key (addr, project_id)
);
-- 사람이 붙인 메일의 제목 양식 → 프로젝트
create table if not exists private.mail_forms (form text primary key, project_id uuid not null references public.projects (id) on delete cascade);
-- 메일 첨부 → 프로젝트 폴더 사본 (한 파일 · 한 프로젝트에 한 번)
create table if not exists public.mail_file_drive (
  mail_file_id uuid not null references public.mail_files (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  file_id text, tries integer not null default 0, last_error text, updated_at timestamptz not null default now(),
  primary key (mail_file_id, project_id)
);
alter table private.mail_words enable row level security;
alter table private.mail_people enable row level security;
alter table private.mail_forms enable row level security;
alter table public.mail_file_drive enable row level security;
revoke all on private.mail_words, private.mail_people, private.mail_forms from public, anon, authenticated;
revoke all on public.mail_file_drive from public, anon, authenticated;
grant select, insert, update on public.mail_file_drive to service_role;

-- ------------------------------------------------------------------ 작은 규칙
create or replace function private.mail_free_domain(p_domain text)
returns boolean language sql immutable set search_path to '' as $$
  select coalesce(p_domain, '') = '' or p_domain ~ '^(gmail|googlemail|naver|hanmail|daum|kakao|nate|hotmail|outlook|live|icloud|me|yahoo|qq|163|proton|protonmail)\.|(^|\.)(korea\.kr|go\.kr)$'
$$;

-- 답장 머리말을 뗀 제목
create or replace function private.mail_bare(p_subject text)
returns text language sql immutable set search_path to '' as $$
  select lower(btrim(regexp_replace(coalesce(p_subject, ''), '^(\s*(\[(re|fw|fwd)\]|(re|fw|fwd|회신|답장|전달)\s*[:：])\s*)+', '', 'i')))
$$;

-- 양식 제목: 이름(따옴표) · 숫자 · 빈칸을 지우고 괄호 안은 마지막 말만 — '… 협업 제안의 건(사진 크루)' = '… 협업 제안의 건(음료 크루)'
create or replace function private.mail_form(p_subject text)
returns text language sql immutable set search_path to '' as $$
  select regexp_replace(regexp_replace(regexp_replace(regexp_replace(private.mail_bare(p_subject), '^(\[[^\]]*\]\s*((re|fw|fwd)\s*:\s*)*)+', ''),
    '[''"‘’“”「『][^''"‘’“”」』]*[''"‘’“”」』]', '', 'g'), '\((?:[^()]*\s)?([^()\s]+)\)', '(\1)', 'g'), '[\s0-9]+', '', 'g')
$$;

-- 우리 · 개인 주소 (팀원 계정 · 내부 주소 설정 · 대표 개인 계정)
create or replace function private.mail_own(p_addr text)
returns boolean language sql stable security definer set search_path to '' as $$
  select p_addr like '%@thewklyn.com' or p_addr like '%@arteriors.co.kr'
    or exists (select 1 from public.app_settings s where s.key = 'sales_internal_emails' and jsonb_typeof(s.value) = 'array' and s.value ? p_addr)
    or exists (select 1 from public.profiles p where lower(p.email) = p_addr)
    or exists (select 1 from private.personal_accounts a where lower(a.email) = p_addr)
$$;

-- 프로젝트에 붙이지 않는 메일의 종류 (null = 붙일 수 있음)
create or replace function private.mail_kind(p_other text, p_subject text)
returns text language sql stable security definer set search_path to '' as $$
  select case
    when p_other not like '%@thewklyn.com' and private.mail_own(p_other) then '개인'
    when p_other not like '%@thewklyn.com' and (not private.mail_is_trade(p_other)
      or p_other ~ '^(notify|noti|alarm|news|letter|updates?|announcements?|community|onboarding|security|no_reply|opendata|service-mail|bill|accounts|communication|datalabnews|[a-z-]*events)@'
      or p_other ~ '[@.](figma\.com|notion\.com|buffer\.com|buffermail\.com|metricool\.com|kcp\.co\.kr|tosspayments\.com|popbill\.com|makebill\.com|stibee\.com|openai\.com|lenovo\.com|bitly\.com|channel\.io|heygen\.com|genspark\.ai|firecrawl\.dev|trimble\.com|instagram\.com|google\.com)$'
      or coalesce(p_subject, '') ~ '(새 문의 ·|문의에 새 응답|새 글 알림)') then '알림'
    when coalesce(p_subject, '') ~* '^\s*((re|fw|fwd)\s*:\s*)*[\(\[]\s*광고\s*[\)\]]' then '광고'
    when coalesce(p_subject, '') ~* '(전자세금계산서|세금계산서 발행\[|결제 ?내역|결제취소|영수증|receipt|invoice from|인보이스)' then '영수증'
    when coalesce(p_subject, '') ~ '(서면 ?인터뷰|인터뷰지|인터뷰 ?(인스타그램 ?)?(피드|콘텐츠|요청)|이미지 사용|촬영 협조|큐레이션 콘텐츠|게시 허락)' then '취재 요청'
    when coalesce(p_subject, '') ~ '기획부터 시공' then '영업 제안'
  end
$$;

-- 연번의 달보다 45일 넘게 앞선 메일은 그 프로젝트의 메일일 수 없음 (주소만 보고 붙일 때)
create or replace function private.mail_in_time(p_code text, p_sent timestamptz)
returns boolean language sql immutable set search_path to '' as $$
  select p_sent is null or coalesce(p_code, '') !~ '^[A-Z]{2}[0-9]{2}(0[1-9]|1[0-2])-' or p_sent >= make_timestamptz(2000 + substr(p_code, 3, 2)::int, substr(p_code, 5, 2)::int, 1, 0, 0, 0, 'Asia/Seoul') - interval '45 days'
$$;

-- 주소만 보고 붙일 때: 그 상대의 프로젝트가 끝난 것까지 통틀어 하나뿐이고 살아 있을 때만 · 제목의 낱말이 다른 프로젝트를 가리키면(p_text) 붙이지 않음
create or replace function private.mail_one_open(p_ids uuid[], p_text uuid[], p_sent timestamptz)
returns uuid language sql stable security definer set search_path to '' as $$
  select (array_agg(p.id))[1] from public.projects p where p.id = any (p_ids) and private.mail_in_time(p.code, p_sent)
  having count(*) = 1 and min(p.name) !~ '인터뷰 광고 문의$' -- 광고 문의를 넣은 회사가 다른 일로 보낸 메일은 후보로만
     and min(p.status) in ('진행', '문의', '제안 · 견적', '견적 제출', '상담협의', 'NIC') and coalesce(p_text, '{}') <@ array_agg(p.id)
$$;

-- ------------------------------------------------------------------ 낱말 · 주소 · 양식 다시 모으기 (한 시간에 한 번 · mail_link_threads 가 부름)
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
    union select private.mail_form(m.subject), r.project_id, r.addr
      from public.mail_sender_rules r join public.mail_index m on private.mail_other(m.from_addr, m.to_addr) = r.addr join public.projects p on p.id = r.project_id
     where r.action = 'project' and p.status in ('진행', '문의', '제안 · 견적', '견적 제출', '상담협의')
  ) z where length(z.form) >= 14 group by z.form having count(distinct z.pid) = 1 and count(distinct z.who) >= 2;
  insert into public.app_settings (key, value, updated_at) values ('mail_link_words', jsonb_build_object('at', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

-- ------------------------------------------------------------------ 한 통을 어느 프로젝트에 붙일지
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
  v_ids := coalesce((select array_agg(distinct o.project_id) from public.mail_index m join public.mail_project_overrides o on o.mail_id = m.id and o.action = 'add' where private.mail_other(m.from_addr, m.to_addr) = v_other and o.project_id <> all (v_offs)), '{}');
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

-- ------------------------------------------------------------------ 메일이 들어오거나 제목 칸을 다시 적으면 정하기 (운영 정의 2026-12-30 바탕)
create or replace function private.mail_link()
returns trigger language plpgsql security definer set search_path to '' as $$
declare
  v_other text := case when new.from_addr ilike '%@thewklyn.com' then new.to_addr else new.from_addr end;
  d record;
begin
  new.contact_id := null; new.client_id := null;
  if v_other is not null then
    select c.id, c.client_id into new.contact_id, new.client_id from public.contacts c where lower(c.email) = lower(v_other) limit 1;
    if new.client_id is null then
      select k.id into new.client_id from public.clients k where lower(k.email) = lower(v_other) limit 1;
    end if;
  end if;
  select * into d from private.mail_decide(new.id, new.thread_id, new.from_addr, new.from_name, new.to_addr, new.subject, new.snippet, new.attachments, new.sent_at);
  new.project_ids := private.mail_apply_overrides(new.id, d.pids);
  new.link_how := d.how; new.link_why := d.why; new.link_at := now();
  -- 손으로 고친 메일은 사람이 정한 것으로 적음
  if exists (select 1 from public.mail_project_overrides o where o.mail_id = new.id and o.action = 'add') then new.link_how := 'person'; new.link_why := null;
  elsif cardinality(new.project_ids) = 0 and d.how is distinct from 'skip' then new.link_how := null; new.link_why := null; end if;
  new.link_maybe := case when cardinality(new.project_ids) > 0 then '{}' else coalesce(d.maybe, '{}') end;
  return new;
end $$;

-- 15분마다(이미 있는 예약 wkly_mail_link_threads): 안 붙은 메일을 오래 안 본 것부터 다시 봄
create or replace function private.mail_link_threads()
returns integer language plpgsql security definer set search_path to '' as $$
declare n integer;
begin
  if coalesce((select (s.value->>'at')::timestamptz from public.app_settings s where s.key = 'mail_link_words'), '-infinity') < now() - interval '1 hour' then
    perform private.mail_link_refresh();
  end if;
  update public.mail_index m set subject = m.subject
   where m.id in (select u.id from public.mail_index u
                   where cardinality(u.project_ids) = 0 and u.link_how is distinct from 'skip' and u.sent_at > now() - interval '120 days'
                   order by u.link_at nulls first, u.sent_at desc limit 200);
  select count(*) into n from public.mail_index where link_at = now() and cardinality(project_ids) > 0;
  -- 첨부를 받는 사이에 메일의 연결이 바뀐 것 맞추기
  update public.mail_files f set project_ids = m.project_ids from public.mail_index m
   where f.mail_id = m.id and f.source = 'mail' and f.project_ids is distinct from m.project_ids;
  return n;
end $$;

-- 메일의 프로젝트가 바뀌면 그 메일의 첨부도 같은 프로젝트 화면에
create or replace function private.mail_files_follow()
returns trigger language plpgsql security definer set search_path to '' as $$
begin
  update public.mail_files set project_ids = new.project_ids where mail_id = new.id and source = 'mail' and project_ids is distinct from new.project_ids;
  return null;
end $$;
drop trigger if exists mail_files_follow on public.mail_index;
create trigger mail_files_follow after update on public.mail_index for each row
  when (old.project_ids is distinct from new.project_ids) execute function private.mail_files_follow();

-- 사람이 붙이고 떼기 (운영 정의 바탕 — 근거 칸만 더함)
create or replace function public.mail_project_set(p_mail text, p_project uuid, p_on boolean, p_thread boolean default true)
returns integer language plpgsql security definer set search_path to '' as $$
declare v_thread text; v_n integer := 0; v_ids uuid[]; r record;
begin
  if not public.is_active_member() then raise exception '팀원만 고칠 수 있습니다.' using errcode = '42501'; end if;
  if not exists (select 1 from public.projects where id = p_project) then raise exception '프로젝트를 찾지 못했습니다.'; end if;
  select thread_id into v_thread from public.mail_index where id = p_mail;
  if not found then raise exception '메일을 찾지 못했습니다.'; end if;
  for r in select id, project_ids, link_how, link_why from public.mail_index
           where id = p_mail or (p_thread and v_thread is not null and thread_id = v_thread) loop
    insert into public.mail_project_overrides (mail_id, project_id, action)
    values (r.id, p_project, case when p_on then 'add' else 'remove' end)
    on conflict (mail_id, project_id) do update set action = excluded.action, created_by = auth.uid(), created_at = now();
    v_ids := private.mail_apply_overrides(r.id, r.project_ids);
    update public.mail_index set project_ids = v_ids, link_maybe = array_remove(link_maybe, p_project),
           link_how = case when p_on then 'person' when cardinality(v_ids) = 0 then null else r.link_how end,
           link_why = case when p_on or cardinality(v_ids) = 0 then null else r.link_why end
     where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.mail_project_set(text, uuid, boolean, boolean) from public, anon;
grant execute on function public.mail_project_set(text, uuid, boolean, boolean) to authenticated;

-- 안 붙은 메일 목록: 프로젝트 메일이 아닌 것(알림 · 광고 · 취재 요청 …)은 빼고, 후보 프로젝트를 함께 돌려줌
drop function if exists public.mail_unlinked_senders(integer);
create function public.mail_unlinked_senders(p_days integer default 90)
returns table (addr text, name text, n integer, n_all integer, last_at timestamptz, subjects text[], client_name text, suggest_project uuid, suggest_n integer, maybe uuid[])
language plpgsql stable security definer set search_path to '' as $$
declare v_days integer := least(greatest(coalesce(p_days, 90), 1), 3650);
begin
  if not public.is_active_member() then
    raise exception '팀원만 볼 수 있습니다.' using errcode = '42501';
  end if;
  return query
  with t as (
    select mi.sent_at, mi.subject, mi.from_name, mi.from_addr, mi.project_ids, mi.client_id, mi.link_maybe, o.other,
           cardinality(mi.project_ids) = 0 and mi.link_how is distinct from 'skip' as open
    from public.mail_index mi cross join lateral (select private.mail_other(mi.from_addr, mi.to_addr) as other) o
    where private.mail_is_trade(o.other)
  ), u as (
    select t.other,
           (count(*) filter (where t.open and t.sent_at > now() - make_interval(days => v_days)))::integer as cnt,
           (count(*) filter (where t.open))::integer as cnt_all,
           max(t.sent_at) filter (where t.open) as last_sent,
           (array_agg(t.from_name order by t.sent_at desc) filter (where t.from_addr = t.other and coalesce(btrim(t.from_name), '') <> ''))[1] as nm,
           (array_agg(left(coalesce(nullif(btrim(t.subject), ''), '(제목 없음)'), 80) order by t.sent_at desc) filter (where t.open))[1:8] as subj,
           (array_agg(t.client_id) filter (where t.client_id is not null))[1] as client
    from t group by t.other
  ), s as (
    select x.other, x.pid, x.c, row_number() over (partition by x.other order by x.c desc, x.pid) as rn
    from (select t.other, p.pid, count(*)::integer as c from t cross join lateral unnest(t.project_ids) as p(pid) group by t.other, p.pid) x
  ), g as (
    select z.other, (array_agg(z.pid order by z.c desc, z.pid))[1:3] as pids
    from (select t.other, q.pid, count(*) as c from t cross join lateral unnest(t.link_maybe) as q(pid) where t.open group by t.other, q.pid) z group by z.other
  )
  select u.other, u.nm, u.cnt, u.cnt_all, u.last_sent, u.subj, k.name, s.pid, s.c, coalesce(g.pids, '{}')
  from u
  left join public.clients k on k.id = u.client
  left join s on s.other = u.other and s.rn = 1
  left join g on g.other = u.other
  where u.cnt > 0
    and not exists (select 1 from public.mail_sender_rules r where r.addr = u.other and r.action in ('project', 'ignore'))
  order by u.cnt desc, u.last_sent desc
  limit 300;
end $$;
revoke all on function public.mail_unlinked_senders(integer) from public, anon;
grant execute on function public.mail_unlinked_senders(integer) to authenticated;

-- ------------------------------------------------------------------ 첨부 → 프로젝트 드라이브 폴더 (한 번에 몇 개씩 · 새 파일만)
-- 뺀 것: 청구서 · 세금계산서(수신방의 정해진 자리) · 메일을 받을 때 이미 같은 이름으로 넣은 바로가기 · 새 규칙으로 아직 안 본 메일(link_how 없음)
create or replace function public.mail_files_drive_queue(p_limit integer default 5)
returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(q), '[]'::jsonb) from (
    select f.id, p.id as project_id, p.drive_url, f.drive_file_id as file_id, f.mime,
           to_char(f.sent_at at time zone 'UTC', 'YYMMDD') || '_' || coalesce(f.vendor, '') || '_' || f.name as name, coalesce(d.tries, 0) as tries
      from public.mail_files f
      join public.mail_index m on m.id = f.mail_id
      cross join lateral unnest(m.project_ids) as x(pid)
      join public.projects p on p.id = x.pid
      left join public.mail_file_drive d on d.mail_file_id = f.id and d.project_id = p.id
     where f.source = 'mail' and f.drive_file_id is not null and f.kind not in ('청구서', '세금계산서')
       and m.link_how is not null and m.link_how <> 'skip' and p.drive_url like '%/folders/%'
       and f.created_at < now() - interval '1 hour'
       and d.file_id is null and (coalesce(d.tries, 0) < 5 or d.updated_at < now() - interval '1 day')
       -- 같은 파일(이름 · 크기)이 같은 프로젝트의 다른 메일에도 붙어 있으면 먼저 온 것 하나만 (서명 그림 · 다시 보낸 도면)
       and not exists (select 1 from public.mail_files g join public.mail_index n on n.id = g.mail_id
                        where g.source = 'mail' and g.name = f.name and g.size = f.size and g.id <> f.id and (g.sent_at, g.id) < (f.sent_at, f.id)
                          and g.kind not in ('청구서', '세금계산서') and n.link_how is distinct from 'skip' and p.id = any (n.project_ids))
       -- 맥에서 만든 폴더는 한글이 풀어쓴 꼴이라 normalize 로 견줌
       and not exists (select 1 from public.drive_index i where i.project_id = p.id and normalize(i.path, NFC) like '01.협의자료/01.수신%'
                        and not exists (select 1 from public.mail_file_drive c where c.file_id = i.id) -- 이름만 같은 다른 첨부(image0 등)는 우리가 넣은 것과 겹쳐도 넣음
                        and i.name = to_char(f.sent_at at time zone 'UTC', 'YYMMDD') || '_' || coalesce(f.vendor, '') || '_' || f.name)
     order by coalesce(d.tries, 0), f.sent_at desc
     limit least(greatest(coalesce(p_limit, 5), 1), 10)
  ) q
$$;
revoke all on function public.mail_files_drive_queue(integer) from public, anon, authenticated;
grant execute on function public.mail_files_drive_queue(integer) to service_role;

create or replace function private.drive_auto_save_tick()
returns bigint language plpgsql security definer set search_path to '' as $$
declare v_key text;
begin
  if jsonb_array_length(public.interview_files_drive_queue(1)) = 0
     and jsonb_array_length(public.board_images_drive_queue(1)) = 0
     and jsonb_array_length(public.company_docs_drive_queue(1)) = 0
     and jsonb_array_length(public.mail_files_drive_queue(1)) = 0 then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/drive-auto-save',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
end $$;

-- 지난 메일을 새 규칙으로 다시 맞추기 (한 번만 · 배포 뒤 사람이 부름): 자동으로 붙었던 것만 비우고(start) 오래된 것부터 나눠 다시 정함(step — 0 이 나올 때까지).
-- 앞의 연결은 private.mail_link_backup_20261230 에 남김 · 사람이 붙이고 뗀 것은 그대로.
create table if not exists private.mail_link_backup_20261230 (id text primary key, project_ids uuid[] not null, saved_at timestamptz not null default now());
alter table private.mail_link_backup_20261230 enable row level security;
revoke all on private.mail_link_backup_20261230 from public, anon, authenticated;
create or replace function private.mail_relink_start()
returns integer language plpgsql security definer set search_path to '' as $$
declare n integer;
begin
  if exists (select 1 from private.mail_link_backup_20261230) then raise exception '이미 한 번 비웠습니다. mail_relink_step 만 이어서 부르세요.'; end if;
  insert into private.mail_link_backup_20261230 (id, project_ids) select id, project_ids from public.mail_index;
  perform private.mail_link_refresh();
  update public.mail_index m set project_ids = private.mail_apply_overrides(m.id, '{}'), link_how = null, link_why = null, link_maybe = '{}', link_at = null;
  get diagnostics n = row_count;
  return n;
end $$;
create or replace function private.mail_relink_step(p_limit integer default 1000)
returns integer language plpgsql security definer set search_path to '' as $$
declare v_id text; n integer := 0;
begin
  for v_id in select m.id from public.mail_index m where m.link_at is null order by m.sent_at nulls first, m.id limit least(greatest(p_limit, 1), 3000) loop
    update public.mail_index set subject = subject where id = v_id;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke all on function private.mail_free_domain(text), private.mail_bare(text), private.mail_form(text), private.mail_own(text), private.mail_kind(text, text),
  private.mail_in_time(text, timestamptz), private.mail_one_open(uuid[], uuid[], timestamptz), private.mail_link_refresh(),
  private.mail_decide(text, text, text, text, text, text, text, text[], timestamptz), private.mail_files_follow(), private.mail_relink_start(), private.mail_relink_step(integer) from public, anon, authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('mail-auto-project', '알림 · 자동', 'PC', '누구나', '메일이 저절로 프로젝트에 붙고 첨부가 드라이브 폴더에 들어가는지', E'프로젝트 › 대화 모아 보기 › ''메일''에서 ''연결 고치기''를 누릅니다.\n메일마다 적힌 붙은 까닭을 보고, 틀린 것은 X 로 뗍니다.\n그 프로젝트 드라이브의 01.협의자료 › 01.수신 폴더를 엽니다.', '붙은 까닭이 맞고, 뗀 메일은 다시 붙지 않습니다. 메일 첨부가 01.수신 폴더에 한 번씩만 들어 있습니다.', '/projects', '2026-12-30', 486)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
