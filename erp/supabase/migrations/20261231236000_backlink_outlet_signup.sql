-- 백링크 매체 가입 안내 바로잡기 (2026-12-31 대표 '각 싸이트에 기고할 수 있도록 가입해줘')
-- 12/31 에 매체 화면을 직접 열어 본 것. 오픈애즈는 2026-08-21 에 온 인사이터 승인 메일을 확인해 '활동'으로 적는다. 사람이 이미 바꾼 상태는 덮지 않는다.
update public.backlink_outlets set apply_note = v.note, apply_url = v.url
from (values
  ('ditoday', '회원만 신청. 구글이나 카카오로 가입한 뒤 신청합니다.', 'https://ditoday.com/become-insighter'),
  ('mobiinside', '회원 아이디가 있어야 신청. 가입 화면의 사람 확인은 직접 합니다.', 'https://www.mobiinside.co.kr/editor_apply'),
  ('openads', '인사이터 승인됨(2026년 8월). 로그인해서 인사이터 페이지를 만들고 올립니다.', 'https://www.openads.co.kr/insighter/insighterCMS/insighterApply'),
  ('iboss', '회원만 신청. 마케팅과 직무 정보만 받습니다.', 'https://www.i-boss.co.kr/ab-6473'),
  ('tenmag', '회원 가입 없이 신청. 영어 견본 글 주소가 필요합니다.', 'https://10mag.com/write-for-us/'),
  ('vocus', '구글로 가입하면 바로 쓸 수 있습니다.', 'https://vocus.cc/signUp'),
  ('nugamag', '회원 가입 없이 신청. 회사로 신청할 수 있는지 안내가 없습니다.', 'https://nugamag.com/editor-application/')
) as v(key, note, url)
where public.backlink_outlets.key = v.key;
update public.backlink_outlets set state = '활동', state_at = now() where key = 'openads' and state = '신청 전';
