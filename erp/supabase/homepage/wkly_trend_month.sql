-- 월간 요약본 PDF(마케팅트렌드 '월간 트렌드 리포트' 카드의 'PDF 받기')의 글 고치기 · 2026-12-31
-- 홈페이지 DB(wkly-reco)에 직접 실행. 되돌리기는 맨 아래 원래 함수.
-- ① 달마다 사람이 확인한 한 줄 요약과 키워드를 두는 표. 비어 있으면 글의 첫 요약을 저절로 쓴다.
create table if not exists public.wkly_trend_digest (idx bigint primary key, line text not null, keyword text);
alter table public.wkly_trend_digest enable row level security;  -- 정책 없음: 아래 함수로만 읽힘
insert into public.wkly_trend_digest(idx,line,keyword) values
(176127288,'12월 1일부터 24일까지 하루에 한 칸씩 여는 달력형 상품이다. 해외에서는 일부 제품이 12월 전에 품절됐다.','어드벤트캘린더'),
(176112555,'명동과 경복궁 다음 코스로 북한산, 북악산, 관악산 같은 도심 산을 오르는 외국인을 다뤘다.','K등산'),
(176112456,'와플에 떡과 찹쌀떡 시트를 넣는 조합이 유행어로 소개됐다.',null),
(176127278,'광주 호박인절미, 부산 피자설기처럼 지역 떡집 메뉴가 전국에서 찾아오는 목적지가 됐다.','떡지순례'),
(176127284,'딕셔너리닷컴이 2026년 올해의 단어로 골랐다. 무엇이든 끝까지 밀어붙인다는 뜻으로 다른 단어 뒤에 붙인다.','맥싱'),
(176127262,'저금통 얼굴을 펜으로 고쳐 영화 속 캐릭터로 바꾸는 영상이 퍼지며 일부 매장에서 품절됐다.',null),
(176112501,'스타벅스는 작년보다 이틀 앞당겨 예약을 열었고, 먼저 공개한 케이크는 예약 당일 품절됐다.',null),
(177181357,'안전가옥은 기분으로, 서울책보고는 밤 시각으로, 교보문고는 책에서 뽑은 한 문장으로 책을 권했다.',null),
(176905193,'11월 말부터 백화점 디저트관에 올랐고, 출시 당일 몇 시간 만에 물량이 떨어지는 매장이 이어졌다.','머랭롤'),
(176906882,'광화문광장과 세종로공원에서 12월 11일부터 2027년 1월 10일까지 무료로 연다.',null),
(176906901,'팬톤이 2027년 올해의 컬러로 파랑과 초록 사이의 청록색을 발표했다.',null),
(176962707,'토스트를 만드는 15분 남짓한 1인칭 근무 영상이 12월 5일 조회수 1,200만 회를 넘었다.',null),
(176978267,'29CM에서 올해 1~10월 액막이 관련 상품 판매량이 전년 같은 기간보다 29배 넘게 늘었다.','개운소비'),
(177180543,'서른 살이 된 포켓몬과 다마고치, 마흔 살이 된 신라면이 서울에서 생일을 앞세운 공간을 열었다.','N주년팝업'),
(177180615,'가수와 캐릭터, 속옷과 캐릭터, 화장품과 카페처럼 업종이 다른 둘이 한 공간을 나눠 썼다.',null),
(177180619,'롯데월드몰, 성수동, 용산의 팝업은 상품을 진열하기 전에 규칙을 가르치는 자리부터 만들었다.',null),
(177073917,'팝업 네 곳에서 쓴 엽서는 우편, 추첨함, 댓글로 가는 곳이 갈렸다.',null),
(177180632,'뮷즈와 국가유산진흥원이 더현대 서울에 차례로 팝업을 열었고, 유물은 연말 선물과 장식이 됐다.',null),
(177180191,'롯데타운 잠실, 신세계 강남점, 더현대 서울의 팝업은 2022년 960건에서 2025년 2,160건으로 늘었다.','백화점팝업'),
(177180186,'옛 서울역, 잠실 잔디광장, 광화문광장, 공연장 뒤뜰이 부스 거리로 바뀌었다.','크리스마스마켓'),
(177180178,'듀오링고는 편의점, 가나디는 우체국, 치이카와는 병원의 모습을 빌렸다.','캐릭터팝업'),
(177180151,'드라마, 만화, 영화의 장면을 방으로 옮기고 방문객에게 풀거나 서거나 따라가는 역할을 맡겼다.',null),
(177175606,'네 칸 부스에 더해 움직임에 반응하는 부스, 촬영기사 스냅, 카메라 대여가 나왔다.',null),
(177175628,'티파니는 홀리데이 카페를, 루이비통은 연말 케이크를, 버버리는 성수 양조장과 협업 맥주를 냈다.',null),
(177176299,'광화문 해치마당, 아이파크몰, 신세계 강남점은 소원을 휴대폰으로 받아 화면에 띄우거나 답했다.',null),
(177175638,'아이파크몰, 더현대 서울, 롯데타운은 층과 광장을 하나의 길로 묶었다.',null),
(177175661,'해외 예약 플랫폼, 국·영문 지도, 외국인 전용 웰컴센터가 창구를 따로 냈다.',null),
(177176304,'12월 31일 자정에 맞춰 광화문과 명동의 화면 16곳이 같은 영상을 틀도록 준비했다.',null),
(177381034,'교보문고 온라인 다이어리 거래액은 9월 1일부터 11월 24일까지 37% 늘었다.',null),
(177381053,'서울스카이와 63스카이피크닉은 1월 1일 6시 30분 입장을, 산과 공원 15곳은 해맞이 행사를 준비했다.',null),
(177381057,'집에서 혼자 하던 뜨개질이 카페, 영화관, 쇼핑몰 팝업으로 나왔다.',null)
on conflict (idx) do update set line=excluded.line, keyword=excluded.keyword;
-- ② 월간 트렌드 · 상권 결산 글과 상시 안내 글(기획 방법 177397977)은 빼고, 빈칸이던 요약과 키워드를 채운다.
create or replace function public.wkly_trend_month(p_m text) returns jsonb language sql stable security definer set search_path to 'public' as $function$
select coalesce(jsonb_agg(jsonb_build_array(c.idx,title,category,to_char(published_at at time zone 'Asia/Seoul','YYYY.MM.DD'),
  coalesce(case when coalesce(thumb,'') like 'https://cdn.imweb.me/%' then thumb end,(select u from unnest(images) u where u like 'https://cdn.imweb.me/%' limit 1),thumb,photo,(images)[1]),
  coalesce('What? '||g.line,left(coalesce(body,story),6000),'What? '||btrim(split_part(regexp_replace(coalesce(summary,''),'^.*?What\?',''),'#',1)),''),
  left(coalesce(summary,''),400),
  case when g.keyword is not null then array[g.keyword] else coalesce(tags,'{}'::text[]) end) order by published_at asc),'[]'::jsonb)
from wkly_contents c left join wkly_trend_digest g on g.idx=c.idx
where board='trend' and not coalesce(hidden,false) and to_char(published_at at time zone 'Asia/Seoul','YYYY-MM')=p_m
  and title !~ '^월간 트렌드 \d{1,2}월호' and title !~ '^\d{4}년 \d{1,2}월 서울 팝업 상권 결산' and c.idx<>177397977
  and p_m < to_char(now() at time zone 'Asia/Seoul','YYYY-MM');
$function$;

-- ③ 카드에 적히는 그달 최신 글 세 줄(wkly_trend_months)에서도 상권 결산 글을 뺀다(2027-01-01 적용). 되돌리려면 덧붙인 조건만 지운다.
do $do$ declare d text; a text := $q$    and c.title !~ '^월간 트렌드 \d{1,2}월호'$q$; b text := $q$ and c.title !~ '^\d{4}년 \d{1,2}월 서울 팝업 상권 결산'$q$; begin
  d := pg_get_functiondef('public.wkly_trend_months'::regproc);
  if position(b in d) > 0 then return; end if;
  if (length(d)-length(replace(d,a,'')))/length(a) <> 1 then raise exception 'wkly_trend_months 모양이 바뀜'; end if;
  execute replace(d,a,a||b);
end $do$;

/* 되돌리기(2026-12-31 원래 함수)
create or replace function public.wkly_trend_month(p_m text) returns jsonb language sql stable security definer set search_path to 'public' as $function$
select coalesce(jsonb_agg(jsonb_build_array(idx,title,category,to_char(published_at at time zone 'Asia/Seoul','YYYY.MM.DD'),
  coalesce(case when coalesce(thumb,'') like 'https://cdn.imweb.me/%' then thumb end,(select u from unnest(images) u where u like 'https://cdn.imweb.me/%' limit 1),thumb,photo,(images)[1]),
  left(coalesce(body,story,summary,''),6000),left(coalesce(summary,''),400),coalesce(tags,'{}'::text[])) order by published_at asc),'[]'::jsonb)
from wkly_contents where board='trend' and not coalesce(hidden,false) and to_char(published_at at time zone 'Asia/Seoul','YYYY-MM')=p_m
  and p_m < to_char(now() at time zone 'Asia/Seoul','YYYY-MM');
$function$;
*/
