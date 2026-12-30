-- 취재 기사만 기존 배포기 두 곳을 차례로 사용한다. 직원에게 작업 원표나 재사용할 수 있는 실행 키를 내보내지 않는다.
create table if not exists private.news_releases (
  article_id uuid primary key references public.news_articles(id),
  revision integer not null,
  home_id uuid unique,
  released_by uuid not null,
  released_at timestamptz not null default now(),
  confirmed_by uuid, confirmed_at timestamptz, confirmed_url text,
  held_by uuid, held_at timestamptz, hold_reason text, paused_home boolean not null default false
);
create table if not exists private.news_social (
  article_id uuid not null references private.news_releases(article_id),
  service text not null check (service in ('instagram','tiktok','youtube')),
  review_id uuid not null,
  version integer not null,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  title text not null default '' check (char_length(title) <= 100),
  claim uuid unique, claimed_at timestamptz, starting boolean not null default false,
  post_id uuid unique, error text,
  primary key (article_id,service),
  unique (review_id,service)
);
create unique index if not exists news_home_once on private.news_releases(private.home_idx(confirmed_url)) where confirmed_at is not null;
create index if not exists news_approved_services on public.news_articles using gin(social jsonb_path_ops) where status = 'approved';
create index if not exists news_home_review_idx on public.news_articles(home_review_id) where home_review_id is not null;
create index if not exists news_social_wait on private.news_social(claimed_at,article_id) where post_id is null and error is null;
revoke all on private.news_releases, private.news_social from public, anon, authenticated;

-- 승인 당시 검수함과 특집기사에서 가져온 글만. 새 원고나 기간이 끝난 사진으로 바뀐 경우 발행을 멈춘다.
create or replace function private.news_release_valid(a public.news_articles)
returns boolean language sql stable security definer set search_path = '' as $$
  select a.status in ('approved','released') and a.approved_by is distinct from a.created_by
    and private.review_is_reviewer(a.approved_by)
    and (a.rights_until is null or a.rights_until >= (now() at time zone 'Asia/Seoul')::date)
    and exists (
      select 1 from public.content_reviews r join public.popup_stories s on s.home_review_id = r.id
      where r.id = a.home_review_id and r.version = a.home_version and r.kind = '홈페이지'
        and r.status in ('승인','게시함') and r.removed_at is null
        and private.review_is_reviewer(r.decided_by) and r.decided_by is distinct from a.created_by
        and s.id = a.story_id and s.removed_at is null and s.home_doc = s.doc and s.home_doc = a.story_doc
        and a.home_post ->> 'title' = btrim(s.home_doc ->> 'title')
    )
$$;

-- 같은 기사를 기존 '홈페이지에 올리기'나 '다시 올리기'로 우회 발행하지 않도록 뉴스룸 항목에만 적용.
create or replace function private.news_home_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare a public.news_articles; d private.news_releases;
begin
  select * into a from public.news_articles where home_review_id = new.review_id
    or story_id = (select id from public.popup_stories where home_review_id = new.review_id)
    or (new.source = 'story' and story_id = new.source_id);
  if not found then return new; end if;
  select * into d from private.news_releases where article_id = a.id;
  if tg_op = 'INSERT' then
    if d.article_id is null or d.home_id is not null or a.home_review_id is distinct from new.review_id
      or a.home_post is distinct from jsonb_build_object('key',new.key,'source',new.source,'source_id',new.source_id,
         'board',new.board,'category',new.category,'title',new.title,'html',new.html,'photos',new.photos,'pop',new.pop) then
      raise exception '취재 기사는 뉴스룸에서 검수하고 발행해 주세요.' using errcode = '42501';
    end if;
  elsif old.status = '확인 필요' and new.status = '승인' then
    raise exception '이미 게시됐을 수 있습니다. 홈페이지에서 주소를 확인해 주세요.' using errcode = '22023';
  elsif old.status = '올림' and new.url is distinct from old.url then
    raise exception '발행한 기사 주소를 변경할 수 없습니다.' using errcode = '22023';
  elsif new.status = '올리는 중' and (
    d.home_id is distinct from new.id or d.held_at is not null or a.status <> 'released' or d.revision <> a.revision
    or private.news_release_valid(a) is not true or not private.review_is_reviewer(d.released_by)) then
    -- 이 행을 확장에 돌려주지 않고 대기열에서 빼야 다음 글이 멈추지 않는다.
    update public.home_posts set status = '실패', error = '원고·승인·사진 이용 기간을 확인해 주세요.', updated_at = now() where id = old.id;
    return null;
  end if;
  return new;
end $$;
drop trigger if exists news_home_guard on public.home_posts;
create trigger news_home_guard before insert or update of status,url on public.home_posts
  for each row execute function private.news_home_guard();

create or replace function public.news_release(p_id uuid,p_revision integer)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); a public.news_articles; x jsonb; r public.content_reviews; h uuid;
begin
  if not private.review_is_reviewer(me) then raise exception '검수자만 발행할 수 있습니다.' using errcode = '42501'; end if;
  select * into a from public.news_articles where id = p_id for update;
  if not found or a.revision is distinct from p_revision then raise exception '원고가 바뀌었습니다. 새로 열어 주세요.' using errcode = '40001'; end if;
  if me = a.created_by then raise exception '다른 검수자가 발행해 주세요.' using errcode = '42501'; end if;
  if a.status = 'released' and exists (select 1 from private.news_releases where article_id = p_id and revision = p_revision) then return; end if;
  perform 1 from public.popup_stories where id = a.story_id for share;
  perform 1 from public.content_reviews where id = a.home_review_id for update;
  if a.status is distinct from 'approved' or private.news_release_valid(a) is not true
     or (a.publish_at at time zone 'Asia/Seoul')::date > a.rights_until then
    raise exception '기사 최종본과 별도 검수자의 승인, 사진 이용 기간을 확인해 주세요.' using errcode = '22023';
  end if;
  if a.home_post ->> 'source' is distinct from 'story' or a.home_post ->> 'source_id' is distinct from a.story_id::text
     or a.home_post ->> 'board' is distinct from 'feature' or a.home_post ->> 'key' is distinct from 'home'
     or jsonb_typeof(a.social) is distinct from 'array' or jsonb_array_length(a.social) > 3 then
    raise exception '검수한 특집기사와 배포 채널을 확인해 주세요.' using errcode = '22023';
  end if;
  perform private.news_validate(a);
  insert into private.news_releases(article_id,revision,released_by) values(a.id,a.revision,me);
  for x in select value from jsonb_array_elements(a.social) order by value ->> 'review_id' loop
    select * into r from public.content_reviews where id = (x ->> 'review_id')::uuid and removed_at is null for update;
    if not found or r.status <> '승인' or r.version is distinct from (x ->> 'version')::integer
       or not private.review_is_reviewer(r.decided_by)
       or not (r.kind = '릴스' or (r.kind = '피드' and x ->> 'service' = 'instagram'))
       or (x ->> 'service' = 'youtube' and btrim(coalesce(x ->> 'title','')) = '')
       or exists (select 1 from public.reel_posts p where p.review_id = r.id and p.service = x ->> 'service' and p.status <> '실패') then
      raise exception '승인된 채널별 최종본과 발행 이력을 확인해 주세요.' using errcode = '22023';
    end if;
    insert into private.news_social(article_id,service,review_id,version,body,title)
      values(a.id,x ->> 'service',r.id,r.version,x ->> 'body',case when x ->> 'service' = 'youtube' then x ->> 'title' else '' end);
  end loop;
  if public.home_post_add(a.home_review_id,jsonb_build_array(a.home_post),a.publish_at) <> 1 then
    raise exception '이미 발행 대기 중인 기사입니다.' using errcode = '23505';
  end if;
  select id into strict h from public.home_posts where review_id = a.home_review_id and key = 'home' and status <> '취소';
  update private.news_releases set home_id = h where article_id = p_id;
  update public.news_articles set status = 'released', updated_at = now() where id = p_id;
  insert into public.news_log(article_id,revision,actor,action) values(p_id,a.revision,me,'발행 지시');
end $$;

create or replace function public.news_confirm_home(p_id uuid,p_url text)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); h public.home_posts; d private.news_releases; a public.news_articles;
begin
  if not private.review_is_reviewer(me) then raise exception '검수자만 확인할 수 있습니다.' using errcode = '42501'; end if;
  select * into d from private.news_releases where article_id = p_id for update;
  select * into h from public.home_posts where id = d.home_id;
  if not found or h.status <> '올림' or h.url is distinct from p_url or h.imweb_idx is null or h.imweb_idx <= 0
    or h.url !~ '^https://(www\.)?thewklyn\.com/feature/?\?[^[:space:]"<>]+$'
    or private.home_idx(h.url) is distinct from h.imweb_idx then
    raise exception '게시된 특집기사의 실제 홈페이지 주소를 확인해 주세요.' using errcode = '22023';
  end if;
  if d.held_at is not null then raise exception '보류 중인 기사입니다.' using errcode = '22023'; end if;
  if d.confirmed_at is not null then return; end if;
  select * into a from public.news_articles where id = p_id for share;
  if a.status <> 'released' or a.revision <> d.revision or private.news_release_valid(a) is not true then
    raise exception '기사 승인과 사진 이용 기간을 확인해 주세요.' using errcode = '22023';
  end if;
  update private.news_releases set confirmed_by = me, confirmed_at = now(), confirmed_url = h.url where article_id = p_id;
  insert into public.news_log(article_id,revision,actor,action,note) values(p_id,d.revision,me,'홈페이지 확인',h.url);
  insert into public.home_channels(idx,review_id,by_id)
    select distinct h.imweb_idx,j.review_id,me from private.news_social j where article_id = p_id on conflict do nothing;
end $$;

-- 지정한 채널만 작업자가 잡은 한 거래 안에서 기존 배포 함수에 넘길 수 있다.
create or replace function private.news_social_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.news_social j where j.review_id = new.review_id and j.service = new.service and not j.starting)
    or exists (select 1 from public.news_articles a where a.status = 'approved'
      and a.social @> jsonb_build_array(jsonb_build_object('review_id',new.review_id,'service',new.service))) then
    raise exception '뉴스룸에서 홈페이지 확인 후 배포하는 항목입니다.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists news_social_guard on public.reel_posts;
create trigger news_social_guard before insert on public.reel_posts for each row execute function private.news_social_guard();

-- 연결 확인 중 함수가 끊긴 경우만 10분 뒤 새 실행 키를 발급한다.
-- 기존 배포기에 넘어간 뒤에는 새 글을 만들지 않고 그 번호의 결과만 조회한다.
create or replace function public.news_dispatch_take()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j private.news_social; d private.news_releases; pending jsonb; job jsonb;
begin
  select coalesce(jsonb_agg(s.review_id),'[]'::jsonb) into pending from (
    select distinct p.review_id from private.news_social q join public.reel_posts p on p.id = q.post_id
      where p.status in ('준비','올리는 중') or (p.status = '예약' and p.due_at <= now()) limit 10) s;
  select q.* into j from private.news_social q join private.news_releases r on r.article_id = q.article_id
   where r.confirmed_at is not null and r.held_at is null and q.post_id is null and q.error is null
     and (q.claim is null or q.claimed_at < now() - interval '10 minutes')
   order by r.confirmed_at, q.service limit 1 for update of q skip locked;
  if found then
    select * into d from private.news_releases where article_id = j.article_id;
    update private.news_social set claim = gen_random_uuid(), claimed_at = now()
      where article_id = j.article_id and service = j.service returning * into j;
    job := jsonb_build_object('claim',j.claim,'service',j.service,
      'caption',replace(j.body,'{{url}}',d.confirmed_url),'title',j.title);
  end if;
  return jsonb_build_object('pending',pending,'job',job);
end $$;

create or replace function public.news_dispatch_begin(p_claim uuid,p_account text,p_via text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare j private.news_social; d private.news_releases; a public.news_articles; result jsonb; caption text;
begin
  select * into j from private.news_social where claim = p_claim and post_id is null and error is null for update;
  if not found or j.claimed_at <= now() - interval '10 minutes' then
    raise exception '유효한 채널 전송 요청이 없습니다.' using errcode = '40001';
  end if;
  select * into d from private.news_releases where article_id = j.article_id;
  select * into a from public.news_articles where id = j.article_id for share;
  if d.held_at is not null or a.revision <> d.revision or a.status <> 'released' or private.news_release_valid(a) is not true
    or not exists (select 1 from public.home_posts h where h.id = d.home_id and h.status = '올림' and h.url = d.confirmed_url)
    or not private.review_is_reviewer(d.confirmed_by) or not private.review_is_reviewer(d.released_by)
    or not exists (select 1 from public.content_reviews r where r.id = j.review_id and private.review_is_reviewer(r.decided_by)) then
    raise exception '기사·홈페이지 확인·채널 승인 또는 이용 기간이 변경됐습니다.' using errcode = '22023';
  end if;
  if btrim(coalesce(p_account,'')) = '' or coalesce(p_via,'') not in ('buffer','youtube')
    or (j.service = 'tiktok' and p_account !~* '^@?theweekly_magazine$')
    or (p_via = 'youtube' and j.service <> 'youtube') then
    raise exception '등록된 배포 계정을 확인해 주세요.' using errcode = '22023';
  end if;
  caption := replace(j.body,'{{url}}',d.confirmed_url);
  if char_length(caption) > (case when j.service = 'youtube' then 5000 else 2200 end) then
    raise exception '주소를 포함한 채널 글이 너무 깁니다.' using errcode = '22023';
  end if;
  update private.news_social set starting = true where claim = p_claim;
  result := public.reel_publish_begin(j.review_id,j.version,d.released_by,jsonb_build_array(jsonb_build_object(
    'service',j.service,'via',p_via,'account',p_account,'body',caption,'title',j.title)));
  update private.news_social set post_id = (result -> 'posts' ->> j.service)::uuid, starting = false, claim = null where claim = p_claim;
  return result;
end $$;

-- 준비 중인 파일을 옮기는 동안 보류·실패·승인 철회가 생겼으면 마지막 전송 직전에도 차단.
-- 기존 reel_publish_mark는 이미 실패한 번호를 조용히 무시하므로 이 확인을 생략할 수 없다.
create or replace function public.news_dispatch_send(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare j private.news_social; d private.news_releases; a public.news_articles;
begin
  select * into j from private.news_social where post_id = p_post;
  if not found then raise exception '현재 배포 작업이 아닙니다.' using errcode = '40001'; end if;
  select * into d from private.news_releases where article_id = j.article_id for share;
  select * into a from public.news_articles where id = j.article_id for share;
  if d.held_at is not null or a.status <> 'released' or d.revision <> a.revision
    or private.news_release_valid(a) is not true or not private.review_is_reviewer(d.released_by)
    or not private.review_is_reviewer(d.confirmed_by) or not exists (
      select 1 from public.home_posts h where h.id = d.home_id and h.status = '올림' and h.url = d.confirmed_url
    ) then raise exception '발행이 보류됐거나 기사 승인이 변경됐습니다.' using errcode = '22023'; end if;
  perform 1 from public.content_reviews r where r.id = j.review_id and r.version = j.version
    and r.status in ('승인','게시함') and r.removed_at is null and private.review_is_reviewer(r.decided_by) for update;
  if not found then raise exception '채널 검수 상태가 변경됐습니다.' using errcode = '40001'; end if;
  update public.reel_posts set status = '올리는 중', updated_at = now() where id = p_post
    and status = '준비' and review_id = j.review_id and version = j.version and service = j.service;
  if not found then raise exception '이미 처리했거나 중단된 작업입니다.' using errcode = '40001'; end if;
end $$;

create or replace function public.news_dispatch_fail(p_claim uuid,p_error text)
returns void language sql security definer set search_path = '' as $$
  update private.news_social set error = left(coalesce(p_error,'채널 연결을 확인해 주세요.'),400), claim = null
    where claim = p_claim and post_id is null
$$;

create or replace function public.news_retry(p_id uuid,p_service text)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.news_articles; d private.news_releases;
begin
  if not private.review_is_reviewer(auth.uid()) then raise exception '검수자만 재시도할 수 있습니다.' using errcode = '42501'; end if;
  select * into a from public.news_articles where id = p_id for update;
  select * into d from private.news_releases where article_id = p_id;
  if p_service is null or not found or d.held_at is not null or a.status <> 'released' or a.revision <> d.revision or private.news_release_valid(a) is not true then
    raise exception '기사 최종본과 승인, 사진 이용 기간을 확인해 주세요.' using errcode = '22023';
  end if;
  insert into public.news_log(article_id,revision,actor,action,note) values(p_id,d.revision,auth.uid(),'재시도',p_service);
  if p_service = 'homepage' then
    if exists (select 1 from public.home_posts where id = d.home_id and status = '실패' for update) then
      perform public.home_post_set(d.home_id,'retry'); return;
    end if;
  elsif d.confirmed_at is not null then
    update private.news_social q set claim = null, claimed_at = null, error = null, post_id = null
      where q.article_id = p_id and q.service = p_service and (q.error is not null or
        exists (select 1 from public.reel_posts p where p.id = q.post_id and p.status = '실패'));
    if found then return; end if;
  end if;
  raise exception '미게시가 분명한 실패만 재시도할 수 있습니다.' using errcode = '22023';
end $$;

-- 보류는 전송을 시작하지 않은 작업만 끊는다. 이미 보낸 글·결과 조회·불확실한 상태는 건드리지 않는다.
create or replace function public.news_hold(p_id uuid,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare d private.news_releases; me uuid := auth.uid(); paused boolean;
begin
  if not private.review_is_reviewer(me) then raise exception '검수자만 보류할 수 있습니다.' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_reason,''))) not between 1 and 500 then
    raise exception '보류 사유를 500자 이내로 적어 주세요.' using errcode = '22023';
  end if;
  select * into d from private.news_releases where article_id = p_id for update;
  if not found or d.held_at is not null then raise exception '발행 중인 기사가 아닙니다.' using errcode = '22023'; end if;
  update public.home_posts set status = '취소', updated_at = now() where id = d.home_id and status = '승인';
  paused := found;
  update private.news_releases set held_at = now(), held_by = me, hold_reason = btrim(p_reason), paused_home = paused
    where article_id = p_id;
  insert into public.news_log(article_id,revision,actor,action,note) values(p_id,d.revision,me,'발행 보류',btrim(p_reason));
  update private.news_social set claim = null, claimed_at = null where article_id = p_id and post_id is null;
end $$;

create or replace function public.news_resume(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d private.news_releases; a public.news_articles; me uuid := auth.uid();
begin
  if not private.review_is_reviewer(me) then raise exception '검수자만 재개할 수 있습니다.' using errcode = '42501'; end if;
  select * into d from private.news_releases where article_id = p_id for update;
  select * into a from public.news_articles where id = p_id;
  if d.held_at is null or a.status <> 'released' or a.revision <> d.revision or private.news_release_valid(a) is not true then
    raise exception '보류된 기사의 승인과 이용 기간을 확인해 주세요.' using errcode = '22023';
  end if;
  update private.news_releases set held_at = null, paused_home = false where article_id = p_id;
  insert into public.news_log(article_id,revision,actor,action) values(p_id,d.revision,me,'발행 재개');
  if d.paused_home then
    update public.home_posts set status = '승인', updated_at = now() where id = d.home_id and status = '취소';
  end if;
end $$;

-- 기존 게시물별 원장 최신값을 읽는다. 수집 전은 null, 실제 0회는 숫자 0이다.
create or replace function public.news_status(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if public.news_member() is not true then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  with d as (select * from private.news_releases where article_id = p_id), channels as (
    select 'homepage' as service,h.status,h.url,h.error,h.publish_at,h.posted_at
      from d join public.home_posts h on h.id = d.home_id
    union all
    select j.service,case when d.held_at is not null and j.post_id is null then '보류' when d.confirmed_at is null then '홈페이지 확인 대기'
      when p.status is not null then p.status when j.post_id is not null then '확인 필요'
      when j.error is not null then '실패' when j.claim is not null then '준비' else '대기' end,
      case when p.status = '올림' then p.url end,coalesce(j.error,p.error),coalesce(p.due_at,d.confirmed_at),
      case when p.status = '올림' then p.updated_at end
      from d join private.news_social j using(article_id) left join public.reel_posts p on p.id = j.post_id
  ) select jsonb_build_object('confirmed_at',(select confirmed_at from d),
    'held_at',(select held_at from d),'hold_reason',(select hold_reason from d where held_at is not null),
    'channels',coalesce(jsonb_agg(to_jsonb(c) || jsonb_build_object('metrics',to_jsonb(m))
      order by array_position(array['homepage','instagram','tiktok','youtube'],c.service)),'[]'::jsonb))
    into result from channels c left join lateral (
      select measured_at,views,comments,shares,saves,likes,reach from public.post_metrics
      where c.url is not null and ref = private.post_ref(c.url) and media = c.service order by measured_at desc limit 1
    ) m on true;
  return result;
end $$;

-- 한 주 자동 제작의 켜짐/꺼짐과 무관한 별도 작업. 실제로 확인을 마친 대기 건이나 결과 대기 건이 있을 때만 호출한다.
create or replace function private.news_dispatch_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from private.news_social j join private.news_releases d using(article_id)
    left join public.reel_posts p on p.id = j.post_id
    where d.confirmed_at is not null and j.error is null and (
      (d.held_at is null and j.post_id is null and (j.claim is null or j.claimed_at < now() - interval '10 minutes'))
      or p.status in ('준비','올리는 중') or (p.status = '예약' and p.due_at <= now()))) then
    return private.auto_week_call('reel-publish','news-due');
  end if;
  return null;
end $$;
revoke all on function private.news_release_valid(public.news_articles),private.news_home_guard(),private.news_social_guard(),
  private.news_dispatch_tick(),public.news_dispatch_take(),public.news_dispatch_begin(uuid,text,text),public.news_dispatch_send(uuid),public.news_dispatch_fail(uuid,text),
  public.news_hold(uuid,text),public.news_resume(uuid),public.news_release(uuid,integer),public.news_retry(uuid,text),public.news_confirm_home(uuid,text),public.news_status(uuid)
  from public,anon,authenticated;
grant execute on function public.news_dispatch_take(),public.news_dispatch_begin(uuid,text,text),public.news_dispatch_send(uuid),public.news_dispatch_fail(uuid,text) to service_role;
grant execute on function public.news_hold(uuid,text),public.news_resume(uuid),public.news_release(uuid,integer),public.news_retry(uuid,text),public.news_confirm_home(uuid,text),public.news_status(uuid) to authenticated;
select cron.schedule('news_dispatch','*/2 * * * *','select private.news_dispatch_tick()');
notify pgrst,'reload schema';
