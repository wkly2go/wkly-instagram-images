// 홈페이지 팝업 아이템 글을 나누는 규칙 (2026-12-31 · 서버 함수 popup-items 와 시험이 같이 씀 · 통신 없음)
//  - 글에 적힌 것만 옮긴다. 아이템 이름은 글 화면에서 줄이 나뉘는 자리로만 알고, 모르면 비워 둔다(짐작하지 않음)
import { creditOf, mondayOf, popupName, unescape } from '../../../src/lib/studio/autoMake.ts'

/** 홈페이지 DB 함수 wkly_item_feed 의 한 줄 */
export interface Feed { idx: number; url: string; title: string; summary: string | null; cat: string | null; thumb: string | null; photo: string | null; at: string; start: string | null; end: string | null; views: number }
export interface ItemRow { idx: number; url: string; title: string; popup: string; cat: string; summary: string; body: string; credit: string; place: string; starts: string | null; ends: string | null; posted_on: string; week: string; photo: string | null; thumb: string | null; tags: string[]; views: number }

const text = (s: string) => unescape(s).replace(/&quot;/g, '"').replace(/&#0?39;|&[lr]squo;/g, '\'').replace(/&[lr]dquo;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[\s\u200b\ufeff]+/g, ' ').trim()
const CREDIT = /\s*사진\s*(?:제공\s*)?[:：|][^▪]*$/
/** ▪ 앞의 글에서 사진 출처를 뺀 것 */
const about = (summary: string) => text(summary).split('▪')[0].replace(CREDIT, '').trim()
/** 이름을 아직 모를 때의 설명: 이름이 붙어 있는 첫 문장은 뺀다 */
const loose = (summary: string) => about(summary).split(/(?<=[다요]\.)\s*/).slice(1).join(' ').trim()
export function toRow(f: Feed): ItemRow {
  const summary = f.summary ?? '', all = text(summary), kst = new Date(Date.parse(f.at) + 9 * 3600_000).toISOString().slice(0, 10)
  return {
    idx: f.idx, url: f.url, title: text(f.title).slice(0, 300), popup: popupName(f.title).slice(0, 200), cat: f.cat ?? '', summary, body: loose(summary), credit: creditOf(summary).slice(0, 80),
    place: (/▪\s*Location\s*:?\s*([^▪#]+)/i.exec(all)?.[1] ?? '').trim().slice(0, 200), starts: f.start, ends: f.end, posted_on: kst, week: mondayOf(kst),
    photo: photoOk(f.photo), thumb: f.thumb, tags: [...new Set(all.match(/#[^\s#]+/g) ?? [])].map(t => t.slice(1)).slice(0, 20), views: f.views ?? 0,
  }
}
const photoOk = (u: string | null) => (u && /^https:\/\/cdn\.imweb\.me\/upload\/[^"'\s]+$/.test(u) ? u : null)
const IMG = /https:\/\/cdn\.imweb\.me\/upload\/[^"'\s)\\&]+?\.(?:jpe?g|png|webp)/gi
export const imagesOf = (html: string): string[] => [...new Set(html.match(IMG) ?? [])]

/** 글 화면에서 줄이 나뉜 대로 아이템 이름과 설명을 찾는다. 두 줄이 요약에 그대로 이어져 있어야 그 글의 것으로 본다 */
export function readPage(html: string, summary: string, common: string[] = []): { heading: string | null; body: string | null; credit: string; photo: string | null } {
  const tight = (s: string) => s.replace(/\s+/g, ''), whole = tight(text(summary))
  const rows = html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, '\n').replace(/<(?:br|\/?(?:p|div|h[1-6]|li|tr|td|section|article|blockquote|figcaption|figure))\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, '').split('\n').map(text).filter(Boolean)
  let heading: string | null = null, body: string | null = null
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i], b = rows[i + 1]
    if (a.length < 2 || a.length > 70 || /[다요]\.$|[:：▪#]/.test(a) || !/[다요]\./.test(b) || !whole.includes(tight(a) + tight(b).slice(0, 24))) continue
    heading = a
    // 설명이 여러 줄이면 정보(▪)나 출처가 나오기 전까지
    const more = [b]
    for (let k = i + 2; k < rows.length && /[다요]\.$/.test(rows[k]) && !/^▪|^사진/.test(rows[k]) && more.length < 5; k++) more.push(rows[k])
    body = about(more.join(' '))
    break
  }
  const from = heading ? rows.indexOf(heading) : -1, near = from < 0 ? '' : rows.slice(from, from + 12).join(' ')
  return { heading, body: body || null, credit: creditOf(near) || creditOf(summary), photo: imagesOf(html).find(u => !common.includes(u)) ?? null }
}
