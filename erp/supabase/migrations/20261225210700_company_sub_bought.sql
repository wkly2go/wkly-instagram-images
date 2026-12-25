-- 2026-12-25 대표 '구독에서 구입한 프로그램은 별도로 구분해': 한 번 사서 계속 쓰는 프로그램을 주기 '구입' 으로 나눔
--  다음 결제일 알림 · 메일 자동 갱신은 월 · 연만 다루므로 그대로. 지금 영구 라이선스로 확인된 것은 GstarCAD 한 줄뿐
alter table public.company_subscriptions drop constraint if exists company_subscriptions_cycle_check;
alter table public.company_subscriptions add constraint company_subscriptions_cycle_check check (cycle in ('월', '연', '구입', '기타'));

do $$
begin
  -- 사람이 고친 것으로 적히지 않게(자동 갱신 표시)
  perform set_config('app.subs_sync', '1', true);
  update public.company_subscriptions set cycle = '구입', updated_at = now()
   where cycle = '기타' and active and name = 'GstarCAD (캐드)' and plan like '영구 라이선스%';
  perform set_config('app.subs_sync', '', true);
end $$;
