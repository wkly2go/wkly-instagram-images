-- 콘텐츠 제작실 › 제안서 (2026-12-24 대표 "콘텐츠 제작실에 '제안서' 항목 넣어주고")
--  새 표는 없고 studio_items 의 종류(series)에 'proposal' 을 더한다. 이미 있는 콘텐츠는 바뀌지 않는다.
--  제안서는 14장으로 시작해 40장까지 늘릴 수 있고 장마다 직접 편집할 수 있어 크기 한도를 따로 둔다. PDF 로만 받고 검수 · 게시 · 광고로는 넘어가지 못하게 막는다.
alter table public.studio_items drop constraint studio_items_series_check;
alter table public.studio_items add constraint studio_items_series_check check (series in ('interview', 'tour', 'brand', 'items', 'venue', 'trend', 'free', 'proposal'));
alter table public.studio_items drop constraint studio_items_doc_check;
alter table public.studio_items add constraint studio_items_doc_check check (jsonb_typeof(doc) = 'object' and pg_column_size(doc) < case when series = 'proposal' then 800000 else 200000 end);
alter table public.studio_items add constraint studio_items_proposal_check check (series <> 'proposal' or review_id is null);

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-proposal-pdf', '마케팅', 'PC', '모두', '제안서를 PDF로 저장해 열었을 때 글과 사진이 그대로인지',
   E'콘텐츠 제작실 › 제작 › 제안서에서 ''이 템플릿으로 시작''을 누릅니다.\n글과 사진을 넣습니다.\n''PDF 저장''을 누르고 받은 파일을 엽니다.',
   '화면에서 본 모습과 같고, 잘린 글이 없으며, 사진이 선명합니다.', '/review?m=proposal', '2026-12-24', 1290)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
