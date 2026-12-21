-- 2026-12-19 타사 장점 B6: 끝난 프로젝트 카드의 '다음에 참고할 점' (사람이 적음 · 2,000자)
alter table public.projects add column if not exists lessons text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'projects_lessons_check') then
    alter table public.projects add constraint projects_lessons_check check (lessons is null or char_length(lessons) <= 2000);
  end if;
end $$;
comment on column public.projects.lessons is '끝난 프로젝트 카드: 다음에 참고할 점 (사람이 적음)';
