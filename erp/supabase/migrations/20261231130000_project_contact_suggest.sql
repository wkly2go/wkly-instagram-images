-- 프로젝트 담당자를 메일에서 찾아 보여 주기 (2026-12-31)
-- 잰 것: 열린 프로젝트 35개에 연결된 담당자가 한 명도 없고, 그 가운데 34개는 거래처도 비어 있음 → '메일 쓰기'에 받는 사람이 안 채워지고 새 메일도 상대로는 안 붙음.
-- 이미 프로젝트에 붙은 메일의 상대를 모아 보여 주기만 하고, 잇는 것은 사람이 '연결'을 눌렀을 때만. '아님'을 누른 사람은 다시 보이지 않음.

create table if not exists public.project_contact_skips (
  project_id uuid not null references public.projects (id) on delete cascade,
  email text not null,
  by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (project_id, email),
  constraint project_contact_skips_email_check check (email = lower(email) and email ~ '^[^@[:space:]]+@[^@[:space:]]+$' and char_length(email) <= 254)
);
comment on table public.project_contact_skips is '메일에서 찾은 담당자 가운데 사람이 아니라고 한 주소 (다시 권하지 않음)';
create index if not exists project_contact_skips_by on public.project_contact_skips (by);
alter table public.project_contact_skips enable row level security;
revoke all on public.project_contact_skips from public, anon, authenticated;
grant select, insert, delete on public.project_contact_skips to authenticated;
drop policy if exists project_contact_skips_read on public.project_contact_skips;
create policy project_contact_skips_read on public.project_contact_skips for select to authenticated using ((select public.is_active_member()));
drop policy if exists project_contact_skips_add on public.project_contact_skips;
create policy project_contact_skips_add on public.project_contact_skips for insert to authenticated with check ((select public.is_active_member()));
drop policy if exists project_contact_skips_undo on public.project_contact_skips;
create policy project_contact_skips_undo on public.project_contact_skips for delete to authenticated using ((select public.is_active_member()));

-- p_project 를 주면 그 프로젝트(이미 연결한 사람은 뺌), 안 주면 담당자가 없는 열린 프로젝트 모두 · 한 프로젝트에 다섯 명까지
-- 우리 주소 · 알림과 영수증은 메일을 붙일 때와 같은 규칙(private.mail_own · mail_kind)으로 거르고, 후보로만 남은 메일(link_maybe)은 보지 않음
-- contact_id 가 있으면 client 는 그 사람의 거래처, 없으면 같은 메일 도메인을 쓰는 거래처(개인 메일 도메인은 짐작하지 않음)
create or replace function public.project_contact_suggest(p_project uuid default null)
returns table (project_id uuid, email text, name text, n integer, received integer, sent integer, last_at timestamptz,
               contact_id uuid, contact_name text, client_id uuid, client_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception '팀원만 볼 수 있습니다.' using errcode = '42501'; end if;
  return query
  with pr as (
    select p.id, p.client_id as cid from public.projects p
     where case when p_project is null
       then p.status in ('진행', '문의', '제안 · 견적', '견적 제출', '상담협의') and not exists (select 1 from public.project_contacts l where l.project_id = p.id)
       else p.id = p_project end
  ), mm as materialized (
    -- 그 프로젝트의 메일부터 추린 뒤(project_ids 색인)에만 아래의 주소 규칙을 부름 — 순서를 바꾸면 메일 전체에 규칙을 불러 몇 초가 걸림
    select mi.project_ids, mi.from_addr, mi.to_addr, mi.from_name, mi.subject, mi.sent_at from public.mail_index mi
     where mi.project_ids && (select coalesce(array_agg(pr.id), '{}') from pr) and mi.sent_at > now() - interval '12 months'
  ), m as materialized (
    select pr.id as pid, pr.cid, o.addr, mi.subject, mi.sent_at,
           lower(coalesce(mi.from_addr, '')) = o.addr as got,
           nullif(btrim(regexp_replace(coalesce(mi.from_name, ''), '["'']', '', 'g')), '') as nm
      from mm mi cross join lateral unnest(mi.project_ids) x(pid) join pr on pr.id = x.pid
      -- 우리가 다른 회사 주소로 보낸 메일도 받는 사람이 상대
      cross join lateral (select private.mail_other(case when private.mail_own(lower(btrim(coalesce(mi.from_addr, '')))) then '@thewklyn.com' else mi.from_addr end, mi.to_addr) as addr) o
  ), a as (
    select m.pid, m.cid, m.addr, count(*)::integer as n, (count(*) filter (where m.got))::integer as got, (count(*) filter (where not m.got))::integer as put,
           max(m.sent_at) as last_at, (array_agg(m.nm order by m.sent_at desc) filter (where m.got and m.nm is not null and position('@' in m.nm) = 0))[1] as nm
      from m
     where m.addr ~ '^[^@[:space:]]+@[^@[:space:]]+$' and not private.mail_own(m.addr)
       and coalesce(private.mail_kind(m.addr, m.subject), '') not in ('개인', '알림', '광고', '영수증')
       and not exists (select 1 from public.project_contact_skips s where s.project_id = m.pid and s.email = m.addr)
       and not exists (select 1 from public.mail_sender_rules r where r.addr = m.addr and r.action = 'ignore')
       and not exists (select 1 from public.project_contacts l join public.contacts c on c.id = l.contact_id where l.project_id = m.pid and lower(btrim(c.email)) = m.addr)
     group by 1, 2, 3
  ), t as (
    select a.*, row_number() over (partition by a.pid order by a.n desc, a.last_at desc, a.addr) as rn from a
  )
  select t.pid, t.addr, t.nm, t.n, t.got, t.put, t.last_at, k.id, k.name, g.id, g.name
    from t
    left join lateral (
      select c.id, c.name, c.client_id from public.contacts c where lower(btrim(c.email)) = t.addr
       order by (c.client_id is not distinct from t.cid) desc, c.created_at, c.id limit 1) k on true
    left join lateral (
      select z.id, z.name from public.clients z where z.id = coalesce(k.client_id, (
        select d.cid from (
          select c.client_id as cid, c.email as mail from public.contacts c
          union all select b.id, b.email from public.clients b
          union all select b.id, b.tax_email from public.clients b) d
         where k.id is null and not private.mail_free_domain(split_part(t.addr, '@', 2))
           and lower(split_part(btrim(d.mail), '@', 2)) = split_part(t.addr, '@', 2)
         group by d.cid order by count(*) desc, d.cid limit 1))) g on true
   where t.rn <= 5
   order by t.pid, t.rn;
end $$;
revoke all on function public.project_contact_suggest(uuid) from public, anon;
grant execute on function public.project_contact_suggest(uuid) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('project-contact-suggest', '프로젝트', 'PC · 휴대폰', '누구나', '메일에서 찾은 담당자를 잇고 메일 쓰기',
   E'거래처 화면에서 ''담당자가 없는 프로젝트''를 누릅니다.\n맞는 사람은 ''연결'', 아닌 사람은 ''아님''을 누릅니다.\n연결한 프로젝트를 열어 ''메일 쓰기''를 누릅니다.\n휴대폰에서도 ''메일 쓰기''를 눌러 봅니다.',
   '누른 프로젝트가 목록에서 빠지고, 메일 쓰기는 회사 메일 계정으로 열리며 받는 사람과 제목 머리가 채워져 있습니다.', '/clients', '2026-12-31', 1350)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
