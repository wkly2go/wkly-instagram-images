-- 네이버 메일: 예전 메일에 답장하며 제목만 새 일로 바꾼 것을 앞 프로젝트에 붙이지 않기 (2027-01-01 대표 '둘 다 운영에 진행')
-- 지메일은 제목이 바뀌면 대화를 나누지만 네이버 메일의 대화는 답장 머리글로만 잇는다 → 다른 일의 견적 · 제안이 앞 프로젝트에 붙었음.
-- 저절로 이은 '같은 대화'는 제목이 이어지거나 그 프로젝트의 말이 들어 있을 때만 붙이고, 아니면 후보로 남긴다. 사람이 붙인 대화와 지메일은 그대로.

-- 제목에서 숫자 · 기호를 뺀 것 ('… - 20250721' 과 '… - 20250722' 는 같은 제목)
create or replace function private.mail_topic(p_subject text)
returns text language sql immutable set search_path to '' as $$
  select regexp_replace(private.mail_bare(p_subject), '[^a-z가-힣]+', '', 'g')
$$;

create or replace function private.mail_same_topic(p_id text, p_thread text, p_subject text, p_text text, p_projects uuid[])
returns boolean language sql stable security definer set search_path to '' as $$
  select private.mail_topic(p_subject) = ''
    -- 제 근거로 그 프로젝트에 붙은 메일과 제목이 이어짐 (대화만 보고 붙은 메일은 근거로 치지 않음)
    or exists (select 1 from public.mail_index m cross join lateral (select private.mail_topic(m.subject) as a, private.mail_topic(p_subject) as b) t
                where m.thread_id = p_thread and m.id <> p_id and m.project_ids && p_projects and m.link_why is distinct from '같은 대화'
                  and (t.a = t.b or (least(length(t.a), length(t.b)) >= 8 and (position(t.a in t.b) > 0 or position(t.b in t.a) > 0))))
    -- 그 프로젝트의 말이 제목이나 첨부 이름에 있음
    or exists (select 1 from private.mail_words w where w.project_id = any (p_projects) and w.weight >= 2.5
                and case when w.word ~ '[가-힣]' then position(w.word in regexp_replace(p_text, '\s+', '', 'g')) > 0 and (length(w.word) >= 5 or p_text ~ ('[^가-힣]' || replace(w.word, '.', '\.')))
                         else position(w.word in p_text) > 0 and p_text ~ ('[^a-z0-9]' || replace(w.word, '.', '\.') || '[^a-z0-9]') end)
$$;
revoke all on function private.mail_topic(text), private.mail_same_topic(text, text, text, text, uuid[]) from public, anon, authenticated;

-- 운영의 함수를 읽어 그 줄 앞에만 더한다 (찾지 못하면 멈춤 · 두 번 적용해도 같음)
do $mig$
declare
  f constant regprocedure := 'private.mail_decide(text,text,text,text,text,text,text,text[],timestamptz)'::regprocedure;
  d text := pg_get_functiondef(f);
  o constant text := 'if cardinality(v_ids) > 1 then maybe := maybe || v_ids; v_ids := ''{}''; end if;';
begin
  if position('private.mail_same_topic(' in d) > 0 then return; end if;
  if (length(d) - length(replace(d, o, ''))) / length(o) <> 1 then raise exception 'mail_decide: 바꿀 줄을 찾지 못했습니다'; end if;
  execute replace(d, o, E'-- 네이버 메일은 제목을 새 일로 바꿔 답장해도 한 대화라, 대화의 프로젝트마다 주제가 맞는지 봄 · 아니면 후보로만 (2027-01-01)\n'
    || E'      if p_id like ''naver:%'' then maybe := maybe || v_ids; v_ids := coalesce((select array_agg(x) from unnest(v_ids) x where private.mail_same_topic(p_id, p_thread, p_subject, v_text, array[x])), ''{}''); end if;\n      ' || o);
end $mig$;

-- 이미 대화만 보고 붙은 네이버 메일을 한 번 다시 봄 (앞 상태는 남겨 둠 · 사람이 붙이고 뗀 것은 그대로)
create table if not exists private.mail_link_backup_20270101 (id text primary key, project_ids uuid[], link_how text, link_why text, link_maybe uuid[], saved_at timestamptz not null default now());
revoke all on private.mail_link_backup_20270101 from public, anon, authenticated;
do $mig$
declare v_id text; i integer;
begin
  if exists (select 1 from private.mail_link_backup_20270101) then return; end if;
  insert into private.mail_link_backup_20270101 (id, project_ids, link_how, link_why, link_maybe)
    select m.id, m.project_ids, m.link_how, m.link_why, m.link_maybe from public.mail_index m where m.id like 'naver:%' and m.link_how = 'thread';
  -- 먼저 모두 비우고 다시 봄 — 잘못 붙은 것끼리 서로 근거가 되지 않게
  update public.mail_index m set project_ids = private.mail_apply_overrides(m.id, '{}'), link_how = null, link_why = null, link_maybe = '{}'
   where m.id in (select b.id from private.mail_link_backup_20270101 b);
  for i in 1..2 loop
    for v_id in select m.id from public.mail_index m join private.mail_link_backup_20270101 b on b.id = m.id where cardinality(m.project_ids) = 0 order by m.sent_at nulls first, m.id loop
      update public.mail_index set subject = subject where id = v_id;
    end loop;
  end loop;
end $mig$;
