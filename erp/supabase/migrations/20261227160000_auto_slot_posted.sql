-- 승인한 자리를 사람이 '배포하기'로 먼저 올리면 그 자리도 바로 '올림'으로 (2026-12-27)
-- 안 바꾸면 정한 시각에 예약이 다시 올리려다 막혀, 이미 올라간 편이 '실패'로 보인다
create or replace function private.auto_slot_posted()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.auto_slots set status = '올림', wait = '{}', updated_at = now() where review_id = new.id and status in ('승인', '실패');
  return null;
end $$;
create or replace trigger auto_slot_posted after update of status on public.content_reviews for each row
  when (new.status = '게시함' and old.status is distinct from '게시함') execute function private.auto_slot_posted();
revoke all on function private.auto_slot_posted() from public, anon, authenticated;

-- 이미 이렇게 올린 자리
update public.auto_slots s set status = '올림', wait = '{}', updated_at = now()
  from public.content_reviews r where r.id = s.review_id and r.status = '게시함' and s.status = '승인';
