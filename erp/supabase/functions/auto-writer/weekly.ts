// HOW TO 의 홈페이지 글: 인스타그램보다 자세하고, 그 주 전체를 견준 인사이트가 있게 (2026-12-31 대표 '인스타그램보다 홈페이지의 내용이 더 디테일하고 인싸이트가 있어야해 규칙으로 저장해')
//  - 인스타그램은 고른 여섯 가지만, 홈페이지는 그 분류에 올린 것 모두를 세어 지난 네 주와 견주고, 여러 팝업에서 되풀이된 방법과 옮길 때 볼 것을 적는다
//  - 세는 것은 popup_items 에 적힌 이름과 설명뿐. 설명에 없는 것은 없다고 말하지 않고, 방문 수나 반응을 짐작하지 않는다
import { nthWeek, WEEKLY_CATS } from '../../../src/lib/studio/autoMake.ts'
import { MONTHLY } from '../../../src/lib/studio/weekPlan.ts'

export interface Row { idx: number; popup: string; cat: string; heading: string | null; body: string; week: string; posted_on: string }
export interface Weekly { label: string; from: string; to: string; cats: string[]; /** 이 편의 분류에 올린 것 */ rows: Row[]; /** 고른 것 (인스타그램과 같은 차례) */ picks: Row[]; /** 그 기간의 모든 분류 */ total: number; popups: number; /** 앞선 네 주 [분류 편수, 전체] */ before: [number, number] | null; month: boolean }

/** 되풀이된 방법: 설명에서 알아보는 말, 옮길 때 볼 것. 볼 것은 어느 팝업에나 맞는 것만 */
const WAYS: [string, RegExp, string][] = [
  ['다른 장소처럼 꾸민 장면', /콘셉트|처럼 (?:꾸|차|연출|세|보)|편의점|체크인|승강장|정류장|뉴스|여행자|냉동고|카트 모양|엘리베이터|호텔|지하실/, '방문객이 이미 아는 장소를 빌리면 설명을 읽기 전에 무엇을 하는 자리인지 안다. 문, 간판, 바닥처럼 그 장소를 알아보게 하는 것 두세 가지만 골라 먼저 만든다.'],
  ['크게 키운 제품과 캐릭터', /대형 (?!미디어|현수막|트리)|조형물|크게 키우/, '사람이 옆에 섰을 때 한 화면에 함께 들어오는 높이인지, 앞에 물러설 자리가 있는지 도면에서 먼저 잰다. 문과 엘리베이터로 들어오는 크기인지도 본다.'],
  ['방문객이 손으로 하는 순서', /추첨|룰렛|스탬프|도장|만드는 자리|만들기|게임|소원|인화|미션/, '한 사람이 끝내는 데 걸리는 시간을 재고, 그 시간에 맞춰 기기나 자리 수를 정한다. 기다리는 줄이 매장 입구나 계산대와 겹치지 않는지 본다.'],
  ['바닥까지 바꾼 자리', /바닥|카펫|잔디|매트|깔개/, '바닥이 달라지면 말로 안내하지 않아도 서는 자리가 정해진다. 걸려 넘어지지 않게 가장자리를 붙이고, 기간이 길면 갈아 끼울 여분을 둔다.'],
  ['높이를 나눈 단과 받침', /[2-9]단|층층|계단식|받침|좌대|윗단|아랫단|원형 단|육각 단|높이가 다른/, '앞은 낮고 뒤는 높게 두면 뒤쪽 제품까지 보인다. 손으로 집는 것과 보기만 하는 것의 높이를 나누고, 가장 높은 단이 뒤쪽 안내를 가리지 않는지 본다.'],
  ['쌓아서 만든 모양', /쌓/, '상품과 상자를 쌓으면 장식과 재고 자리를 함께 쓸 수 있다. 파는 것과 장식용을 섞지 말고, 사람이 부딪혔을 때 무너지지 않게 안쪽을 고정한다.'],
  ['벽에 걸어 보여 준 것', /걸(?:었|고|어)|철망|타공판|행거/, '바닥 면적을 쓰지 않고 가짓수를 늘리는 방법이다. 벽에 구멍을 낼 수 있는 곳인지 먼저 묻고, 안 되면 스스로 서는 틀로 바꾼다.'],
  ['옮길 수 있는 집기', /카트|수레|바퀴/, '바퀴가 달린 집기는 붐비는 시간에 길을 넓힐 때 쓴다. 옮긴 뒤 고정할 수 있는지, 문을 닫은 뒤 둘 자리가 있는지 본다.'],
  ['조명으로 나눈 자리', /조명|전구|네온|불빛/, '낮과 밤에 보이는 모양이 다르다. 여는 시간 가운데 가장 밝은 때와 어두운 때에 한 번씩 사진을 찍어 보고, 전원 자리와 전선이 지나는 길을 도면에 적는다.'],
  ['영상 화면', /모니터|미디어 월|스크린|영상/, '화면은 멀리서 먼저 보이니 가까이에서 할 일과 이어지는 내용을 튼다. 소리를 낼 수 있는 곳인지, 꺼졌을 때 대신 걸 그림이 있는지 확인한다.'],
  ['이름과 순서를 적은 안내', /안내|카드|배너|설명판|표지판|문구판/, '직원에게 묻지 않아도 되는 것만 적는다. 서서 읽는 거리에서 글자가 보이는지, 줄이 생겼을 때 사람에 가려지지 않는지 본다.'],
  ['글자와 로고를 앞세운 자리', /로고|레터링|글자|간판/, '사진에 이름이 남는 자리다. 사람이 앞에 섰을 때 글자가 가려지지 않는 높이인지, 휴대폰 세로 화면에 한 번에 들어오는 폭인지 본다.'],
  ['계절 장식', /트리|리스|솔가지|산타|눈 덮인|눈이? ?쌓|리본/, '계절이 지나면 떼야 하니 브랜드 요소와 따로 만든다. 떼어 낸 뒤에도 빈자리로 보이지 않게 밑바탕을 먼저 정한다.'],
]
const end = (w: string) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 ? c % 28 : 0 }
const obj = (w: string) => `${w}${end(w) ? '을' : '를'}`, by = (w: string) => `${w}${[0, 8].includes(end(w)) ? '로' : '으로'}`
/** '스타쉽(STARSHIP) 2027 시즌 …' → '스타쉽' */
const brief = (t: string) => { const n = t.indexOf('('); return (n > 0 ? t.slice(0, n) : t).trim() }
const day = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`
const uniq = <T,>(a: T[]) => [...new Set(a)]
const text = (r: Row) => `${r.heading ?? ''} ${r.body}`
export const waysOf = (rows: Row[]) => WAYS.map(([name, re, look]) => { const hit = rows.filter(r => re.test(text(r))); return { name, look, hit, popups: uniq(hit.map(r => r.popup)) } })
  .filter(w => w.popups.length > 1 && w.hit.length > 2).sort((a, b) => b.popups.length - a.popups.length || b.hit.length - a.hit.length)

/** 표에서 읽은 줄로 한 편의 자료를 모은다. rows 는 그 기간과 앞선 네 주 */
export function weeklyOf(rows: Row[], used: string[], form: string, slotDay: string): Weekly | null {
  const picks = used.flatMap(k => rows.filter(r => String(r.idx) === k)), month = form === MONTHLY
  if (!picks.length) return null
  const from = month ? `${slotDay.slice(0, 7)}-01` : picks.map(r => r.week).sort()[0], to = month ? slotDay : new Date(Date.parse(from) + 6 * 864e5).toISOString().slice(0, 10)
  const all = rows.filter(r => r.posted_on >= from && r.posted_on <= to), cats = month ? uniq(picks.map(r => r.cat)) : WEEKLY_CATS[form] ?? uniq(picks.map(r => r.cat)), inCat = (r: Row) => cats.includes(r.cat)
  const old = rows.filter(r => r.posted_on < from && r.posted_on >= new Date(Date.parse(from) - 28 * 864e5).toISOString().slice(0, 10))
  return { label: month ? `${Number(slotDay.slice(5, 7))}월` : nthWeek(slotDay), from, to, cats, rows: all.filter(inCat), picks, total: all.length, popups: uniq(all.map(r => r.popup)).length, before: !month && uniq(old.map(r => r.week)).length >= 2 ? [old.filter(inCat).length, old.length] : null, month }
}

export function weeklyPost(w: Weekly, ask: string, clean: (t: string) => string): { title: string; lead: string; body: string } {
  const n = w.rows.length, places = uniq(w.rows.map(r => r.popup)), ways = waysOf(w.rows).slice(0, 4), pct = (a: number, b: number) => Math.round(a / b * 100), body: string[] = []
  const has = w.cats.filter(c => w.rows.some(r => r.cat === c)), none = w.cats.filter(c => !has.includes(c)), what = has.join('·')
  const title = w.month ? `${w.label} 팝업 아이템 결산: ${n}건에서 본 방법` : `${w.label} 팝업하우투: ${what} ${n}건에서 본 방법`
  const lead = [`${day(w.from)}부터 ${day(w.to)}까지 홈페이지에 올린 팝업 아이템 ${w.total}건 가운데 ${w.month ? '분류가 적힌 ' : `${has.join(', ')} `}${n}건을 모두 살폈다.`, ways[0] ? `가장 많은 팝업에서 되풀이된 것은 ${by(ways[0].name)}, ${places.length}곳 가운데 ${ways[0].popups.length}곳에 있었다.` : ''].filter(Boolean).join(' ')
  const byCat = has.map(c => { const r = w.rows.filter(x => x.cat === c); return `${c}: ${r.length}건, 팝업 ${uniq(r.map(x => x.popup)).length}곳` })
  const most = places.map(p => [p, w.rows.filter(r => r.popup === p).length] as const).sort((a, b) => b[1] - a[1])
  const share = pct(n, w.total), was = w.before && w.before[1] ? pct(w.before[0], w.before[1]) : null
  body.push(`## 숫자로 본 ${w.month ? '한 달' : '한 주'}\n${byCat.map(t => `- ${t}`).join('\n')}\n\n${[
    w.month ? '' : `전체의 ${share}%다.`,
    was === null ? '' : Math.abs(share - was) < 3 ? `앞선 네 주의 ${was}%와 비슷하다.` : `앞선 네 주의 ${was}%보다 ${share > was ? '많다' : '적다'}.`,
    most.length > 1 && most[0][1] > most[1][1] ? `가장 많이 담은 팝업은 ${brief(most[0][0])}(${most[0][1]}건)이다.` : '',
    none.length && !w.month ? `${none.join(', ')} 분류로 올린 것은 이 기간에 없다.` : '', '더위클리가 찍어 올린 것만 센 수라 서울의 모든 팝업을 뜻하지는 않는다.'].filter(Boolean).join(' ')}`)
  if (ways.length) {
    // 같은 사례를 방법마다 되풀이하지 않게 아직 쓰지 않은 것부터
    const told = new Set<number>()
    body.push(...ways.map(v => {
      const picks = v.popups.map(p => { const list = v.hit.filter(r => r.popup === p && r.heading); return list.find(r => !told.has(r.idx)) ?? list[0] }).filter((r): r is Row => !!r).sort((a, b) => Number(told.has(a.idx)) - Number(told.has(b.idx))).slice(0, 3)
      picks.forEach(r => told.add(r.idx))
      return `## ${v.name}: ${v.popups.length}곳, ${v.hit.length}건\n${picks.map(r => `- ${brief(r.popup)}: ${clean(r.heading!)}`).join('\n')}\n\n${v.look}`
    }))
  }
  body.push(`## 자세히 볼 ${w.picks.length}가지\n${w.picks.map((r, i) => `${i + 1}. ${clean(r.heading ?? brief(r.popup))} (${brief(r.popup)}${w.cats.length > 1 ? `, ${r.cat}` : ''})\n${clean(r.body)}`.trim()).join('\n\n')}`)
  const rest = w.rows.filter(r => r.heading && !w.picks.some(p => p.idx === r.idx)), shown = w.month ? [] : spread(rest, 12)
  if (shown.length) body.push(`## 같은 분류에서 더 본 것\n${shown.map(r => `- ${brief(r.popup)}: ${clean(r.heading!)}`).join('\n')}${rest.length > shown.length ? `\n\n나머지 ${rest.length - shown.length}건은 홈페이지의 팝업 아이템에서 볼 수 있다.` : ''}`)
  body.push(`## 우리 팝업에 옮기기 전에\n${ways.length ? `${obj(ways[0].name)} 먼저 검토한다면 사진 속 모양보다 자리부터 본다. ` : ''}사례마다 공간의 크기와 찾아온 사람 수가 다르다. 우리 자리에서 사람이 서는 곳과 지나가는 길을 도면에 그리고, 그 위에 집기를 놓는다. 문을 열기 전에 처음 온 사람처럼 한 번 걸어 보고, 설명 없이 알 수 있는지 확인한다.\n\n${ask}`)
  return { title: [...title].length <= 45 ? title : `${w.label} 팝업하우투: ${n}건에서 본 방법`, lead, body: body.join('\n\n') }
}
/** 팝업마다 하나씩 돌아가며 고른다 */
function spread(rows: Row[], n: number): Row[] {
  const by = uniq(rows.map(r => r.popup)).map(p => rows.filter(r => r.popup === p)), out: Row[] = []
  for (let i = 0; out.length < Math.min(n, rows.length); i++) for (const g of by) if (g[i] && out.length < n) out.push(g[i])
  return out
}
/** 글의 숫자가 자료에 있는지 견줄 때 쓸 글: 센 수와 설명 */
export function weekText(w: Weekly): string {
  const pct = (a: number, b: number) => Math.round(a / b * 100), per = (rows: Row[]) => uniq(rows.map(r => r.popup)).map(p => rows.filter(r => r.popup === p).length)
  const nums = [w.total, w.popups, w.rows.length, w.picks.length, w.rows.length - w.picks.length, pct(w.rows.length, w.total), ...(w.before ? [...w.before, pct(...w.before)] : []), ...per(w.rows), per(w.rows).length, ...w.cats.flatMap(c => { const r = w.rows.filter(x => x.cat === c); return [r.length, per(r).length] }), ...waysOf(w.rows).flatMap(v => [v.hit.length, v.popups.length])]
  return `${w.label} ${w.from} ${w.to} ${day(w.from)} ${day(w.to)} ${uniq(nums).join(' ')} ${w.picks.map((_, i) => i + 1).join(' ')}\n${w.rows.map(r => `${r.popup} ${text(r)}`).join('\n')}`
}
