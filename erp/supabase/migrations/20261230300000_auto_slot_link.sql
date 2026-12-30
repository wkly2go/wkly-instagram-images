-- 완성본만 있는 검수 건(제작실 밖에서 만든 인터뷰)을 한 주 편성의 자리에 그대로 잇는다
--  (2026-12-30 대표 '인터뷰 큐레이션 관련 확정 답변 오는 이메일은 반영해서 콘텐츠 제작실 > 제작 > sns > 한주 편성에 배치해놔')
--  자리는 검수 건 번호만 갖고, 그림 · 본문 · 첫 댓글은 그 검수 건의 것을 쓴다. 잇기만 해서는 올라가지 않고, 검수자가 보고 눌러야(auto_slot_approve) 적힌 시각에 올라간다

-- 서버 권한으로만 부른다. 다시 부르면 날짜와 시각만 옮긴다(이미 배포를 누른 편을 옮기면 '확인 대기'로 돌아가 다시 눌러야 함)
create or replace function private.auto_slot_link(p_review uuid, p_day date, p_hm text default '15:00', p_title text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.content_reviews; s public.auto_slots; t public.auto_slots; v_form text := ''; v_used text[]; v_id uuid;
begin
  if p_day is null or coalesce(p_hm, '') !~ '^(1[0-9]|2[01]):[0-5][0-9]$' then raise exception '날짜와 시각(10:00 ~ 21:59)을 확인해 주세요.' using errcode = '22023'; end if;
  if p_day + p_hm::time <= (now() at time zone 'Asia/Seoul') then raise exception '이미 지난 시각입니다.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('auto_slot_link'));
  select * into r from public.content_reviews where id = p_review and removed_at is null;
  if r.id is null or r.kind <> '피드' or r.status not in ('검수 대기', '승인') then raise exception '검수를 기다리거나 승인된 피드만 이을 수 있습니다.' using errcode = '22023'; end if;
  if not exists (select 1 from public.content_review_files f where f.review_id = r.id and f.version = r.version) then raise exception '완성 그림이 없는 검수 건입니다.' using errcode = '22023'; end if;
  if exists (select 1 from public.reel_posts p where p.review_id = r.id and p.status <> '실패') then raise exception '이미 올렸거나 올리는 중인 콘텐츠입니다.' using errcode = '23505'; end if;
  if exists (select 1 from public.studio_items i where i.review_id = r.id) then raise exception '제작실에서 만든 편은 그 편의 자리에서 배포합니다.' using errcode = '22023'; end if;
  select * into s from public.auto_slots where review_id = r.id and studio_id is null and job_id is null order by created_at limit 1 for update;
  if s.status in ('올리는 중', '올림', '확인 필요') then raise exception '이미 올렸거나 올리는 중인 자리입니다.' using errcode = '55000'; end if;
  if s.day = p_day and s.hm = p_hm and s.status in ('확인 대기', '승인') then return s.id; end if;
  -- 그 시각의 원래 자리: 비어 있으면 넘겨받고, 쉬는 편이 있으면 그대로 두고 옆에 만든다
  select * into t from public.auto_slots where day = p_day and hm = p_hm and line = 'interview' and form = '' and id is distinct from s.id for update;
  if t.id is not null then
    if t.status in ('자료 기다림', '쉼') and t.studio_id is null and t.job_id is null and t.review_id is null then delete from public.auto_slots where id = t.id;
    elsif t.status = '쉼' then v_form := '완성본';
    else raise exception '그 시각에는 다른 인터뷰(%)가 있습니다. 다른 시각을 고르거나 그 자리를 먼저 쉬게 해 주세요.', t.title using errcode = '23505'; end if;
  end if;
  if v_form <> '' and exists (select 1 from public.auto_slots where day = p_day and hm = p_hm and line = 'interview' and form = v_form and id is distinct from s.id) then
    raise exception '그 시각에는 이미 이어 둔 다른 인터뷰가 있습니다.' using errcode = '23505'; end if;
  -- 같은 브랜드의 답변으로 자동 만들기가 또 만들지 않게
  select coalesce(array_agg(x.id::text), '{}') into v_used from public.sales_interviews x
    where length(trim(x.brand)) > 1 and position(lower(regexp_replace(x.brand, '\s', '', 'g')) in lower(regexp_replace(r.title, '\s', '', 'g'))) > 0;
  if s.id is null then
    insert into public.auto_slots (day, hm, line, form, status, title, used, review_id) values (p_day, p_hm, 'interview', v_form, '확인 대기', coalesce(p_title, r.title), v_used, r.id) returning id into v_id;
  else
    update public.auto_slots set day = p_day, hm = p_hm, form = v_form, status = '확인 대기', title = coalesce(p_title, r.title), used = v_used, wait = '{}', caption = '', services = '{}', tries = 0,
      approved_by = null, approved_at = null, updated_at = now() where id = s.id returning id into v_id;
  end if;
  return v_id;
end $$;
revoke all on function private.auto_slot_link(uuid, date, text, text) from public, anon, authenticated;

-- 검수자의 승인: 이어 둔 검수 건도 받는다
create or replace function public.auto_slot_approve(p_id uuid, p_review uuid, p_caption text, p_title text, p_services text[])
returns void language plpgsql security definer set search_path = '' as $$
declare s public.auto_slots; r public.content_reviews; v_now timestamp := now() at time zone 'Asia/Seoul';
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 배포할 수 있습니다.' using errcode = '42501'; end if;
  select * into s from public.auto_slots where id = p_id for update;
  if s.id is null or s.status not in ('확인 대기', '실패') then raise exception '이미 정했거나 아직 준비되지 않은 자리입니다. 새로고침해 주세요.' using errcode = '55000'; end if;
  if s.day < v_now::date then raise exception '날짜가 지난 자리입니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null;
  if r.id is null or r.status <> '승인' or not (r.reel_job_id is not distinct from s.job_id and s.job_id is not null
      or exists (select 1 from public.studio_items i where i.id = s.studio_id and i.review_id = r.id)
      or (s.studio_id is null and s.job_id is null and s.review_id = r.id)) then raise exception '검수에서 승인된 이 콘텐츠만 배포할 수 있습니다.' using errcode = '22023'; end if;
  if private.reel_faces_open(r.id) then raise exception '방문객 얼굴이 모두 가려졌는지 영상을 보고 확인해 주세요. 확인 칸을 누르면 올릴 수 있습니다.' using errcode = '22023'; end if;
  if exists (select 1 from public.reel_posts p where p.review_id = r.id and p.status <> '실패') then raise exception '이미 올렸거나 올리는 중인 콘텐츠입니다.' using errcode = '23505'; end if;
  if coalesce(cardinality(p_services), 0) = 0 or not p_services <@ array['instagram', 'youtube', 'tiktok'] or (r.kind = '피드' and p_services <> array['instagram']) then raise exception '올릴 채널을 확인해 주세요.' using errcode = '22023'; end if;
  update public.auto_slots set status = '승인', review_id = r.id, caption = left(coalesce(p_caption, ''), 5000), yt_title = left(coalesce(p_title, ''), 100), services = p_services, tries = 0, wait = '{}',
    approved_by = (select auth.uid()), approved_at = now(), updated_at = now() where id = p_id;
end $$;

-- 쉬게 했던 이어 둔 편을 '다시 하기'하면 새로 만들지 않고 확인 대기로
create or replace function public.auto_slot_set(p_id uuid, p_to text)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.auto_slots;
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  select * into s from public.auto_slots where id = p_id for update;
  if p_to = '멈춤' and s.status = '승인' then update public.auto_slots set status = '확인 대기', approved_by = null, approved_at = null, updated_at = now() where id = p_id;
  elsif p_to = '쉼' and s.status in ('자료 기다림', '확인 대기', '실패') then update public.auto_slots set status = '쉼', updated_at = now() where id = p_id;
  elsif p_to = '다시' and s.status in ('쉼', '실패') then update public.auto_slots set status = case when s.studio_id is null and s.job_id is null and s.review_id is not null then '확인 대기' when s.studio_id is null and s.job_id is null or s.wait <> '{}' then '자료 기다림' else '확인 대기' end,
    wait = case when s.studio_id is null and s.job_id is null and s.review_id is not null then '{}' else s.wait end, tried_at = null, updated_at = now() where id = p_id;
  else raise exception '지금은 바꿀 수 없습니다. 새로고침해 주세요.' using errcode = '55000'; end if;
end $$;

-- 이어 둔 편을 검수 화면에서 먼저 올렸으면 그 자리도 '올림'으로
create or replace function private.auto_slot_posted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.auto_slots set status = '올림', wait = '{}', updated_at = now() where review_id = new.id
    and (status in ('승인', '실패') or (status = '확인 대기' and studio_id is null and job_id is null));
  return null;
end $$;

-- 검수 확인 알림: 이어 둔 편은 검수 건의 알림 하나로(자리 때문에 또 알리지 않고, 수정 요청 뒤 새 판은 그대로 알림)
create or replace function private.review_alert_tick()
returns int language plpgsql security definer set search_path = '' as $$
declare v record; n int := 0;
begin
  -- 한 주 편성의 '확인 대기': 누르면 그 편의 확인 창이 열림
  for v in select s.id, s.day, s.hm, s.review_id, coalesce(i.title, j.title, '') as title, i.review_id as item_review
             from public.auto_slots s left join public.studio_items i on i.id = s.studio_id left join public.video_edit_jobs j on j.id = s.job_id
            where s.status = '확인 대기' and s.updated_at < now() - interval '3 minutes' and (s.studio_id is not null or s.job_id is not null)
              and not exists (select 1 from private.review_alerts a where a.ref in (s.id, s.review_id, i.review_id))
            order by s.day, s.hm loop
    if private.review_alert(v.id, v.title, to_char(v.day, 'FMMM"월" FMDD"일"') || ' ' || v.hm || '에 올릴 편입니다. 보고 배포를 눌러 주세요.', '/review?s=make&of=' || v.day || '&open=' || v.id) then n := n + 1; end if;
    insert into private.review_alerts (ref) select x from unnest(array[v.review_id, v.item_review]) x where x is not null on conflict (ref) do nothing;
  end loop;
  -- 검수함의 피드 · 릴스 (완성본을 넣은 것)
  for v in select r.id, r.title, r.version, r.kind, r.created_by from public.content_reviews r left join private.review_alerts a on a.ref = r.id
            where r.status = '검수 대기' and r.kind in ('피드', '릴스') and r.removed_at is null and r.updated_at < now() - interval '3 minutes'
              and (a.ref is null or (a.version < r.version and exists (select 1 from public.content_review_notes t where t.review_id = r.id and t.kind = '수정 요청' and t.version >= a.version and t.version < r.version)))
              and not exists (select 1 from public.auto_slots s left join public.studio_items i on i.id = s.studio_id
                               where r.id in (s.review_id, i.review_id) and s.status in ('확인 대기', '만드는 중') and (s.studio_id is not null or s.job_id is not null))
            order by r.updated_at loop
    if private.review_alert(v.id, v.title, case when v.version > 1 then v.version || '번째 판입니다. ' else '' end || v.kind || ' 제작이 끝났습니다. 그림과 게시 글을 확인해 주세요.', '/review?id=' || v.id, v.version, v.created_by) then n := n + 1; end if;
  end loop;
  -- 섭외 메일: 글과 받는 주소가 준비되어 '배포하기'를 기다리는 것
  for v in select o.popup_id, coalesce(nullif(p.doc ->> 'title', ''), o.subject) as title from public.popup_outreach o join public.popups p on p.id = o.popup_id
            where o.stage = '보낼 준비' and not o.stopped and coalesce(o.needs, '') = '' and coalesce(o.body, '') <> '' and o.updated_at < now() - interval '3 minutes'
              and not exists (select 1 from private.review_alerts a where a.ref = o.popup_id)
            order by o.updated_at loop
    if private.review_alert(v.popup_id, '섭외 메일 ' || v.title, '보내기 전 글입니다. 내용과 받는 주소를 보고 배포하기를 누르면 나갑니다.', '/review?m=outreach&o=' || v.popup_id) then n := n + 1; end if;
  end loop;
  return n;
end $$;

notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('auto-week-linked', '마케팅', 'PC', '대표 · 이보아', '확정된 인터뷰를 한 주 편성에서 배포하기',
   E'콘텐츠 제작실 › 제작의 한 주 편성에서 확정된 인터뷰 카드를 누릅니다.\n완성 그림과 게시 글, 첫 댓글을 봅니다.\n''확인하고 … 배포''를 누릅니다.\n적힌 시각이 지난 뒤 인스타그램을 봅니다.',
   '검수함에서 본 그림 그대로 적힌 시각에 한 번 올라가고, 카드가 ''올림''으로 바뀝니다.', '/review?s=make', '2026-12-30', 1343)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
