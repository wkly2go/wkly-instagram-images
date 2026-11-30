-- 2026-11-30 대표 'sns 인기영상은 … 최신영상으로 실시간 변경시켜'
-- YouTube popular list: every 2 hours 08:21–22:21 KST (was twice a day) and Korean shorts from the last 2 days (was 7).
-- Quota: about 102 units a run x 8 = ~820 of the free 10,000 a day. No DROP / DELETE / unschedule.
do $$
declare def text;
begin
  def := pg_get_functiondef('private.media_popular_youtube_tick()'::regprocedure);
  if position('interval ''7 days''' in def) > 0 then
    execute replace(def, 'interval ''7 days''', 'interval ''2 days''');
  end if;
end $$;

select cron.alter_job(jobid, schedule := '21 23,1,3,5,7,9,11,13 * * *')
from cron.job where jobname = 'media_popular_youtube';
