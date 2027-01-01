-- 회사 네이버 메일함의 주소를 회사 메일 주소처럼 다루기 (2027-01-01 대표 '네이버 연결')
-- 네이버에서 '보낸' 메일은 보낸 사람이 우리라서, 그대로 두면 거래처 · 프로젝트를 받는 사람이 아니라 우리 주소로 찾는다.
-- 주소는 이 저장소에 적지 않고, 연결이 확인될 때 함수 naver-mail 이 적는 app_settings naver_mail_sync.account 에서 읽는다.
create or replace function private.mail_box(p_addr text)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(p_addr, '') <> '' and exists (select 1 from public.app_settings s where s.key = 'naver_mail_sync' and coalesce(s.value ->> 'account', '') <> ''
    and lower(btrim(p_addr)) = split_part(lower(btrim(s.value ->> 'account')), '@', 1) || '@naver.com')
$$;
revoke all on function private.mail_box(text) from public, anon, authenticated;

-- 운영의 함수를 읽어 그 줄만 바꾼다 (찾지 못하면 멈춤 · 두 번 적용해도 같음)
do $mig$
declare r record; d text; n text;
begin
  for r in select * from (values
    -- 우리 주소
    ('private.mail_own(text)', 'or exists (select 1 from private.personal_accounts a where lower(a.email) = p_addr)',
     'or exists (select 1 from private.personal_accounts a where lower(a.email) = p_addr)' || E'\n    or private.mail_box(p_addr)'),
    -- 회사 메일 ↔ 회사 네이버로 오간 것은 '개인'이 아님 (프로젝트 이름이 있으면 지금처럼 붙음)
    ('private.mail_kind(text,text)', 'and private.mail_own(p_other) then ''개인''', 'and private.mail_own(p_other) and not private.mail_box(p_other) then ''개인'''),
    -- 네이버에서 보낸 메일의 상대는 받는 사람
    ('private.mail_link()', 'case when new.from_addr ilike ''%@thewklyn.com'' then', 'case when new.from_addr ilike ''%@thewklyn.com'' or private.mail_box(new.from_addr) then'),
    ('private.mail_decide(text,text,text,text,text,text,text,text[],timestamptz)', 'private.mail_other(p_from, p_to)',
     'private.mail_other(case when private.mail_box(p_from) then ''@thewklyn.com'' else p_from end, p_to)')
  ) x(fn, old, new) loop
    d := pg_get_functiondef(r.fn::regprocedure);
    if position('private.mail_box(' in d) > 0 then continue; end if;
    n := replace(d, r.old, r.new);
    if n = d then raise exception '%: 바꿀 줄을 찾지 못했습니다', r.fn; end if;
    execute n;
  end loop;
end $mig$;
