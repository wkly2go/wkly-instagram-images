-- 화이트보드 → '위클리 보드' (2026-12-26 대표 '위클리 보드로 변경') — 실사용 확인 목록의 글만. 결과(status)는 건드리지 않음
update public.usage_checks
   set area = replace(area, '화이트보드', '위클리 보드'),
       title = replace(title, '화이트보드', '위클리 보드'),
       steps = replace(steps, '화이트보드', '위클리 보드'),
       expect = replace(expect, '화이트보드', '위클리 보드')
 where area || title || steps || expect like '%화이트보드%';
