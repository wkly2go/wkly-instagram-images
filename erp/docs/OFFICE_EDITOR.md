# 문서 편집기 (엑셀 · 워드 · 파워포인트 · 한글)

2026-12-26 대표 지시 '엑셀과 파워포인트 워드, 한글파일을 열때 무조건 인트라넷으로 열어서 편집할 수 있도록'.

## 어떻게 이어지나
- 여는 곳은 하나: `src/lib/office.ts` 의 `openOffice`. 링크는 `openLink` 가, 첨부 파일은 `FileViewer` 가 여기로 넘긴다.
- 창은 하나: `src/components/OfficeWindow.tsx`. 편집기는 다른 주소의 iframe 이라 인트라넷 로그인 정보를 볼 수 없다.
- 넘기기 전 확인(`src/lib/officeFit.ts`): 편집기는 못 연 파일도 '열림'이라고 답하고 매크로 · 쇼 확장자를 받지 않는다. 그래서 파일 속을 먼저 보고 형식을 맞추거나 막는다. 새 형식도 여기에 더할 것. CSV 의 전화번호 · 계좌번호(0 으로 시작 · 16자리 이상)는 글 그대로 둔다.
- 문서는 브라우저 안에서만 다룬다. 편집기 사이트는 바깥으로 보내는 요청을 막아 둔다(`office/_headers` 의 connect-src).
- 저장 규칙(`src/lib/officeDrive.ts`): 원본은 그대로 두고 같은 폴더에 `이름_수정` 새 파일. 그 뒤로는 인트라넷이 만든 그 파일만 이어서 고친다. 연 뒤에 다른 사람이 먼저 고쳤으면 `_수정2` 로 따로 저장한다.
- 폴더를 모르는 첨부와 외부 협업방 폴더(03.외부공유)의 문서는 `#연도 › #WKLY_연도 › 문서 편집`. 협업방 폴더에 두면 거래처가 바로 보기 때문이다.
- 채팅 첨부와 '관리자만' 회사 자료는 드라이브에 두지 않고 내려받는다. 볼 수 없는 사람이 드라이브에서 보게 되기 때문이다.
- 외부 협업방 손님 화면(GuestRoom)은 편집 창을 쓰지 않는다.
- 위클리 보드: 넣은 문서의 원본 id 를 슬라이드(`customData.src`)에 적고 '원본 편집'으로 연다. 저장하고 닫으면 고친 내용으로 새 슬라이드를 뒤에 넣는다(앞의 슬라이드는 지우지 않음).

## 되는 것과 안 되는 것
| 형식 | 열기 | 저장 |
|---|---|---|
| xlsx · docx · pptx | 그대로 | 그대로 |
| xls · doc · ppt | 그대로 (ppt 차트는 빠질 수 있음) | xlsx · docx · pptx |
| xlsm · docm · pptm · ppsx · 서식 파일(xltx · dotx · potx) | 매크로를 빼고 | xlsx · docx · pptx |
| csv · tsv · 속이 웹 문서인 xls(은행 · 홈택스) | 표만 엑셀로 | xlsx |
| ods · odt · odp · rtf | 그대로 | 그대로 |
| 암호가 걸렸거나 손상된 파일 | 열지 않고 까닭을 알림 | |
| hwp · hwpx | 글과 표만 | docx |
| 구글 문서 · 시트 · 슬라이드 | 구글 편집기로 | 구글 |

휴대폰에서는 보기로 열고 '고치기'를 눌러야 고친다(도구가 작음).

## 편집기 사이트
2026-12-26 에 올렸다: `https://6fad6293.wkly-erp.pages.dev` (Cloudflare Pages 의 미리보기 배포 하나를 그대로 쓴다 — **Cloudflare 에서 이 배포를 지우지 말 것**, 지우면 문서 편집 창이 열리지 않는다).

- 다시 만들 때: `office/host.json` 의 `url` 을 null 로 바꾸고 작업 브랜치에 올리면 그 배포가 편집기가 된다. 배포의 고정 주소를 `url` 에 적고 main 에 합친다. main 빌드는 편집기를 만들지 않는다.

- `node scripts/office-site.mjs --out <폴더>` 가 공개 묶음을 받아 해시를 확인하고 만든다. 주소는 `office/host.json` 의 `url`.
- `url` 이 null 이면 인트라넷은 예전처럼 연다. 개발할 때는 `VITE_OFFICE_URL` 로 바꿔 볼 수 있다.
- 편집기를 새로 만들면 주소를 바꾼 뒤 엑셀 · 워드 · PPT · 한글을 하나씩 열고 저장해 본다.

## 라이선스
편집기는 ONLYOFFICE 에서 갈라져 나온 Euro-Office 이고 AGPL-3.0 이다.
- 원본 코드: https://github.com/Euro-Office
- 받은 묶음(npm `@kreijstal/*`)과 글꼴 · 변환기(https://github.com/ranuts/document)의 정확한 판과 해시: `scripts/office-site.mjs`
- 우리가 더한 파일: `office/embed-revision.js`, `office/_headers`, `office/404.html`
