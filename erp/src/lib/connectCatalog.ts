// 외부 연결 화면(/connect)의 목록 — 새로 붙일 곳은 여기에 한 줄
/** 주소만으로 로그인 창이 열리는 곳 (각 회사 안내 문서에서 확인한 주소 · 2026-12-25)
 *  Buffer 는 우리 인트라넷의 자동 등록을 받지 않아(운영에서 확인) 여기에 두지 않고 아래 열쇠 한 줄로만 잇는다 */
export const LOGIN_SITES = [
  { name: 'Metricool', url: 'https://ai.metricool.com/mcp', use: '게시 예약과 채널 통계' },
  { name: 'Notion', url: 'https://mcp.notion.com/mcp', use: '노션 문서' },
]
export type KeyId = 'bing' | 'buffer' | 'figma' | 'meta' | 'chatgpt' | 'slack'
/** 로그인 연결을 받지 않아 열쇠를 만들어야 하는 곳. shape 는 엉뚱한 글을 붙여 넣어 쓰던 열쇠를 덮지 않게 */
export const KEY_SITES: { id: KeyId; name: string; use: string; page: string; steps: string; shape: RegExp }[] = [
  { id: 'bing', name: '빙 검색 통계', use: '빙에서 온 검색과 클릭', page: 'https://www.bing.com/webmasters', steps: '오른쪽 위 설정에서 API Access를 열고 Generate API Key를 누른 뒤 복사합니다.', shape: /^[\da-f]{32}$/i },
  { id: 'buffer', name: 'Buffer', use: '제작실에서 인스타그램, 틱톡에 배포하기', page: 'https://publish.buffer.com/settings/api', steps: 'posts, account, assets의 read와 write를 모두 켠 새 열쇠를 만들어 복사합니다.', shape: /^[\w.~+/=-]{20,400}$/ },
  { id: 'figma', name: '피그마', use: '피그마 불러오기와 제출용 PDF', page: 'https://www.figma.com/settings', steps: '보안에서 새 토큰을 만듭니다. 만료는 90일, 범위는 file_content:read와 file_metadata:read 두 칸입니다.', shape: /^figd_[\w-]{20,}$/ },
  { id: 'meta', name: '메타 광고', use: '광고 성과와 집행', page: 'https://business.facebook.com/settings/system-users', steps: '시스템 사용자에서 ads_management와 ads_read 권한으로 토큰을 만들어 복사합니다.', shape: /^EAA[\w-]{40,}$/ },
  { id: 'chatgpt', name: 'ChatGPT 광고', use: '광고 노출, 클릭, 비용', page: 'https://ads.openai.com/settings', steps: '맨 아래 API 키에서 새 키 만들기를 누르고 복사합니다. 읽기 전용을 고를 수 있으면 읽기 전용으로 만듭니다.', shape: /^[\w.-]{20,400}$/ },
  { id: 'slack', name: '슬랙', use: '프로젝트 슬랙 대화', page: 'https://api.slack.com/apps', steps: '회사 앱의 OAuth & Permissions에서 Bot User OAuth Token을 복사합니다.', shape: /^xoxb-[\w-]{20,}$/ },
]
/** 복사한 글에서 열쇠만 (앞뒤 빈칸은 버림). 그 사이트의 열쇠 모양이 아니면 null */
export const keyOf = (id: KeyId, text: string) => { const v = text.trim(); return KEY_SITES.find(k => k.id === id)!.shape.test(v) ? v : null }
