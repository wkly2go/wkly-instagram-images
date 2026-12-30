-- '지도' 댓글에 팝업 지도 링크를 메시지로 한 번 (2026-12-30 대표 '4번까지 반영하고')
--  메타의 비공개 답장은 댓글 하나에 한 번뿐이고 되돌릴 수 없어, 보내기 전에 여기서 자리를 잡는다. 보냈는지 모르는 것은 다시 내주지 않는다
alter table public.comment_replies add column if not exists dm_state text, add column if not exists dm_at timestamptz, add column if not exists dm_error text;
alter table public.comment_replies drop constraint if exists comment_replies_dm_state_check;
alter table public.comment_replies add constraint comment_replies_dm_state_check check (dm_state in ('보내는 중', '보냄', '실패', '확인 필요'));

create or replace function public.comment_dm_claim(p_id uuid) returns text
language plpgsql security definer set search_path to '' as $$
declare v text;
begin
  if not public.comment_reply_on() then return null; end if;
  perform pg_advisory_xact_lock(hashtext('comment_dm_claim'));
  -- 하루 100통까지, 같은 사람에게는 이레에 한 번
  if (select count(*) from public.comment_replies where dm_at > now() - interval '1 day') >= 100 then return null; end if;
  update public.comment_replies c set dm_state = '보내는 중', dm_at = now(), dm_error = null, updated_at = now()
   where c.id = p_id and c.platform = 'instagram' and c.status = '새 댓글' and c.dm_at is null and c.commented_at > now() - interval '7 days'
     and not exists (select 1 from public.comment_replies o where o.id <> c.id and o.author = c.author and o.author <> '' and o.dm_state in ('보내는 중', '보냄', '확인 필요') and o.dm_at > now() - interval '7 days')
  returning c.comment_id into v;
  return v;
end $$;
create or replace function public.comment_dm_done(p_id uuid, p_state text, p_error text) returns void
language sql security definer set search_path to '' as $$
  update public.comment_replies set dm_state = p_state, dm_error = left(p_error, 200), updated_at = now()
   where id = p_id and dm_state = '보내는 중' and p_state in ('보냄', '실패', '확인 필요');
$$;
revoke all on function public.comment_dm_claim(uuid), public.comment_dm_done(uuid, text, text) from public, anon, authenticated;
grant execute on function public.comment_dm_claim(uuid), public.comment_dm_done(uuid, text, text) to service_role;

-- 실제 다른 계정으로만 해 볼 수 있는 것
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('comment-map-dm', '마케팅', '휴대폰', '아무나', '지도 댓글에 메시지가 오는지',
   E'더위클리가 아닌 본인 인스타그램 계정으로 우리 게시물에 ''지도''라고 댓글을 답니다.\n오전 8시부터 밤 10시 사이에 10분쯤 기다립니다.\n메시지함과 메시지 요청함을 봅니다.',
   '팝업 지도 링크가 든 메시지가 한 통 오고, 댓글에도 답글이 달립니다.', '/review?s=post&t=comments', '2026-12-30', 1330)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
