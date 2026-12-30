-- 브랜드에 보낼 메일 초안을 검수 화면에서 (2026-12-30 대표 '앞으로 이 초안 관련 이메일도 인트라넷으로 검수 받아')
--  - 검수 건 하나에 메일 하나. 받는 사람 · 참조 · 제목 · 본문 · 첨부 이름을 보고 고치고 '확인했습니다'를 누른다
--  - 여기서 메일이 나가지 않는다: 보내기는 사람이 회사 메일에서. 이 표를 읽어 저절로 보내는 길을 붙이지 말 것
--  - 확인한 뒤 내용이 바뀌면 저절로 '확인 대기'로 돌아간다 (확인받은 글과 보내는 글이 달라지지 않게)
create table if not exists public.review_mails (
  review_id uuid primary key references public.content_reviews (id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  mail_to text not null default '' check (char_length(mail_to) <= 500),
  mail_cc text not null default '' check (char_length(mail_cc) <= 500),
  subject text not null check (btrim(subject) <> '' and char_length(subject) <= 300),
  body text not null check (btrim(body) <> '' and char_length(body) <= 20000),
  files text[] not null default '{}' check (cardinality(files) <= 30),
  status text not null default '확인 대기' check (status in ('확인 대기', '확인함')),
  version int not null default 1,
  confirmed_by uuid references public.profiles (id) on delete set null,
  confirmed_at timestamptz,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index if not exists review_mails_confirmed_by_idx on public.review_mails (confirmed_by);
create index if not exists review_mails_updated_by_idx on public.review_mails (updated_by);
alter table public.review_mails enable row level security;
revoke all on table public.review_mails from anon, authenticated;
grant select on table public.review_mails to authenticated;
grant all on table public.review_mails to service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'review_mails' and policyname = 'review_mails_read') then
    create policy review_mails_read on public.review_mails for select to authenticated using ((select public.is_active_member()));
  end if;
end $$;

create or replace function private.review_mail_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.mail_to, new.mail_cc, new.subject, new.body, new.files) is distinct from (old.mail_to, old.mail_cc, old.subject, old.body, old.files) then
    new.version := old.version + 1; new.status := '확인 대기'; new.confirmed_by := null; new.confirmed_at := null; new.updated_at := now();
    new.updated_by := (select auth.uid());
  end if;
  return new;
end $$;
create or replace trigger review_mails_touch before update on public.review_mails for each row execute function private.review_mail_touch();

-- 화면에서 고치기 (첨부 이름은 메일에 실제로 붙인 것이라 화면에서 바꾸지 않는다)
create or replace function public.review_mail_save(p_review uuid, p_version int, p_to text, p_cc text, p_subject text, p_body text)
returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if not private.review_person((select auth.uid())) then raise exception '고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  if btrim(coalesce(p_subject, '')) = '' or btrim(coalesce(p_body, '')) = '' then raise exception '제목과 본문을 적어 주세요.' using errcode = '22023'; end if;
  update public.review_mails set mail_to = btrim(coalesce(p_to, '')), mail_cc = btrim(coalesce(p_cc, '')), subject = btrim(p_subject), body = btrim(p_body)
   where review_id = p_review and version = p_version returning version into v;
  if not found then raise exception '그사이 메일이 바뀌었습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
  return v;
end $$;

-- 확인: 검수자가 지금 본 글 그대로일 때만
create or replace function public.review_mail_confirm(p_review uuid, p_version int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.review_is_reviewer((select auth.uid())) then raise exception '검수자만 확인할 수 있습니다.' using errcode = '42501'; end if;
  update public.review_mails set status = '확인함', confirmed_by = (select auth.uid()), confirmed_at = now()
   where review_id = p_review and version = p_version and btrim(mail_to) <> '';
  if not found then raise exception '받는 사람이 비었거나 그사이 메일이 바뀌었습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
end $$;

-- 초안이 들어오면 대표에게 한 번. 화면에서 사람이 고친 것은 다시 알리지 않고, Claude 가 고쳐 넣은 새 글만 다시
create or replace function private.review_mail_tick()
returns int language plpgsql security definer set search_path = '' as $$
declare v record; n int := 0;
begin
  for v in select m.id, m.review_id, m.version, r.title from public.review_mails m join public.content_reviews r on r.id = m.review_id
             left join private.review_alerts a on a.ref = m.id
            where m.status = '확인 대기' and m.updated_by is null and r.removed_at is null and r.status <> '내림'
              and m.updated_at < now() - interval '3 minutes' and (a.ref is null or a.version < m.version)
            order by m.updated_at loop
    if private.review_alert(v.id, '브랜드에 보낼 메일 ' || v.title, '보내기 전 메일입니다. 받는 사람과 내용을 확인해 주세요. 여기서 저절로 나가지 않습니다.', '/review?id=' || v.review_id || '&part=mail', v.version) then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function public.review_mail_save(uuid, int, text, text, text, text), public.review_mail_confirm(uuid, int) from public, anon;
grant execute on function public.review_mail_save(uuid, int, text, text, text, text), public.review_mail_confirm(uuid, int) to authenticated;
revoke all on function private.review_mail_touch(), private.review_mail_tick() from public, anon, authenticated;
select cron.schedule('review_mail_tick', '*/5 0-12 * * *', 'select private.review_mail_tick()');

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('review-mail', '콘텐츠 제작실', '아이폰', '검수자', '브랜드에 보낼 메일을 검수 화면에서 확인하기',
   E'''검수 확인: 브랜드에 보낼 메일'' 알림을 누릅니다.\n받는 사람과 제목, 본문, 첨부 파일 이름을 봅니다.\n고칠 것이 있으면 고치고 ''저장하고 확인''을, 없으면 ''메일 확인''을 누릅니다.',
   '알림에서 메일 칸이 바로 보이고, 누른 뒤 ''확인함''으로 바뀝니다. 메일은 나가지 않습니다.', '/review', '2026-12-30', 1330)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;

notify pgrst, 'reload schema';
