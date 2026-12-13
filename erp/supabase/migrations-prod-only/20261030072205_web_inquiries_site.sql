alter table public.web_inquiries add column if not exists site text not null default 'TW' check (site in ('TW','AR'));
comment on column public.web_inquiries.site is 'TW=더위클리(thewklyn.com), AR=아트리어(arteriors.co.kr)';
alter table public.web_inquiries add column if not exists site_name text generated always as (case site when 'AR' then '아트리어' else '더위클리' end) stored;
create index if not exists web_inquiries_site_idx on public.web_inquiries(site, submitted_at desc);

create or replace function public.web_intake(p_token text, p_table text, p_row jsonb)
returns text language plpgsql security definer set search_path = public, private, extensions as $$
declare
  v_kind text; v_brand text; v_phone text; v_title text; v_cat text; v_org text; v_detail text; v_nl boolean; v_email text;
  v_site text := case when upper(coalesce(p_row->>'site','')) = 'AR' then 'AR' else 'TW' end;
  v_test boolean; v_new boolean; v_id uuid; f jsonb;
  v_owner uuid := 'd6ec347b-766a-427d-9aae-7957e830797f';
  v_crm uuid := '7888cc63-113c-4689-833e-5bc54c96c6d2';
  v_label text;
begin
  if encode(digest(coalesce(p_token,''),'sha256'),'hex') <> (select v from private.intake_config where k='web_intake_token_sha256') then
    raise exception 'unauthorized';
  end if;
  v_email := p_row->>'email';
  if p_table in ('wkly_inquiries','imweb_inquiry') then
    f := coalesce(p_row->'fields','{}'::jsonb);
    v_kind := '문의'; v_title := coalesce(nullif(p_row->>'form_name',''), nullif(p_row->>'form',''), '문의');
    select value into v_email from jsonb_each_text(f) where key like '%메일%' or lower(key) like '%email%' limit 1;
    v_email := lower(coalesce(v_email, p_row->>'email'));
    select value into v_brand from jsonb_each_text(f) where key ~ '(브랜드|회사|업체|기업|성함|이름|담당자)' order by (key ~ '(브랜드|회사|업체|기업)') desc limit 1;
    select value into v_phone from jsonb_each_text(f) where key ~ '(연락처|전화|휴대폰)' limit 1;
    select value into v_cat from jsonb_each_text(f) where key ~ '(문의 유형|유형|분류|광고 문의|프로젝트 종류|구분)' and key !~ '내용' limit 1;
    select value into v_detail from jsonb_each_text(f) where key ~ '(내용|문의사항|요청|메시지|상세)' order by length(value) desc limit 1;
  elsif p_table = 'wkly_report_requests' then
    v_kind := '리포트 신청'; v_title := '리포트 ' || coalesce(p_row->>'report','');
    v_brand := p_row->>'brand'; v_phone := p_row->>'phone'; v_cat := p_row->>'purpose';
    v_org := p_row->>'org_type'; v_detail := p_row->>'purpose_etc'; v_nl := (p_row->>'newsletter')::boolean;
  elsif p_table = 'wkly_subscribers' then
    v_kind := '구독'; v_title := '뉴스레터 구독 (' || coalesce(p_row->>'source','') || ')';
    v_cat := p_row->>'status'; v_nl := (p_row->>'status') = '구독';
  else
    raise exception 'unknown table';
  end if;
  v_test := coalesce(v_email,'') ilike '%@example.com' or coalesce(v_brand,'') like '%테스트%' or coalesce(v_detail,'') like '[테스트]%';

  insert into web_inquiries as w (site, source_table, source_id, kind, submitted_at, email, brand, phone, title, category, org_type, detail,
     newsletter, utm_source, utm_medium, utm_campaign, is_test, raw, assignee)
  values (v_site, p_table, coalesce(p_row->>'id', gen_random_uuid()::text), v_kind, coalesce((p_row->>'created_at')::timestamptz, now()),
     v_email, v_brand, v_phone, v_title, v_cat, v_org, v_detail,
     v_nl, p_row->>'utm_source', p_row->>'utm_medium', p_row->>'utm_campaign', v_test, p_row, v_crm)
  on conflict (source_table, source_id) do update set
     email = excluded.email, brand = excluded.brand, phone = excluded.phone, title = excluded.title, category = excluded.category,
     org_type = excluded.org_type, detail = excluded.detail, newsletter = excluded.newsletter, raw = excluded.raw, updated_at = now()
  returning id, (xmax = 0) into v_id, v_new;

  v_label := case v_site when 'AR' then '[아트리어]' else '[더위클리]' end;
  if v_new and not v_test and v_kind <> '구독' and coalesce((p_row->>'_backfill')::boolean,false) = false then
    insert into notifications(user_id, kind, title, body)
    select u, '알람', v_label || ' 홈페이지 새 ' || v_kind || ': ' || coalesce(v_email, v_brand, ''),
           coalesce(v_title,'') || coalesce(' · ' || v_cat,'') || ' — 인트라넷 홈페이지 접수에 저장됨'
    from unnest(array[v_owner, v_crm]) u;
  end if;
  return v_id::text;
end $$;
revoke all on function public.web_intake(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.web_intake(text,text,jsonb) to service_role;;

