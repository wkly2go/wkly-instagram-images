-- 댓글 전담 에이전트: 손님 댓글에는 모두 답하고, 사람이 이어서 챙길 것만 따로 남긴다 (2026-12-27 대표 '어떤 상황에서도 댓글을 달게 만들어 전담 에이전트르 배치해')
--  care: 답글을 단 뒤에도 사람이 챙길 까닭(문의 · 불만 · 권리 · 못 찾은 답) · talk: 앞서 오간 말 · tries: 저절로 달다 실패한 횟수
alter table public.comment_replies
  add column if not exists care text not null default '' check (char_length(care) <= 300),
  add column if not exists cared_by uuid references public.profiles (id),
  add column if not exists cared_at timestamptz,
  add column if not exists talk text not null default '' check (char_length(talk) <= 2000),
  add column if not exists tries int not null default 0;
create index if not exists comment_replies_cared_by_idx on public.comment_replies (cared_by);
create index if not exists comment_replies_thread_idx on public.comment_replies (platform, thread_id);

create or replace function public.comment_reply_collect(p_platform text, p_list jsonb, p_answered jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comment_replies (platform, comment_id, thread_id, post_url, post_text, author, body, commented_at, followup, talk)
  select p_platform, x ->> 'comment_id', x ->> 'thread_id', coalesce(x ->> 'post_url', ''), coalesce(x ->> 'post_text', ''), coalesce(x ->> 'author', ''), x ->> 'body', (x ->> 'commented_at')::timestamptz, coalesce((x ->> 'followup')::boolean, false), left(coalesce(x ->> 'talk', ''), 2000)
    from jsonb_array_elements(p_list) x
  on conflict (platform, comment_id) do nothing;
  update public.comment_replies set status = '답함', reason = '앱에서 직접 답했습니다.', reply = '', error = null, updated_at = now()
   where platform = p_platform and status in ('새 댓글', '답글 준비', '사람 확인', '숨김 권함', '실패') and comment_id in (select jsonb_array_elements_text(p_answered));
  -- 달렸는지 몰랐던 것은 매체에서 우리 답글이 보이면 답함
  update public.comment_replies set status = '답함', error = null, updated_at = now()
   where platform = p_platform and status = '확인 필요' and comment_id in (select jsonb_array_elements_text(p_answered));
  update public.comment_replies set status = '확인 필요', error = '답글을 달다 멈췄습니다. 게시물에서 확인해 주세요.', updated_at = now()
   where status = '보내는 중' and updated_at < now() - interval '5 minutes';
  -- 남의 글을 오래 두지 않는다
  delete from public.comment_replies where commented_at < now() - interval '90 days';
end $$;

create or replace function public.comment_reply_judged(p_list jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_ask int;
begin
  with done as (
    update public.comment_replies c set status = x ->> 'status', reply = left(coalesce(x ->> 'reply', ''), 500), reason = left(coalesce(x ->> 'reason', ''), 300), care = left(coalesce(x ->> 'care', ''), 300), updated_at = now()
      from jsonb_array_elements(p_list) x
     where c.id = (x ->> 'id')::uuid and c.status = '새 댓글' and x ->> 'status' in ('답글 준비', '사람 확인', '숨김 권함', '넘어감')
    returning c.status, c.care)
  select count(*) into v_ask from done where status in ('사람 확인', '숨김 권함') or care <> '';
  if v_ask > 0 then
    perform public.notify(p.id, '승인', '챙겨 볼 댓글이 ' || v_ask || '개 있습니다', '콘텐츠 제작실 배포의 댓글에서 확인해 주세요.', '/review?s=post&t=comments')
      from public.profiles p, public.content_review_roles r
     where p.active and not p.is_agent
       and case when exists (select 1 from public.profiles y where y.active and y.id = any (r.reviewers)) then p.id = any (r.reviewers) else p.role = 'admin' end;
  end if;
end $$;

-- 저절로 달다 매체가 거절하면 두 번 더 해 보고, 그래도 안 되면 '실패'. 달렸는지 모르는 것('확인 필요')은 다시 달지 않는다
create or replace function public.comment_reply_done(p_id uuid, p_status text, p_reply_id text, p_error text)
returns void language sql security definer set search_path = '' as $$
  update public.comment_replies set
    status = case when p_status = '실패' and sent_by is null and tries < 2 then '답글 준비' else p_status end,
    tries = tries + (p_status = '실패')::int, reply_id = p_reply_id, error = left(p_error, 300),
    sent_at = case when p_status = '실패' then null else sent_at end, updated_at = now()
   where id = p_id and status = '보내는 중' and p_status in ('답함', '실패', '확인 필요')
$$;

create or replace function public.comment_reply_cared(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer(auth.uid()) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.comment_replies set cared_by = auth.uid(), cared_at = now(), updated_at = now() where id = p_id and care <> '' and cared_at is null;
  if not found then raise exception '이미 처리한 댓글입니다.' using errcode = '40001'; end if;
end $$;
revoke all on function public.comment_reply_cared(uuid) from public, anon, authenticated;
grant execute on function public.comment_reply_cared(uuid) to authenticated;
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('comment-agent-care', '콘텐츠 제작실', 'PC', '검수자', '문의 댓글에 답하고 사람에게 알리는지',
   E'다른 계정으로 우리 게시물에 대관 문의 댓글을 답니다.\n20분 뒤 콘텐츠 제작실 › 배포 › ''댓글''의 ''챙길 것''을 엽니다.\n내용을 보고 ''확인했음''을 누릅니다.',
   '게시물에 문의할 곳을 안내하는 답글이 한 번 달리고, 누른 뒤에는 ''답함''으로 옮겨집니다.', '/review?s=post&t=comments', '2026-12-27', 1293)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
