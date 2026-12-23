-- 콘텐츠 제작실 › 직접 편집 (2026-12-23 대표 '켄바와 같은 기능의 컨텐츠 제작소를 만들어')
--  빈 화면에서 만드는 '자유 디자인'(series 'free')을 더함. 직접 편집한 모양은 doc.free 에 들어가 새 표는 없다.
--  이미 있는 콘텐츠와 템플릿은 바뀌지 않는다. 자유 디자인 템플릿만 한 장짜리를 허용한다.
alter table public.studio_items drop constraint studio_items_series_check;
alter table public.studio_items add constraint studio_items_series_check check (series in ('interview', 'tour', 'brand', 'items', 'venue', 'trend', 'free'));
alter table public.studio_templates drop constraint studio_templates_series_check;
alter table public.studio_templates add constraint studio_templates_series_check check (series in ('interview', 'venue', 'tour', 'trend', 'free'));
alter table public.studio_templates drop constraint studio_templates_shape;
alter table public.studio_templates add constraint studio_templates_shape check (case kind
  when 'carousel' then series is not null and body -> 'classic' is not distinct from 'true'::jsonb
    and jsonb_typeof(body -> 'pages') is not distinct from 'array' and jsonb_array_length(body -> 'pages') between case when series = 'free' then 1 else 2 end and 20
    and body -> 'photos' is not distinct from '{}'::jsonb
  else series is null and coalesce(body ->> 'template' in ('cuts', 'walkthrough', 'detail'), false) and coalesce(body -> 'target_seconds' in ('30', '45', '60'), false)
    and jsonb_typeof(body -> 'review_script') is not distinct from 'boolean' and jsonb_typeof(body -> 'instructions') is not distinct from 'string'
    and char_length(body ->> 'instructions') <= 2000 end);

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-canvas-edit', '마케팅', '휴대폰', '모두', '휴대폰에서 손가락으로 글과 사진을 옮길 수 있는지',
   E'콘텐츠 제작실 › 제작 › 캐러셀에서 만든 것을 하나 엽니다.\n그림의 글을 한 번 눌러 고른 뒤, 손가락으로 끌어 옮기고 모서리 동그라미로 크기를 바꿉니다.\n''되돌리기''를 누릅니다.',
   '고른 글만 움직이고, 화면이 함께 밀리지 않으며, 되돌리기를 누르면 처음 자리로 돌아갑니다.', '/review?m=carousel', '2026-12-23', 1272)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
