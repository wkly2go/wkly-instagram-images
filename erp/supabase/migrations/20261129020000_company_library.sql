-- 회사 자료실 (2026-11-29 대표 지시 '프로그램 구독정보 와 회사 자료, 양식을 저장 페이지를 만들어')
--  - company_subscriptions: 쓰는 프로그램 구독 (요금 · 결제일 · 계정) — 관리자만. 비밀번호는 저장하지 않음
--  - company_docs + 보관함 company-files: 회사 자료 · 양식 파일. 팀원 모두 읽고 올림, '관리자만 보기' 파일은 관리자만
create table if not exists public.company_subscriptions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  company text not null default '공통' check (company in ('공통', '아트리어', '더위클리')),
  plan text not null default '',
  amount numeric not null default 0 check (amount >= 0),
  currency text not null default 'KRW' check (currency in ('KRW', 'USD')),
  cycle text not null default '월' check (cycle in ('월', '연', '기타')),
  renew_on date,
  account text not null default '',
  pay_with text not null default '',
  used_by text not null default '',
  url text not null default '',
  memo text not null default '',
  active boolean not null default true,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.company_subscriptions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'company_subscriptions' and policyname = 'company_subscriptions_admin') then
    create policy company_subscriptions_admin on public.company_subscriptions for all to authenticated
      using ((select public.is_admin())) with check ((select public.is_admin()));
  end if;
end $$;
revoke all on public.company_subscriptions from anon;

create table if not exists public.company_docs (
  id uuid primary key default gen_random_uuid(),
  kind text not null default '자료' check (kind in ('자료', '양식')),
  category text not null default '',
  company text not null default '공통' check (company in ('공통', '아트리어', '더위클리')),
  title text not null check (length(btrim(title)) between 1 and 120),
  note text not null default '',
  file_path text not null,
  file_name text not null,
  file_size bigint not null default 0,
  mime text not null default '',
  admin_only boolean not null default false,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- 파일 자리와 '관리자만 보기'가 어긋나지 않게
  check ((admin_only and file_path like 'admin/%') or (not admin_only and file_path like 'team/%'))
);
create index if not exists company_docs_kind_idx on public.company_docs (kind, category);
alter table public.company_docs enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'company_docs' and policyname = 'company_docs_read') then
    create policy company_docs_read on public.company_docs for select to authenticated
      using ((select public.is_active_member()) and (not admin_only or (select public.is_admin())));
    create policy company_docs_insert on public.company_docs for insert to authenticated
      with check ((select public.is_active_member()) and (not admin_only or (select public.is_admin())));
    create policy company_docs_update on public.company_docs for update to authenticated
      using ((select public.is_admin()) or created_by = (select auth.uid()))
      with check ((select public.is_active_member()) and (not admin_only or (select public.is_admin())));
    create policy company_docs_delete on public.company_docs for delete to authenticated
      using ((select public.is_admin()) or created_by = (select auth.uid()));
  end if;
end $$;
revoke all on public.company_docs from anon;

insert into storage.buckets (id, name, public, file_size_limit)
values ('company-files', 'company-files', false, 52428800)
on conflict (id) do nothing;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'company_files_read') then
    create policy company_files_read on storage.objects for select to authenticated
      using (bucket_id = 'company-files' and ((name like 'team/%' and (select public.is_active_member())) or (name like 'admin/%' and (select public.is_admin()))));
    create policy company_files_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'company-files' and ((name like 'team/%' and (select public.is_active_member())) or (name like 'admin/%' and (select public.is_admin()))));
    create policy company_files_delete on storage.objects for delete to authenticated
      using (bucket_id = 'company-files' and ((select public.is_admin()) or owner_id = (select auth.uid())::text));
  end if;
end $$;

-- 갱신일 관리 · 알림: 지난 갱신일은 다음 회차로 넘기고, 연 구독 14일 전 · 모든 구독 3일 전에 관리자에게 한 통 (제목에 금액 없음)
create or replace function private.company_subscription_tick()
returns int language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Seoul')::date; names text; n int;
begin
  -- 지난 갱신일 → 오늘이거나 그 뒤의 가장 가까운 회차
  update public.company_subscriptions s
     set renew_on = n.d, updated_at = now()
    from (
      select c.id, case when (c.renew_on + make_interval(months => c.k))::date < today
                        then (c.renew_on + make_interval(months => c.k + c.step))::date
                        else (c.renew_on + make_interval(months => c.k))::date end as d
        from (
          select x.id, x.renew_on, x.step,
                 ((extract(year from age(today, x.renew_on))::int * 12 + extract(month from age(today, x.renew_on))::int) / x.step) * x.step as k
            from (select id, renew_on, case cycle when '월' then 1 else 12 end as step
                    from public.company_subscriptions
                   where active and renew_on is not null and renew_on < today and cycle in ('월', '연')) x
        ) c
    ) n
   where s.id = n.id;
  select string_agg(format('· %s (%s) — %s 갱신', s.name, s.company, to_char(s.renew_on, 'MM/DD')), E'\n' order by s.renew_on, s.name), count(*)
    into names, n
    from public.company_subscriptions s
   where s.active and s.renew_on is not null and (s.renew_on - today = 3 or (s.cycle = '연' and s.renew_on - today = 14));
  if coalesce(n, 0) = 0 then return 0; end if;
  insert into public.notifications (user_id, kind, title, body, link)
  select p.id, '시스템', format('프로그램 구독 갱신 예정 %s건', n), E'■ 곧 갱신되는 구독\n' || names || E'\n계속 쓸지 확인해 주세요.', '/company?tab=subs'
    from public.profiles p where p.active and p.role = 'admin' and not p.is_agent;
  return n;
end $$;
do $$ begin
  if not exists (select 1 from cron.job where jobname = 'company_subscription_tick') then
    perform cron.schedule('company_subscription_tick', '53 23 * * *', 'select private.company_subscription_tick()');
  end if;
end $$;
notify pgrst, 'reload schema';
