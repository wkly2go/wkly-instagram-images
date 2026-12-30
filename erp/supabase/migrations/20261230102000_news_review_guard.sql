-- 인트라넷 검수 전용. 이관한 원고와 승인에 연결된 소재가 다른 화면에서 게시 대기열에 들어가는 일을 막는다.
-- 이 변경은 외부 발행 함수, 발행 대기열, 예약 작업을 생성하지 않는다.
create index if not exists news_home_review_idx on public.news_articles(home_review_id) where home_review_id is not null;
create or replace function private.news_home_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.news_articles a
    where a.home_review_id = new.review_id
      or a.story_id = (select s.id from public.popup_stories s where s.home_review_id = new.review_id)
      or (new.source = 'story' and a.story_id = new.source_id))
    then raise exception '취재 데스크 원고는 사내 검수 전용입니다.' using errcode = '42501'; end if;
  return new;
end $$;
create or replace function private.news_social_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.news_articles a where a.status in ('review','approved')
    and a.social @> jsonb_build_array(jsonb_build_object('review_id',new.review_id,'service',new.service))) then
    raise exception '취재 데스크 검수에 연결한 채널 소재입니다.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.news_home_guard(), private.news_social_guard() from public,anon,authenticated;
drop trigger if exists news_home_guard on public.home_posts;
create trigger news_home_guard before insert on public.home_posts for each row execute function private.news_home_guard();
drop trigger if exists news_social_guard on public.reel_posts;
create trigger news_social_guard before insert on public.reel_posts for each row execute function private.news_social_guard();
notify pgrst,'reload schema';
