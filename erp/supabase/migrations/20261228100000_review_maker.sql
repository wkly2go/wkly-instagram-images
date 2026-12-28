-- '확인하고 배포'가 관리자가 아닌 검수자에게 막히던 것 (2026-12-28 대표 '확인하고 배포가 진행되지 않는 부분이 있는데 이 부분도 확인')
--  버튼이 완성본을 누른 사람 이름으로 검수에 넣다 보니, '내가 올린 것은 다른 검수자가 확인' 규칙에 스스로 걸렸다.
--  이제는 '올린 사람'이 아니라 '만든 사람'을 본다: 저절로 만들어졌거나 다른 사람이 만든 것은 검수자가 한 번에 확인하고, 내가 직접 만든 것은 그대로 다른 검수자가 확인한다.

create or replace function private.review_made_by(p_review uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.content_reviews r where r.id = p_review and r.created_by = p_user)
    and not exists (
      select 1 from public.studio_items i where i.review_id = p_review and i.created_by is distinct from p_user
      union all select 1 from public.trend_articles t where t.home_review_id = p_review and t.created_by is distinct from p_user
      union all select 1 from public.popups p where p_review in (p.home_review_id, p.item_review_id) and p.created_by is distinct from p_user
      union all select 1 from public.interview_articles a where p_review in (a.home_review_id, a.feed_review_id) and a.created_by is distinct from p_user)
$$;
revoke all on function private.review_made_by(uuid, uuid) from public, anon, authenticated;

create or replace function public.content_review_decide(p_id uuid, p_version integer, p_ok boolean, p_body text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  r public.content_reviews;
  v_body text := left(btrim(coalesce(p_body, '')), 2000);
begin
  if not private.review_is_reviewer(v_me) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  select * into r from public.content_reviews where id = p_id for update;
  if not found then raise exception '항목을 찾지 못했습니다.' using errcode = '22023'; end if;
  if not public.is_admin() and private.review_made_by(p_id, v_me) then raise exception '내가 만든 것은 다른 검수자가 확인해야 합니다.' using errcode = '42501'; end if;
  if r.version <> p_version or not (r.status = '검수 대기' or (r.status = '승인' and not p_ok)) then
    raise exception '그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001';
  end if;
  if not p_ok and v_body = '' then raise exception '고칠 점을 적어 주세요.' using errcode = '22023'; end if;
  update public.content_reviews set status = case when p_ok then '승인' else '수정 요청' end, decided_by = v_me, decided_at = now(), updated_at = now() where id = p_id;
  insert into public.content_review_notes (review_id, version, user_id, kind, body) values (p_id, p_version, v_me, case when p_ok then '승인' else '수정 요청' end, v_body);
  perform private.review_notify_makers(p_id, r.created_by, case when p_ok then '승인됨: ' else '수정 요청: ' end || r.title, case when p_ok then '게시할 수 있습니다.' else left(v_body, 300) end, v_me);
end $$;
