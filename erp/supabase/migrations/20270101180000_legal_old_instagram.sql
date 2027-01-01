-- 예전 콘텐츠 화면의 인스타그램 바로 게시는 content_reviews 를 지나지 않아 법률 검토를 비켜 간다.
-- 한 번도 쓰지 않은 길이라 막는다(2027-01-01 확인 · 게시 기록 0건). 게시는 제작 › 한 주 편성에서.
create or replace function private.growth_ig_legal_stop() returns trigger
language plpgsql set search_path to '' as $$
begin
  raise exception '이 화면에서는 게시하지 않습니다. 제작 › 한 주 편성에서 법률 검토를 마치고 배포해 주세요.' using errcode = '22023';
end $$;
revoke all on function private.growth_ig_legal_stop() from public, anon, authenticated;
create or replace trigger growth_ig_legal_stop before insert on private.growth_ig_publish
  for each row execute function private.growth_ig_legal_stop();
