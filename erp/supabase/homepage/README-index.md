# 홈페이지 색인 — 아임웹과 홈페이지 서버에 둔 것 (2026-12-25)

지우거나 바꾸면 색인이 멈추는 것만 적는다.

- **아임웹 관리자 › 환경설정 › SEO › app-ads.txt**: 네이버 · 빙 IndexNow 열쇠 한 줄만(공개 값). 같은 값이 인트라넷 `app_settings.indexnow_key` 에 있다. 앱 광고를 하게 되어 이 파일을 써야 하면 `functions/search-index/engines.ts` 의 keyLocation 부터 옮긴다. robots.txt 안에 열쇠를 주석으로 적는 방법은 네이버가 403 으로 거절했다.
- **아임웹 robots.txt 의 `Sitemap: …/site-sitemap?s=wkly&fmt=xml&hl=0`**: 언어별 연결(hreflang)을 뺀 2.3MB 사이트맵. 네이버는 10MB 를 넘는 사이트맵을 받지 않는데 원래 것은 11.2MB 다. 원래 줄은 구글용이니 함께 둔다.
- **홈페이지 Supabase 함수 `site-sitemap`(v8)**: `hl=0` 이면 `<xhtml:link …/>` 를 빼고 내보낸다. 없으면 전과 같다.
- **홈페이지 DB 함수 `wkly_index_pages`**: `wkly_index_pages.sql`.
- 되돌리기: robots.txt 원본은 홈페이지 DB `wkly_static` 의 `imweb-robots-bak-20261222a`, app-ads.txt 는 원래 꺼짐 · 빈 값.
