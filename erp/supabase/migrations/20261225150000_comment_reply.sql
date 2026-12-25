-- 우리 게시물 댓글에 자동 답글 (2026-12-25 대표 '각종 플렛폼에 댓글은 자동으로 달수있게 만들어')
--  서버 함수 comment-reply 가 10분마다 인스타그램 · 유튜브의 우리 게시물 댓글을 읽어, 답해도 되는 것에는 답글을 달고 나머지는 사람에게 넘긴다
--  처음에는 꺼져 있다. 관리자가 콘텐츠 제작실 › 배포 › 댓글에서 켜야만 답글이 나간다
create table if not exists public.comment_replies (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('instagram', 'youtube')),
  comment_id text not null check (char_length(comment_id) between 1 and 200),
  thread_id text not null check (char_length(thread_id) between 1 and 200),
  post_url text not null default '',
  post_text text not null default '',
  author text not null default '',
  body text not null,
  commented_at timestamptz not null,
  followup boolean not null default false,
  status text not null default '새 댓글' check (status in ('새 댓글', '답글 준비', '사람 확인', '보내는 중', '답함', '넘어감', '실패', '확인 필요')),
  reason text not null default '',
  reply text not null default '' check (char_length(reply) <= 500),
  reply_id text,
  error text,
  -- 비어 있으면 자동으로 단 것
  sent_by uuid references public.profiles (id),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, comment_id)
);
create index if not exists comment_replies_status_idx on public.comment_replies (status, commented_at desc);
create index if not exists comment_replies_sent_by_idx on public.comment_replies (sent_by);
alter table public.comment_replies enable row level security;
revoke all on table public.comment_replies from anon, authenticated;
grant select on table public.comment_replies to authenticated;
grant all on table public.comment_replies to service_role;
create policy comment_replies_read on public.comment_replies for select to authenticated using ((select public.is_active_member()));

create or replace function public.comment_secret_get(p_name text)
returns text language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name
    and p_name in ('INSTAGRAM_ACCESS_TOKEN', 'YOUTUBE_COMMENT_REFRESH_TOKEN', 'GOOGLE_CLIENT_SECRET', 'GDRIVE_SYNC_KEY') limit 1
$$;
create or replace function public.comment_youtube_token_set(p_value text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if length(coalesce(p_value, '')) not between 20 and 1000 then raise exception '토큰 형식을 확인해 주세요.' using errcode = '22023'; end if;
  select id into v_id from vault.secrets where name = 'YOUTUBE_COMMENT_REFRESH_TOKEN';
  if v_id is null then perform vault.create_secret(p_value, 'YOUTUBE_COMMENT_REFRESH_TOKEN', '유튜브 댓글 읽기와 답글 (comment-reply 함수)');
  else perform vault.update_secret(v_id, p_value); end if;
end $$;
create or replace function public.comment_reply_may(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$ select private.review_is_reviewer(p_user) $$;
create or replace function public.comment_reply_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> 'on')::boolean from public.app_settings where key = 'comment_reply'), false)
$$;
create or replace function public.comment_reply_info(p_info jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.app_settings (key, value, updated_at) values ('comment_reply_info', p_info, now())
  on conflict (key) do update set value = excluded.value, updated_at = now()
$$;

-- 읽은 댓글 넣기. 이미 있는 것은 그대로 두고, 앱에서 사람이 직접 답한 것은 답함으로 맞춘다
create or replace function public.comment_reply_collect(p_platform text, p_list jsonb, p_answered jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comment_replies (platform, comment_id, thread_id, post_url, post_text, author, body, commented_at, followup)
  select p_platform, x ->> 'comment_id', x ->> 'thread_id', coalesce(x ->> 'post_url', ''), coalesce(x ->> 'post_text', ''), coalesce(x ->> 'author', ''), x ->> 'body', (x ->> 'commented_at')::timestamptz, coalesce((x ->> 'followup')::boolean, false)
    from jsonb_array_elements(p_list) x
  on conflict (platform, comment_id) do nothing;
  update public.comment_replies set status = '답함', reason = '앱에서 직접 답했습니다.', reply = '', error = null, updated_at = now()
   where platform = p_platform and status in ('새 댓글', '답글 준비', '사람 확인', '실패') and comment_id in (select jsonb_array_elements_text(p_answered));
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
     where c.id = (x ->> 'id')::uuid and c.status = '새 댓글' and x ->> 'status' in ('답글 준비', '사람 확인', '넘어감')
    returning c.status)
  select count(*) into v_ask from done where status = '사람 확인';
  if v_ask > 0 and public.comment_reply_on() then
    perform public.notify(p.id, '승인', '직접 답할 댓글이 ' || v_ask || '개 있습니다', '콘텐츠 제작실 배포의 댓글에서 확인해 주세요.', '/review?s=post&t=comments')
      from public.profiles p, public.content_review_roles r
     where p.active and not p.is_agent
       and case when exists (select 1 from public.profiles y where y.active and y.id = any (r.reviewers)) then p.id = any (r.reviewers) else p.role = 'admin' end;
  end if;
end $$;

-- 한 댓글을 한 번만 내준다. 자동(p_by 없음)은 켜져 있고 준비된 답글만, 사람은 고친 글로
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
     where id = p_id and status in ('새 댓글', '답글 준비', '사람 확인', '실패', '넘어감') returning * into r;
  end if;
  if r.id is null then return null; end if;
  return to_jsonb(r);
end $$;
create or replace function public.comment_reply_done(p_id uuid, p_status text, p_reply_id text, p_error text)
returns void language sql security definer set search_path = '' as $$
  update public.comment_replies set status = p_status, reply_id = p_reply_id, error = left(p_error, 300),
    sent_at = case when p_status = '실패' then null else sent_at end, updated_at = now()
   where id = p_id and status = '보내는 중' and p_status in ('답함', '실패', '확인 필요')
$$;

-- ── 화면이 부르는 것
create or replace function public.comment_desk()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when (select public.is_active_member()) then jsonb_build_object(
    'on', public.comment_reply_on(),
    'instagram', exists (select 1 from vault.secrets where name = 'INSTAGRAM_ACCESS_TOKEN'),
    'youtube', exists (select 1 from vault.secrets where name = 'YOUTUBE_COMMENT_REFRESH_TOKEN'),
    'info', (select value from public.app_settings where key = 'comment_reply_info')) end
$$;
create or replace function public.comment_reply_switch(p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce((select public.is_admin()), false) then raise exception '관리자만 켜고 끌 수 있습니다.' using errcode = '42501'; end if;
  insert into public.app_settings (key, value, updated_at) values ('comment_reply', jsonb_build_object('on', coalesce(p_on, false), 'by', auth.uid(), 'at', now()), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;
create or replace function public.comment_reply_skip(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer(auth.uid()) then raise exception '검수자만 할 수 있습니다.' using errcode = '42501'; end if;
  update public.comment_replies set status = '넘어감', reason = '사람이 넘김', updated_at = now() where id = p_id and status in ('새 댓글', '답글 준비', '사람 확인', '실패', '확인 필요');
  if not found then raise exception '이미 처리한 댓글입니다.' using errcode = '40001'; end if;
end $$;

create or replace function private.comment_reply_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if not public.comment_reply_on() then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/comment-reply',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key), body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 140000);
end $$;

revoke all on function public.comment_secret_get(text), public.comment_youtube_token_set(text), public.comment_reply_may(uuid), public.comment_reply_on(), public.comment_reply_info(jsonb),
  public.comment_reply_collect(text, jsonb, jsonb), public.comment_reply_judged(jsonb), public.comment_reply_claim(uuid, uuid, text), public.comment_reply_done(uuid, text, text, text),
  public.comment_desk(), public.comment_reply_switch(boolean), public.comment_reply_skip(uuid), private.comment_reply_tick() from public, anon, authenticated;
grant execute on function public.comment_secret_get(text), public.comment_youtube_token_set(text), public.comment_reply_may(uuid), public.comment_reply_on(), public.comment_reply_info(jsonb),
  public.comment_reply_collect(text, jsonb, jsonb), public.comment_reply_judged(jsonb), public.comment_reply_claim(uuid, uuid, text), public.comment_reply_done(uuid, text, text, text) to service_role;
grant execute on function public.comment_desk(), public.comment_reply_switch(boolean), public.comment_reply_skip(uuid) to authenticated;
select cron.schedule('comment_reply', '6,16,26,36,46,56 * * * *', 'select private.comment_reply_tick()');
notify pgrst, 'reload schema';

-- 실제 계정으로 사람이 해 볼 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('comment-reply-first', '콘텐츠 제작실', 'PC', '관리자', '댓글에 답글이 저절로 달리는지',
   E'콘텐츠 제작실 › 배포 › ''댓글''에서 ''지금 확인''을 누릅니다.\n준비된 답글을 읽어 보고 ''자동 답글 켜기''를 누릅니다.\n20분 뒤 ''답함''을 열어 게시물 링크를 누릅니다.',
   '인스타그램 댓글 아래에 화면과 같은 답글이 한 번만 달려 있습니다.', '/review?s=post&t=comments', '2026-12-25', 1290),
  ('comment-reply-youtube', '콘텐츠 제작실', 'PC', '관리자', '유튜브 댓글이 이어지는지',
   E'콘텐츠 제작실 › 배포 › ''댓글''에서 유튜브 ''연결''을 누릅니다.\n더위클리 채널을 고르고 허용합니다.\n''지금 확인''을 누릅니다.',
   '유튜브 줄이 ''연결됨''으로 바뀌고 빨간 글이 없습니다.', '/review?s=post&t=comments', '2026-12-25', 1291)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
