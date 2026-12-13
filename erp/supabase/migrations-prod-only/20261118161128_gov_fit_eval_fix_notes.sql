create or replace function public.gov_fit_eval(p_title text, p_summary text, p_target text, p_target_detail text, p_biz_years text, p_region text, p_category text)
returns table (fit text, score int, note text)
language plpgsql stable security definer set search_path to '' as $$
declare
  s public.gov_settings;
  v_age numeric;
  v_max int;
  v_text text := coalesce(p_title,'') || ' ' || coalesce(p_summary,'') || ' ' || coalesce(p_target_detail,'');
  v_score int := 40;
  v_notes text[] := array[]::text[];
  v_hits text[];
  v_excl boolean := false;
begin
  select * into s from public.gov_settings where id = 1;
  v_age := ((now() at time zone 'Asia/Seoul')::date - s.founded) / 365.25;

  if nullif(btrim(p_region),'') is not null and p_region not like '%전국%' and p_region not like '%' || s.region || '%' then
    v_excl := true; v_notes := array_append(v_notes, '지역 제한: ' || p_region);
  end if;

  if nullif(btrim(p_biz_years),'') is not null then
    if p_biz_years like '%이상%' then
      null;
    else
      select max((m)[1]::int) into v_max from regexp_matches(p_biz_years, '(\d+)년미만', 'g') m;
      if v_max is null then
        if p_biz_years like '%예비창업%' then v_excl := true; v_notes := array_append(v_notes, '예비창업자 대상'::text); end if;
      elsif v_age >= v_max then
        v_excl := true; v_notes := array_append(v_notes, '업력 ' || v_max || '년 미만 대상');
      else
        v_notes := array_append(v_notes, '업력 조건 충족(' || v_max || '년 미만)');
      end if;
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

  if p_category like '%사업화%' or p_category like '%판로%' or p_category like '%해외%' then v_score := v_score + 10;
  elsif p_category like '%자금%' or p_category like '%융자%' then v_score := v_score + 8;
  elsif p_category like '%인력%' then v_score := v_score + 6;
  elsif p_category like '%시설%' or p_category like '%공간%' then v_score := v_score + 4;
  elsif p_category like '%행사%' or p_category like '%네트워크%' then v_score := v_score - 5;
  end if;

  v_score := greatest(0, least(100, v_score));
  fit := case when v_excl then '제외' when v_score >= 60 then '높음' when v_score >= 45 then '보통' else '낮음' end;
  score := case when v_excl then 0 else v_score end;
  note := nullif(array_to_string(v_notes, ' · '), '');
  return next;
end $$;;

