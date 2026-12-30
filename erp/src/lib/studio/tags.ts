// 인터뷰 게시물의 해시태그 (2026-12-30 대표 '본문은 해시태그가 5개' · '본문 캡션에 작성된 해시태그 외에 각 브랜드와 연관성 있는 해시태그 골라서 댓글 해시태그로')
//  - 받은 자료에 있는 브랜드 · 행사 이름 · 장소로만 만듦. 브랜드가 실제로 쓰는 태그는 사람이 검수 화면에서 바꿔 넣음
export const BODY_TAGS = 5
const clean = (s: string) => s.replace(/[^가-힣a-z0-9]/gi, '')
const AREA = /성수|홍대|연남|합정|신촌|여의도|영등포|잠실|용산|한남|이태원|강남|신사|청담|삼성|명동|종로|익선|광화문|북촌|서촌|동대문|을지로/
interface About { brand: string; event: string; place: string }
const pick = (list: (string | false | undefined)[], not: string[], most: number) => {
  const had = new Set(not.map(x => x.toLowerCase())), out: string[] = []
  for (const x of list) { const v = x && clean(x); if (!v || v.length < 2 || v.length > 24 || had.has(v.toLowerCase()) || out.length >= most) continue; had.add(v.toLowerCase()); out.push(v) }
  return out
}
const names = (brand: string) => ({ ko: brand.replace(/\s*\(.*$/, ''), also: /\(([^)]+)\)/.exec(brand)?.[1] ?? '' })
const popup = (s: string) => (s && !/팝업$/.test(clean(s)) ? `${s}팝업` : s)
/** 본문 끝 해시태그 다섯 개 */
export const bodyTags = (a: About): string[] => { const n = names(a.brand), area = AREA.exec(a.place)?.[0] ?? ''; return pick([n.ko, a.event, popup(n.ko), area && `${area}팝업`, '팝업스토어', '브랜드인터뷰'], [], BODY_TAGS) }
/** 첫 댓글 해시태그. 본문에 이미 있는 것은 뺌 */
export const commentTags = (a: About, caption: string): string => {
  const n = names(a.brand), area = AREA.exec(a.place)?.[0] ?? '', had = (caption.match(/#[^\s#]+/g) ?? []).map(x => x.slice(1))
  return pick([n.also, n.also && popup(n.also), `${n.ko}팝업스토어`, `${n.ko}인터뷰`, area && `${area}팝업스토어`, '브랜드인터뷰', '팝업기획', '더위클리'], had, 8).map(x => `#${x}`).join(' ')
}
