-- Tax calendar for the CEO's own assistant (server only). The page RPC acct_tax_calendar checks is_admin() with a login,
-- which the assistant's service connection does not have; this wrapper returns the same rows to service_role only.
create or replace function public.agent_acct_tax_calendar(p_from date, p_to date)
returns table(company text, task_key text, kind text, title text, period text, base_date date, due_date date, prep text, basis text, note text, done boolean, done_at timestamptz, memo text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception '기간을 다시 골라 주세요.'; end if;
  return query
    select e.company, e.task_key, e.kind, e.title, e.period, e.base_date, e.due_date, e.prep, e.basis, e.note,
           coalesce(t.done, false), t.done_at, t.memo
      from private.acct_tax_events(p_from, p_to) e
      left join public.acct_tax_tasks t on t.company = e.company and t.task_key = e.task_key
     order by e.due_date, e.company, e.kind;
end $$;
revoke execute on function public.agent_acct_tax_calendar(date, date) from public, anon, authenticated;
grant execute on function public.agent_acct_tax_calendar(date, date) to service_role;
