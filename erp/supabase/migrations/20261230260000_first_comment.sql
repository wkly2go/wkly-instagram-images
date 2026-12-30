-- 게시 직후 첫 댓글 (2026-12-30 대표 '본문 캡션에 작성된 해시태그 외에 각 브랜드와 연관성 있는 해시태그 골라서 너가 댓글 해시태그로 넣고 나한테 검수받은 후 업로드 진행해')
--  - 검수 화면에서 그림 · 본문과 함께 보는 글 하나. 승인한 뒤에는 검수자만 고칠 수 있다
--  - 우리 인스타그램 게시물이 올라간 뒤에만, 한 번만 단다. 달렸는지 모르면 '확인 필요'로 두고 저절로 다시 달지 않는다
create table if not exists public.first_comments (
  review_id uuid primary key references public.content_reviews (id) on delete cascade,
  body text not null check (btrim(body) <> '' and char_length(body) <= 1000),
  status text not null default '대기' check (status in ('대기', '다는 중', '달림', '실패', '확인 필요')),
  comment_id text,
  error text,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists first_comments_open_idx on public.first_comments (status) where status in ('대기', '다는 중');
create index if not exists first_comments_created_by_idx on public.first_comments (created_by);
create index if not exists first_comments_updated_by_idx on public.first_comments (updated_by);
alter table public.first_comments enable row level security;
revoke all on table public.first_comments from anon, authenticated;
grant select on table public.first_comments to authenticated;
grant all on table public.first_comments to service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'first_comments' and policyname = 'first_comments_read') then
    create policy first_comments_read on public.first_comments for select to authenticated using ((select public.is_active_member()));
  end if;
end $$;

-- 적기 · 고치기 · 비우기. 실패나 '확인 필요'를 다시 저장하는 것은 게시물을 본 검수자만 (사람이 누른 것만 다시 단다)
create or replace function public.first_comment_save(p_review uuid, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_body text := btrim(coalesce(p_body, ''));
  r public.content_reviews;
  c public.first_comments;
begin
  if not private.review_person(v_me) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if char_length(v_body) > 1000 then raise exception '댓글은 1,000자까지입니다.' using errcode = '22023'; end if;
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found or r.status = '내림' then raise exception '항목을 찾지 못했습니다.' using errcode = '22023'; end if;
  if r.kind not in ('피드', '릴스') then raise exception '인스타그램 게시물에만 댓글을 답니다.' using errcode = '22023'; end if;
  if r.status in ('승인', '게시함') and not private.review_is_reviewer(v_me) then raise exception '승인한 뒤에는 검수자만 고칠 수 있습니다.' using errcode = '42501'; end if;
  select * into c from public.first_comments where review_id = p_review for update;
  if found then
    if c.status in ('다는 중', '달림') then raise exception '이미 단 댓글은 인스타그램에서 고쳐 주세요.' using errcode = '22023'; end if;
    if c.status <> '대기' and not private.review_is_reviewer(v_me) then raise exception '검수자만 다시 달 수 있습니다.' using errcode = '42501'; end if;
  end if;
  if v_body = '' then delete from public.first_comments where review_id = p_review; return; end if;
  insert into public.first_comments (review_id, body, created_by, updated_by) values (p_review, v_body, v_me, v_me)
  on conflict (review_id) do update set body = excluded.body, status = '대기', error = null, comment_id = null, updated_by = v_me, updated_at = now();
end $$;

-- 달 차례가 된 것: 인스타그램에 올라간 지 사흘 안 (주소가 있어야 어느 게시물인지 안다)
create or replace function private.first_comment_ready()
returns table (review_id uuid, body text, url text, posted_at timestamptz) language sql stable security definer set search_path = '' as $$
  select c.review_id, c.body, x.url, x.at
    from public.first_comments c
    join public.content_reviews r on r.id = c.review_id and r.removed_at is null and r.status in ('승인', '게시함')
    cross join lateral (
      select p.url, p.updated_at as at from public.reel_posts p where p.review_id = c.review_id and p.service = 'instagram' and p.status = '올림' and p.url is not null
      union all select r.posted_url, r.posted_at where r.posted_url ~ '^https://(www\.)?instagram\.com/'
      limit 1) x
   where c.status = '대기' and x.at > now() - interval '3 days'
$$;
create or replace function public.first_comment_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  update public.first_comments set status = '확인 필요', error = '달다가 멈췄습니다. 인스타그램에서 댓글이 있는지 봐 주세요.', updated_at = now()
   where status = '다는 중' and updated_at < now() - interval '5 minutes';
  select * into v from private.first_comment_ready() order by posted_at limit 1;
  if not found then return null; end if;
  update public.first_comments set status = '다는 중', error = null, updated_at = now() where review_id = v.review_id and status = '대기';
  if not found then return null; end if;
  return jsonb_build_object('review', v.review_id, 'body', v.body, 'url', v.url, 'at', v.posted_at);
end $$;
create or replace function public.first_comment_done(p_review uuid, p_status text, p_comment text default null, p_error text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_who uuid; v_title text;
begin
  if p_status not in ('대기', '달림', '실패', '확인 필요') then raise exception '상태를 확인해 주세요.' using errcode = '22023'; end if;
  update public.first_comments set status = p_status, comment_id = coalesce(p_comment, comment_id), error = left(p_error, 300), updated_at = now()
   where review_id = p_review and status = '다는 중' returning updated_by into v_who;
  if not found or p_status not in ('실패', '확인 필요') or v_who is null then return; end if;
  select title into v_title from public.content_reviews where id = p_review;
  perform public.notify(v_who, '시스템', '첫 댓글을 확인해 주세요: ' || coalesce(v_title, ''), left(p_error, 300), '/review?id=' || p_review);
end $$;

-- 5분마다 도는 배포 예약: 달 댓글이 있을 때도 서버를 부른다 (나머지는 그대로)
create or replace function private.auto_publish_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := now() at time zone 'Asia/Seoul';
begin
  if not public.auto_week_on('publish') then return null; end if;
  if not exists (select 1 from public.auto_slots where status = '올리는 중' or (status = '승인' and day = v_now::date and hm <= to_char(v_now, 'HH24:MI')))
     and not exists (select 1 from private.first_comment_ready()) and not exists (select 1 from public.first_comments where status = '다는 중' and updated_at < now() - interval '5 minutes') then return null; end if;
  return private.auto_week_call('reel-publish', 'due');
end $$;

revoke all on function public.first_comment_save(uuid, text), private.first_comment_ready(), public.first_comment_claim(), public.first_comment_done(uuid, text, text, text), private.auto_publish_tick() from public, anon, authenticated;
grant execute on function public.first_comment_save(uuid, text) to authenticated;
grant execute on function public.first_comment_claim(), public.first_comment_done(uuid, text, text, text) to service_role;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('first-comment', '콘텐츠 제작실', 'PC', '검수자', '게시 직후 첫 댓글(해시태그)이 달리는지',
   E'제작 › 한 주 편성에서 인터뷰 편을 열고 ''첫 댓글(해시태그)'' 칸을 봅니다.\n고칠 것이 있으면 고치고 배포를 누릅니다.\n올라간 뒤 10분 안에 인스타그램 게시물의 댓글을 봅니다.',
   '우리 계정의 첫 댓글로 해시태그가 달리고, 검수 화면에 ''달림''이라고 보입니다. 안 달렸으면 ''실패''나 ''확인 필요''와 까닭이 보입니다.', '/review?s=make', '2026-12-30', 1320)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
