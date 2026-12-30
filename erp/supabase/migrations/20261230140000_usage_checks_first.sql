-- 실사용 확인: 먼저 확인할 10가지만 앞에, 이미 기록으로 되는 것이 드러난 확인은 저절로 '됨' (2026-12-30 대표 '인트라넷 개선사항 제안해' › '모두 개발해')
-- 확인 목록이 162건까지 늘었는데 한 건도 해 보지 않았다. ① 안 되면 실제 일이 멈추는 것 10가지만 앞에 두고 나머지는 접는다
-- ② 운영 기록만으로 됐다고 말할 수 있는 것은 하루 한 번 서버가 '기록으로 확인: …'으로 적어 사람 손을 던다.
-- 기록으로 다 볼 수 없는 것(그림이 바르게 섰는지 · 사진 순서 · 채널의 AI 목소리 표시 · 단추가 보이는지)은 여기에 넣지 않는다. 결과(상태 · 메모 · 담당)는 글을 고쳐도 그대로다.

alter table public.usage_checks add column if not exists priority smallint;
alter table public.usage_checks add column if not exists reopened_at timestamptz;
comment on column public.usage_checks.priority is '먼저 확인할 것의 순서(1 ~ 10). 비어 있으면 화면에서 접힌 나머지';
comment on column public.usage_checks.reopened_at is '결과를 지우고 대기로 되돌린 때. 이보다 앞선 기록으로는 저절로 됨으로 적지 않음';

-- 되돌리기 · 고친 뒤 다시 확인: 그 전의 기록으로 곧바로 다시 '됨'이 되지 않게 되돌린 때를 남긴다
create or replace function private.usage_check_reopened()
returns trigger language plpgsql set search_path to '' as $$
begin
  new.reopened_at := now();
  return new;
end $$;
revoke all on function private.usage_check_reopened() from public, anon, authenticated;
create or replace trigger usage_check_reopened before update of status on public.usage_checks
  for each row when (new.status = '대기' and old.status is distinct from '대기')
  execute function private.usage_check_reopened();

-- 먼저 확인할 10가지 — 처음 한 번만 고른다(나중에 순서를 바꾼 것을 되돌리지 않게)
do $$
begin
  if not exists (select 1 from public.usage_checks where priority is not null) then
    update public.usage_checks c set priority = v.n
      from (values
        ('phone-push', 1), ('cam-album', 2), ('mail-sender-rule', 3), ('submit-upload', 4), ('ledger-close', 5),
        ('receipt-drop', 6), ('estimate-share-link', 7), ('ast-leave', 8), ('team-dash', 9), ('desk-install-win', 10)
      ) as v(key, n)
     where c.key = v.key;

    -- 대표만 볼 수 있는 것은 대표에게
    update public.usage_checks c
       set assignee_id = (select p.id from public.profiles p where p.active and not p.is_agent and p.role = 'admin' and p.title = '대표' order by p.created_at limit 1)
     where c.priority is not null and c.status = '대기' and c.assignee_id is null and c.who = '대표';

    -- '누구나'는 팀원에게 고루: 휴대폰 확인은 최근 30일에 휴대폰으로 많이 연 사람부터. 할 일 · 알림은 만들지 않는다
    with people as (
      select p.id, row_number() over (order by count(a.user_id) desc, p.created_at, p.id) as n, count(*) over () as total
        from public.profiles p
        left join public.access_log a on a.user_id = p.id and a.source = 'mobile' and a.day > (now() at time zone 'Asia/Seoul')::date - 30
       where p.active and not p.is_agent and p.role <> 'admin'
       group by p.id, p.created_at
    ), items as (
      select c.id, row_number() over (order by (c.device = '휴대폰') desc, c.priority) as n
        from public.usage_checks c
       where c.priority is not null and c.status = '대기' and c.assignee_id is null and c.who = '누구나'
    )
    update public.usage_checks c set assignee_id = p.id
      from items i join people p on p.n = (i.n - 1) % p.total + 1
     where c.id = i.id;
  end if;
end $$;

-- 확인마다 운영 기록에 남은 근거 한 줄(proof)과 그 기록의 때(at). 근거가 없으면 줄이 나오지 않는다.
-- 여기 넣을 수 있는 것은 '이렇게 되면 됨'(expect)을 표만 보고 말할 수 있는 확인뿐. 금액 · 이름 · 주소는 적지 않는다.
create or replace function private.usage_check_evidence()
returns table (key text, proof text, at timestamptz)
language sql stable security definer set search_path to '' as $$
  with setting as (
    select s.key, s.value from public.app_settings s
     where s.key in ('company_subs_sync', 'ad_google_report_info', 'traffic_sync_info', 'ad_autopilot_info')
  ), shots as (
    -- 휴대폰 '촬영' 칸이 붙인 파일 이름(YYMMDD_HHMMSS)이고, 그날 휴대폰으로 인트라넷을 연 사람이 올렸고, 그 프로젝트의 날짜_현장사진 폴더에 실제로 있는 파일
    select u.id, u.project_id, u.shot_on, u.created_at, f->>'by' as who
      from public.field_uploads u
      cross join lateral jsonb_array_elements(u.files) f
      join public.drive_index d on d.id = f->>'id' and d.project_id = u.project_id
     where u.in_project and u.created_at >= '2026-12-13 00:00+09'
       and f->>'name' ~ '^[0-9]{6}_[0-9]{6}[_.]'
       and d.path ~ '03\.현장일보/01\.현장사진/[0-9]{6}_현장사진'
       and exists (select 1 from public.access_log a
                    where a.user_id::text = f->>'by' and a.source = 'mobile' and a.day = (u.created_at at time zone 'Asia/Seoul')::date)
  ), pairs as (
    -- 두 사람이 올린 날짜 줄이 그 프로젝트 · 그날에 하나뿐
    select s.id, max(s.created_at) as at from shots s
     where (select count(*) from public.field_uploads u where u.project_id = s.project_id and u.shot_on = s.shot_on) = 1
     group by s.id having count(distinct s.who) >= 2
  ), posted as (
    -- 한 편이 채널마다 한 번씩만 올라간 것 (손으로 올려 적은 것은 뺌)
    select p.review_id, min(p.updated_at) as first_at, max(p.updated_at) as at
      from public.reel_posts p where p.status = '올림'
     group by p.review_id
    having count(*) = count(distinct p.service) and bool_and(p.url is not null and p.via is distinct from 'hand')
  ), slots as (
    -- 정한 시각부터 30분 안에 올라간 자리
    select s.id, s.approved_by, p.at from public.auto_slots s join posted p on p.review_id = s.review_id
     where s.status = '올림' and s.approved_by is not null
       and p.first_at at time zone 'Asia/Seoul' >= s.day + s.hm::time and p.first_at at time zone 'Asia/Seoul' < s.day + s.hm::time + interval '30 minutes'
  )
  select 'cam-project-photo', format('휴대폰을 쓴 날 올린 사진 %s장이 드라이브 현장사진 폴더에 있음', count(*)), max(s.created_at) from shots s having count(*) > 0
  union all
  select 'cam-two-people', format('두 사람이 올린 사진이 한 날짜로 묶인 날 %s번', count(*)), max(p.at) from pairs p having count(*) > 0
  union all
  select 'site-measure-drive', format('실측 사진 %s장의 원본과 치수선이 드라이브에 저절로 저장됨', count(*)), max(s.copied_at)
    from public.site_photo_drive s
    join public.drive_index o on o.id = s.orig_file_id and o.path ~ '_실측사진/원본$'
    join public.drive_index m on m.id = s.marked_file_id and m.path ~ '_실측사진/치수선$'
   having count(*) > 0
  union all
  select 'company-drive', format('회사 자료 %s건이 드라이브에 저장됨', count(*)), max(c.created_at)
    from public.company_docs c where not c.admin_only and c.drive_file_id is not null and c.drive_url is not null and c.created_at >= '2026-12-13 00:00+09'
   having count(*) > 0
  union all
  select 'studio-popup-photo', format('팝업 아이템 사진 %s장의 원본이 드라이브에 저장됨', count(*)), max(p.created_at)
    from public.popup_photos p where p.drive_file_id is not null having count(*) > 0
  union all
  select 'video-edit', format('편집이 끝난 영상 %s편이 채널에 올라감', count(distinct v.id)), max(v.finished_at)
    from public.video_edit_jobs v
    join public.content_reviews r on r.reel_job_id = v.id
    join public.reel_posts p on p.review_id = r.id and p.status = '올림'
   where v.status = '완료' and v.preview_path is not null
     and exists (select 1 from public.notifications n where n.title like '영상 편집 완료%' and n.created_at >= '2026-11-27 00:00+09')
   having count(*) > 0
  union all
  select 'auto-week', format('승인한 %s편이 정한 시각에 한 번씩 올라감', count(*)), max(s.at) from slots s having count(*) > 0
  union all
  select 'review-by-member', format('관리자가 아닌 검수자가 승인한 %s편이 정한 시각에 올라감', count(*)), max(s.at)
    from slots s join public.profiles p on p.id = s.approved_by and p.role <> 'admin' having count(*) > 0
  union all
  -- 이미지 · 인터뷰 · 취재 칸은 비어 있으면 ''. reply_from 은 서버가 답을 읽었을 때만 적힘(사람이 고른 답은 근거가 아님)
  select 'popup-outreach', format('배포하기를 누른 섭외 메일 %s통이 나갔고, 온 답 %s건을 읽어 칸을 채움', o.sent, o.answered), least(o.sent_at, o.replied_at)
    from (select count(*) filter (where x.ok) as sent, max(x.sent_at) filter (where x.ok) as sent_at,
                 count(*) filter (where x.answered) as answered, max(x.replied_at) filter (where x.answered) as replied_at
            from (select p.sent_at, p.replied_at, p.approved_by is not null and p.sent_at >= p.approved_at as ok,
                         p.replied_at is not null and p.reply_from <> '' and (p.image || p.interview || p.visit) <> '' as answered
                    from public.popup_outreach p where p.sent_at is not null) x) o
   where o.sent > 0 and o.answered > 0
  union all
  select 'comment-reply-first', format('인스타그램 댓글 %s건에 저절로 답글이 달림', count(*)), max(c.sent_at)
    from public.comment_replies c where c.platform = 'instagram' and c.status = '답함' and c.sent_by is null and c.reply_id is not null having count(*) > 0
  union all
  select 'comment-reply-youtube', format('유튜브 댓글 %s건에 답글이 달림', count(*)), max(c.sent_at)
    from public.comment_replies c where c.platform = 'youtube' and c.status = '답함' and c.reply_id is not null having count(*) > 0
  union all
  select 'backlink-first', format('검사 결과가 있고 홈페이지 링크가 하나인 글 %s편', count(*)), max(b.created_at)
    from public.backlink_articles b
   where b.checks is not null and b.status <> '고칠 것' and (select count(*) from regexp_matches(b.body, 'thewklyn\.com', 'g')) = 1
   having count(*) > 0
  union all
  select 'company-subs-sync', '회사 메일 확인이 오류 없이 끝남', (s.value->>'at')::timestamptz
    from setting s where s.key = 'company_subs_sync' and s.value->>'ok' = 'true' and s.value->>'failed' = '0'
     and exists (select 1 from public.company_sub_events)
  union all
  select 'ad-google-report', '아트리어 구글 광고 수치가 두 시간 안에 들어옴', (s.value->>'at')::timestamptz
    from setting s where s.key = 'ad_google_report_info' and s.value->>'error' is null and (s.value->>'at')::timestamptz > now() - interval '2 hours'
     and exists (select 1 from public.ad_daily d where d.platform = 'Google' and d.campaign like '[아트리어]%' and d.updated_at > now() - interval '2 hours')
  union all
  select 'traffic-connect', '구글과 빙 검색 통계가 매일 아침 자동으로 들어옴', (s.value->>'ran_at')::timestamptz
    from setting s where s.key = 'traffic_sync_info' and (s.value->>'ran_at')::timestamptz > now() - interval '26 hours'
     and s.value#>>'{gsc,ok}' = 'true' and s.value#>>'{ga4,ok}' = 'true' and s.value#>>'{bing,ok}' = 'true'
  union all
  select 'chatgpt-ads-connect', 'ChatGPT 광고 성과가 자동으로 들어옴', (s.value->>'ran_at')::timestamptz
    from setting s where s.key = 'traffic_sync_info' and s.value#>>'{chatgpt_ad,ok}' = 'true' and (s.value#>>'{chatgpt_ad,rows}')::int > 0
  union all
  select 'naver-ad', format('네이버 캠페인 %s개와 어제 수치가 들어옴', (select count(*) from public.ad_naver_campaigns)), (s.value->>'ran_at')::timestamptz
    from setting s where s.key = 'ad_autopilot_info' and s.value->>'naver' = 'true'
     and exists (select 1 from public.ad_naver_campaigns)
     and exists (select 1 from public.ad_daily d where d.platform = 'Naver' and d.date >= ((s.value->>'ran_at')::timestamptz at time zone 'Asia/Seoul')::date - 1)
$$;
revoke all on function private.usage_check_evidence() from public, anon, authenticated;

-- 하루 한 번: 대기 중인 확인만, 기능을 만든 날과 되돌린 때 뒤의 근거가 있을 때만 '됨'으로. 사람에게 맡긴 할 일이 있으면 그 사람이 적게 둔다. 알림은 없다.
create or replace function private.usage_check_auto()
returns integer language plpgsql security definer set search_path to '' as $$
declare
  n integer;
begin
  update public.usage_checks c
     set status = '됨', note = '기록으로 확인: ' || e.proof || ' (' || to_char(e.at at time zone 'Asia/Seoul', 'YYYY.MM.DD') || ')', checked_by = null, checked_at = now()
    from private.usage_check_evidence() e
   where e.key = c.key and c.status = '대기' and c.task_id is null
     and e.at >= coalesce(c.since, date '2026-01-01')::timestamp at time zone 'Asia/Seoul'
     and e.at > coalesce(c.reopened_at, '-infinity'::timestamptz);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function private.usage_check_auto() from public, anon, authenticated;

select cron.schedule('usage_check_auto', '33 1 * * *', 'select private.usage_check_auto()');
select private.usage_check_auto();
