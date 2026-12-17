-- 2026-10-21: AI 에이전트 지침이 쓰는 종류·상태를 허용 (기존 제약 때문에 '기타'로 저장되거나 실패하던 문제)
alter table public.research_items drop constraint research_items_kind_check;
alter table public.research_items add constraint research_items_kind_check check (kind = any (array[
  '거래처 리포트','팝업','브랜드','트렌드','경쟁사','인터뷰','기타',
  '디자인 사례','공공데이터','입찰 공고','시장조사','물가',
  '트렌드·밈','뉴스·이미지','디자인 리서치','콘텐츠 소재','촬영 요청','SEO 개선','리서치 요청'
]::text[]));
alter table public.research_items drop constraint research_items_status_check;
alter table public.research_items add constraint research_items_status_check check (status = any (array[
  '새 자료','검토 완료','활용','보관','승인 대기','승인','반려'
]::text[]));
update public.research_items set kind = case
    when title like '[사례]%' then '디자인 사례'
    when title like '[공공데이터]%' then '공공데이터'
    when title like '[입찰]%' then '입찰 공고'
    when title like '[SEO]%' then 'SEO 개선'
    when title like '[요청]%' then '리서치 요청'
    when title like '[팝업스케줄 캐러셀]%' or title like '[공간대관 캐러셀]%' or title like '[크루 소개]%' then '콘텐츠 소재'
    else kind end
where kind = '기타';;

