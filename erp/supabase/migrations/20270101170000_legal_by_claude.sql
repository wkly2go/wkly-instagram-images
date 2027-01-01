-- 법률 검토는 사람이 칸을 누르지 않고 Claude 가 함 (대표 2027-01-01 22:42 '법률검토는 너가 하는거야 … 기준을 충족했음을 체크해서 알려주기만해')
-- 승인을 막는 트리거(content_legal_guard)는 그대로. 기록을 적는 쪽만 함수 legal-check 로 바뀜
drop function if exists public.content_legal_put(uuid, integer, jsonb);

-- 편 · 검수 건마다 마지막 결과와, 기록에 없어 사람에게 여쭌 것의 답
create table if not exists public.content_legal_looks (
  target text primary key check (target ~ '^(slot|review):[0-9a-f-]{36}$'),
  state text not null check (state in ('ok', 'fix', 'ask')),
  items jsonb not null default '[]',
  answers jsonb not null default '{}',
  by_id uuid references public.profiles (id) on delete set null,
  at timestamptz not null default now()
);
create index if not exists content_legal_looks_by on public.content_legal_looks (by_id);
alter table public.content_legal_looks enable row level security;
drop policy if exists content_legal_looks_read on public.content_legal_looks;
create policy content_legal_looks_read on public.content_legal_looks for select to authenticated using ((select public.is_active_member()));
revoke all on public.content_legal_looks from anon, authenticated;
grant select on public.content_legal_looks to authenticated;

-- 그림 · 글에서 본 것. 같은 것을 두 번 묻지 않으려고 둠(서버만)
create table if not exists public.content_legal_seen (key text primary key, seen jsonb not null, at timestamptz not null default now());
alter table public.content_legal_seen enable row level security;
revoke all on public.content_legal_seen from anon, authenticated;

create or replace function public.content_legal_pass(p_review uuid, p_version integer, p_answers jsonb, p_note text) returns void
language plpgsql security definer set search_path to '' as $$
declare r public.content_reviews;
begin
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found or r.version <> p_version then raise exception '그사이 내용이 바뀌었습니다. 화면을 새로 고쳐 주세요.' using errcode = '40001'; end if;
  if not private.legal_complete(r.kind, p_answers) then raise exception '법률 검토의 항목이 모자랍니다.' using errcode = '22023'; end if;
  insert into public.content_legal_checks (review_id, version, answers, note) values (p_review, p_version, p_answers, left(coalesce(p_note, ''), 500))
  on conflict (review_id, version) do update set answers = excluded.answers, note = excluded.note, by_id = null, at = now();
end $$;
revoke all on function public.content_legal_pass(uuid, integer, jsonb, text) from public, anon, authenticated;
grant execute on function public.content_legal_pass(uuid, integer, jsonb, text) to service_role;

create or replace function public.content_legal_faces(p_job uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  -- private.reel_faces_open 과 같은 기준(검수 건이 아직 없는 릴스도 봄)
  select exists (select 1 from public.video_edit_jobs j where j.id = p_job
    and (j.look ->> 'manual' = 'true' or position('방문객 얼굴이 남았는지 다시 확인하지 못했습니다' in concat(j.plan ->> 'voice_note', ' ', j.plan ->> 'research_note')) > 0)
    and not coalesce(j.faces_ok_at >= coalesce(j.finished_at, j.created_at), false))
$$;
revoke all on function public.content_legal_faces(uuid) from public, anon, authenticated;
grant execute on function public.content_legal_faces(uuid) to service_role;

-- 미리 볼 편: 앞으로 올릴 확인 대기와 승인 가운데 아직 안 봤거나 그 뒤에 바뀐 것, 한 번에 셋
create or replace function public.content_legal_due() returns text[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(t order by day, hm), '{}') from (
    select 'slot:' || s.id t, s.day, s.hm from public.auto_slots s
    left join public.studio_items i on i.id = s.studio_id
    left join public.content_legal_looks l on l.target = 'slot:' || s.id
    where s.status in ('확인 대기', '승인') and s.day >= (now() at time zone 'Asia/Seoul')::date
      and (l.target is null or l.at < greatest(coalesce(i.updated_at, '-infinity'), coalesce((select j.finished_at from public.video_edit_jobs j where j.id = s.job_id), '-infinity'), coalesce((select r.updated_at from public.content_reviews r where r.id = s.review_id), '-infinity')))
    order by s.day, s.hm limit 3) x
$$;
revoke all on function public.content_legal_due() from public, anon, authenticated;
grant execute on function public.content_legal_due() to service_role;

-- 개발 세션도 검토를 맡은 쪽이므로 종류를 가리지 않고 적을 수 있음. 본 것을 적는 조건은 그대로
create or replace function private.content_legal_by_session(p_review uuid, p_version integer, p_answers jsonb, p_note text, p_by uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare r public.content_reviews;
begin
  select * into r from public.content_reviews where id = p_review and removed_at is null for update;
  if not found or r.version <> p_version then raise exception '그사이 내용이 바뀌었습니다.' using errcode = '40001'; end if;
  if char_length(btrim(coalesce(p_note, ''))) < 10 then raise exception '무엇을 보고 확인했는지 적어 주세요.' using errcode = '22023'; end if;
  if not private.review_is_reviewer(p_by) or not private.legal_complete(r.kind, p_answers) then raise exception '법률 검토의 항목에 모두 답해 주세요.' using errcode = '22023'; end if;
  if p_answers ->> 'image' = 'later' and not private.legal_later_ok(p_review) then raise exception '이 글은 사진 허락을 먼저 받아야 합니다.' using errcode = '22023'; end if;
  insert into public.content_legal_checks (review_id, version, answers, note, by_id) values (p_review, p_version, p_answers, left(btrim(p_note), 500), p_by)
  on conflict (review_id, version) do update set answers = excluded.answers, note = excluded.note, by_id = excluded.by_id, at = now();
end $$;
revoke all on function private.content_legal_by_session(uuid, integer, jsonb, text, uuid) from public, anon, authenticated;

-- 저절로 보는 것은 이 함수만 더함 (한 편에 1센트가 안 되는 작은 모델 · 한 달 한도는 그대로)
update public.app_settings set value = jsonb_set(value, '{self}', coalesce(value -> 'self', '[]') || '["legal-check"]')
where key = 'ai_budget' and not coalesce(value -> 'self', '[]') ? 'legal-check';
select cron.schedule('legal_check', '9,24,39,54 * * * *', $$select private.auto_week_call('legal-check', 'due')$$);

update public.usage_checks set title = '배포 창의 법률 검토 결과',
  steps = E'제작 › 한 주 편성에서 확인 대기인 편을 엽니다.\n법률 검토 칸에 결과와 까닭이 보이는지 봅니다.\n''확인하고 배포''를 누릅니다.',
  expect = '통과한 편은 바로 배포되고, 고칠 곳이 있는 편은 까닭이 보이며 배포되지 않습니다.' where key = 'legal-check';
