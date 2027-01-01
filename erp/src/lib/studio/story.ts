// 특집기사: 글 한 편의 칸 · 보내기 전 확인 · 홈페이지 글 만들기 (2026-12-28 대표 '별도의 기사형식으로 만들어' · '기사는 다른 매체에 인용되기 쉽게 만들어')
//  - 홈페이지 글에는 script · style 을 넣을 수 없어 이름(wka-…)만 붙이고 모양은 홈페이지 코드(wk-story)가 맡음. 이름을 바꾸면 그쪽도 함께
//  - 옮겨 쓰기 쉽게: 핵심 정보마다 기준일과 출처 주소, 글쓴이와 날짜, 옮길 때 적을 문장을 글 안에 둠. 확인하지 못한 값은 비워 둘 것
import type { StudioDoc } from './model.ts'
import type { PopupDoc } from './popup.ts'

export const SERIES = ['WHAT’S CURATION', 'WHAT’S ROUTE', 'WHAT’S SPOT', 'WHAT’S TIPS', 'HOW TO PLAY', 'HOW TO PHOTO ZONE', 'HOW TO DISPLAY', 'HOW TO ENTRANCE'] as const
export type Series = typeof SERIES[number]
/** 시리즈마다 글의 짜임이 다름 (2026-12-28 대표 '루트와 큐레이션 핫스팟 각 기사의 성격에 맞게 다시 기사 작성해')
 *  route 도는 순서대로 한 곳씩: 번호 · 글 · 방문 정보 표 · 다음 곳으로 가는 길 / spot 찍는 자리마다: 번호 = 사진 번호 · 서는 자리, 사진이 글보다 먼저 / 그 밖(CURATION)은 고른 까닭과 볼 것을 문단으로 */
export type StoryForm = 'route' | 'spot' | ''
/** 홈페이지에 보이는 이름. 루트 기사는 특집기사가 아니라 '팝업 순례' 묶음(2027-01-01 대표 '루트는 특집기사로 묶지 말고 팝업 순례로 만들어'). 저장하는 시리즈 값은 그대로 — 홈페이지 코드 wk-story 가 그 값으로 묶음을 나눔 */
export const labelOf = (s: Series): string => (s === 'WHAT’S ROUTE' ? '팝업 순례' : s)
export const formOf = (s: Series): StoryForm => (s === 'WHAT’S ROUTE' ? 'route' : s === 'WHAT’S SPOT' ? 'spot' : '')
export interface StoryPhoto { from: 'popup' | 'studio'; id: string; cap: string }
export interface StoryPart { h: string; body: string; /** 한 줄에 하나. ROUTE 는 다음 곳으로 가는 길, SPOT 은 서는 자리 */ steps: string; /** 가격 · 메뉴처럼 견줄 것: '이름: 값' 한 줄에 하나 (예전 글에는 없음) */ table?: string; photo: StoryPhoto | null }
/** 인용할 수 있는 사실 한 줄 */
export interface StoryKey { text: string; asof: string; from: string; url: string }
export interface StoryDoc {
  series: Series; region: string; title: string; lead: string; cover: StoryPhoto | null
  /** 첫 화면을 채울 때 남길 자리: 0 맨 위 ~ 100 맨 아래 (예전 글에는 없음 · 없으면 가운데) */ coverAt?: number
  key: StoryKey[]
  /** 오른쪽 정보 칸: '기간: 12월 4일 ~ 2월 1일' 꼴로 한 줄에 하나 */ facts: string
  parts: StoryPart[]
  /** 더하는 단락(제목이나 글이 있을 때만)과 더하는 사진 */ more: { h: string; body: string; photos: StoryPhoto[] }
  see: string
  writer: string; photoBy: string; /** '이름 https://주소' 한 줄에 하나 */ sources: string
  act: { label: string; url: string }
  /** 함께 이을 배포한 영상 · 캐러셀 (content_reviews 번호) */ reels: string[]
}
export interface Issue { text: string; block: boolean }

/** 첫 화면에서 대표 사진의 어디를 보일지. 홈페이지 코드(wk-story)의 wka-y 이름과 같게 */
export const COVER_AT = [[0, '맨 위'], [25, '위쪽'], [50, '가운데'], [75, '아래쪽'], [100, '맨 아래']] as const
/** 가로 대표 사진(16:9). PC 첫 화면 · 검색과 디스커버 · 공유에 쓰임 (2026-12-28 대표 '구글 디스커버에 노출될 수 있도록 구조를 만들어')
 *  구글 디스커버 안내: 폭 1200 넘게 · 16:9 · 로고나 글자가 많은 그림은 피함. 세로 사진은 coverAt 자리를 남기고 자름 */
export const WIDE_LEAST = 1200, WIDE_MOST = 2400
export function wideCrop(w: number, h: number, at = 50): { x: number; y: number; w: number; h: number; W: number; H: number } | null {
  const cw = Math.min(w, Math.floor(h * 16 / 9)), ch = Math.min(h, Math.round(cw * 9 / 16))
  if (cw < WIDE_LEAST) return null
  const W = Math.min(cw, WIDE_MOST)
  return { x: Math.round((w - cw) / 2), y: Math.round((h - ch) * at / 100), w: cw, h: ch, W, H: Math.round(W * 9 / 16) }
}
export const PARTS = 14, MORE = 6, KEYS = 6
/** 글 분량(빈칸 빼고). 앞서 신문 보도자료에 맞춰 600 ~ 1,000자로 했다가, 올라간 기사를 본 대표가 '기사 내용을 더 늘려' (2026-12-28 22:37). 문체는 그대로 보도자료 기사 */
export const LEAST = 900, MOST = 1500
const part = (): StoryPart => ({ h: '', body: '', steps: '', table: '', photo: null })
export const emptyStory = (): StoryDoc => ({ series: 'WHAT’S CURATION', region: '', title: '', lead: '', cover: null, key: [], facts: '', parts: [part(), part(), part()], more: { h: '', body: '', photos: [] }, see: '', writer: '더위클리 편집부', photoBy: '더위클리', sources: '', act: { label: '', url: '' }, reels: [] })
export const newPart = part

const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)
const day = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${Number(s.slice(0, 4))}년 ${Number(s.slice(5, 7))}월 ${Number(s.slice(8))}일` : '')
const URL_OK = /^https:\/\/[^\s"<>]+$/

/** 팝업 한 줄에서 시작: 적혀 있는 것만 옮김 */
export function fromPopup(d: PopupDoc): StoryDoc {
  const s = emptyStory(), source = lines(d.sources).find(x => /https:\/\//.test(x)) ?? d.official.trim(), url = source.match(/https:\/\/\S+/)?.[0] ?? ''
  const period = d.start && d.end ? `${day(d.start)} ~ ${day(d.end)}` : ''
  return { ...s, region: d.region, cover: d.cover ? { from: 'popup', id: d.cover, cap: '' } : null,
    facts: [period && `기간: ${period}`, d.hours.trim() && `운영 시간: ${lines(d.hours).join(', ')}`, (d.venue || d.address) && `장소: ${[d.venue.trim(), d.address.trim()].filter(Boolean).join(', ')}`, d.reserve.trim() && `예약: ${lines(d.reserve).join(', ')}`].filter(Boolean).join('\n'),
    key: period ? [{ text: `‘${d.title.trim()}’ 팝업은 ${period}에 열린다.`, asof: '', from: '', url }] : [],
    sources: d.sources, act: d.reserveUrl.trim() ? { label: '예약하기', url: d.reserveUrl.trim() } : s.act }
}
const plain = (s: string) => s.replace(/\*\*/g, '').replace(/\s*\n\s*/g, ' ').trim()
const FORMS: [RegExp, Series][] = [[/PLAY/i, 'HOW TO PLAY'], [/PHOTO/i, 'HOW TO PHOTO ZONE'], [/DISPLAY/i, 'HOW TO DISPLAY'], [/ENTRANCE/i, 'HOW TO ENTRANCE']]
/** 하우투 캐러셀에서 시작: 안쪽 장 하나가 한 단락 */
export function fromHowTo(doc: Pick<StudioDoc, 'pages' | 'photos'>, title: string, review: string | null): StoryDoc {
  const s = emptyStory(), corners = doc.pages.filter(p => p[0] === 'corner' || p[0] === 'item' || p[0] === 'best'), all = `${title} ${doc.pages[0]?.join(' ') ?? ''}`
  return { ...s, series: FORMS.find(([re]) => re.test(all))?.[1] ?? 'HOW TO PLAY', cover: doc.photos.c1 ? { from: 'studio', id: doc.photos.c1, cap: '' } : null,
    parts: corners.map(p => ({ h: plain(String(p[2] ?? '')), body: p[0] !== 'corner' ? plain(String(p[3] ?? '')) : '', steps: p[0] !== 'corner' ? '' : lines(String(p[3] ?? '')).map(plain).join('\n'), photo: doc.photos[String(p[1])] ? { from: 'studio' as const, id: doc.photos[String(p[1])], cap: plain(String(p[4] ?? '').split('\n')[0]).split(' · ')[0] } : null })),
    reels: review ? [review] : [] }
}

/** 글에 넣는 사진: 대표 → 단락 → 묶음 사진 차례. 같은 사진을 두 번 넣어도 자리마다 한 장 */
export const storyPhotos = (d: StoryDoc): StoryPhoto[] => [d.cover, ...used(d).map(p => p.photo), ...d.more.photos].filter((p): p is StoryPhoto => !!p)
/** 올리는 사진 수: 대표 사진은 가로로 자른 것과 원본 두 장 */
export const storyShots = (d: StoryDoc) => storyPhotos(d).length + (d.cover ? 1 : 0)
const used = (d: StoryDoc) => d.parts.filter(p => p.h.trim() || p.body.trim() || p.steps.trim() || p.table?.trim() || p.photo)
const body = (p: StoryPart) => [p.body, p.steps, p.table ?? ''].map(x => x.trim()).filter(Boolean)
/** 읽는 글의 글자 수: 첫 문단 · 단락 · 더하는 단락 · 공간에서 볼 점 (빈칸은 세지 않음) */
export const storyLength = (d: StoryDoc) => [d.lead, ...used(d).flatMap(p => [p.h, ...body(p)]), d.more.h, d.more.body, d.see].join('').replace(/\s/g, '').length

const ROW = /^[^:]{1,40}:\s*\S/
/** 디스커버는 눌러 보게 하려고 부풀리거나 중요한 것을 감춘 제목을 싣지 않음 */
const BAIT = /충격|경악|소름|대박|난리|알고 보니|이것|이곳|이유는|정체는|[!?]{2,}/
const SLOGAN = /특별한 (경험|순간)|을 기다립니다|를 기다립니다|놓치지 마|완벽한|최고의|압도적/
export function storyIssues(d: StoryDoc): Issue[] {
  const out: Issue[] = [], block = (text: string) => out.push({ text, block: true }), warn = (text: string) => out.push({ text, block: false })
  if (!d.title.trim()) block('제목을 적어 주세요.')
  else if (d.title.trim().length > 60) warn('제목이 60자를 넘습니다. 검색 결과에서 잘립니다.')
  const bait = d.title.match(BAIT)?.[0]
  if (bait) warn(`제목의 ‘${bait}’ 대신 내용을 바로 적어 주세요. 구글 디스커버는 감추거나 부풀린 제목을 싣지 않습니다.`)
  if (d.title.trim() && !/팝업|전시|행사|매장/.test(d.title) && !(d.region.trim() && d.title.includes(d.region.trim()))) warn('제목만 읽어도 무엇이 어디서 열리는지 알 수 있게 팝업 이름이나 지역을 넣어 주세요.')
  if (!d.lead.trim()) block('첫 문단을 적어 주세요. 무엇이 언제 어디서 열리는지로 시작합니다.')
  if (!d.cover) block('대표 사진을 골라 주세요.')
  if (!lines(d.facts).length) block('방문 정보를 적어 주세요.')
  for (const f of lines(d.facts)) if (!/^[^:]{1,14}:\s*\S/.test(f)) block(`방문 정보는 '기간: …'처럼 적어 주세요: ${f.slice(0, 20)}`)
  const ps = used(d)
  if (ps.length < 2) block('본문 단락을 두 개 넘게 적어 주세요.')
  ps.forEach((p, i) => { if (!body(p).length) block(`단락 ${i + 1}의 글을 적어 주세요.`); for (const f of lines(p.table ?? '')) if (!ROW.test(f)) block(`단락 ${i + 1}의 표는 '이름: 값'처럼 적어 주세요: ${f.slice(0, 20)}`) })
  const form = formOf(d.series)
  if (form) {
    const stops = ps.filter(p => body(p).length), what = form === 'route' ? '들르는 곳' : '찍는 자리'
    if (stops.filter(p => p.h.trim()).length < 2) block(`${what}마다 제목을 적어 주세요. 제목이 있는 단락에 번호가 붙습니다.`)
    stops.filter(p => p.h.trim()).forEach((p, i, all) => {
      if (form === 'route' && !/시간:/.test(p.table ?? '')) warn(`${i + 1}번 ${what}의 표에 운영 시간을 적어 주세요.`)
      if (form === 'route' && i < all.length - 1 && !p.steps.trim()) warn(`${i + 1}번에서 다음 곳으로 가는 길을 적어 주세요.`)
      if (form === 'spot' && !p.steps.trim()) warn(`${i + 1}번 ${what}에 서는 자리를 적어 주세요.`)
      if (form === 'spot' && !p.photo) block(`${i + 1}번 ${what}의 사진을 골라 주세요.`)
    })
  }
  const long = storyLength(d)
  if (long < LEAST) warn(`본문이 ${long.toLocaleString()}자로 짧습니다. ${LEAST.toLocaleString()}자에서 ${MOST.toLocaleString()}자가 되게 주제를 더 자세히 적어 주세요.`)
  if (long > MOST) warn(`본문이 ${long.toLocaleString()}자로 깁니다. ${MOST.toLocaleString()}자 안으로 주제에서 벗어난 내용을 빼 주세요.`)
  if (storyPhotos(d).length < 3) warn('사진이 세 장보다 적습니다. 사진은 옆으로 넘겨 보는 칸에 모아 보입니다.')
  for (const p of storyPhotos(d).filter(x => x !== d.cover)) if (!p.cap.trim()) { block('사진 설명이 빈 사진이 있습니다.'); break }
  if (!d.see.trim()) block("'공간에서 볼 점'을 적어 주세요. 더위클리 글은 공간 이야기로 끝납니다.")
  if (!d.key.length) warn('핵심 정보가 없습니다. 다른 매체가 옮겨 쓸 사실을 두세 줄 적으면 인용되기 쉽습니다.')
  d.key.forEach((k, i) => {
    if (!k.text.trim()) block(`핵심 정보 ${i + 1}의 내용을 적어 주세요.`)
    if (!day(k.asof)) block(`핵심 정보 ${i + 1}의 기준일을 골라 주세요.`)
    if (!k.from.trim()) block(`핵심 정보 ${i + 1}의 출처를 적어 주세요. 직접 확인했으면 '더위클리 현장 확인'으로 적습니다.`)
    if (k.url.trim() && !URL_OK.test(k.url.trim())) block(`핵심 정보 ${i + 1}의 주소를 확인해 주세요.`)
  })
  if (!d.photoBy.trim()) block('사진을 찍거나 준 곳을 적어 주세요.')
  if (!lines(d.sources).length) block('출처를 적어 주세요.')
  if (d.act.url.trim() && !URL_OK.test(d.act.url.trim())) block('단추 주소를 확인해 주세요.')
  if (d.act.url.trim() && !d.act.label.trim()) block('단추 이름을 적어 주세요.')
  const all = [d.title, d.lead, d.see, ...d.parts.flatMap(body), d.more.body].join('\n'), word = all.match(SLOGAN)?.[0]
  if (word) warn(`꾸미는 말이 있습니다: ‘${word}’. 확인한 사실로 바꿔 주세요.`)
  if (!d.reels.length) warn('이을 영상이나 캐러셀을 고르지 않았습니다. 배포한 뒤에 이어도 됩니다.')
  return out
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** 날짜 · 시간 · 번지가 중간에 끊기지 않게 짧은 덩어리로 */
const whole = (s: string) => esc(s).replace(/(?:\d{4}년 )?\d{1,2}월 \d{1,2}일(?: ~)?|\d{1,2}:\d{2} ~ \d{1,2}:\d{2}|\d{1,2}시 \d{1,2}분|\d+-\d+/g, x => `<span class="wka-nb">${x}</span>`)
const paras = (s: string) => lines(s).map(x => `<p>${whole(x)}</p>`).join('')
const link = (url: string, text: string) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`
const sourceOf = (s: string) => { const url = s.match(/https:\/\/[^\s"<>]+/)?.[0], name = s.replace(/https?:\/\/\S+/g, '').trim(); return url ? link(url, name || url) : esc(s) }

const table = (s: string, cls: string) => `<table class="${cls}"><tbody>${lines(s).map(f => { const i = f.indexOf(':'); return `<tr><th>${esc(f.slice(0, i).trim())}</th><td>${whole(f.slice(i + 1).trim())}</td></tr>` }).join('')}</tbody></table>`
/** 소제목은 없어도 됨: 신문 기사처럼 문단만 이어짐 */
const open = (h: string) => h.trim() ? `<div class="wka-part"><h2>${esc(h.trim())}</h2>` : '<div class="wka-p">'
/** 번호 붙은 한 곳. n 은 순서, shot 은 넘기는 칸의 사진 번호 */
const stop = (p: StoryPart, form: StoryForm, n: number, shot: number) => `<div class="wka-part wka-stop"><p class="wka-no">${n}</p><h2>${whole(p.h.trim())}</h2><div class="wka-say">${paras(p.body)}</div>`
  + (form === 'spot' ? (lines(p.steps).length ? `<p class="wka-at"><b>서는 자리</b> ${whole(lines(p.steps).join(' '))}${shot ? ` (사진 ${shot})` : ''}</p>` : '') : '')
  + (lines(p.table ?? '').length ? table(p.table!, 'wka-tab') : '')
  + (form === 'route' && lines(p.steps).length ? `<p class="wka-go"><b>다음 곳으로</b> ${whole(lines(p.steps).join(' '))}</p>` : '') + '</div>'
/** 첫 화면 제목: '…' 앞은 큰 줄, 뒤는 작은 줄. 글자는 그대로라 인용 문장 · 검색 제목과 같음 */
const cover = (t: string) => { const i = t.indexOf('…'); return i > 0 && i < t.length - 1 ? `<span class="wka-t1">${whole(t.slice(0, i + 1))}</span><span class="wka-t2">${whole(t.slice(i + 1).trim())}</span>` : `<span class="wka-t1">${whole(t)}</span>` }
/** 홈페이지 글. 첫 화면은 대표 사진과 제목만(2026-12-28 대표 '커버를 사진과 타이틀만 보이게 해') → 첫 문단과 방문 정보 → 우리 영상과 나란한 본문 → 넘겨 보는 사진 → 공간 이야기 → 확인한 날짜와 출처.
 *  영상은 글에 넣지 않음(iframe 은 DB 가 막음): 이어 둔 유튜브 주소로 wk-story 가 본문(.wka-text) 옆에 틂
 *  사진 자리는 [[사진 n]] (homePost.ts 와 같은 규칙). 1 은 가로로 자른 대표 사진(목록 · 검색에도 쓰임), 2 는 원본 대표 사진, 그 뒤는 storyPhotos 순서(storyShots). 넘기는 칸은 대표 사진을 뺀 나머지이고, 글에서 '(사진 3)'은 그 칸의 셋째 장 */
export function storyHtml(d: StoryDoc): string {
  const first = d.cover ? 2 : 0, rest = storyPhotos(d).slice(d.cover ? 1 : 0), at = COVER_AT.some(x => x[0] === d.coverAt) ? d.coverAt : 50
  const top = `<div class="wka-cover wka-y${at}">${first ? '<p class="wka-wide">[[사진 1]]</p><p class="wka-tall">[[사진 2]]</p>' : ''}<h2>${cover(d.title.trim())}</h2></div>`
  const slide = rest.length ? `<div class="wka-slide">${rest.map((p, i) => `<div class="wka-fig"><p>[[사진 ${i + 1 + first}]]</p><p class="wka-cap">사진 ${i + 1}${p.cap.trim() ? `. ${esc(p.cap.trim())}` : ''}</p></div>`).join('')}</div>` : ''
  const act = d.act.url.trim() ? `<p class="wka-act">${link(d.act.url.trim(), d.act.label.trim())}</p>` : ''
  const form = formOf(d.series); let n = 0, no = 0
  const parts = used(d).map(p => { const k = p.photo ? ++no : 0; return !p.h.trim() && !body(p).length ? '' : form && p.h.trim() ? stop(p, form, ++n, k) : `${open(p.h)}${paras(p.body)}${lines(p.steps).length ? `<ol>${lines(p.steps).map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}${lines(p.table ?? '').length ? table(p.table!, 'wka-tab') : ''}</div>` }).join('')
  const more = d.more.h.trim() || d.more.body.trim() ? `${open(d.more.h)}${paras(d.more.body)}</div>` : ''
  const key = d.key.length ? `<div class="wka-key"><h2>확인한 날짜와 출처</h2><ul>${d.key.map(k => `<li><b>${whole(k.text.trim())}</b><span>${day(k.asof)} 기준 · 출처 ${k.url.trim() ? link(k.url.trim(), k.from.trim()) : esc(k.from.trim())}</span></li>`).join('')}</ul></div>` : ''
  const shot = d.cover?.cap.trim() ? `<p><b>첫 사진</b> ${esc(d.cover.cap.trim())}</p>` : ''
  return `<div class="wka${form && ` wka-${form}`}">${top}<div class="wka-head"><div class="wka-lead"><p class="wka-chips"><span>${esc(labelOf(d.series))}</span>${d.region.trim() ? ` <span>${esc(d.region.trim())}</span>` : ''}</p><p>${whole(plain(d.lead))}</p><p class="wka-by">글 ${esc(d.writer.trim())} · 사진 ${esc(d.photoBy.trim())}</p></div><div class="wka-side">${table(d.facts, 'wka-info')}${act}</div></div>`
    + (form === 'spot' ? slide : '') + `<div class="wka-text">${parts}${more}</div>${form === 'spot' ? '' : slide}<div class="wka-end"><div class="wka-see">${paras(d.see)}</div></div>`
    + `<div class="wka-foot">${key}<div class="wka-src"><p><b>글</b> ${esc(d.writer.trim())}</p><p><b>사진</b> ${esc(d.photoBy.trim())}</p>${shot}<p><b>자료</b> ${lines(d.sources).map(sourceOf).join(', ')}</p></div></div></div>`
}
/** 다른 매체가 그대로 붙여 넣는 출처 문장. 홈페이지 코드(wk-story)의 복사 단추와 같은 꼴 */
export const citeLine = (title: string, posted: string, url: string) => `더위클리, ‘${title.trim()}’, ${day(posted)}, ${url}`
/** 배포 화면에서 읽는 글 */
export const storyText = (d: StoryDoc) => [d.title, d.lead, ...used(d).flatMap(p => [p.h, ...body(p)]), d.more.h, d.more.body, d.see, d.facts, ...d.key.map(k => `${k.text} (${k.asof} 기준, ${k.from})`), `글 ${d.writer} · 사진 ${d.photoBy}`, d.sources].map(s => s.trim()).filter(Boolean).join('\n\n')
