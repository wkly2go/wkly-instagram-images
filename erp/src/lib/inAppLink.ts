// 글 속에 적힌 우리 인트라넷 주소는 새 탭으로 열지 않고 이 화면에서 옮긴다
// (2026-12-20 — 비서가 1:1 방에 전하는 알림의 '열기' 링크 · 보고서 · 알림 본문의 인트라넷 주소).
// 외부인 화면(/c · /i) · 설치 파일 · 안내 문서처럼 인트라넷 화면이 아닌 주소는 예전처럼 새 탭.

/** 배포 주소 — 개발 서버 · PC 프로그램에서 같은 글을 봐도 화면 안에서 옮기게 */
const APP_HOSTS = new Set(['wkly-erp.pages.dev'])

/** 인트라넷 화면이 아닌 경로: 외부인 화면 · 공개 문서 · 파일 */
const OUTSIDE = /^\/(?:c|i|e|privacy|data-deletion|health|api)(?:\/|$)|\.[a-z0-9]{2,12}$/i

/** 인트라넷 화면 주소면 옮길 경로(쿼리 포함)를, 아니면 null */
export function inAppPath(href: string, origin: string): string | null {
  let u: URL
  try {
    u = new URL(href, origin)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  if (u.origin !== origin && !APP_HOSTS.has(u.hostname)) return null
  if (OUTSIDE.test(u.pathname)) return null
  return u.pathname + u.search
}
