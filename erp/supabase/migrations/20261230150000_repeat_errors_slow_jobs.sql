-- 되풀이되는 오류와 느린 예약 작업 줄이기 (2026-12-30 대표 '자동으로 메일을 프로젝트에 가져오고 인트라넷과 구글 드라이브 연동을 시켜' — 메일 · 드라이브 자동 작업 점검)
--  ① 문의 메일 추적(영업 자동 점검에서 가장 오래 걸리는 단계): 문의 주소와 보낸 메일을 하나하나 맞대던 것을
--     서로 다른 주소끼리 한 번씩만 견줌 — 고르는 메일 대화는 그대로
--  ② 실시간 감시에서 휴가 기록을 뺌: 듣는 화면이 없음 (표와 자료는 그대로)
--  ③ 확인 목록: 폐기한 열쇠로 1분마다 거절당하는 예전 맥북의 영상 처리기 끄기
-- 같은 대화의 메일 잇기(private.mail_link_threads)는 20261230160000 이 통째로 새로 정하므로 여기서 다루지 않음

-- ── ① ─────────────────────────────────────────────────────────────
do $$
declare d text := pg_get_functiondef('private.sales_inquiry_thread_tick(boolean)'::regprocedure); d2 text;
begin
  if position('hit as materialized' in d) > 0 then return; end if;
  d2 := replace(d, $a$    seed as (
      select i.id, m.thread_id
      from inq i join mm m on m.f = i.email$a$, $b$    hit as materialized (
      select e.email, o.t
      from (select distinct i.email from inq i) e
      join (select distinct m.t from mm m where m.is_out) o on position(e.email in o.t) > 0
    ),
    seed as (
      select i.id, m.thread_id
      from inq i join mm m on m.f = i.email$b$);
  d2 := replace(d2, $a$      from inq i join mm m on m.is_out and m.sent_at >= i.submitted_at - interval '2 hours' and position(i.email in m.t) > 0$a$,
    $b$      from hit h join inq i on i.email = h.email
      join mm m on m.t = h.t and m.is_out and m.sent_at >= i.submitted_at - interval '2 hours'$b$);
  if position('hit as materialized' in d2) = 0 or position('from hit h join inq i' in d2) = 0 then
    raise exception 'sales_inquiry_thread_tick: 바꿀 곳을 찾지 못했습니다';
  end if;
  execute d2;
end $$;

-- ── ② ─────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'leave_records') then
    alter publication supabase_realtime drop table public.leave_records;
  end if;
end $$;

-- ── ③ ─────────────────────────────────────────────────────────────
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('video-worker-old-mac', '콘텐츠 제작실', '맥', '대표', '예전 맥북의 영상 처리기 끄기',
   E'맥미니가 아니라 예전에 쓰던 맥북에서 ''터미널''을 엽니다.\nlaunchctl disable gui/$(id -u)/com.thewklyn.video-worker 를 붙여 넣고 엔터를 누릅니다.\nlaunchctl bootout gui/$(id -u)/com.thewklyn.video-worker 를 붙여 넣고 엔터를 누릅니다.\n맥미니에서는 하지 않습니다. 지금 영상은 맥미니가 만듭니다.',
   '맥북 터미널에 launchctl list | grep video-worker 를 넣으면 아무것도 나오지 않고, 릴스는 맥미니에서 그대로 만들어집니다.', '/review?m=video', '2026-12-30', 1348)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
