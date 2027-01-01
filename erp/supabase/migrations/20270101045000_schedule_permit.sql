-- 팝업 스케줄 '허락하기' (2027-01-01 대표 '인트라넷에 허락하기 버튼 만들어')
--  홈페이지에 먼저 올린 글의 이미지 사후 허락 메일을, 검수자가 글과 받는 곳을 보고 한 번 누르면 평일 10시에 섭외 메일과 같은 길로 보낸다
--  · 누른 그 글만 나간다. 예약 · 트리거 · AI 가 이 함수를 부르게 하지 말 것 · 같은 곳에 두 번 보내지 않는 확인은 outreach 의 것을 그대로 씀
create or replace function public.popup_permit_mail(p_popup uuid, p_email text, p_subject text, p_body text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare p public.popups; o public.popup_outreach; v_mail text := lower(btrim(coalesce(p_email, ''))); v_at timestamptz;
begin
  if private.review_is_reviewer((select auth.uid())) is not true then raise exception '검수자만 보낼 수 있습니다.' using errcode = '42501'; end if;
  -- 같은 주소의 두 팝업을 동시에 눌러도 하나만 받게, 보내는 쪽과 같은 자물쇠
  perform pg_advisory_xact_lock(hashtextextended('outreach_send', 11));
  select * into p from public.popups where id = p_popup and removed_at is null for update;
  if not found then raise exception '팝업을 찾지 못했습니다.' using errcode = '22023'; end if;
  if p.permit <> '요청 전' then raise exception '이미 요청했거나 허락이 정해진 팝업입니다.' using errcode = '22023'; end if;
  if p.permit_note like '%따로 나갑니다%' then raise exception '이 팝업의 허락 메일은 따로 나갑니다. 메모를 확인해 주세요.' using errcode = '22023'; end if;
  if coalesce(p.links ->> 'home', '') !~ '[?&]idx=[0-9]+' then raise exception '홈페이지에 올린 글의 주소가 아직 없습니다.' using errcode = '22023'; end if;
  if v_mail !~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$' or length(v_mail) > 254 then raise exception '메일 주소를 다시 확인해 주세요.' using errcode = '22023'; end if;
  if coalesce(p_subject, '') not like '[더위클리] %' or length(p_subject) > 200 or coalesce(length(p_body), 0) not between 50 and 6000 or position(p.links ->> 'home' in p_body) = 0 then
    raise exception '확인하는 사이에 내용이 바뀌었습니다. 다시 열고 눌러 주세요.' using errcode = '22023';
  end if;
  select * into o from public.popup_outreach where popup_id = p_popup for update;
  if found and (o.stopped or o.sent_at is not null or o.replied_at is not null or o.after_on is not null or o.stage not in ('주소 찾기', '주소 없음', '보낼 준비')) or p.links ? 'tour' then
    raise exception '이 팝업은 섭외 화면에서 요청하고 있습니다. 섭외에서 확인해 주세요.' using errcode = '22023';
  end if;
  if exists (select 1 from public.popup_outreach x where x.email = v_mail and x.popup_id <> p_popup and (x.stopped or x.stage in ('보낼 차례', '보내는 중') or x.sent_at > now() - interval '14 days')) then
    raise exception '같은 주소로 나가는 메일이 있거나 두 주 안에 보낸 적이 있습니다.' using errcode = '22023';
  end if;
  if exists (select 1 from private.sales_contact_suppressions s where s.recipient = v_mail) or exists (select 1 from public.brand_contacts b where b.opt_out and lower(btrim(b.email)) = v_mail) then
    raise exception '연락하지 않기로 한 주소입니다.' using errcode = '22023';
  end if;
  v_at := private.outreach_slot(now(), o.hold_until);
  if v_at is null or p.ends is null or p.ends < (v_at at time zone 'Asia/Seoul')::date then raise exception '메일이 나갈 날 전에 끝나는 팝업입니다.' using errcode = '22023'; end if;
  insert into public.popup_outreach (popup_id, stage, email, asks, subject, body, by_hand, approved_by, approved_at, send_at)
    values (p_popup, '보낼 차례', v_mail, array['image'], p_subject, p_body, true, (select auth.uid()), now(), v_at)
  on conflict (popup_id) do update set stage = excluded.stage, email = excluded.email, email_url = '', asks = excluded.asks, visit_on = null, subject = excluded.subject, body = excluded.body, by_hand = true, needs = '', note = '',
    approved_by = excluded.approved_by, approved_at = excluded.approved_at, send_at = excluded.send_at, updated_at = now();
  if v_at <= now() then perform private.auto_week_call('outreach', 'send'); end if; -- 보내도 되는 때면 바로
  return v_at;
end $$;
revoke all on function public.popup_permit_mail(uuid, text, text, text) from public, anon;
grant execute on function public.popup_permit_mail(uuid, text, text, text) to authenticated;

-- 이미지만 묻는 메일은 팝업이 끝나는 날까지 보냄 (인터뷰를 함께 묻는 메일은 그대로 닷새 전까지)
create or replace function public.outreach_send_take()
returns setof public.popup_outreach language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := now() at time zone 'Asia/Seoul'; v_day date := v_now::date;
begin
  perform pg_advisory_xact_lock(hashtextextended('outreach_send', 11));
  if extract(isodow from v_now) > 5 or extract(hour from v_now) not in (10, 11) or exists (select 1 from public.acct_holidays h where h.day = v_day)
     or (select count(*) from public.popup_outreach where stage = '보내는 중' or email <> '' and sent_at >= v_day::timestamp at time zone 'Asia/Seoul') >= 30 then return; end if;
  return query update public.popup_outreach a set stage = '보내는 중', tried_at = now(), updated_at = now() where a.popup_id = (
    select o.popup_id from public.popup_outreach o join public.popups p on p.id = o.popup_id
     where o.stage = '보낼 차례' and o.approved_at is not null and o.send_at <= now() and o.subject <> '' and o.body <> '' and o.email <> '' and o.sent_at is null and not o.stopped and p.removed_at is null and p.permit = '요청 전' and (p.links ? 'tour' or o.by_hand and p.ends >= v_day + case when o.asks = array['image'] then 0 else 5 end) and o.after_on is null
       and (o.hold_until is null or o.hold_until <= v_day)
       and not exists (select 1 from public.popup_outreach x where x.email = o.email and x.popup_id <> o.popup_id and (x.stopped or x.stage = '보내는 중' or x.sent_at > now() - interval '14 days'))
       and not exists (select 1 from private.sales_contact_suppressions s where s.recipient = o.email)
       and not exists (select 1 from public.brand_contacts b where b.opt_out and lower(btrim(b.email)) = o.email)
     order by p.ends, o.created_at limit 1 for update of o skip locked) returning a.*;
end $$;


insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('schedule-permit', '마케팅', 'PC', '검수자', '팝업 스케줄에서 허락하기 누르기', E'제작 › 팝업 스케줄 열기\n오른쪽 이미지 허락 메일에서 허락하기 누르기\n받는 곳과 글을 보고 허락하기 누르기\n나간 뒤 이미지 허락이 요청함으로 바뀌었는지 보기', '평일 10시대에 본 글 그대로 한 번만 나가고, 상태가 저절로 요청함으로 바뀐다', '/review?m=popup', '2027-01-01', 1347)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title, steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
notify pgrst, 'reload schema';
