-- Speed: RLS policies that called is_active_member() / is_admin() bare ran the function once per row
-- (drive_index has ~14k rows → a 500-row read took ~0.5s). Wrapping the call in (select ...) lets
-- Postgres run it once per query (initplan). Same meaning, no DROP.
alter policy drive_index_read on public.drive_index using ((select public.is_active_member()));
alter policy media_popular_read on public.media_popular using ((select public.is_active_member()));
alter policy mail_files_read on public.mail_files using ((select public.is_active_member()));
alter policy access_log_select on public.access_log using ((select public.is_active_member()));
alter policy attendance_select on public.attendance using ((select public.is_active_member()));
alter policy agent_instructions_select on public.agent_instructions using ((select public.is_active_member()));
alter policy app_settings_select on public.app_settings using ((select public.is_active_member()));
alter policy agent_directives_read on public.agent_directives using ((select public.is_active_member()));
alter policy field_uploads_read on public.field_uploads using ((select public.is_active_member()));
alter policy agent_prompt_edits_read on public.agent_prompt_edits using ((select public.is_active_member()));
alter policy api_agent_skills_admin_read on public.api_agent_skills using ((select public.is_admin()));
