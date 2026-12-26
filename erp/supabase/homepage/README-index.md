# 홈페이지 색인 — 아임웹과 홈페이지 서버에 둔 것 (2026-12-25)

지우거나 바꾸면 색인이 멈추는 것만 적는다.

- **아임웹 관리자 › 환경설정 › SEO › app-ads.txt**: 네이버 · 빙 IndexNow 열쇠 한 줄만(공개 값). 같은 값이 인트라넷 `app_settings.indexnow_key` 에 있다. 앱 광고를 하게 되어 이 파일을 써야 하면 `functions/search-index/engines.ts` 의 keyLocation 부터 옮긴다. robots.txt 안에 열쇠를 주석으로 적는 방법은 네이버가 403 으로 거절했다.
- **아임웹 robots.txt 의 `Sitemap: …/site-sitemap?s=wkly&fmt=xml&hl=0`**: 언어별 연결(hreflang)을 뺀 2.3MB 사이트맵. 네이버는 10MB 를 넘는 사이트맵을 받지 않는데 원래 것은 11.2MB 다. 원래 줄은 구글용이니 함께 둔다.
- **홈페이지 Supabase 함수 `site-sitemap`(v8)**: `hl=0` 이면 `<xhtml:link …/>` 를 빼고 내보낸다. 없으면 전과 같다.
- **홈페이지 DB 함수 `wkly_index_pages`**: `wkly_index_pages.sql`.
- 되돌리기: robots.txt 원본은 홈페이지 DB `wkly_static` 의 `imweb-robots-bak-20261222a`, app-ads.txt 는 원래 꺼짐 · 빈 값.

## 2026-12-26 색인 · SEO · AI 인용 정리 (모두 홈페이지 Supabase 와 아임웹 · 디자인은 그대로)

- **사이트맵(DB 함수 `wkly_sitemap_refresh`)**: 대관 공간 글은 `/space` 주소만 싣는다. 같은 글이 `/POPUP-ITEMS` · `/schedule` 주소로도 실려 빈 화면이 열리던 것을 뺐다. 되돌리기: `wkly_fn_bak` 의 `wkly_sitemap_refresh-20261226space`.
- **팝업 주소 채우기(DB 함수 `wkly_popup_addr_fill` · cron `wkly-popup-addr` 세 시간마다)**: 비어 있는 주소만 `wkly_popups.address` 로 채운다. 있는 값은 고치지 않는다. 첫 실행 전 값: `wkly_contents_addr_bak_20261226`.
- **행사 정보(Event)는 한 벌만(`wkly_static` 의 `wk-seo`)**: 서버가 준 Event 가 있으면 넣지 않고, 늦게 오면 자기 것을 지운다. 되돌리기: `wk-seo-bak-20261226ev`.
- **h1**: `/space` 는 '팝업스토어 대관 공간', `/popup-portfolio` 는 '팝업 프로젝트 포트폴리오'. 화면의 큰 문구는 같은 모양의 div(`.wk-h1v`)다. 문구를 h1 로 되돌리지 말 것(쪽마다 h1 하나). 되돌리기: `pe-sp-bak-20261226h1` · `pe-pf-bak-20261226h1`. Header 의 `wk-pg-pre` 버전은 152.
- **함수 `wkly-llms`(v11)**: 대관 공간 글은 공간 묶음에만, 글마다 주소 한 줄.
- **아임웹 llms.txt 는 2,000자까지만 저장된다**(줄 바꿈을 두 글자로 셈). 넘으면 경고 없이 뒤가 잘리니 1,950자 안쪽으로 두고, 저장한 뒤 `https://www.thewklyn.com/llms.txt?r=<아무 값>` 의 끝줄을 확인한다.
- **홈페이지를 한꺼번에 훑지 말 것**: 1,000쪽쯤 이어서 열면 아임웹이 그 컴퓨터를 한동안 429 로 막는다.
- 구글이 '색인을 막는 표시가 있음'이라고 한 공간 글 10편은 비밀글일 때 읽어 간 기록이다(지금은 막혀 있지 않음). 구글 화면에서 다시 읽기를 요청해야 풀린다.

## 2026-12-26 밤: 예전 글까지 모두 알리기 (대표 '모든 포털 색인하고 seo,geo,aeo 개선 작업 시작해')

- **`wkly_index_pages` 는 이제 기간 없이 모든 글을 준다**(기본값 45 → 3650일). 인트라넷은 45일이 지난 글을 `search_index_pages.archive` 로 받아 네이버와 빙 IndexNow 에 글마다 한 번만, 매시간 100건씩 새 글부터 알린다(`20261226230000_search_index_all.sql`). 화면에는 예전처럼 최근 글만 보인다.
- **대관 공간 글 첫 문단**: 아임웹은 본문 맨 앞을 검색 설명으로 내보낸다. '[ext][led]' 같은 사진 자리 표시와 제작 메모가 설명으로 나가던 공간 글 앞에 소개 문단을 넣었다(화면에는 보이지 않음 · 공간 상세 코드가 따로 그림). 새 공간 글도 첫 문단을 소개 문장으로 시작할 것. 원문: 맥미니 크롬 `wkly.imweb.me` Cache Storage `wkbak` 의 `/wkbak-20261226sp-<글 번호>`.
- **공간 글 15편은 사이트맵에서 뺐다**: Header 의 `__wkAllow` 목록에 없는 옛 공간 글은 열면 `/space/` 로 보낸다. 다시 공개하면 `__wkAllow` 와 `wkly_sitemap_refresh` 의 번호 목록을 함께 고칠 것. Plat1399(175275553)는 숨은 사본 때문에 빠져 있어 넣었다. 되돌리기: `wkly_fn_bak` 의 `wkly_sitemap_refresh-20261226plat` · `-20261226retired`.
- **질문에 맞춘 검색 제목 3건**(`wkly_seo` 1399 · 39 · 1403): 되돌리기 `wkly_fn_bak` 의 `seo-titles-20261226`.
