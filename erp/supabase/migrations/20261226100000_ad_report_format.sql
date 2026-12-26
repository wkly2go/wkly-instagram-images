-- 광고 보고서 쓰기 규칙 (2026-12-26 대표 '텍스트 이렇게 가독성 떨어지개 보고하지마 규칙이니깐 저장하고 절대 동일한 실수하지마' · '아트리어와 더위클리 구분해')
-- 이 표에는 여러 작업 세션이 바로 쓰므로, 문서로만 적지 않고 저장할 때 막는다. 막힌 쪽은 아래 안내를 읽고 고쳐서 다시 넣으면 된다.
-- 이미 있는 보고서는 그대로 둔다(고친 칸만 본다).
create or replace function private.ad_report_format()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_lines text[];
  v_line text;
  v_hint text := '요약은 한 줄에 한 가지, 6줄 이하, 한 줄 90자 이하로 "결과: … / 문제: … / 조치: … / 결정: … / 남은 일: …" 처럼 줄을 바꿔 쓴다. 지난 보고서 뒤에 [날짜 …] 로 덧붙이지 말고 오늘 날짜로 새 보고서를 쓴다. 자세한 내용은 본문에 소제목 · 짧은 목록 · 표로. 금액은 숫자와 콤마만.';
begin
  if new.kind = '일일 보고' and (tg_op = 'INSERT' or new.title is distinct from old.title)
     and new.title ~* '아트리어|ARTERIOR' and new.title ~* '더위클리|WKLY' then
    raise exception '더위클리와 아트리어는 보고서를 따로 씁니다.' using errcode = '22023', hint = '제목을 "더위클리 …" 와 "아트리어 …" 로 나눠 두 건으로 저장한다. 숫자도 합치지 않는다.';
  end if;
  if tg_op = 'INSERT' or new.summary is distinct from old.summary then
    v_lines := array(select btrim(l) from regexp_split_to_table(coalesce(new.summary, ''), E'\n') l where btrim(l) <> '');
    if cardinality(v_lines) > 6 or exists (select 1 from unnest(v_lines) l where length(l) > 90) then
      raise exception '요약이 읽기 어렵습니다 (6줄 이하 · 한 줄 90자 이하).' using errcode = '22023', hint = v_hint;
    end if;
  end if;
  if tg_op = 'INSERT' or new.body is distinct from old.body then
    select l into v_line from regexp_split_to_table(coalesce(new.body, ''), E'\n') l
      where length(l) > 200 and btrim(l) !~ '^\|'
        and (tg_op = 'INSERT' or strpos(coalesce(old.body, ''), l) = 0) limit 1;
    if v_line is not null then
      raise exception '본문에 200자가 넘는 줄이 있습니다: %…', left(v_line, 40) using errcode = '22023', hint = v_hint;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.ad_report_format() from public, anon, authenticated;
drop trigger if exists ad_reports_format on public.ad_reports;
create trigger ad_reports_format before insert or update on public.ad_reports
  for each row execute function private.ad_report_format();

comment on column public.ad_reports.summary is '한 줄에 한 가지 · 6줄 이하 · 한 줄 90자 이하. "결과: …" 처럼 이름을 붙임. 더위클리와 아트리어는 보고서를 따로 씀 (2026-12-26)';
