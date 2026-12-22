-- 콘텐츠 제작실 › 인터뷰 기사 (2026-12-22 대표 '인트라넷에서 인터뷰 기사 작성 및 편집 후 홈페이지와 인스타그램 배포' · '컨텐츠 제작소에서 담당해')
-- 서면 인터뷰(sales_interviews) 한 건에 기사 한 편. 답변 원문은 그대로 두고 기사 글만 여기에 저장한다.
--  - 검수 · 승인 · 게시 기록은 검수함(content_reviews) 그대로: 홈페이지 기사 한 건, 인스타그램 한 건을 따로 올린다.
--  - 홈페이지에 붙여 넣을 글은 검수에 보낸 그때의 글(home_doc)만 쓴다. 보낸 뒤 고친 글이 승인 없이 나가지 않게.
--  - 인스타그램 검수 항목을 '게시함'으로 표시하면 인터뷰 단계와 게시 주소가 저절로 바뀐다. 자동 게시 · 예약 · AI 호출 없음.

create table if not exists public.interview_articles (
  interview_id uuid primary key references public.sales_interviews (id) on delete cascade,
  doc jsonb not null check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < 200000),
  revision integer not null default 1,
  home_review_id uuid unique references public.content_reviews (id) on delete set null,
  home_doc jsonb,
  feed_review_id uuid unique references public.content_reviews (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists interview_articles_created_by_idx on public.interview_articles (created_by);
create index if not exists interview_articles_updated_by_idx on public.interview_articles (updated_by);
alter table public.interview_articles enable row level security;
revoke all on table public.interview_articles from anon, authenticated;
grant select on table public.interview_articles to authenticated;
grant all on table public.interview_articles to service_role;
drop policy if exists interview_articles_read on public.interview_articles;
create policy interview_articles_read on public.interview_articles for select to authenticated using ((select public.is_active_member()));

-- 홈페이지 기사는 전문이 게시 문구 칸에 들어가 검수자가 다 읽고 승인한다 (인스타그램 등은 5,000자 그대로)
alter table public.content_reviews drop constraint if exists content_reviews_caption_check;
alter table public.content_reviews add constraint content_reviews_caption_check
  check (char_length(caption) <= case when kind = '홈페이지' then 20000 else 5000 end);

-- 저장: 그사이 남이 고쳤으면 거절. 처음 쓰기 시작하면 '자료 수령' → '제작'
create or replace function public.interview_article_save(p_interview uuid, p_revision integer, p_doc jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); r public.interview_articles;
begin
  if not private.review_person(v_me) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_revision = 0 then
    insert into public.interview_articles (interview_id, doc, created_by, updated_by) values (p_interview, p_doc, v_me, v_me) on conflict (interview_id) do nothing;
    if not found then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
    update public.sales_interviews set stage = '제작' where id = p_interview and stage = '자료 수령';
    return 1;
  end if;
  select * into r from public.interview_articles where interview_id = p_interview for update;
  if not found then raise exception '기사를 찾지 못했습니다.' using errcode = '22023'; end if;
  if r.revision <> p_revision then raise exception '그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.' using errcode = '40001'; end if;
  update public.interview_articles set doc = p_doc, revision = revision + 1, updated_by = v_me, updated_at = now() where interview_id = p_interview;
  return p_revision + 1;
end $$;

-- 검수함에 올린 뒤 이어 두기: 본인이 올린 검수 항목이거나 이미 이어진 항목, 검수 대기일 때만
create or replace function public.interview_article_sent(p_interview uuid, p_place text, p_review uuid, p_doc jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  a public.interview_articles;
  r public.content_reviews;
  v_old uuid;
begin
  if not private.review_person(v_me) then raise exception '할 수 없는 계정입니다.' using errcode = '42501'; end if;
  if p_place is null or p_place not in ('home', 'feed') then raise exception '올릴 곳을 확인해 주세요.' using errcode = '22023'; end if;
  select * into a from public.interview_articles where interview_id = p_interview for update;
  if not found then raise exception '기사를 찾지 못했습니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review for share;
  v_old := case p_place when 'home' then a.home_review_id else a.feed_review_id end;
  if r.id is null or r.status <> '검수 대기' or r.kind <> (case p_place when 'home' then '홈페이지' else '피드' end)
     or not (v_old is not distinct from p_review
       or r.created_by = v_me and (v_old is null or exists (select 1 from public.content_reviews o where o.id = v_old and o.status = '내림'))) then
    raise exception '검수함과 잇지 못했습니다.' using errcode = '22023';
  end if;
  if p_place = 'home' then
    if p_doc is null or jsonb_typeof(p_doc) <> 'object' then raise exception '기사 글이 없습니다.' using errcode = '22023'; end if;
    update public.interview_articles set home_review_id = p_review, home_doc = p_doc where interview_id = p_interview;
  else
    update public.interview_articles set feed_review_id = p_review where interview_id = p_interview;
  end if;
end $$;

-- 인스타그램에 올린 것으로 표시하면 인터뷰도 '업로드 완료' (주소는 나중에 적어도 따라감)
create or replace function private.interview_article_posted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.sales_interviews s set stage = '업로드 완료', post_url = coalesce(new.posted_url, s.post_url)
    from public.interview_articles a where a.feed_review_id = new.id and s.id = a.interview_id;
  return null;
end $$;
drop trigger if exists interview_article_posted on public.content_reviews;
create trigger interview_article_posted after update of status, posted_url on public.content_reviews
  for each row when (new.status = '게시함') execute function private.interview_article_posted();

revoke all on function public.interview_article_save(uuid, integer, jsonb), public.interview_article_sent(uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.interview_article_save(uuid, integer, jsonb), public.interview_article_sent(uuid, text, uuid, jsonb) to authenticated;
revoke all on function private.interview_article_posted() from public, anon, authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-interview-home', '제작실', 'PC', '관리자', '승인한 인터뷰 기사를 홈페이지 글에 붙여 넣으면 모양이 그대로인지',
   E'게시 탭에서 승인한 홈페이지 기사를 엽니다.\n''본문 복사''를 누르고 홈페이지 관리자의 글쓰기 칸에 붙여 넣습니다.\n''비밀글''로 저장해 화면을 봅니다.',
   '요약 표, 질문 제목, 굵은 글씨가 그대로 들어갑니다. 사진은 따로 넣습니다.', '/review?s=post', '2026-12-23', 1250)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
