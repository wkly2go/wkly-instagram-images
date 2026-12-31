// 촬영한 팝업 아이템 묶음을 팝업 자료(popups.doc)에 더하는 규칙. 있는 글과 아이템은 바꾸지 않고, 빈 칸과 새 아이템만 채움
export type Doc = Record<string, unknown> & { items?: { id: string }[] }
export interface NewItem { id: string; photo: string; cat: string; heading: string; body: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
export const isId = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
export const CATS = ['옥외광고', '외부파사드', '인포데스크', 'VMD', '이벤트존', '포토스팟', '사인물', '굿즈&기프트']
export const FIELDS = ['title', 'en', 'venue', 'district', 'address', 'region', 'tag', 'start', 'end', 'industry', 'keywords']
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function readItems(raw: unknown): NewItem[] {
  if (!Array.isArray(raw) || !raw.length || raw.length > 20) throw new Error('아이템은 한 번에 1~20건입니다.')
  const out = raw.map(x => ({ id: text(x?.id, 40), photo: text(x?.photo, 36), cat: text(x?.cat, 20), heading: text(x?.heading, 80), body: text(x?.body, 600) }))
  for (const i of out) if (!/^[a-z0-9]+$/i.test(i.id) || !isId(i.photo) || !CATS.includes(i.cat) || !i.heading || !i.body) throw new Error(`아이템을 확인해 주세요: ${i.id || '번호 없음'}`)
  if (new Set(out.map(i => i.id)).size !== out.length) throw new Error('번호가 겹칩니다.')
  return out
}
/** 완성한 사진이라 자르기 · 보정 · 흐림 값은 모두 기본값 */
const full = (i: NewItem) => ({ ...i, img: '', crop: [1, 0.5, 0.5], tone: [0, 0, 0, 0], faces: [] })
export function merge(old: Doc | null, base: Record<string, unknown>, items: NewItem[]): { doc: Doc; added: string[] } {
  const doc: Doc = { hours: '', intro: '', info: '', note: '', programs: '', benefits: '', reserve: '', reserveUrl: '', instagram: '', official: '', sources: '', contact: '', cover: '', ...Object.fromEntries(FIELDS.map(k => [k, ''])), ...(old ?? {}) }
  const noPlace = !text(doc.address, 200)
  for (const k of FIELDS) if (!text(doc[k], 400) || (k === 'region' && noPlace)) doc[k] = text(base[k], 400) || text(doc[k], 400)
  const have = new Set((doc.items ?? []).map(i => i.id)), fresh = items.filter(i => !have.has(i.id))
  doc.items = [...(doc.items ?? []), ...fresh.map(full)]
  return { doc, added: fresh.map(i => i.id) }
}
