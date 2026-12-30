-- 섭외는 매주 월요일에 올린 팝업순례 피드 안의 팝업에게만 (2026-12-30 대표 '이미지 허가 요청은 매주 월요일날 업로드 하는 팝업 순례 피드 안 팝업들에게 다 돌리나
--  서면 인터뷰 경우에는 이 중 검색량 혹은 유입량 상위 20% 브랜드 10개에 전달하는 형식으로 진행하고 이메일 보내기 전에 무조건 검수')
--  · 순례에 없는 팝업에는 요청을 준비하지 않는다(사람이 보류를 풀어 직접 고른 곳만 예외) · 인터뷰 대상은 서버 outreach 의 rank 가 pick 에 적는다
--  · 보내기는 여전히 검수자가 '배포하기'를 누른 것만, 평일 10시대
alter table public.popup_outreach add column if not exists pick jsonb;
alter table public.popup_outreach add column if not exists by_hand boolean not null default false;

-- 그 주 순례에 올라간 팝업. ready: 그날 올릴 순례가 모두 올라갔는지(남은 편이 있으면 견주지 않고 기다림)
create or replace function public.outreach_tour_week()
returns table (popup_id uuid, title text, day date, ready boolean) language sql stable security definer set search_path = '' as $$
  with t as (select * from private.outreach_tour_popups())
  select t.popup_id, p.doc ->> 'title', t.day, not exists (select 1 from t w where w.day = t.day and w.url is null)
    from t join public.popups p on p.id = t.popup_id where t.url is not null
$$;
revoke all on function public.outreach_tour_week() from public, anon, authenticated;
grant execute on function public.outreach_tour_week() to service_role;

create or replace function private.outreach_tour()
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- 올라간 곳: 게시 주소를 적음. 이미 물었거나 답을 받은 곳은 건드리지 않음
  update public.popups p set links = p.links || jsonb_build_object('tour', t.url), updated_at = now()
    from private.outreach_tour_popups() t where t.popup_id = p.id and t.url is not null and p.permit = '요청 전' and not p.links ? 'tour';
  update public.popup_outreach o set after_on = null, pick = null, subject = '', body = '', stage = case when o.stage = '보낼 차례' then '보낼 준비' else o.stage end, approved_by = null, approved_at = null, send_at = null,
      note = '팝업순례에 올린 곳입니다. 확인하고 배포하면 요청 메일이 나갑니다', updated_at = now()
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
    where p.removed_at is null and (p.permit = '요청함' and p.ends >= v_today + 5 or p.permit in ('요청 전', '요청함') and p.links ? 'tour'
      or p.permit = '요청 전' and exists (select 1 from private.outreach_tour_popups() t where t.popup_id = p.id))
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
     where o.stage = '보낼 차례' and o.approved_at is not null and o.send_at <= now() and o.subject <> '' and o.body <> '' and o.email <> '' and o.sent_at is null and not o.stopped and p.removed_at is null and p.permit = '요청 전' and (p.links ? 'tour' or o.by_hand and p.ends >= v_day + 5) and o.after_on is null
       and (o.hold_until is null or o.hold_until <= v_day)
       and not exists (select 1 from public.popup_outreach x where x.email = o.email and x.popup_id <> o.popup_id and (x.stopped or x.stage = '보내는 중' or x.sent_at > now() - interval '14 days'))
       and not exists (select 1 from private.sales_contact_suppressions s where s.recipient = o.email)
       and not exists (select 1 from public.brand_contacts b where b.opt_out and lower(btrim(b.email)) = o.email)
     order by p.ends, o.created_at limit 1 for update of o skip locked) returning a.*;
end $$;

create or replace function public.outreach_set(p_popup uuid, p_do text, p_value text default '', p_ask text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare r public.popup_outreach; v_mail text := lower(btrim(coalesce(p_value, '')));
begin
  if not private.review_person((select auth.uid())) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  select * into r from public.popup_outreach where popup_id = p_popup for update;
  if not found then raise exception '섭외할 팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
  if r.stage = '보내는 중' then raise exception '지금 보내는 중입니다. 잠시 뒤 다시 해 주세요.' using errcode = '22023'; end if;
  if p_do = 'email' then
    if r.sent_at is not null then raise exception '이미 보낸 요청입니다.' using errcode = '22023'; end if;
    if v_mail !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' then raise exception '메일 주소를 다시 확인해 주세요.' using errcode = '22023'; end if;
    update public.popup_outreach set email = v_mail, email_url = '', stage = case when (select p.permit from public.popups p where p.id = p_popup) = '요청함' then '답 기다림' else '보낼 준비' end, subject = '', body = '', needs = '', tries = 0, tried_at = null, updated_at = now() where popup_id = p_popup;
    update public.popups set doc = jsonb_set(doc, '{contact}', to_jsonb(v_mail)), revision = revision + 1, updated_at = now() where id = p_popup;
  elsif p_do = 'back' then -- 배포 취소: 나가기 전이면 되돌림
    if r.stage <> '보낼 차례' then raise exception '되돌릴 수 없는 상태입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = '보낼 준비', updated_at = now() where popup_id = p_popup;
  elsif p_do = 'hold' then
    if r.sent_at is not null then raise exception '이미 보낸 요청입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = '보류', updated_at = now() where popup_id = p_popup;
  elsif p_do = 'again' then -- 보류를 풀거나 주소를 다시 찾음. 보냈는지 모르는 것은 여기서 다시 보내지 않음
    if r.stage not in ('보류', '주소 없음') or r.stopped then raise exception '다시 할 수 없는 상태입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = case when email = '' then '주소 찾기' else '보낼 준비' end, subject = '', body = '', needs = '', hold_until = null, by_hand = true, tries = 0, tried_at = null, updated_at = now() where popup_id = p_popup;
  elsif p_do = 'dm' then -- 메일 주소가 없는 곳: 사람이 인스타그램에서 보낸 DM 을 적음 (첫 DM 은 인스타그램 규정으로 서버가 보낼 수 없음)
    if r.stage not in ('주소 찾기', '주소 없음') or r.sent_at is not null or r.stopped or btrim(coalesce(p_value, '')) = ''
      or not exists (select 1 from public.popups p where p.id = p_popup and p.permit = '요청 전' and p.doc ->> 'instagram' ~ 'instagram\.com/') then raise exception 'DM 으로 적을 수 없는 상태입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = '답 기다림', sent_at = now(), subject = '', body = left(p_value, 1000), asks = case when (pick ->> 'talk')::boolean is false then array['image'] else array['image', 'interview'] end, needs = '', updated_at = now() where popup_id = p_popup;
    update public.popups set permit = '요청함', permit_at = now(), permit_note = to_char(now() at time zone 'Asia/Seoul', 'FMMM"월" FMDD"일"') || ' 요청 DM 보냄' where id = p_popup;
  elsif p_do = 'sent' then -- '보냈는지 모름'을 사람이 메일함에서 보고 정함
    if r.stage <> '확인 필요' or r.replied_at is not null or p_value not in ('보냄', '안 보냄') then raise exception '정할 수 없는 상태입니다.' using errcode = '22023'; end if;
    update public.popup_outreach set stage = case when p_value = '보냄' then '답 기다림' else '보낼 준비' end, sent_at = case when p_value = '보냄' then coalesce(sent_at, now()) end, subject = case when p_value = '보냄' then subject else '' end,
      needs = '', tries = 0, tried_at = null, updated_at = now() where popup_id = p_popup;
  elsif p_do = 'answer' then -- 답을 사람이 정함
    if p_ask not in ('image', 'interview', 'visit') or p_value not in ('', '허락', '조건', '거절') then raise exception '답을 다시 골라 주세요.' using errcode = '22023'; end if;
    perform private.outreach_apply(p_popup, jsonb_build_object(p_ask, p_value), '사람이 확인함');
    update public.popup_outreach set stage = '답 옴', needs = '', replied_at = coalesce(replied_at, now()), updated_at = now() where popup_id = p_popup;
  elsif p_do = 'ok' then
    update public.popup_outreach set stage = case when replied_at is not null then '답 옴' else stage end, needs = '', updated_at = now() where popup_id = p_popup;
  else raise exception '할 일을 확인해 주세요.' using errcode = '22023';
  end if;
end $$;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('tour-after-mail', '마케팅', 'PC', '검수자', '올린 팝업순례의 요청 메일 보내기', E'월요일 팝업순례가 모두 올라간 뒤 30분쯤 기다리기\n제작 › 섭외 › 보낼 것 열기\n받는 주소와 글, 인터뷰 순위 보기\n배포하기 누르기', '순례에 올린 팝업만 있고, 인터뷰 부탁은 검색량 10위 안의 곳에만 있으며, 평일 10시대에 한 번만 나간다', '/review?m=outreach', '2026-12-30', 1346)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
