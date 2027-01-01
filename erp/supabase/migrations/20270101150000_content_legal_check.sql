-- 법률 검토를 마친 콘텐츠만 배포 (대표 2027-01-01 '법률 검토를 마친 콘텐츠만 배포되도록 규칙을 정해')
-- 모든 배포 길(SNS · 홈페이지 · 뉴스레터 · 채팅 승인)은 content_reviews 가 '승인'이 되는 순간을 지나므로 그 한 곳에서만 막는다.
-- 이미 '승인' · '게시함'인 것은 건드리지 않는다. 판이 바뀌면 다시 검토한다.
-- 저절로 적는 길 · 여러 건을 한꺼번에 통과시키는 길을 만들지 말 것.

create table public.content_legal_checks (
  review_id uuid not null references public.content_reviews (id) on delete cascade,
  version integer not null,
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  note text not null default '' check (char_length(note) <= 500),
  by_id uuid references public.profiles (id) on delete set null,
  at timestamptz not null default now(),
  primary key (review_id, version)
);
comment on table public.content_legal_checks is '배포 전 법률 검토 기록 · 검토한 판에만 유효 · 쓰기는 content_legal_put 으로만';
create index content_legal_checks_by on public.content_legal_checks (by_id);
alter table public.content_legal_checks enable row level security;
create policy content_legal_checks_read on public.content_legal_checks for select to authenticated using ((select public.is_active_member()));
revoke all on public.content_legal_checks from anon, authenticated;
grant select on public.content_legal_checks to authenticated;

-- 종류마다 꼭 답해야 하는 항목. 화면의 lib/studio/legalRules.ts needs 와 같아야 함(시험이 확인)
create function private.legal_needs(p_kind text) returns text[]
language sql immutable set search_path to '' as $$
  select case when p_kind in ('릴스', '스토리') then array['face', 'image', 'mark', 'sound', 'text', 'ad'] else array['face', 'image', 'mark', 'text', 'ad'] end
$$;

create function private.legal_complete(p_kind text, p_answers jsonb) returns boolean
language sql immutable set search_path to '' as $$
  select coalesce(bool_and(coalesce(p_answers ->> k, '') = 'ok' or (coalesce(p_answers ->> k, '') = 'none' and k <> 'text') or (coalesce(p_answers ->> k, '') = 'later' and k = 'image')), false)
  from unnest(private.legal_needs(p_kind)) k
$$;

-- 공식 키비주얼을 먼저 올리고 허락은 올린 뒤에 받는 글: 팝업 스케줄(대표 2026-12-31 19:24)과 팝업순례(2026-12-28)뿐
create function private.legal_later_ok(p_review uuid) returns boolean
language sql stable set search_path to '' as $$
  select exists (select 1 from public.popups p where p.home_review_id = p_review)
    or exists (select 1 from public.auto_slots s left join public.studio_items i on i.id = s.studio_id where s.line = 'tour' and p_review in (s.review_id, i.review_id))
    or exists (select 1 from public.auto_drafts d join public.auto_slots s on s.id = d.slot_id where s.line = 'tour' and d.home_review_id = p_review)
$$;

create function public.content_legal_put(p_review uuid, p_version integer, p_answers jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_me uuid := (select auth.uid()); r public.content_reviews;
begin
  if not private.review_is_reviewer(v_me) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found then raise exception '항목을 찾지 못했습니다.' using errcode = '22023'; end if;
  if r.version <> p_version then raise exception '그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
  if not private.legal_complete(r.kind, p_answers) then raise exception '법률 검토의 항목에 모두 답해 주세요.' using errcode = '22023'; end if;
  if p_answers ->> 'image' = 'later' and not private.legal_later_ok(p_review) then raise exception '이 글은 사진 허락을 먼저 받아야 합니다.' using errcode = '22023'; end if;
  insert into public.content_legal_checks (review_id, version, answers, by_id)
    values (p_review, p_version, (select jsonb_object_agg(k, p_answers -> k) from unnest(array['face', 'image', 'mark', 'sound', 'text', 'ad']) k where p_answers ? k), v_me)
  on conflict (review_id, version) do update set answers = excluded.answers, by_id = excluded.by_id, at = now();
end $$;
revoke all on function public.content_legal_put(uuid, integer, jsonb) from public, anon;
grant execute on function public.content_legal_put(uuid, integer, jsonb) to authenticated;

-- 개발 세션이 검토한 것을 적는 길: 팝업 스케줄 글(대표가 승인 없이 바로 올리게 한 것)과 대표가 채팅에서 보고 승인한 릴스에만.
-- 무엇을 보고 확인했는지(note)를 꼭 적는다. 화면 · 예약 · 트리거에서 부르지 말 것
create function private.content_legal_by_session(p_review uuid, p_version integer, p_answers jsonb, p_note text, p_by uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare r public.content_reviews;
begin
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found or r.version <> p_version then raise exception '그사이 내용이 바뀌었습니다.' using errcode = '40001'; end if;
  if not (r.kind = '릴스' or exists (select 1 from public.popups p where p.home_review_id = p_review)) then
    raise exception '팝업 스케줄 글과 채팅에서 승인받은 릴스만 이렇게 적을 수 있습니다.' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 10 then raise exception '무엇을 보고 확인했는지 적어 주세요.' using errcode = '22023'; end if;
  if not private.review_is_reviewer(p_by) or not private.legal_complete(r.kind, p_answers) then raise exception '법률 검토의 항목에 모두 답해 주세요.' using errcode = '22023'; end if;
  if p_answers ->> 'image' = 'later' and not private.legal_later_ok(p_review) then raise exception '이 글은 사진 허락을 먼저 받아야 합니다.' using errcode = '22023'; end if;
  insert into public.content_legal_checks (review_id, version, answers, note, by_id) values (p_review, p_version, p_answers, left(btrim(p_note), 500), p_by)
  on conflict (review_id, version) do update set answers = excluded.answers, note = excluded.note, by_id = excluded.by_id, at = now();
end $$;
revoke all on function private.content_legal_by_session(uuid, integer, jsonb, text, uuid) from public, anon, authenticated;

create function private.content_legal_guard() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.content_legal_checks c where c.review_id = new.id and c.version = new.version) then
    raise exception '법률 검토를 마친 뒤에 배포할 수 있습니다.' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function private.content_legal_guard() from public, anon, authenticated;
create trigger content_legal_guard before update of status on public.content_reviews
  for each row when (new.status = '승인' and old.status not in ('승인', '게시함')) execute function private.content_legal_guard();

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('legal-check', '제작실', 'PC', '검수자', '배포 창의 법률 검토',
   E'제작 › 한 주 편성에서 확인 대기인 편을 엽니다.\n아래 법률 검토에서 항목을 하나씩 읽고 누릅니다.\n모두 답한 뒤 ''확인하고 배포''를 누릅니다.',
   '항목이 남아 있으면 배포 단추가 눌리지 않고, 모두 답하면 배포됩니다.', '/review?s=make', '2027-01-01', 1202)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
