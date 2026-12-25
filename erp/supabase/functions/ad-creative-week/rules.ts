// 광고 소재의 규칙 (2026-12-25 대표 '시작, 주 1회 승인') — 금요일 묶음을 만드는 서버와 제작실 화면, 시험이 같이 쓴다. 바깥 호출 없음
//  여기를 통과하지 못한 소재는 묶음에 넣지 않는다. 통과해도 대표가 묶음을 승인해야 나간다
export type Channel = 'instagram' | 'google' | 'naver'
/** 써도 되는 사진. 대관업체가 준 공간 자료이거나 우리가 실행한 프로젝트만 (대표 12/25 09:40) */
export const PHOTO_SOURCES = ['대관 공간', '실행 프로젝트'] as const
export interface Photo { id: string; title: string; source: string; /** 자료를 확인할 수 있는 주소 */ origin: string; width: number; height: number; /** 사진 안에 글자나 로고가 있음 */ has_text: boolean; active: boolean }
export interface Creative {
  channel: Channel
  photo_id: string | null
  /** 완성된 이미지 크기. 사진만 쓰는 검색광고도 자른 뒤의 크기 */
  width: number
  height: number
  title: string
  description: string
  body: string
  /** 이미지에 얹은 글 (줄마다) */
  lines: string[]
  /** 글에 나온 숫자와 그 근거 주소 */
  facts: { value: string; url: string }[]
  landing: string
}
export interface Check { key: string; label: string; ok: boolean; note: string }

/** 광고에 쓰지 않기로 한 브랜드 (대표 12/25 10:20 · 10:26). 이름과 다른 표기 */
export const BANNED_BRANDS = ['포켓몬', 'pokemon', 'pokémon', '하이브', 'hybe', '휩드', '발로란트', 'valorant']
/** 근거를 댈 수 없는 말 */
export const BANNED_WORDS = ['최고', '최저가', '1위', '100%', '보장', '유일']

/** 구글은 한글 한 글자를 두 칸으로 센다 */
export const googleWidth = (s: string) => [...s].reduce((n, c) => n + (/[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]/.test(c) ? 2 : 1), 0)
const flat = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, '')
const LIMITS: Record<Channel, { size: (s: string) => number; title: [number, number]; description: [number, number] }> = {
  google: { size: googleWidth, title: [1, 30], description: [1, 90] },
  naver: { size: s => [...s].length, title: [1, 15], description: [20, 45] },
  instagram: { size: s => [...s].length, title: [1, 40], description: [0, 30] },
}
/** 이미지 비율과 가장 작은 크기 */
const SHAPES: Record<Channel, { ratio: number; w: number; h: number; name: string }[]> = {
  google: [{ ratio: 1, w: 300, h: 300, name: '1:1' }, { ratio: 1.91, w: 600, h: 314, name: '1.91:1' }],
  naver: [{ ratio: 1, w: 300, h: 300, name: '1:1' }, { ratio: 1.91, w: 600, h: 314, name: '1.91:1' }],
  instagram: [{ ratio: 1, w: 1080, h: 1080, name: '1:1' }, { ratio: 0.8, w: 1080, h: 1350, name: '4:5' }],
}
/** 글에 나온 숫자. 1,234 는 한 덩어리로 본다 */
export const numbersIn = (s: string) => [...new Set((s.match(/\d+(?:,\d{3})*(?:\.\d+)?/g) ?? []).map(n => n.replace(/,/g, '')))]
const https = (u: string) => { try { return new URL(u).protocol === 'https:' } catch { return false } }
/** 광고가 여는 곳은 우리 홈페이지뿐 (팔로워 광고만 우리 인스타그램 프로필) */
const ours = (u: string) => {
  if (!https(u)) return false
  const { hostname, pathname } = new URL(u)
  return hostname === 'www.thewklyn.com' || (hostname === 'www.instagram.com' && /^\/theweekly_magazine\/?$/.test(pathname))
}

export function checkCreative(c: Creative, photos: Photo[]): Check[] {
  const out: Check[] = []
  const add = (key: string, label: string, bad: string | false) => out.push({ key, label, ok: !bad, note: bad || '' })
  const photo = c.photo_id ? photos.find(p => p.id === c.photo_id) : null
  const text = [c.title, c.description, c.body, ...c.lines].join('\n')
  const search = c.channel !== 'instagram'

  add('photo', '사진 출처',
    c.photo_id === null ? search && '검색광고 소재에는 사진이 있어야 합니다'
      : !photo || !photo.active ? '써도 되는 사진 목록에 없는 사진입니다'
      : !(PHOTO_SOURCES as readonly string[]).includes(photo.source) ? '대관 공간 자료나 우리가 실행한 프로젝트 사진이 아닙니다'
      : !https(photo.origin) && '사진의 출처 주소가 없습니다')
  // 구글은 글자 · 로고를 얹은 사진을 받지 않는다. 네이버도 같은 사진을 쓴다
  add('photo_text', '사진 속 글자', search && (c.lines.length > 0 || !!photo?.has_text) && '검색광고 사진에는 글자와 로고를 넣을 수 없습니다')

  const names = flat(`${text}\n${photo?.title ?? ''}`)
  const brand = BANNED_BRANDS.find(b => names.includes(flat(b)))
  add('brand', '쓰지 않는 브랜드', !!brand && `'${brand}' 은(는) 광고에 쓰지 않기로 했습니다`)
  const word = BANNED_WORDS.find(w => flat(text).includes(flat(w)))
  add('word', '근거 없는 말', !!word && `'${word}' 은(는) 근거를 댈 수 없어 쓰지 않습니다`)

  const proven = new Set(c.facts.filter(f => https(f.url)).flatMap(f => numbersIn(f.value)))
  const loose = numbersIn(text).filter(n => !proven.has(n))
  add('number', '숫자의 근거', loose.length > 0 && `근거 주소가 없는 숫자: ${loose.join(', ')}`)

  const lim = LIMITS[c.channel]
  const over = ([['제목', c.title, lim.title], ['설명', c.description, lim.description]] as const)
    .filter(([, s, [min, max]]) => { const n = lim.size(s.trim()); return n < min || n > max })
    .map(([name, s, [min, max]]) => `${name} ${lim.size(s.trim())}칸 (${min ? `${min}~` : ''}${max}칸)`)
  add('length', '글자 수', over.length > 0 && over.join(', '))

  const shape = SHAPES[c.channel].find(s => Math.abs(c.width / c.height - s.ratio) <= s.ratio * 0.01 && c.width >= s.w && c.height >= s.h)
  add('size', '이미지 크기', !shape && `${c.width}×${c.height} 은(는) 맞지 않습니다 (${SHAPES[c.channel].map(s => `${s.name} ${s.w}×${s.h} 이상`).join(', ')})`)
  add('landing', '여는 페이지', !ours(c.landing) && '우리 홈페이지나 우리 인스타그램 주소가 아닙니다')
  return out
}
export const passed = (checks: Check[]) => checks.every(c => c.ok)
