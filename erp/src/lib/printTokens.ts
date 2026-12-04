// 비서 답에 붙는 출력 표시 읽기 (가벼운 부분 — 인쇄 문서 만들기는 누를 때 printDoc.ts 를 불러옴)
//  '[[출력:제목]]' = 이 답을 문서로 · '[[파일출력:드라이브 주소|이름]]' = 그 파일을 인쇄

/** '[[파일출력:<드라이브 주소>|<이름>]]' — 드라이브 파일 출력 단추 */
export const FILE_PRINT_RE = /\[\[파일출력:(https:\/\/[^\]|\s]{10,400})(?:\|([^\]\n]{0,120}))?\]\]/g

/** 글에서 파일 출력 표시를 떼고 파일 목록을 돌려줌 (최대 3개) */
export function splitFilePrints(text: string): { text: string; files: { url: string; name: string }[] } {
  const files: { url: string; name: string }[] = []
  const out = text.replace(FILE_PRINT_RE, (_, url: string, name: string | undefined) => {
    if (files.length < 3 && /^https:\/\/(drive|docs)\.google\.com\//.test(url) && !files.some(f => f.url === url)) files.push({ url, name: (name ?? '').trim() || '파일' })
    return ''
  })
  return { text: out.replace(/\n{3,}/g, '\n\n').trim(), files }
}

export const PRINT_TOKEN_RE = /\[\[출력(?::([^\]\n]{0,80}))?\]\]/g

/** 글에서 출력 표시를 떼고 제목을 돌려줌 (표시가 없으면 title null) */
export function splitPrintToken(text: string): { text: string; title: string | null } {
  let title: string | null = null
  const out = text.replace(PRINT_TOKEN_RE, (_, t: string | undefined) => {
    if (title == null) title = (t ?? '').trim()
    return ''
  })
  return { text: out.replace(/\n{3,}/g, '\n\n').trim(), title }
}

/** 글에서 두 가지 출력 표시를 모두 뗌 */
export function cleanForPrint(text: string): { text: string; title: string | null; files: { url: string; name: string }[] } {
  const f = splitFilePrints(text)
  const d = splitPrintToken(f.text)
  return { text: d.text, title: d.title, files: f.files }
}
