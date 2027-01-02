// 제작실 콘텐츠가 확정 디자인인지 알아보고, 예전 디자인이면 글과 사진을 그대로 옮겨 담음
//  (2027-01-02 대표 '현제까지의 모든 콘텐츠들을 새 디자인시스템을 반영해서 인트라넷에 반영하고' · '제작실에 있는 자료만이야')
//  - 확정 디자인은 2026-12-26 '전체 확정'과 그 뒤에 바꾼 것(HOW TO 는 12-31 주간 결산). 장 종류의 뜻은 classicModel.ts
//  - 모양만 바꿈: 글을 줄이거나 지어내지 않음. 올린 게시물 · 검수 건 · 승인은 건드리지 않고, 앞의 모양은 '지난 버전'에 남음
import { nthWeek } from './autoMake.ts'
import { classicDoc, dateAt, type ClassicKey } from './classicModel.ts'
import type { SeriesKey, StudioDoc } from './model'

/** now 확정 디자인 · old 예전 디자인 · hand 사람이 직접 그린 그림(그대로 둠) */
export type Design = 'now' | 'old' | 'hand'
const OLD: Partial<Record<SeriesKey, RegExp>> = {
  interview: /^(cover|photo|qa|end)3?$/, tour: /^(map|crowd|popup|end)$/, trend: /^(cover|search|wide|tall|insight|end)$/,
  venue: /^(cover|size|two|plan|use|four|keys|brands|save|end)$/, howto: /^(cover|corner)$/,
}
export function designOf(series: SeriesKey, d: StudioDoc): Design {
  if (!d.classic) return 'old'
  if (series === 'free' || d.pages.every(p => p[0] === 'page')) return 'hand'
  return d.pages.some(p => OLD[series]?.test(p[0])) ? 'old' : 'now'
}

const rows = (v = '') => v.split('\n').map(s => s.trim()).filter(Boolean)
/** 표지 상자의 두 줄. 한 줄로 길게 적힌 글은 가운데 낱말 사이에서 나눔 */
const twoRows = (v = '') => {
  const list = rows(v), s = list[0] ?? ''
  if (list.length > 1 || s.length < 28) return list.slice(0, 2).join('\n')
  const cut = [...s.matchAll(/ /g)].map(m => m.index).sort((a, b) => Math.abs(a - s.length / 2) - Math.abs(b - s.length / 2))[0]
  return cut ? `${s.slice(0, cut)}\n${s.slice(cut + 1)}` : s
}
/** 확정 전 여섯 디자인(classic 아님) 가운데 지금도 캐러셀인 시리즈. 브랜드 소개와 아이템 8 은 시리즈가 바뀌어(릴스 CURATION · HOW TO) 새로 만듦 — 저장할 때 시리즈는 바꿀 수 없음 */
const STILL = /^(interview|tour|trend|venue)$/

/** 확정 디자인으로 옮긴 모양. 옮길 자리가 없는 글이나 사진이 있으면 null (사람이 새로 만듦) */
export function restyle(series: SeriesKey, d: StudioDoc): StudioDoc | null {
  if (designOf(series, d) !== 'old' || d.free?.some(Boolean)) return null
  const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
  if (!d.classic) {
    // 사진을 넣지 않은 빈 편만. 글 자리가 서로 달라 적어 둔 글은 옮기지 못함
    return STILL.test(series) && !Object.keys(d.photos).length && !d.caption ? classicDoc(series as ClassicKey, today) : null
  }
  const key = series as ClassicKey, old = d.info ?? [], first = d.pages[0]?.[0] ?? ''
  const at = { interview: -1, venue: -1, tour: -1, trend: 0, route: 0, howto: 0, free: -1 }[key]
  const written = /^(\d\d)\. (\d\d)\. (\d\d)$/.exec(old[at] ?? ''), day = written ? `20${written[1]}-${written[2]}-${written[3]}` : today
  const pages: string[][] = [], photos = { ...d.photos }
  for (const p of d.pages) {
    const [kind, slots, ...v] = p
    if (kind === 'end' || kind === 'end3') { pages.push(classicDoc(key, day, [key === 'howto' ? 'end' : 'end2']).pages[0]); if (key === 'howto') pages[pages.length - 1] = p; continue }
    if (key === 'interview') {
      if (kind === 'cover') pages.push(['cover2', slots, '', v[1] ?? '', v[0] ?? '', [v[2], v[3]].filter(s => s?.trim()).join(' '), twoRows(v[4])])
      else if (kind === 'cover3') pages.push(['cover2', slots, '', v[1] ?? '', v[0] ?? '', rows(v[2]).join(' '), twoRows(v[3])])
      else if (/^photo3?$/.test(kind)) pages.push(['photo2', slots, ...v])
      else if (/^qa3?$/.test(kind)) pages.push(['qa2', slots, v[0] ?? '', v[1] ?? '', '', ''])
      else return null
    } else if (key === 'tour') {
      if (!/^(map|crowd|popup)$/.test(kind)) return null
      const start = kind === 'crowd' ? classicDoc('tour', day, ['crowd2']).pages[0].slice(2) : []
      pages.push([`${kind}2`, slots, ...v, ...start.slice(v.length)])
    } else if (key === 'trend') {
      if (kind === 'search' || kind === 'insight') pages.push([`${kind}2`, slots, ...v])
      else if (kind === 'tall') pages.push(['tall2', slots, ...v, '', ''])
      else return null
    } else if (key === 'howto') {
      if (kind === 'cover') pages.push(['week', slots, `${nthWeek(day)} 팝업하우투`, v[1] ?? '', v[2] ?? '', v[3] ?? ''])
      else if (kind === 'corner') { const [where, by] = (v[2] ?? '').split(/ · (?=사진)/); pages.push(['item', slots, v[0] ?? '', v[1] ?? '', [where, by].filter(Boolean).join('\n'), '']) }
      else return null
    } else return null
  }
  // HOW TO 는 표지 다음에 이름을 한눈에 보는 장이 들어감. 뒤에 까는 사진은 표지와 같은 것
  if (key === 'howto' && pages[0]?.[0] === 'week') {
    const items = pages.filter(p => p[0] === 'item'), slot = `c${Math.max(0, ...pages.flatMap(p => p[1].split(',')).map(s => Number(s.slice(1)) || 0)) + 1}`
    if (items.length > 1) {
      pages.splice(1, 0, ['list', slot, `한눈에 보기\n${items.length}가지`, items.map(p => rows(p[2]).join(' ')).join('\n'), items.map(p => rows(p[4])[0] ?? '').join('\n')])
      if (photos[pages[0][1]]) photos[slot] = photos[pages[0][1]]
    }
  }
  const doc: StudioDoc = { classic: true, pages, info: [], lead: d.lead, caption: d.caption, photos, adjust: d.adjust, ...(d.comment ? { comment: d.comment } : {}), ...(d.film ? { film: d.film } : {}) }
  const blank = classicDoc(key, day, [pages[0][0]]).info ?? []
  doc.info = blank.map((v, i) => (i === dateAt(key, doc) ? v : key === 'interview' ? (i < 3 ? old[i] : first === 'cover3' ? old[i - 1] : '') ?? '' : v))
  return doc
}
