-- 7가지 개선을 검토하다 찾은 운영 오류 네 가지 (2026-12-30 대표 지시 '위늬 7가지 모두 개발해' 가운데 7번 '반복 오류와 느린 작업 정리')
--  1 · 2 · 3) 알림 종류에 없는 이름('영업 자동화' · 'system')으로 알림을 넣어 표가 거절하던 세 함수:
--     Instagram DM 으로 개인정보 삭제 요청이 오면 그 묶음의 DM 받기가 통째로 실패하고, 영업 자동화 · 인스타그램 토큰 실패 알림도 가지 않았음 → '시스템'
--  4) 영업 '실행 묶음 준비'가 12/13 부터 돌지 않던 것: 정각에서 2분 안에만 시작하게 되어 있는데 실행이 2분째에 시작함 → 5분 (준비만 하고 보내지 않음)
--  그리고 09:00 '미수금 N건' 알림을 뺌: 10분 뒤 '받을 돈' 알림과 겹치고 두 회사 금액을 더해 적고 있었음
do $do$
declare x record; d text; n text;
begin
  for x in select * from (values ('public.sales_dm_receive(jsonb)', $$p.id,'영업 자동화'$$, $$p.id,'시스템'$$), ('private.sales_ops_check()', $$p.id,'영업 자동화'$$, $$p.id,'시스템'$$),
                                 ('private.instagram_token_refresh()', $$p.id, 'system'$$, $$p.id, '시스템'$$)) v(f, a, b)
  loop
    d := pg_get_functiondef(x.f::regprocedure);
    n := replace(d, x.a, x.b);
    if n = d and position(x.b in d) = 0 then raise exception '%: 고칠 글을 찾지 못했습니다', x.f; end if;
    if n <> d then execute n; end if;
  end loop;

  d := pg_get_functiondef('public.daily_digest()'::regprocedure);
  if position('미수금' in d) > 0 then
    n := regexp_replace(d, '\n    if v_recv_n > 0 then.*?\n    end if;\n(?=  end loop;)', '');
    if position('미수금' in n) > 0 or position('지급 예정' in n) = 0 or position('오늘 확인할 할 일' in n) = 0 then raise exception 'daily_digest: 고칠 글을 찾지 못했습니다'; end if;
    execute n;
  end if;
end $do$;

update private.sales_ops_steps set grace_min = 5 where step = 'execution_material' and grace_min < 5;
