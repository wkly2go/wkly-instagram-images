-- 백링크 기사 품질 (2026-12-31 대표 '외부 백링크 기사 … 퀼리티 고도화')
-- 화면에서 사람이 고친 문구는 그대로 둔다(처음 넣은 문구일 때만 바꿈)
update public.backlink_rules set title = '끝난 팝업을 권하지 않기', body = '방문 안내 글에는 끝나는 날이 10일 넘게 남은 팝업만 쓴다. 사례를 분석하는 글에는 끝난 팝업도 쓰되 기간을 날짜로 적고 지난 일로 쓴다.'
  where key = 'ended' and body = '끝나는 날이 10일 넘게 남은 팝업만 고르고, 승인할 때 3일 안에 끝나는 곳이 있으면 막는다.';
update public.backlink_rules set body = '링크 글은 4~40자(영어 80자)의 이름 하나로 쓴다. 링크 글만 읽어도 무엇이 열리는지 알게 하고, 문장을 통째로 넣거나 ''여기'', ''더 보기''로 쓰지 않는다.'
  where key = 'anchor' and body like '링크 글만 읽어도 무엇이 열리는지 알게 쓴다.%';
update public.backlink_rules set body = '취재하지 않은 곳을 다녀온 것처럼 쓰지 않는다. 취재하지 않았다는 설명도 본문에 적지 않는다.'
  where key = 'not-visited' and body = '취재하지 않은 곳을 다녀온 것처럼 쓰지 않는다. 공개된 정보로 쓴 안내 글로 쓴다.';
insert into public.backlink_rules (key, sort, part, title, body, how, source_name, checked_on) values
  ('own-view', 131, '글', '기준 숫자의 근거', '한 사례의 숫자를 모두에게 맞는 기준처럼 쓰지 않고 사례 이름과 함께 적는다. 우리 글의 체크리스트와 해석에서 온 숫자는 더위클리의 제안이라고 밝힌다.', '자동 검사', '12월 견본 네 편 점검', '2026-12-31'),
  ('apart', 132, '글', '서로 다른 사례', '사례를 여럿 드는 글은 서로 다른 브랜드나 장소로 채운다. 한 매장의 두 구역을 두 사례로 세지 않는다.', '자동 검사', '12월 견본 네 편 점검', '2026-12-31'),
  ('once', 133, '글', '한 사실은 한 번', '앞 절에서 적은 사실을 뒤 절에서 말만 바꿔 다시 적지 않는다. 뒤 절에는 견준 결과나 새 조건을 적는다.', '자동 검사', '12월 견본 네 편 점검', '2026-12-31'),
  ('no-meta', 134, '글', '규칙과 자료를 말하지 않기', '자료에 없다, 취재 기록이 아니다 같은 작성 사정을 독자에게 말하지 않는다. 쓰기 어려워도 글 대신 거절하는 말을 내지 않는다.', '자동 검사', '12월 견본 네 편 점검', '2026-12-31'),
  ('space-why', 135, '글', '공간은 주제와 이어지게', '마지막에 소개하는 공간은 같은 동네이거나 글의 장면을 놓을 자리가 있는 곳으로 고르고, 어느 자리에 무엇을 놓을 수 있는지 적는다.', '자동 검사', '12월 견본 네 편 점검', '2026-12-31')
on conflict (key) do nothing;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('letter-autofill', '마케팅', 'PC', '검수자', '뉴스레터가 이번 주 글로 채워지는지',
   E'제작 › 홈페이지 › 뉴스레터를 엽니다.\n''이번 호 만들기''를 누르고 잠시 기다립니다.\n입구 · 동선 · 집기 · 철수의 제목과 글, 인터뷰 문답을 읽습니다.',
   '빈칸 없이 이번 주 홈페이지 글의 내용으로 채워지고, 문장이 중간에서 끊기지 않습니다.', '/review?m=letter', '2026-12-31', 1400)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
