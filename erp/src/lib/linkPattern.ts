// 글 속 주소 찾기 규칙 — 채팅이 링크로 바꾸는 것(components/ui.tsx Linkify)과
// 채팅 찾기 '링크' 칩(lib/chatSearchKind.ts hasLink)이 같은 규칙을 쓰도록 한곳에 둠.
// 화면 부품을 끌어오지 않음(첫 화면 묶음 · 시험에서 그대로 씀).

/** 주소로 보는 도메인 끝자리 — 파일 이름(report.pdf) · 숫자(1.5)는 여기에 없어 링크가 아님 */
export const LINK_TLD = '(?:co\\.kr|or\\.kr|go\\.kr|ac\\.kr|ne\\.kr|re\\.kr|com|net|org|kr|io|ai|co|me|so|app|dev|shop|store|studio|design|xyz|info|biz|tv|jp|cn|uk|de|fr|it|es|us|eu|asia|global|page|site|link|ly)'

/**
 * 묶음 순서: 1 이름 · 2 [이름](주소)의 주소 · 3 https://… · 4 메일 주소 · 5 www.… · xxx.co.kr
 * (Linkify 가 이 번호로 읽으니 순서를 바꾸지 말 것)
 */
export const FULL_LINK_SOURCE =
  '\\[([^\\]\\n]{1,120})\\]\\((https?:\\/\\/[^\\s)]+)\\)' + // [이름](주소)
  '|(https?:\\/\\/[^\\s<>"\'`]+)' + // https://…
  '|([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,})' + // 메일 주소
  `|(?<![\\w@./-])((?:www\\.)?[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9-]+)*\\.${LINK_TLD}(?![A-Za-z0-9-])(?:\\/[^\\s<>"'\`]*)?)` // www.… · xxx.co.kr

/** 부를 때마다 새로 만듦 — g 정규식의 lastIndex 를 여러 곳이 나눠 쓰지 않게 */
export const fullLinkRe = (): RegExp => new RegExp(FULL_LINK_SOURCE, 'g')

/** 메일 주소 말고 누를 수 있는 웹 주소가 하나라도 있는지 */
export function hasWebLink(text: string | null | undefined): boolean {
  if (!text) return false
  for (const m of text.matchAll(fullLinkRe())) if (!m[4]) return true
  return false
}
