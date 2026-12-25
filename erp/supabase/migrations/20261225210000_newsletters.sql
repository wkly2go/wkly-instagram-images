-- 콘텐츠 제작실 › 뉴스레터 '더위클리 레터' (2026-12-25 대표 '인트라넷에 뉴스레터 제작도 넣고' · '주간 뉴스레터니깐 주간 새소식만 담아')
--  - 호 하나 = 한 줄(발행일이 열쇠). 재료는 서버 함수 letter-week 가 홈페이지에서 읽고 사람이 고친다.
--  - 검수 · 승인 기록은 검수함(content_reviews) 그대로 쓴다. 내보낼 메일 파일은 검수에 보낸 그때의 글(sent_doc)로만 만든다.
--  - 메일 발송 · 예약 · AI 호출 없음.
alter table public.content_reviews drop constraint if exists content_reviews_kind_check;
alter table public.content_reviews add constraint content_reviews_kind_check check (kind in ('피드', '릴스', '스토리', '홈페이지', '뉴스레터', '기타'));
alter table public.content_reviews drop constraint if exists content_reviews_caption_check;
alter table public.content_reviews add constraint content_reviews_caption_check
  check (char_length(caption) <= case when kind in ('홈페이지', '뉴스레터') then 20000 else 5000 end);

create table if not exists public.newsletters (
  id date primary key,
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 200000),
  revision integer not null default 1,
  review_id uuid unique references public.content_reviews (id) on delete set null,
  sent_doc jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists newsletters_created_by_idx on public.newsletters (created_by);
create index if not exists newsletters_updated_by_idx on public.newsletters (updated_by);
alter table public.newsletters enable row level security;
revoke all on table public.newsletters from anon, authenticated;
grant select on table public.newsletters to authenticated;
grant all on table public.newsletters to service_role;
drop policy if exists newsletters_read on public.newsletters;
create policy newsletters_read on public.newsletters for select to authenticated using ((select public.is_active_member()));

-- 저장: 그사이 남이 고쳤으면 거절
create or replace function public.newsletter_save(p_id date, p_revision integer, p_doc jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); r public.newsletters;
begin
  if not private.review_person(v_me) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_revision = 0 then
    insert into public.newsletters (id, doc, created_by, updated_by) values (p_id, p_doc, v_me, v_me) on conflict (id) do nothing;
    if not found then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
    return 1;
  end if;
  select * into r from public.newsletters where id = p_id for update;
  if not found then raise exception '뉴스레터를 찾지 못했습니다.' using errcode = '22023'; end if;
  if r.revision <> p_revision then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
  update public.newsletters set doc = p_doc, revision = revision + 1, updated_by = v_me, updated_at = now() where id = p_id;
  return p_revision + 1;
end $$;

-- 검수함에 올린 뒤 이어 두기: 본인이 올린 검수 항목이거나 이미 이어진 항목, 검수 대기일 때만
create or replace function public.newsletter_sent(p_id date, p_review uuid, p_doc jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  a public.newsletters;
  r public.content_reviews;
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_doc is null or jsonb_typeof(p_doc) <> 'object' or pg_column_size(p_doc) >= 200000 then raise exception '보낼 글이 없습니다.' using errcode = '22023'; end if;
  select * into a from public.newsletters where id = p_id for update;
  if not found then raise exception '뉴스레터를 찾지 못했습니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review for share;
  if r.id is null or r.status <> '검수 대기' or r.kind <> '뉴스레터'
     or not (a.review_id is not distinct from p_review
       or r.created_by = v_me and (a.review_id is null or exists (select 1 from public.content_reviews o where o.id = a.review_id and o.status = '내림'))) then
    raise exception '검수함과 잇지 못했습니다.' using errcode = '22023';
  end if;
  update public.newsletters set review_id = p_review, sent_doc = p_doc where id = p_id;
end $$;

revoke all on function public.newsletter_save(date, integer, jsonb), public.newsletter_sent(date, uuid, jsonb) from public, anon;
grant execute on function public.newsletter_save(date, integer, jsonb), public.newsletter_sent(date, uuid, jsonb) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-letter-mail', '제작실', 'PC', '관리자', '뉴스레터 메일 파일이 지메일과 네이버 메일에서 깨지지 않는지',
   E'배포 단계의 승인 칸에서 승인한 뉴스레터를 엽니다.\n''메일 파일 받기''를 누릅니다.\n쓰는 발송 도구에 넣어 본인 메일로만 시험 발송합니다.\n지메일과 네이버 메일에서 엽니다.',
   '사진과 노란 제목 칸이 보이고 글자가 잘리지 않습니다.', '/review?s=post', '2026-12-25', 1260)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
