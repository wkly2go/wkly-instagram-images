update public.gov_settings set exclude_keywords = array_remove(exclude_keywords, '소재') where id = 1;

drop function public.gov_rescore();
drop function public.gov_fit_eval(text,text,text,text,text,text,text);

create function public.gov_fit_eval(p_title text, p_summary text, p_target text, p_target_detail text, p_biz_years text, p_region text, p_category text, p_supervising text)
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

  -- 공고 성격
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

create or replace function public.gov_sync_kstartup() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare pg int := 1; r jsonb; it jsonb; n int := 0; tot int := 0; f record;
begin
  loop
    r := public.public_data_get('B552735/kisedKstartupService01/getAnnouncementInformation01',
      jsonb_build_object('page', pg::text, 'perPage', '100', 'returnType', 'json', 'cond[rcrt_prgs_yn::EQ]', 'Y'), 'GOV_SYNC');
    exit when jsonb_typeof(r #> '{body,data}') is distinct from 'array';
    tot := coalesce((r #>> '{body,matchCount}')::int, 0);
    for it in select * from jsonb_array_elements(r #> '{body,data}') loop
      continue when nullif(it->>'pbanc_sn','') is null or nullif(it->>'biz_pbanc_nm','') is null;
      select * into f from public.gov_fit_eval(it->>'biz_pbanc_nm', it->>'pbanc_ctnt', it->>'aply_trgt', it->>'aply_trgt_ctnt', it->>'biz_enyy', it->>'supt_regin', it->>'supt_biz_clsfc', it->>'sprv_inst');
      insert into public.gov_programs (source, source_id, title, org, supervising, category, region, target, target_detail, biz_years, target_age,
          summary, support_content, exclude_detail, apply_start, apply_end, detail_url, apply_url, contact, fit, fit_score, fit_note, raw)
      values ('kstartup', it->>'pbanc_sn', it->>'biz_pbanc_nm', nullif(it->>'pbanc_ntrp_nm',''), nullif(it->>'sprv_inst',''), nullif(it->>'supt_biz_clsfc',''),
          nullif(it->>'supt_regin',''), nullif(it->>'aply_trgt',''), nullif(it->>'aply_trgt_ctnt',''), nullif(it->>'biz_enyy',''), nullif(it->>'biz_trgt_age',''),
          nullif(it->>'pbanc_ctnt',''), nullif(it->>'support_ctnt',''), nullif(it->>'aply_excl_trgt_ctnt',''),
          case when it->>'pbanc_rcpt_bgng_dt' ~ '^\d{8}$' then to_date(it->>'pbanc_rcpt_bgng_dt','YYYYMMDD') end,
          case when it->>'pbanc_rcpt_end_dt' ~ '^\d{8}$' then to_date(it->>'pbanc_rcpt_end_dt','YYYYMMDD') end,
          nullif(it->>'detl_pg_url',''), coalesce(nullif(it->>'biz_aply_url',''), nullif(it->>'aply_mthd_onli_rcpt_istc','')),
          nullif(btrim(coalesce(it->>'biz_prch_dprt_nm','') || ' ' || coalesce(it->>'prch_cnpl_no','')), ''),
          f.fit, f.score, f.note, it)
      on conflict (source, source_id) do update set title = excluded.title, org = excluded.org, supervising = excluded.supervising, category = excluded.category,
          region = excluded.region, target = excluded.target, target_detail = excluded.target_detail, biz_years = excluded.biz_years, target_age = excluded.target_age,
          summary = excluded.summary, support_content = excluded.support_content, exclude_detail = excluded.exclude_detail, apply_start = excluded.apply_start,
          apply_end = excluded.apply_end, detail_url = excluded.detail_url, apply_url = excluded.apply_url, contact = excluded.contact,
          fit = excluded.fit, fit_score = excluded.fit_score, fit_note = excluded.fit_note, raw = excluded.raw;
      n := n + 1;
    end loop;
    exit when pg * 100 >= tot or pg >= 8;
    pg := pg + 1;
  end loop;
  update public.gov_programs set status = '마감' where apply_end < (now() at time zone 'Asia/Seoul')::date and status in ('신규','검토 중');
  return jsonb_build_object('upserted', n, 'open_total', tot);
end $$;

create function public.gov_rescore() returns int
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  update public.gov_programs g set fit = f.fit, fit_score = f.score, fit_note = f.note
    from (select p.id, e.fit, e.score, e.note from public.gov_programs p,
          lateral public.gov_fit_eval(p.title, p.summary, p.target, p.target_detail, p.biz_years, p.region, p.category, p.supervising) e
          where p.status <> '마감') f
   where g.id = f.id;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function public.gov_rescore() from public, anon, authenticated;
revoke execute on function public.gov_fit_eval(text,text,text,text,text,text,text,text) from public, anon, authenticated;
revoke execute on function public.gov_sync_kstartup() from public, anon, authenticated;

select public.gov_rescore();

-- 매일 06:35(KST) 수집, 평일 08:40(KST) 알림
select cron.schedule('gov_sync_kstartup', '35 21 * * *', 'select public.gov_sync_kstartup()');
select cron.schedule('gov_daily_alert', '40 23 * * 0-4', 'select public.gov_daily_alert()');;

