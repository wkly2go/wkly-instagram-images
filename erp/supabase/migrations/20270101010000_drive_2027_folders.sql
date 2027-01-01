-- 2027년 취재 자료 자리 (2027-01-01 대표 '2026년 자료들은 모두 모아서 2027년을 새로운 폴더에서 시작할 수 있도록' · 카드 '이 구조로 진행')
--  맥의 영상 처리기를 새 판(yearRoots)으로 바꾼 뒤에 적용할 것 — 먼저 적용하면 새 폴더에 올린 촬영본을 제작실이 못 본다
--  1) 인트라넷에서 올리는 취재 자료: #WKLY_2027 / 01. 취재 자료 / 📥 취재 자료 (인트라넷 올리기)  (되돌리기: 0073 의 폴더 id)
update public.app_settings set value = to_jsonb('1ZwGYwnV30ddtTUQlAjOGE4FZ6wCtZuO2'::text), updated_at = now() where key = 'field_upload_folder';

--  2) 촬영 요청 할 일에 적는 자리: 그해 폴더 이름까지
do $do$
declare d text := pg_get_functiondef('private.studio_request_text(date, date, text)'::regprocedure);
  was constant text := $w$'드라이브 폴더 이름 (팝업 아이템 / 그달 폴더 아래)'$w$;
begin
  if position(was in d) = 0 then raise exception 'studio_request_text 의 글이 바뀌어 있습니다.'; end if;
  execute replace(d, was, $n$'드라이브 폴더 이름 (#WKLY_' || to_char(p_week, 'YYYY') || ' / 01. 취재 자료 / 팝업 아이템 / 그달 폴더 아래)'$n$);
end $do$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('drive-status-folder', '드라이브', 'PC', '관리자', '프로젝트 상태를 바꾸면 드라이브 폴더도 옮겨지는지',
   E'프로젝트 하나를 열어 상태를 ''보류''로 바꿉니다.\n5분쯤 뒤 구글 드라이브의 올해 묶음을 엽니다.\n확인한 뒤 상태를 원래대로 되돌립니다.',
   '폴더가 ''AR0000 프로젝트-진행대기'' 안으로 옮겨지고, 되돌리면 묶음 바로 아래로 돌아옵니다.', '/projects', '2027-01-01', 1270)
on conflict (key) do update set title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
