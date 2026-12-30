-- 취재 기록은 제작 담당자와 검수자만 읽는다. 기존 기사·사진 저장 및 검수함의 권한은 유지한다.
create or replace function public.news_member() returns boolean language sql stable security definer set search_path='' as $$
  select private.review_person(auth.uid()) and (private.review_is_reviewer(auth.uid())
    or exists(select from public.content_review_roles r where auth.uid()=any(r.makers)))
$$;
revoke all on function public.news_member() from public,anon;
grant execute on function public.news_member() to authenticated;

create table if not exists public.news_articles (
  id uuid primary key default gen_random_uuid(),
  story_id uuid unique not null references public.popup_stories(id),
  title text not null check(char_length(title) between 1 and 180),
  status text not null default 'draft' check(status in ('draft','review','returned','approved','released')),
  revision int not null default 1,
  visits jsonb not null default '[]' check(jsonb_typeof(visits)='array' and jsonb_array_length(visits)<=12 and octet_length(visits::text)<=60000),
  brief jsonb not null default '{}' check(jsonb_typeof(brief)='object' and octet_length(brief::text)<=40000),
  publish_at timestamptz, rights_until date,
  social jsonb not null default '[]' check(jsonb_typeof(social)='array' and jsonb_array_length(social)<=3 and octet_length(social::text)<=60000),
  story_doc jsonb, home_post jsonb, home_version int, home_review_id uuid,
  created_by uuid not null, updated_by uuid not null, approved_by uuid, approved_at timestamptz,
  updated_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create index if not exists news_by_time on public.news_articles(updated_at desc);
create table if not exists public.news_events (
  id uuid primary key, starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
  title text not null check(char_length(btrim(title)) between 1 and 160),
  location text not null default '' check(char_length(location)<=180),
  details text not null default '' check(char_length(details)<=3000),
  assignee text not null default '' check(char_length(assignee)<=80),
  status text not null check(status in ('tentative','confirmed','done','cancelled')),
  article_id uuid references public.news_articles(id),
  updated_by uuid not null, updated_at timestamptz not null default now()
);
create index if not exists news_by_article on public.news_events(article_id);
create table if not exists public.news_log (
  id bigint generated always as identity primary key,
  article_id uuid not null references public.news_articles(id), revision int not null, actor uuid not null,
  action text not null, note text not null default '' check(char_length(note)<=3000),
  at timestamptz not null default now(), snapshot jsonb
);
create index if not exists news_log_article on public.news_log(article_id,id desc);
-- 기록에는 변경할 수 없는 판본을 남기고, 목록에는 요약만 내보낸다.
do $$ declare t text; begin
  foreach t in array array['news_articles','news_events','news_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated, service_role', t);
    execute format('drop policy if exists news_read on public.%I', t);
    execute format('create policy news_read on public.%I for select to authenticated using ((select public.news_member()))',t);
  end loop;
end $$;

create or replace function public.news_save_event(p_event jsonb)
returns public.news_events language plpgsql security definer set search_path='' as $$
declare e public.news_events; v_id uuid := auth.uid();
begin
  if not public.news_member() then raise exception '취재 일정 권한이 없습니다.' using errcode='42501'; end if;
  e := jsonb_populate_record(null::public.news_events,p_event);
  if e.updated_at is null then
    insert into public.news_events(id,starts_at,ends_at,title,location,details,assignee,status,article_id,updated_by)
    values(e.id,e.starts_at,e.ends_at,btrim(e.title),e.location,e.details,e.assignee,e.status,e.article_id,v_id)
    on conflict do nothing returning * into e;
  else
    update public.news_events q set starts_at=e.starts_at,ends_at=e.ends_at,title=btrim(e.title),location=e.location,
      details=e.details,assignee=e.assignee,status=e.status,article_id=e.article_id,updated_by=v_id,updated_at=clock_timestamp()
    where q.id=e.id and q.updated_at=e.updated_at returning q.* into e;
  end if;
  if not found then raise exception '일정이 변경됐습니다. 새로 불러와 주세요.' using errcode='40001'; end if;
  return e;
end $$;

-- 새 기사와 일정 연결을 한 트랜잭션에서 처리한다. 기존 특집기사도 같은 번호로 연결할 수 있다.
create or replace function public.news_create(p_story uuid,p_doc jsonb,p_event jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid(); s public.popup_stories; n uuid;
begin
  if not public.news_member() then raise exception '기사 작성 권한이 없습니다.' using errcode='42501'; end if;
  if p_doc is not null then perform public.popup_story_save(p_story,0,null,p_doc); end if;
  select * into s from public.popup_stories where id=p_story and removed_at is null for update;
  if not found or exists(select from public.content_reviews r where r.id=s.home_review_id and r.status in ('승인','게시함'))
    then raise exception '작성 중인 특집기사만 연결할 수 있습니다.'; end if;
  insert into public.news_articles(story_id,title,created_by,updated_by)
    values(s.id,coalesce(nullif(btrim(s.doc->>'title'),''),'제목 없는 기사'),u,u) returning id into n;
  if p_event is not null then
    if p_event->>'article_id' is not null or p_event->>'status'='cancelled'
      or exists(select from public.news_events where id=(p_event->>'id')::uuid and article_id is not null)
      then raise exception '이미 연결됐거나 취소된 일정입니다.'; end if;
    perform public.news_save_event(p_event||jsonb_build_object('article_id',n));
  end if;
  insert into public.news_log(article_id,revision,actor,action) values(n,1,u,'기사 등록');
  return n;
end $$;

-- 검수할 때 쓴 글·사진·배포 대상이 바뀌었으면 승인할 수 없다.
create or replace function private.news_validate(a public.news_articles)
returns void language plpgsql security definer set search_path='' as $$
declare x jsonb; r public.content_reviews; s public.popup_stories; files jsonb;
begin
  select * into s from public.popup_stories where id=a.story_id and removed_at is null for share;
  if not found or s.home_review_id is null or s.home_review_id is distinct from a.home_review_id
     or s.doc is distinct from a.story_doc or s.home_doc is distinct from s.doc then
    raise exception '변경된 기사입니다. 글과 사진을 검수함에 다시 보내 주세요.' using errcode='40001'; end if;
  select * into r from public.content_reviews where id=a.home_review_id and removed_at is null for share;
  if not found or r.kind<>'홈페이지' or r.status not in ('검수 대기','승인') or r.version is distinct from a.home_version
     then raise exception '홈페이지 검수 버전이 달라졌습니다.' using errcode='40001'; end if;
  select jsonb_agg(id order by sort,name,id) into files from public.content_review_files where review_id=r.id and version=r.version and mime like 'image/%';
  if files is null or jsonb_array_length(files)<2 or a.home_post->'photos' is distinct from files
    or a.home_post->>'source_id' is distinct from a.story_id::text or a.home_post->>'source' is distinct from 'story'
    or a.home_post->>'board' is distinct from 'feature' or a.home_post->>'key' is distinct from 'home'
    or a.home_post->>'title' is distinct from btrim(s.doc->>'title') or coalesce(btrim(a.home_post->>'html'),'')=''
    or octet_length(a.home_post::text)>500000 or (a.home_post->>'html') ~* '<[[:space:]]*(script|iframe|style|object|embed|svg)|[[:space:]]on[a-z]+[[:space:]]*=|javascript:'
    then raise exception '홈페이지 원고나 검수 사진을 다시 확인해 주세요.'; end if;
  if a.publish_at is null or not isfinite(a.publish_at) or (a.rights_until is not null and a.rights_until < (greatest(now(),a.publish_at) at time zone 'Asia/Seoul')::date)
    then raise exception '발행 시각과 사용 기한을 확인해 주세요.'; end if;
  if not (a.brief @> '{"facts":true,"privacy":true,"rights":true,"reply":true}')
     or coalesce(btrim(a.brief->>'evidence'),'')='' or coalesce(btrim(a.brief->>'credit'),'')=''
     or coalesce(btrim(s.doc->>'writer'),'')='' or coalesce(btrim(s.doc->>'sources'),'')=''
     or coalesce(a.brief->>'relation','') not in ('none','provided','own','ad')
     or (a.brief->>'relation'<>'none' and (coalesce(btrim(a.brief->>'disclosure'),'')='' or
          strpos(coalesce(s.doc->>'lead',''),btrim(a.brief->>'disclosure'))<>1))
    then raise exception '근거·권리·입장 확인과 첫 문단 공시를 마쳐 주세요.'; end if;
  if exists(select from jsonb_array_elements(a.visits) v where coalesce(btrim(v->>'evidence'),'')='' or coalesce(v->>'site','') not in ('S1','S2','H1','H2','Y1','Y2'))
    then raise exception '취재 수첩 근거를 확인해 주세요.'; end if;
  if (select count(distinct z->>'service') from jsonb_array_elements(a.social) z)<>jsonb_array_length(a.social)
    then raise exception '채널은 한 번씩만 고를 수 있습니다.'; end if;
  for x in select value from jsonb_array_elements(a.social) loop
    select * into r from public.content_reviews where id=(x->>'review_id')::uuid and removed_at is null for share;
    if not found or r.version is distinct from (x->>'version')::int or r.status<>'승인'
       or coalesce(x->>'service','') not in ('instagram','youtube','tiktok')
       or not (r.kind='릴스' or (r.kind='피드' and x->>'service'='instagram'))
       or coalesce(length(btrim(x->>'body')),0) not between 1 and (case when x->>'service'='youtube' then 5000 else 2200 end)
       or (x->>'service'='youtube' and coalesce(length(btrim(x->>'title')),0) not between 1 and 100)
       or (a.brief->>'relation'<>'none' and strpos(x->>'body',btrim(a.brief->>'disclosure'))<>1)
       then raise exception '채널별 승인 소재·버전·문구·공시를 확인해 주세요.'; end if;
  end loop;
end $$;
revoke all on function private.news_validate(public.news_articles) from public,anon,authenticated;

create or replace function public.news_change(p_id uuid,p_revision int,p_action text,p_data jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare a public.news_articles; s public.popup_stories; r public.content_reviews;
  u uuid:=auth.uid(); msg text:=btrim(coalesce(p_data->>'note','')); label text;
begin
  if not public.news_member() then raise exception '취재 권한이 없습니다.' using errcode='42501'; end if;
  select * into a from public.news_articles where id=p_id for update;
  if not found or a.revision is distinct from p_revision then
    raise exception '다른 사람이 고쳤습니다. 새로 불러와 주세요.' using errcode='40001'; end if;
  select * into s from public.popup_stories where id=a.story_id and removed_at is null for share;
  if not found then raise exception '삭제된 원고입니다. 먼저 복원해 주세요.'; end if;
  if p_action in ('save','submit') and a.status in ('draft','returned') then
    a.title:=coalesce(nullif(btrim(s.doc->>'title'),''),a.title);
    a.brief:=p_data->'brief'; a.visits:=p_data->'visits'; a.social:=p_data->'social';
    a.publish_at:=(p_data->>'publish_at')::timestamptz; a.rights_until:=(p_data->>'rights_until')::date;
    a.updated_by:=u; a.status:='draft'; label:='취재 저장';
    if p_action='submit' then
      a.home_review_id:=(p_data->>'home_review_id')::uuid; a.home_version:=(p_data->>'home_version')::int;
      a.home_post:=p_data->'home_post'; a.story_doc:=p_data->'story_doc';
      perform private.news_validate(a);
      a.status:='review'; label:='검수 요청';
    end if;
  elsif p_action in ('approve','return') and (a.status='review' or (a.status='approved' and p_action='return')) then
    if not private.review_is_reviewer(u) then raise exception '검수자 권한이 필요합니다.' using errcode='42501'; end if;
    select * into r from public.content_reviews where id=a.home_review_id for update;
    if p_action='approve' then
      if u in (a.created_by,a.updated_by,s.created_by,s.updated_by,r.created_by) or
         u::text=coalesce(a.brief->>'business_id','') or not coalesce(p_data @> '{"independent":true}',false)
        then raise exception '기사 작성자와 관련 영업 담당자는 승인할 수 없습니다.' using errcode='42501'; end if;
      perform private.news_validate(a);
      if r.status='검수 대기' then perform public.content_review_decide(r.id,r.version,true,msg);
      elsif r.decided_by is null or r.decided_by in (a.created_by,a.updated_by,s.created_by,s.updated_by,r.created_by)
        or r.decided_by::text=coalesce(a.brief->>'business_id','') then raise exception '독립된 검수자가 홈페이지 원고를 검수해야 합니다.'; end if;
      a.approved_at:=now(); a.approved_by:=u; a.status:='approved'; label:='승인';
    else
      if msg='' then raise exception '수정 사유를 적어 주세요.'; end if;
      if r.version=a.home_version and r.status in ('검수 대기','승인') then perform public.content_review_decide(r.id,r.version,false,msg); end if;
      a.status:='returned'; label:='수정 요청'; a.approved_at:=null; a.approved_by:=null;
      a.story_doc:=null; a.home_post:=null; a.home_review_id:=null; a.home_version:=null;
    end if;
  else raise exception '지금 단계에서 할 수 없는 작업입니다.' using errcode='42501'; end if;
  update public.news_articles set revision=a.revision+1,updated_at=clock_timestamp(),title=a.title,status=a.status,
    visits=a.visits,brief=a.brief,social=a.social,publish_at=a.publish_at,rights_until=a.rights_until,
    story_doc=a.story_doc,home_post=a.home_post,home_review_id=a.home_review_id,home_version=a.home_version,
    updated_by=a.updated_by,approved_by=a.approved_by,approved_at=a.approved_at where id=a.id returning * into a;
  insert into public.news_log(article_id,revision,actor,action,note,snapshot) values
    (a.id,a.revision,u,label,msg,case when p_action in ('submit','approve') then to_jsonb(a) end);
end $$;

-- 개별 지표와 정정 작업은 승인 판본과 분리해 시간순으로 쌓는다.
create or replace function public.news_followup(p_id uuid,p_kind text,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare a public.news_articles;
begin
  if not public.news_member() then raise exception '취재 권한이 없습니다.' using errcode='42501'; end if;
  select * into a from public.news_articles where id=p_id and status='released' for share;
  if not found or p_kind is null or p_kind not in ('15분 점검','24시간 점검','7일 점검','정정 접수','정정 확인','후속 취재')
    or coalesce(btrim(p_note),'')='' then raise exception '발행 지시한 기사와 점검 내용을 확인해 주세요.'; end if;
  insert into public.news_log(article_id,revision,actor,action,note) values(a.id,a.revision,auth.uid(),p_kind,btrim(p_note));
end $$;

-- 특집기사 편집기 등 다른 경로에서도 검수 중인 원본의 교체와 삭제를 막는다.
create or replace function private.news_guard_story() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.news_articles a where a.story_id=old.id and a.status in ('review','approved','released')) and
    (new.doc,new.home_doc,new.home_review_id,new.removed_at,new.publish_on) is distinct from
    (old.doc,old.home_doc,old.home_review_id,old.removed_at,old.publish_on) then
    raise exception '취재·기사에서 검수 중이거나 발행한 원고입니다. 수정 요청 상태에서만 고칠 수 있습니다.' using errcode='42501';
  end if;
  return new;
end $$;
revoke all on function private.news_guard_story() from public,anon,authenticated;
drop trigger if exists news_guard_story on public.popup_stories;
create trigger news_guard_story before update on public.popup_stories for each row execute function private.news_guard_story();
revoke all on function public.news_save_event(jsonb), public.news_create(uuid,jsonb,jsonb), public.news_change(uuid,int,text,jsonb), public.news_followup(uuid,text,text) from public,anon;
grant execute on function public.news_save_event(jsonb), public.news_create(uuid,jsonb,jsonb), public.news_change(uuid,int,text,jsonb), public.news_followup(uuid,text,text) to authenticated;
