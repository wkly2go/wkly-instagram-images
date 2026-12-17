-- '중소기업' 안의 '소기업', '중소벤처기업부' 안의 '벤처기업'이 인증 언급으로 잡히던 것 고침
update public.gov_companies set include_keywords = array_remove(array_remove(include_keywords, '벤처'), '혁신') where key = 'arterior';

create or replace function public.gov_fit_eval(p_company text, p_title text, p_summary text, p_target text, p_target_detail text, p_biz_years text, p_region text, p_category text, p_supervising text)
returns table (fit text, score int, note text)
language plpgsql stable security definer set search_path to '' as $$
declare
  s public.gov_companies;
  v_age numeric;
  v_max int;
  v_text text := coalesce(p_title,'') || ' ' || coalesce(p_summary,'') || ' ' || coalesce(p_target_detail,'');
  v_cert_text text;
  v_score int := 40;
  v_notes text[] := array[]::text[];
  v_hits text[];
  v_excl boolean := false;
begin
  select * into s from public.gov_companies where key = p_company;
  if not found then return; end if;
  v_age := ((now() at time zone 'Asia/Seoul')::date - s.founded) / 365.25;
  v_cert_text := regexp_replace(v_text, '중소벤처기업(부|진흥공단)|벤처기업부|벤처기업협회|중소기업', '', 'g');

  if nullif(btrim(p_region),'') is not null and p_region not like '%전국%' and p_region not like '%' || s.region || '%' then
    v_excl := true; v_notes := array_append(v_notes, '지역 제한: ' || p_region);
  end if;

  if nullif(btrim(p_biz_years),'') is not null and p_biz_years not like '%이상%' then
    select max((m)[1]::int) into v_max from regexp_matches(p_biz_years, '(\d+)년미만', 'g') m;
    if v_max is null then
      if p_biz_years like '%예비창업%' then v_excl := true; v_notes := array_append(v_notes, '예비창업자 대상'::text); end if;
    elsif v_age >= v_max then
      v_excl := true; v_notes := array_append(v_notes, '업력 ' || v_max || '년 미만 대상 (현재 ' || trunc(v_age, 1) || '년)');
    else
      v_notes := array_append(v_notes, '업력 조건 충족(' || v_max || '년 미만)');
    end if;
  end if;

  if nullif(btrim(p_target),'') is not null and p_target not like '%일반기업%' and p_target not like '%1인 창조기업%' then
    v_score := v_score - 25; v_notes := array_append(v_notes, '대상: ' || p_target);
  end if;

  select array_agg(k) into v_hits from unnest(s.include_keywords) k where v_text ilike '%' || k || '%';
  if v_hits is not null then
    v_score := v_score + least(36, 12 * cardinality(v_hits));
    v_notes := array_append(v_notes, '관심 분야: ' || array_to_string(v_hits[1:4], ', '));
  end if;
  v_hits := null;
  select array_agg(k) into v_hits from unnest(s.exclude_keywords) k where v_text ilike '%' || k || '%';
  if v_hits is not null then
    v_score := v_score - least(30, 15 * cardinality(v_hits));
    v_notes := array_append(v_notes, '타 업종 가능성: ' || array_to_string(v_hits[1:3], ', '));
  end if;

  -- 보유 인증이 공고에 언급되면 가점 (우대 · 자격 가능성). 소기업 · 출판사는 흔한 말이라 세지 않음
  v_hits := null;
  select array_agg(c) into v_hits from unnest(s.certifications) c
   where c not in ('출판사', '소기업')
     and v_cert_text ilike '%' || replace(replace(c, '산업디자인전문회사', '디자인전문회사'), '연구개발전담부서', '전담부서') || '%';
  if v_hits is not null then
    v_score := v_score + least(16, 8 * cardinality(v_hits));
    v_notes := array_append(v_notes, '보유 인증 언급: ' || array_to_string(v_hits, ', '));
  end if;

  if p_category like '%사업화%' or p_category like '%판로%' or p_category like '%해외%' or p_category like '%기술개발%' or p_category like '%R&D%' then v_score := v_score + 10;
  elsif p_category like '%자금%' or p_category like '%융자%' then v_score := v_score + 8;
  elsif p_category like '%인력%' then v_score := v_score + 6;
  elsif p_category like '%시설%' or p_category like '%공간%' then v_score := v_score + 4;
  elsif p_category like '%행사%' or p_category like '%네트워크%' then v_score := v_score - 5;
  end if;

  if p_title ~ '(수행기관|주관기관|운영기관|운영사|용역).{0,6}(모집|선정|공고)' then
    v_score := v_score - 25; v_notes := array_append(v_notes, '수행·주관기관 모집 공고'::text);
  elsif p_title ~ '(세미나|설명회|컨퍼런스|포럼|밋업|교육|강의|특강|스쿨|아카데미|웨비나|참가자|참관)' then
    v_score := v_score - 12; v_notes := array_append(v_notes, '행사·교육 성격'::text);
  end if;
  if p_supervising = '민간' then
    v_score := v_score - 8; v_notes := array_append(v_notes, '민간 주관'::text);
  elsif nullif(btrim(p_supervising),'') is not null then
    v_score := v_score + 6; v_notes := array_append(v_notes, p_supervising || ' 주관');
  end if;

  v_score := greatest(0, least(100, v_score));
  fit := case when v_excl then '제외' when v_score >= 60 then '높음' when v_score >= 45 then '보통' else '낮음' end;
  score := case when v_excl then 0 else v_score end;
  note := nullif(array_to_string(v_notes, ' · '), '');
  return next;
end $$;
revoke execute on function public.gov_fit_eval(text,text,text,text,text,text,text,text,text) from public, anon, authenticated;
select public.gov_rescore();;

