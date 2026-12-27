-- 포트폴리오 자동 업데이트의 처리기 열쇠 확인을 영상 처리기와 같은 것으로 (2026-12-27)
-- 맥 처리기의 열쇠는 private.video_worker_tokens 에 있는데 agent_tokens 를 보고 있어 늘 거절됐다
create or replace function public.agent_portfolio_pending(p_token text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform private.video_worker_check(p_token);
  return exists (select 1 from public.portfolio_jobs where status = '대기' or (status = '만드는 중' and updated_at < now() - interval '1 hour'));
end $$;
revoke all on function public.agent_portfolio_pending(text) from public;
grant execute on function public.agent_portfolio_pending(text) to anon, authenticated, service_role;
