-- 줄마다 다시 계산되던 로그인 확인을 한 번만 계산하게 (Supabase 성능 점검 auth_rls_initplan 2건 · 2026-12-01)
--  조건의 뜻은 그대로 — auth.uid() · is_active_member() 를 (select …) 로 감쌈. DROP 없음.
alter policy sales_desk_read on public.sales_desk_messages
  using ((owner_id = (select auth.uid())) and (select public.is_active_member()));
alter policy ai_usage_read on public.growth_ai_usage
  using ((select public.is_active_member()) and ((user_id = (select auth.uid())) or (select public.is_admin())));
