-- 댓글을 한곳에서 관리: 숨기기 · 숨김 권함 · 꺼져 있어도 저절로 읽어 두기 (2026-12-25 대표 '자동으로 댓글을 달고 관리하는 시스템을 만들어')
--  숨기기는 검수자가 누를 때만. 지우지 않고 가려 두므로 다시 보이게 할 수 있다. 답글이 나가는 것은 그대로 켜져 있을 때만(comment_reply_claim)
alter table public.comment_replies drop constraint comment_replies_status_check;
alter table public.comment_replies add constraint comment_replies_status_check check (status in ('새 댓글', '답글 준비', '사람 확인', '숨김 권함', '보내는 중', '답함', '숨김', '넘어감', '실패', '확인 필요'));
alter table public.comment_replies add column if not exists hidden_by uuid references public.profiles (id), add column if not exists hidden_at timestamptz;
create index if not exists comment_replies_hidden_by_idx on public.comment_replies (hidden_by);

create or replace function public.comment_reply_collect(p_platform text, p_list jsonb, p_answered jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comment_replies (platform, comment_id, thread_id, post_url, post_text, author, body, commented_at, followup)
  select p_platform, x ->> 'comment_id', x ->> 'thread_id', coalesce(x ->> 'post_url', ''), coalesce(x ->> 'post_text', ''), coalesce(x ->> 'author', ''), x ->> 'body', (x ->> 'commented_at')::timestamptz, coalesce((x ->> 'followup')::boolean, false)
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
    update public.comment_replies c set status = x ->> 'status', reply = left(coalesce(x ->> 'reply', ''), 500), reason = left(coalesce(x ->> 'reason', ''), 300), updated_at = now()
      from jsonb_array_elements(p_list) x
     where c.id = (x ->> 'id')::uuid and c.status = '새 댓글' and x ->> 'status' in ('답글 준비', '사람 확인', '숨김 권함', '넘어감')
    returning c.status)
  select count(*) into v_ask from done where status in ('사람 확인', '숨김 권함');
  if v_ask > 0 then
    perform public.notify(p.id, '승인', '직접 볼 댓글이 ' || v_ask || '개 있습니다', '콘텐츠 제작실 배포의 댓글에서 확인해 주세요.', '/review?s=post&t=comments')
      from public.profiles p, public.content_review_roles r
     where p.active and not p.is_agent
       and case when exists (select 1 from public.profiles y where y.active and y.id = any (r.reviewers)) then p.id = any (r.reviewers) else p.role = 'admin' end;
  end if;
end $$;

create or replace function public.comment_reply_claim(p_id uuid, p_by uuid, p_text text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.comment_replies;
begin
  if p_by is null then
    if not public.comment_reply_on() then return null; end if;
    update public.comment_replies set status = '보내는 중', sent_by = null, sent_at = now(), error = null, updated_at = now()
     where id = p_id and status = '답글 준비' and reply <> '' returning * into r;
  else
    if not private.review_is_reviewer(p_by) then raise exception '검수자만 답글을 달 수 있습니다.' using errcode = '42501'; end if;
    if char_length(btrim(coalesce(p_text, ''))) not between 1 and 500 then raise exception '답글은 1자부터 500자까지입니다.' using errcode = '22023'; end if;
    update public.comment_replies set status = '보내는 중', reply = btrim(p_text), sent_by = p_by, sent_at = now(), error = null, updated_at = now()
     where id = p_id and status in ('새 댓글', '답글 준비', '사람 확인', '숨김 권함', '실패', '넘어감') returning * into r;
  end if;
  if r.id is null then return null; end if;
  return to_jsonb(r);
end $$;

create or replace function public.comment_reply_skip(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer(auth.uid()) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.comment_replies set status = '넘어감', reason = '사람이 넘김', updated_at = now() where id = p_id and status in ('새 댓글', '답글 준비', '사람 확인', '숨김 권함', '실패', '확인 필요');
  if not found then raise exception '이미 처리한 댓글입니다.' using errcode = '40001'; end if;
end $$;

-- 매체에서 가렸거나 다시 보이게 한 뒤에 적는다
create or replace function public.comment_reply_hidden(p_id uuid, p_by uuid, p_hide boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer(p_by) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  if p_hide then
    update public.comment_replies set status = '숨김', hidden_by = p_by, hidden_at = now(), error = null, updated_at = now() where id = p_id and status not in ('보내는 중', '답함');
  else
    update public.comment_replies set status = '사람 확인', reason = '숨겼다가 다시 보이게 했습니다.', hidden_by = null, hidden_at = null, error = null, updated_at = now() where id = p_id and status = '숨김';
  end if;
end $$;
revoke all on function public.comment_reply_hidden(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.comment_reply_hidden(uuid, uuid, boolean) to service_role;

-- 자동 답글이 꺼져 있어도 읽고 나누는 것까지는 한다
create or replace function private.comment_reply_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/comment-reply',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key), body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 140000);
end $$;
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('comment-hide', '콘텐츠 제작실', 'PC', '검수자', '댓글이 숨겨지는지',
   E'콘텐츠 제작실 › 배포 › ''댓글''에서 숨길 댓글의 ''숨기기''를 누릅니다.\n''게시물''을 눌러 로그인하지 않은 창에서 봅니다.\n''숨김''에서 ''다시 보이기''를 누릅니다.',
   '숨기면 다른 사람에게 안 보이고, 다시 보이기를 누르면 돌아옵니다.', '/review?s=post&t=comments', '2026-12-25', 1292)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
