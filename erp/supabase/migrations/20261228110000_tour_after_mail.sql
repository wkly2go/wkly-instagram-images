-- 팝업순례는 먼저 올리고, 이미지 허락 메일은 올린 뒤에 보낸다 (2026-12-28 대표 '업로드 진행 후 허가 메일 보내는 걸로')
--  · 순례가 올라가면 그 게시물에 나온 팝업 가운데 아직 아무것도 묻지 않은 곳만, 게시 주소를 넣은 새 글로 '보낼 준비'가 된다
--  · 사흘 안에 순례로 올릴 팝업은 올라갈 때까지 글을 쓰지 않는다 · 보내기는 여전히 검수자가 '배포하기'를 누른 것만, 평일 10시
alter table public.popup_outreach add column if not exists after_on date; -- 이날 순례가 올라간 뒤에 글을 씀

-- 순례 자리에 나온 팝업. used 에는 일정표 slug 나 popups id 가 들어 있음
create or replace function private.outreach_tour_popups()
returns table (popup_id uuid, day date, status text, url text) language sql stable security definer set search_path = '' as $$
  select distinct on (p.id) p.id, s.day, s.status, u.url
    from public.auto_slots s
    join public.popups p on p.removed_at is null and (p.id::text = any (s.used)
      or exists (select 1 from public.auto_popups a where a.slug = any (s.used) and a.start_on = p.starts and private.popup_same(a.title) = private.popup_same(p.doc ->> 'title')))
    left join lateral (select r.url from public.reel_posts r where r.review_id = s.review_id and r.service = 'instagram' and r.status = '올림' and r.url like 'https://%' order by r.created_at desc limit 1) u on true
   where s.line = 'tour' and s.day between (now() at time zone 'Asia/Seoul')::date - 7 and (now() at time zone 'Asia/Seoul')::date + 3
     and (u.url is not null or s.status in ('확인 대기', '승인', '올리는 중') and s.day >= (now() at time zone 'Asia/Seoul')::date)
   order by p.id, (u.url is not null) desc, s.day desc
$$;

create or replace function private.outreach_tour()
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- 올라간 곳: 게시 주소를 적음. 이미 물었거나 답을 받은 곳은 건드리지 않음
  update public.popups p set links = p.links || jsonb_build_object('tour', t.url), updated_at = now()
    from private.outreach_tour_popups() t where t.popup_id = p.id and t.url is not null and p.permit = '요청 전' and not p.links ? 'tour';
  update public.popup_outreach o set after_on = null, subject = '', body = '', stage = case when o.stage = '보낼 차례' then '보낼 준비' else o.stage end, approved_by = null, approved_at = null, send_at = null,
      note = '팝업순례에 올린 곳입니다. 확인하고 배포하면 허락 메일이 나갑니다', updated_at = now()
    from public.popups p where p.id = o.popup_id and p.links ? 'tour' and o.sent_at is null and o.stage in ('주소 찾기', '보낼 준비', '보낼 차례', '주소 없음') and p.permit = '요청 전'
      and position(p.links ->> 'tour' in o.body) = 0 and (o.body <> '' or o.after_on is not null);
  -- 곧 올라갈 곳: 올라갈 때까지 기다림
  update public.popup_outreach o set after_on = t.day, subject = '', body = '', stage = case when o.stage = '보낼 차례' then '보낼 준비' else o.stage end, approved_by = null, approved_at = null, send_at = null, updated_at = now()
    from private.outreach_tour_popups() t join public.popups p on p.id = t.popup_id
   where o.popup_id = t.popup_id and t.url is null and not p.links ? 'tour' and o.sent_at is null and o.stage in ('주소 찾기', '보낼 준비', '보낼 차례', '주소 없음') and o.after_on is distinct from t.day;
  -- 순례에서 빠졌거나 올리지 못한 채 날이 지났으면 평소 글로
  update public.popup_outreach o set after_on = null, updated_at = now()
   where o.after_on is not null and not exists (select 1 from private.outreach_tour_popups() t where t.popup_id = o.popup_id and t.url is null);
end $$;
revoke all on function private.outreach_tour_popups(), private.outreach_tour() from public, anon, authenticated;

create or replace function public.outreach_seed()
returns integer language plpgsql security definer set search_path = '' as $$
declare v_today date := (now() at time zone 'Asia/Seoul')::date; v_n integer;
begin
  perform private.outreach_tour();
  insert into public.popup_outreach (popup_id, stage, email, hold_until, note)
    select p.id, case when p.permit = '요청함' then '답 기다림' when m.v = '' then '주소 찾기' else '보낼 준비' end, m.v,
      -- 12월 28일 10시에 사람이 승인한 메일이 따로 나가는 것과 겹치지 않게
      case when p.permit_note like '%12월 28일%' then date '2026-12-29' end,
      case when p.permit_note like '%12월 28일%' then '12월 28일 10시에 보내는 메일이 따로 있습니다' else '' end
    from public.popups p cross join lateral (select case when lower(btrim(p.doc ->> 'contact')) ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then lower(btrim(p.doc ->> 'contact')) else '' end v) m
    where p.removed_at is null and p.permit in ('요청 전', '요청함') and (p.ends >= v_today + 5 or p.links ? 'tour')
  on conflict (popup_id) do nothing;
  get diagnostics v_n = row_count;
  -- 그사이 사람이 직접 요청했으면 답만 읽고, 이미 정했으면 보내지 않음
  update public.popup_outreach o set stage = case when p.permit = '요청함' then '답 기다림' else '보류' end, email = case when o.email = '' then left(lower(btrim(p.doc ->> 'contact')), 254) else o.email end,
      note = case when p.permit = '요청함' then '' else '팝업 스케줄에서 이미 정했습니다' end, updated_at = now()
    from public.popups p where p.id = o.popup_id and o.sent_at is null and o.stage in ('주소 찾기', '보낼 준비', '보낼 차례', '주소 없음') and p.permit <> '요청 전';
  -- 확인받은 뒤 방문 희망일이 사흘 안으로 다가왔으면 날짜를 고쳐 다시 확인받음
  update public.popup_outreach set stage = '보낼 준비', subject = '', body = '', note = '방문 희망일이 가까워져 날짜를 다시 잡습니다. 다시 확인해 주세요', updated_at = now() where stage = '보낼 차례' and visit_on < v_today + 3;
  -- 보내다가 멈춘 것은 보냈는지 모름. 다시 보내지 않음
  update public.popup_outreach set stage = '확인 필요', needs = '메일을 보냈는지 확인하지 못했습니다. 보낸 메일함을 보고 정해 주세요', updated_at = now() where stage = '보내는 중' and tried_at < now() - interval '10 minutes';
  return v_n;
end $$;

create or replace function public.outreach_send_take()
returns setof public.popup_outreach language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := now() at time zone 'Asia/Seoul'; v_day date := v_now::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('outreach_send', 11));
  if extract(isodow from v_now) > 5 or extract(hour from v_now) not in (10, 11) or exists (select 1 from public.acct_holidays h where h.day = v_day)
     or (select count(*) from public.popup_outreach where stage = '보내는 중' or email <> '' and sent_at >= v_day::timestamp at time zone 'Asia/Seoul') >= 30 then return; end if;
  return query update public.popup_outreach a set stage = '보내는 중', tried_at = now(), updated_at = now() where a.popup_id = (
    select o.popup_id from public.popup_outreach o join public.popups p on p.id = o.popup_id
     where o.stage = '보낼 차례' and o.approved_at is not null and o.send_at <= now() and o.subject <> '' and o.body <> '' and o.email <> '' and o.sent_at is null and not o.stopped and p.removed_at is null and p.permit = '요청 전' and (p.ends >= v_day + 5 or p.links ? 'tour') and o.after_on is null
       and (o.hold_until is null or o.hold_until <= v_day)
       and not exists (select 1 from public.popup_outreach x where x.email = o.email and x.popup_id <> o.popup_id and (x.stopped or x.stage = '보내는 중' or x.sent_at > now() - interval '14 days'))
       and not exists (select 1 from private.sales_contact_suppressions s where s.recipient = o.email)
       and not exists (select 1 from public.brand_contacts b where b.opt_out and lower(btrim(b.email)) = o.email)
     order by p.ends, o.created_at limit 1 for update of o skip locked) returning a.*;
end $$;
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('review-by-member', '마케팅', 'PC', '관리자가 아닌 검수자', '저절로 만든 편을 한 번에 배포하기', E'콘텐츠 제작실 › 제작 첫 화면 열기\n확인 대기인 편의 확인하고 배포 누르기\n그림과 글을 보고 다시 확인하고 배포 누르기', '다른 검수자를 기다리라는 말 없이 승인으로 바뀌고, 적힌 시각에 한 번만 올라간다', '/review?s=make', '2026-12-28', 1345),
  ('tour-after-mail', '마케팅', 'PC', '검수자', '올린 팝업순례의 허락 메일 보내기', E'팝업순례가 올라간 뒤 15분쯤 기다리기\n제작 › 섭외 열기\n순례에 올린 팝업을 골라 글과 받는 주소 보기\n배포하기 누르기', '글에 올린 게시물 주소와 원하면 내리거나 고치겠다는 말이 있고, 평일 10시에 한 번만 나간다', '/review?m=outreach', '2026-12-28', 1346)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
