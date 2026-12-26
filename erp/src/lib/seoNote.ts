/** 검색 노출 점검의 '비고 · 개선점' 글을 표에 맞게 나눔.
 *  서버(private.seo_put)는 여러 건을 '개선: 제목 — 고칠 점 (주소)\n· 제목 — 고칠 점 (주소)' 한 덩어리로 적는다.
 *  표 칸에는 한 줄 요약만, 전체는 줄을 눌러 펼친 곳에 묶음으로 보인다 (2026-12-26 대표 '이렇게 만들지마 수정해'). */
export interface SeoNoteItem { name: string; url: string }
export interface SeoNoteGroup { why: string; items: SeoNoteItem[] }

const LINE = /^(.*?) — (.+) \((https?:\/\/[^\s)]+)\)$/s
const body = (note: string) => note.trim().replace(/^개선:\s*/, '')

/** 게시물 이름만: '하이라인 성수 : 팝업스토어 대관 …' → '하이라인 성수' */
const shortName = (title: string) => title.split(/ : |ㅣ| \| /)[0].replace(/[\s|]+$/, '').trim() || title.trim()

/** 게시물 목록으로 된 글이면 고칠 점이 같은 것끼리 묶음. 한 줄이라도 모양이 다르면 null(글 그대로 보임) */
export function seoNoteGroups(note: string | null | undefined): SeoNoteGroup[] | null {
  if (!note) return null
  const lines = body(note).split(/\n· /).map(s => s.trim()).filter(Boolean)
  const out: SeoNoteGroup[] = []
  for (const line of lines) {
    const m = line.match(LINE)
    if (!m) return null
    const why = m[2].trim()
    const item = { name: shortName(m[1]), url: m[3] }
    const g = out.find(x => x.why === why)
    if (g) g.items.push(item)
    else out.push({ why, items: [item] })
  }
  return out.length ? out : null
}

/** 표 칸에 넣을 짧은 글과, 줄여서 더 볼 것이 있는지 */
export function seoNoteShort(note: string | null | undefined): { text: string; more: boolean } {
  if (!note?.trim()) return { text: '-', more: false }
  const groups = seoNoteGroups(note)
  if (groups) {
    const n = groups.reduce((s, g) => s + g.items.length, 0)
    return { text: `게시물 ${n}개 · ${groups[0].why.split(' — ')[0]}${groups.length > 1 ? ` 외 ${groups.length - 1}가지` : ''}`, more: true }
  }
  const lines = body(note).split(/\n· /)
  const first = lines[0].replace(/https?:\/\/[^\s/]+/g, '').trim()
  const cut = first.match(/^.{8,}?[가-힣)'’]\.(?=\s)/s)?.[0] ?? first
  const more = lines.length > 1 || cut.length < first.length
  return { text: cut.replace(/\.$/, '') + (lines.length > 1 ? ` 외 ${lines.length - 1}건` : ''), more }
}
