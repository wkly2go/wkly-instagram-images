-- 2026-12-19 수파베이스 오류 점검: agent_submit 은 리서치 구분 '기타'를 받는데 자료실(research_items_normalize)은 '기타'를 금지해
-- 트렌드 · 인테리어 리서치 AI 의 저장이 400 으로 거절되던 것. 받는 구분을 자료실이 받는 것으로 맞춤(기타 빼고 시장조사 · 콘텐츠 소재 더함 · 기본값 시장조사).
-- 운영에는 같은 날 함수 본문의 세 줄만 바꿔 적용함(아래와 같음 · DROP 없음). 에이전트 지시문의 '기타'도 '시장조사'로 바꿈(운영 DB api_agents).
do $$
declare d text := pg_get_functiondef('public.agent_submit(text,text,jsonb)'::regprocedure);
begin
  if position('''인터뷰'', ''기타'')' in d) = 0 then return; end if;
  d := replace(d, $a$if v_value not in ('팝업', '브랜드', '트렌드', '경쟁사', '인터뷰', '기타') then$a$,
                  $a$if v_value not in ('팝업', '브랜드', '트렌드', '경쟁사', '인터뷰', '시장조사', '콘텐츠 소재') then$a$);
  d := replace(d, $a$payload.kind 는 팝업, 브랜드, 트렌드, 경쟁사, 인터뷰, 기타 중 하나여야 합니다$a$,
                  $a$payload.kind 는 팝업, 브랜드, 트렌드, 경쟁사, 인터뷰, 시장조사, 콘텐츠 소재 중 하나여야 합니다 (기타는 자료실이 받지 않음)$a$);
  d := replace(d, $a$coalesce(public.payload_text(p_payload, 'kind', 20), '기타')$a$, $a$coalesce(public.payload_text(p_payload, 'kind', 20), '시장조사')$a$);
  execute d;
end $$;
