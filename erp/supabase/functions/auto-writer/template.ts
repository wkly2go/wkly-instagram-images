// 홈페이지 글을 AI 없이: 콘텐츠를 만들 때 쓴 자료를 정해진 짜임으로 옮긴다 (2026-12-30 대표 '인트라넷의 ai 사용을 최소한으로')
//  - 자료의 문장과 값을 그대로 옮기고, 덧붙이는 것은 어느 글에나 맞는 확인할 점뿐이다. 자료가 적으면 짧은 채로 두고 '고칠 것'에 무엇을 더 적을지 남긴다
//  - 검사는 rules.ts postIssues 한 곳 (시험 tests/auto-writer-template.test.ts)
import { HOWTO } from '../../../src/lib/studio/autoMake.ts'
import { MONTHLY } from '../../../src/lib/studio/weekPlan.ts'
import { CLICHE } from '../backlink-writer/rules.ts'
import { weeklyPost } from './weekly.ts'
import { dry } from './dry.ts'
import { MEMO, MONEY, RIVAL, type Pack, type Place, type PostDoc } from './rules.ts'

const COUNT = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟']
const tail = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 ? c % 28 > 0 : /[0136-8m)]$/.test(w) }
const obj = (w: string) => `${w}${tail(w) ? '을' : '를'}`
/** 글에 쓰지 않는 것(금액 · 주소 · 상투적인 말)이 든 문장은 고치지 않고 통째로 뺀다 */
const usable = (t: string) => !!t && !MONEY.test(t) && !RIVAL.test(t) && !MEMO.test(t) && !/https?:|www\./.test(t) && !t.match(CLICHE.ko)
const tidy = (t: string) => t.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim()
const dots = (list: string[]) => list.map(t => `- ${t}`).join('\n')
/** 45자 안에 드는 첫 번째 제목 */
const top = (w: string) => `${w}${tail(w) ? '은' : '는'}`
/** '1F : 26평' → '1층 26평', 'B1' → '지하 1층' */
const floors = (t: string) => t.replace(/\bB(\d)F?\b/g, '지하 $1층').replace(/(?<![\w.])(\d+)\s*F(?![\w])/g, '$1층').replace(/ROOFTOP/gi, '옥상').replace(/\s+:\s+/g, ' ').replace(/층(로|는|가|를|와)(?=[\s,])/g, (_, j: string) => `층${{ 로: '으로', 는: '은', 가: '이', 를: '을', 와: '과' }[j]}`)
const saying = (t: string) => /(?:니다|세요|[가-힣]다)[.]?$/.test(t.trim())
const prose = (list: string[]) => list.map(tidy).filter(usable).map(t => floors(dry(t))).filter(Boolean).map(t => (/[.!?]$/.test(t) ? t : `${t}.`)).join(' ')
const first = (...list: string[]) => list.map(tidy).find(t => t && [...t].length <= 45) ?? ''
const more = (names: string[], n: number) => (names.length > n ? `${names.slice(0, n).join(', ')} 등` : names.join(', '))
const part = (p: Place) => { const rows = p.rows.filter(r => usable(r[1])).map(([k, v]) => `${k}: ${floors(v)}`), marks = p.marks.map(tidy).filter(t => usable(t) && !saying(t)); return [rows.length || marks.length ? dots([...rows, ...marks]) : '', prose(p.marks.filter(saying)), prose(p.say)].filter(Boolean).join('\n\n') }

const ASK = '팝업을 준비하고 있다면 더위클리 홈페이지의 문의 화면에서 물어볼 수 있다.'
const CHECK: Record<'popup' | 'venue' | 'howto', [string, string]> = {
  popup: ['가기 전에 확인할 것', `운영 시간과 입장 방법은 여는 동안에도 바뀐다. 가는 날 아침에 브랜드의 공식 안내를 다시 확인한다. 예약을 받는 곳인지, 현장에서 줄을 서는 곳인지도 함께 본다. 여러 곳을 돈다면 일찍 닫는 곳부터 들른다.\n\n${ASK}`],
  venue: ['계약하기 전에 확인할 것', `원하는 날짜가 비어 있는지 먼저 묻는다. 설치와 철수를 하는 날도 대관 기간에 들어가는지 확인한다. 전기 용량, 물건을 들이는 문의 폭, 간판을 달 수 있는 자리는 공간마다 달라 답사 때 직접 잰다. 원상 복구를 어디까지 해야 하는지는 계약서에 적는다.\n\n${ASK}`],
  howto: ['우리 팝업에 옮길 때', `사례마다 공간의 크기와 찾아온 사람 수가 다르다. 모양을 그대로 옮기기보다 우리 자리에서 사람이 서는 곳과 지나가는 길을 먼저 잰다. 한 사람이 머무는 시간이 길면 기다리는 자리를 함께 둔다. 문을 열기 전에 처음 온 사람처럼 한 번 걸어 보고, 설명 없이 알 수 있는지 확인한다.\n\n${ASK}`],
}

/** 대관 공간의 조건마다 준비할 것. 안내된 값은 그대로 적고, 안내에 없는 것은 물어볼 것으로 모은다 */
const ASKS: [RegExp, string, string][] = [
  [/전력|전기|kW/i, '전기 용량', '조명, 영상, 냉난방의 사용량을 더해 이 안에 드는지 본다.'],
  [/층고|천장고|유효 ?높이/, '천장 높이', '보나 조명이 내려온 자리는 더 낮으니 가장 낮은 곳을 잰다.'],
  [/최대\s*(?:약\s*)?\d+\s*[명인]|수용/, '한 번에 들어가는 인원', '집기를 놓고 남는 바닥으로 한 번에 들일 사람 수를 다시 센다.'],
  [/하역|반입|리프트|엘리베이터/, '물건을 들이는 길', '가장 큰 집기의 폭과 높이를 문과 통로에 대 본다.'],
  [/타공|도색/, '벽 타공 가능 여부', '벽에 고정할 것이 있으면 스스로 서는 집기로 바꿀 수 있는지 본다.'],
  [/광고면|광고판|간판|사이니지/, '간판 자리', '게시 기간과 규격, 인쇄 마감 날짜를 함께 받는다.'],
  [/주차/, '주차', '설치와 철수 차량이 쓸 수 있는 시간을 따로 확인한다.'],
]
function venue(q: Place): { title: string; lead: string; body: string[] } {
  const name = tidy(q.name), row = (k: string) => { const v = floors(q.rows.find(r => r[0] === k)?.[1] ?? ''); return usable(v) ? v : '' }
  const marks = q.marks.map(tidy).filter(usable), traits = marks.filter(t => !saying(t)).map(floors), where = row('위치'), size = row('넓이'), addr = where.split(/,\s|·/)[0].trim(), way = where.slice(addr.length).replace(/^[\s,·]+/, '')
  const key = traits.filter(t => !/\d\s*시|주차/.test(t)).sort((a, b) => Number(/\d/.test(b)) - Number(/\d/.test(a))), sizes = size.split(/,\s+/).filter(Boolean)
  const title = first(...(sizes[0] ? [`${name} 대관: ${[sizes.length > 1 ? `${sizes[0]}부터 ${sizes.length}개 구역` : sizes[0], ...key.slice(0, 2)].join(', ')}`, `${name} 대관: ${[sizes[0], ...key.slice(0, 1)].join(', ')}`] : []), key.length ? `${name} 대관: ${key.slice(0, 2).join(', ')}` : '', `${name} 대관 공간`)
  const lead = [addr ? `${top(name)} ${addr}에 있는 대관 공간이다.` : `${top(name)} 팝업과 행사를 여는 대관 공간이다.`, size ? `넓이는 ${size}이다.` : '', key.length ? `먼저 볼 조건은 ${key.slice(0, 2).join(', ')}${tail(key.slice(0, 2).at(-1)!) ? '이' : ''}다.` : ''].filter(Boolean).join(' ')
  const body: string[] = [], place = [...(addr ? [`위치: ${addr}`] : []), ...(way ? [`오는 길: ${way}`] : []), ...(row('층') ? [`빌리는 층: ${row('층')}`] : []), ...(size ? [`넓이: ${size}`] : [])]
  const see = prose(q.marks.filter(saying)), use = prose(q.say)
  if (place.length) body.push(`## 자리와 넓이\n${dots(place)}`)
  if (traits.length || see) body.push(`## ${traits.length ? '시설과 조건' : '공간의 짜임'}\n${[traits.length ? dots(traits) : '', see].filter(Boolean).join('\n\n')}`)
  if (use) body.push(`## 층과 구역을 나눠 쓰는 법\n${use}`)
  const known = ASKS.flatMap(([re, , look]) => { const v = traits.find(t => re.test(t)); return v ? [`${v}: ${look}`] : [] }), missing = ASKS.filter(([re]) => !traits.some(t => re.test(t))).map(x => x[1])
  body.push(`## 계약하기 전에 확인할 것\n${[known.length ? dots(known) : '', `${missing.length ? `공개된 안내에 없어 문의할 때 물을 것은 ${missing.join(', ')}${tail(missing.at(-1)!) ? '이' : ''}다. ` : ''}설치와 철수를 하는 날도 대관 기간에 들어가는지, 원상 복구를 어디까지 하는지는 계약서에 적는다.`, ASK].filter(Boolean).join('\n\n')}`)
  return { title, lead, body }
}
/** 자료를 옮긴 글. 모자라는 것은 postIssues 가 알린다 */
export function postByRule(p: Pack): PostDoc {
  const x = p.parts, places = x?.places ?? [], all = places.map(q => tidy(q.name)).filter(Boolean), names = [...new Set(all)], n = COUNT[names.length] ?? String(names.length), ad = p.ad ? '음식이나 물건을 제공받은 곳이 있다. ' : ''
  const area = x?.form && !HOWTO[x.form] && x.line !== 'venue' && x.line !== 'howto' ? x.form : '', film = (x?.film ?? []).map(tidy).filter(usable)
  const kind = x?.line === 'venue' ? 'venue' : x?.line === 'howto' ? 'howto' : 'popup', body: string[] = []
  let title = '', lead = ''
  if (kind === 'howto' && x!.week) {
    const w = x!.week, made = weeklyPost(w, ASK, t => prose(t.split(/(?<=[다요]\.)\s+/)).replace(/^(.*[^다])\.$/, '$1'))
    return { ...made, info: p.info, photos: p.photos, tags: ['팝업스토어', '팝업하우투', '팝업기획', ...w.cats.filter(c => w.rows.some(r => r.cat === c)).slice(0, 2).map(c => c.replace('&', ''))] }
  }
  if (kind === 'howto' && x!.form === MONTHLY) {
    title = first(`이달의 팝업 아이템: ${more(names, 2)}`, `이달의 팝업 아이템: ${more(names, 1)}`, '분류마다 하나씩 고른 이달의 팝업 아이템')
    lead = `한 달 동안 홈페이지에 올린 팝업 아이템에서 분류마다 하나씩 골랐다. ${names.join(', ')} 순서로 본다.`
  } else if (kind === 'howto') {
    const what = { PLAY: '이벤트존과 굿즈', 'PHOTO ZONE': '포토스팟', DISPLAY: 'VMD와 인포데스크', ENTRANCE: '파사드와 사인물' }[x!.form] ?? '구성'
    title = first(`팝업 ${what} 사례 ${n} 곳: ${more(names, 2)}`, `팝업 ${what} 사례 ${n} 곳: ${more(names, 1)}`, `팝업 ${what} 사례 ${n} 곳`)
    lead = `팝업 ${n} 곳에서 ${obj(what)} 어떻게 만들었는지 모았다. ${names.join(', ')} 순서로 본다.`
  } else if (kind === 'venue') {
    const v = places[0] ? venue(places[0]) : { title: '새로 소개하는 대관 공간', lead: '새 공간의 위치와 넓이, 공간의 조건을 정리했다.', body: [] }
    title = v.title; lead = v.lead; body.push(...v.body)
  } else {
    title = first(places.length > 1 ? `${area} 팝업 ${n} 곳: ${more(names, 2)}` : names[0] ? `${names[0]}: 기간과 위치, 볼 것` : x?.title ?? '', places.length > 1 ? `${area} 팝업 ${n} 곳 걷는 순서` : names[0] ?? '', p.name)
    const when = places.length === 1 ? places[0].rows.find(r => r[0] === '기간')?.[1] : ''
    lead = places.length > 1 ? `${area ? `${area}에서 ` : ''}볼 수 있는 팝업 ${n} 곳을 골랐다. ${names.join(', ')} 순서로 본다.` : names[0] ? `${names[0]}의 기간과 위치, 현장에서 볼 것을 정리했다.${when ? ` 기간은 ${when}이다.` : ''}` : '더위클리가 영상으로 담은 곳의 볼 것을 정리했다.'
  }
  // 하우투는 한 팝업에서 두 가지를 고를 수 있음
  for (const [i, q] of (kind === 'venue' ? places.slice(1) : places).entries()) { const t = part(q), name = tidy(q.name); if (t) body.push(`## ${name}${kind === 'howto' && all.indexOf(name) < i ? '의 다른 자리' : ''}\n${t}`) }
  if (film.length) body.push(`## 영상에 담은 것\n${dots(film)}`)
  if (kind !== 'venue') {
    // 여러 곳이면 먼저 끝나는 곳부터 알린다
    const ends = places.flatMap(q => { const e = /~\s*(20[\d.]+)/.exec(q.rows.find(r => r[0] === '기간')?.[1] ?? '')?.[1]; return e ? [{ name: tidy(q.name), e }] : [] }).sort((a, b) => a.e.localeCompare(b.e))
    const soon = kind === 'popup' && ends.length > 1 && ends[0].e !== ends[1].e ? `가장 먼저 끝나는 곳은 ${ends[0].name}이고 ${ends[0].e}까지 연다. ` : ''
    body.push(`## ${CHECK[kind][0]}\n${soon}${CHECK[kind][1]}`)
  } else if (!places.length) body.push(`## ${CHECK.venue[0]}\n${CHECK.venue[1]}`)
  const tags = [...new Set([area && `${area}팝업`, kind === 'venue' ? '팝업대관' : '팝업스토어', kind === 'howto' && HOWTO[x!.form] && `팝업${(HOWTO[x!.form]?.ko ?? '').replace(/\s/g, '')}`, kind === 'venue' && '대관공간', ...names.slice(0, 2).map(t => t.replace(/\s/g, ''))].filter((t): t is string => !!t && t.length <= 20))].slice(0, 5)
  return { title, lead: `${ad}${lead}`, body: body.join('\n\n'), info: p.info, photos: p.photos, tags }
}
/** 짧을 때 무엇을 더 적으면 되는지 */
export const postHelp = (p: Pack, issues: string[]): string[] => (issues.some(t => t.startsWith('본문이 짧습니다')) ? [...issues, p.parts?.line === 'venue' ? '답사나 메일에서 알게 된 공간의 특징을 더 적어 주세요.' : p.parts?.line === 'howto' ? '사례마다 본 것을 두세 문장씩 더 적어 주세요.' : '곳마다 현장에서 본 것을 두세 문장씩 더 적어 주세요.'] : issues)
