-- 홈페이지 기사는 전문이 게시 문구 칸에 들어가 검수자가 다 읽고 승인한다 (인스타그램 등은 5,000자 그대로)
alter table public.content_reviews drop constraint if exists content_reviews_caption_check;
alter table public.content_reviews add constraint content_reviews_caption_check
  check (char_length(caption) <= case when kind = '홈페이지' then 20000 else 5000 end);
