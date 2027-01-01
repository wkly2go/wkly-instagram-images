// 체험 모드의 한 주 자동 생성. 자료는 모두 지어낸 예시이고 카드는 서버와 같은 규칙(autoMake.ts)으로 만든다
import { ApiError } from '../api'
import { HOWTO, makeHowto, makeInterview, makeTour, makeVenue, makeWeekly, makeMonthly, monthSpan, mealIssue, mondayOf, type Made, type Popup } from './autoMake'
import { demoSpan } from './popupItemDemo'
import { ruleHowto } from './howtoRule'
import type { AutoPopup, AutoSlot, AutoWeekApi } from './autoWeekApi'
import { allSlots, missing, weekOf, type SeriesKey } from './model'
import type { StudioApi } from './studioApi'
import { trendCarousel } from './trendArticle'
import { trendDemo } from './trendDemo'
import { isRoundup } from './roundup'
import { isReelLine, MONTHLY, weekSpots, type AutoSpot } from './weekPlan'

const ADDRESS: Record<string, [string, string, number, number]> = { 성수: ['예시 스튜디오', '서울 성동구 예시길', 37.5437, 127.0545], 여의도: ['더현대 서울 지하 1층', '서울 영등포구 예시대로', 0, 0], 홍대: ['AK플라자 홍대 2층', '서울 마포구 예시로', 0, 0] }
const add = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
const popups = (week: string): Popup[] => Object.entries(ADDRESS).flatMap(([region, [venue, address, lat, lng]], k) => Array.from({ length: 7 }, (_, i) => ({
  slug: `demo-${k}-${i}`, title: `[예시] ${['캐릭터', '향수', '디저트', '운동화', '문구', '인형', '캠핑'][i]} 팝업`, region, start: add(week, -9), end: add(week, 8 + i * 2 + k), hours: '11:00 – 20:00', address: `${address} ${i + 1}`, venue, image: 'demo', instagram: 'https://www.instagram.com/example/', lat: lat ? lat + (i % 3 - 1) * .0012 : null, lng: lng ? lng + (i - 3) * .0011 : null })))
const SPACE = '예시▪ 위치: 서울 성동구 예시길 1 · 예시역 도보▪ 대관층 /총층· 대관 층 : 1F▪ 공간 평수· 라운지 : 약 38.4평(126㎡)▪ 공간 특이 사항· 천장고 3.2m· 자연채광· 주차 2대'
/** 사진 대신 밝은 회색 그림 */
async function picture(name: string): Promise<File> {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, n = [...name].reduce((a, b) => a + b.charCodeAt(0), 0)
  c.width = 1080; c.height = 1440
  const g = x.createLinearGradient(0, 0, 1080, 1440)
  g.addColorStop(0, `hsl(${n * 47 % 360} 22% 82%)`); g.addColorStop(1, `hsl(${n * 47 % 360} 18% 56%)`)
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1440)
  x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(180, 520, 720, 620)
  return new File([await new Promise<Blob>(ok => c.toBlob(b => ok(b!), 'image/jpeg', .8))], name, { type: 'image/jpeg' })
}
function make(s: AutoSpot, list: Popup[], permits: string[], n: number): Made | null {
  const items = Array.from({ length: 4 }, (_, i) => ({ idx: n * 10 + i, title: `[예시] ${['향수', '문구', '디저트', '운동화'][i]} 팝업`, summary: '[예시] 이름과 소제목이 붙은 첫 문장이다. 입구 옆에 대기 줄 자리를 두었다. 벽을 따라 선반을 걸고, 아래에 상자를 쌓았다.', cat: HOWTO[s.form]?.cats[0] ?? '', images: [`h${n}${i}`, `c${n}${i}`] }))
  const say = '들어오자마자 무엇을 하는 곳인지 알 수 있게 입구를 비워 두었습니다. 줄이 길어져도 안이 보입니다.'
  if (s.line === 'tour') return makeTour(s.form, s.day, list, { ok: permits, no: [] }, { at: `${s.day} 09:09`, areas: [['성수카페거리'], ['여의도'], ['홍대 관광특구']].map(([a]) => ({ a, f: Array.from({ length: 12 }, (_, i) => ({ h: String(i + 10), l: i > 6 ? 3 : i > 2 ? 2 : 1 })) })) })
  if (s.line === 'venue') return makeVenue(s.day, [{ idx: n, title: '[예시] 1층 스튜디오', summary: SPACE, images: n % 2 ? [`v${n}a`, `v${n}b`, `v${n}c`] : [`v${n}a`], points: [], apply: [] }], [])
  if (s.line === 'interview') return makeInterview(s.day, n % 3 ? [{ id: `i${n}`, brand: '[예시] 문구 브랜드', event_name: '[예시] 문구 팝업', venue: '성수', image_use: '가능', answers: { Q1: say, Q2: say, Q4: say, Q7: say, Q9: say }, photos: Array.from({ length: 5 }, (_, i) => ({ drive: `d${i}`, name: `i${n}${i}` })) } as never] : [], [])
  if (s.line === 'trend' && n < 20) { const d = trendDemo(), doc = trendCarousel(d, s.day); return { title: d.title.slice(0, 80), doc, pics: Object.fromEntries(allSlots('trend', doc).map((k, i) => [k, { name: `t${n}${i}` }])), used: ['demo'], wait: [] } as Made }
  if (s.line === 'howto' && s.form === MONTHLY) return makeMonthly(s.day, demoSpan(monthSpan(s.day).from), s.day)
  if (s.line === 'howto' && s.form !== 'PLAY') return makeWeekly(s.form, s.day, demoSpan(add(mondayOf(s.day), -7)), [], s.day)
  // 전에 만든 번호 짚는 판도 한 편은 견본으로 남김
  if (s.line === 'howto') return makeHowto(s.form, s.day, items, n % 2 ? ruleHowto(s.form, s.day, items) : { foot: '사진으로 보는 네 곳', cover: { labels: ['바닥', '조명', '안내'], spots: [[.3, .62], [.62, .4], [.5, .54]] }, corners: items.map(() => ({ title: '먼저 보이게\n낮게 두기', lines: ['서는 자리를 표시해요', '글은 눈높이에 둬요', '한 명씩 지나가요'], spots: [[.3, .62], [.62, .4], [.5, .54]] })) })
  return null
}

export function createAutoWeekDemo(studio: () => StudioApi, today = new Date()): AutoWeekApi {
  const week = weekOf(new Date(today.getTime() + 2 * 86400_000)), list = popups(week), permit = new Map<string, boolean>(list.filter((_, i) => i % 7 < 4 && i < 14).map(p => [p.slug, true]))
  let on = { make: true, publish: true }, slots: Promise<AutoSlot[]> | null = null
  const build = async () => {
    const out: AutoSlot[] = []
    let linked = false
    const fri = weekSpots(week).find(s => s.line === 'howto' && s.form === 'ENTRANCE')!.day
    // ROUTE 자리는 찍은 지역만큼 생기니 견본으로 두 곳
    for (const [n, s] of [...weekSpots(week), { day: fri, hm: '21:00', line: 'route' as const, form: '잠실' }, { day: fri, hm: '21:00', line: 'route' as const, form: '여의도' }].entries()) {
      const base: AutoSlot = { id: `demo-a${n}`, ...s, status: '자료 기다림', title: '', wait: [], services: [], studio_id: null, job_id: null, review_id: null, studio: null, job: null, meal: null }
      out.push(base)
      // 제작실 밖에서 만들어 검수 건으로만 이어 둔 편 한 자리
      if (s.line === 'interview' && !linked) { linked = true; Object.assign(base, { id: 'demo-linked', status: '확인 대기', title: '[예시] 인터뷰 예고', review_id: 'demo-1', used: ['h1'] }); continue }
      if (s.line === 'route') { Object.assign(base, { title: `WHAT’S ROUTE ${s.form}`, wait: [mealIssue(null)] }); continue }
      if (isReelLine(s.line)) { const wait = n % 4 === 0; Object.assign(base, wait ? { wait: ['아직 쓰지 않은 촬영 영상을 기다립니다'] } : { status: '만드는 중', title: `WHAT’S ${s.line.toUpperCase()} [예시] 팝업`, job: { preview_path: null, status: n % 4 === 1 ? '멘트 확인' : '편집 중' } }); continue }
      const m = make(s, list, [...permit.keys()], n)
      if (!m) { base.wait = ['이 날짜의 트렌드 원고를 기다립니다. 직접 쓰거나 AI에게 맡겨 주세요']; continue }
      base.title = m.title
      if (!m.used.length) { base.wait = m.wait; continue }
      const id = `demo-auto-${n}`, series = s.line as SeriesKey
      await studio().saveStudio({ id, revision: 0, series, week, doc: m.doc, title: m.title })
      for (const [slot, p] of Object.entries(m.pics)) { const f = await picture(`${p.name}.jpg`); m.doc.photos[slot] = (await studio().addStudioPhoto(id, f, f)).id }
      await studio().saveStudio({ id, revision: 1, series, week, doc: m.doc, title: m.title })
      const wait = m.wait.length ? m.wait : missing(series, m.doc).map(x => `${x.page + 1}장 ${x.text}`)
      const past = s.day < new Date(today.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
      Object.assign(base, { status: wait.length ? '자료 기다림' : past ? '올림' : '확인 대기', wait, studio_id: id, studio: { series, doc: m.doc, title: m.title, review_id: null } })
    }
    // 결산은 고른 주와 상관없이 보이니 다음 달 첫날에 한 편
    const [y, mo] = week.split('-').map(Number), first = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 10)
    out.push({ id: 'demo-round', day: first, hm: '15:00', line: 'interview', form: '완성본', status: '확인 대기', title: '[예시] 트렌드 결산 이번 달', wait: [], services: [], studio_id: null, job_id: null, review_id: 'demo-sum1', studio: null, job: null, meal: null })
    return out
  }
  const all = () => slots ??= build(), one = async (id: string) => (await all()).find(s => s.id === id)!
  return {
    async autoDesk() { return { ...on, admin: true, reviewer: true, trend: true } },
    async autoSlots(from, to) {
      const list = (await all()).filter(s => s.day >= from && s.day <= to)
      for (const s of list) if (s.studio && s.studio_id) { const x = await studio().studioItem(s.studio_id); if (x) Object.assign(s.studio, { doc: x.doc, updated_at: x.updated_at }) }   // 고친 글과 영상이 바로 보이게
      return structuredClone(list)
    },
    async autoRoundups() { return structuredClone((await all()).filter(isRoundup)) },
    async autoPopups(from, to) { return list.filter(p => p.start <= to && p.end >= from).map((p): AutoPopup => ({ slug: p.slug, title: p.title, region: p.region, start_on: p.start, end_on: p.end, ok: permit.get(p.slug) ?? null })) },
    async setPermit(p, ok) { permit.set(p.slug, ok) },
    async switchAuto(make, publish) { on = { make, publish } },
    async rewriteHowto() { throw new ApiError('체험 모드에서는 AI를 쓰지 않습니다.') },
    async makeAuto() { throw new ApiError('체험 모드에서는 새로 만들지 않습니다.') },
    async approveAuto(id, review, x) { Object.assign(await one(id), { status: '승인', review_id: review, services: x.services, wait: [] }) },
    async setAuto(id, to) { const s = await one(id); s.status = to === '쉼' ? '쉼' : s.review_id && !s.studio && !s.job ? '확인 대기' : s.wait.length || !s.studio ? '자료 기다림' : '확인 대기' },
    async readyAuto(id) { const s = await one(id), x = await studio().studioItem(s.studio_id!); if (!x || missing(x.series, x.doc).length) return false; Object.assign(s, { status: '확인 대기', wait: [], studio: { ...s.studio!, doc: x.doc } }); return true },
    async saveMeal(id, meal) { const s = await one(id), bad = mealIssue(meal); if (bad) throw new ApiError(bad); Object.assign(s, { meal, wait: [], status: '만드는 중', job: { preview_path: null, status: '대기' } }) },
  }
}
