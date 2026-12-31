// 체험 모드의 팝업 아이템 모음 — 이름과 글은 모두 지어낸 것
import { mondayOf, type WeekItem } from './autoMake'
import type { PopupItemApi, PostedItem } from './popupItemApi'
import { FIND_PAGE, findWords } from './popupItemFind'

const day = (n: number) => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
const POPUPS = ['예시 조명 가게 겨울 팝업', '예시 찻집 팝업', '예시 향수 가게 팝업', '예시 운동화 팝업', '예시 문구점 팝업', '예시 캠핑 가게 팝업', '예시 빵집 팝업']
const THINGS: [string, string, string][] = [
  ['이벤트존', '돌림판을 세운 참여 자리', '색을 나눈 돌림판을 입구 옆에 세웠다. 바닥에 서는 자리를 표시하고 옆에 안내판을 걸었다.'], ['포토스팟', '유리 조명을 매단 흰 벽', '흰 벽 앞에 유리 조명을 높이를 달리해 달았다. 벽 아래에 앉을 상자를 두었다.'],
  ['VMD', '색깔별로 나눈 3단 선반', '선반을 세 단으로 짜고 색이 비슷한 물건끼리 모았다. 단마다 위에서 비추는 조명이 있다.'], ['외부파사드', '종이 상자로 두른 입구', '종이 상자를 문 둘레에 쌓았다. 가운데에 이름을 크게 적었다.'],
  ['사인물', '나무 판에 새긴 이름', '나무 판에 이름을 새겨 기둥에 걸었다. 밤에는 뒤에서 불이 켜진다.'], ['굿즈&기프트', '접시에 나눠 담은 잔받침', '천 잔받침을 네 종류로 나눠 접시에 담았다.'], ['인포데스크', '상자를 쌓은 안내대', '빈 상자를 두 단으로 쌓고 나무 판을 올렸다.'],
]
const pic = (n: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 5"><rect width="4" height="5" fill="hsl(${n * 47 % 360} 20% 84%)"/><rect y="3.8" width="4" height="1.2" fill="hsl(${n * 47 % 360} 18% 68%)"/><circle cx="2" cy="2.4" r=".9" fill="hsl(${(n * 47 + 180) % 360} 24% 62%)"/></svg>`)}`
export const demoItems = (): PostedItem[] => Array.from({ length: 126 }, (_, n) => {
  const [cat, heading, body] = THINGS[n % 7], posted_on = day(-Math.floor(n / 6))
  return { idx: 9000 - n, url: `https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx=${9000 - n}`, popup: POPUPS[(n + Math.floor(n / 7)) % 7], cat, heading: n % 23 === 22 ? null : heading, body, credit: '사진 더위클리', place: '서울 성동구 예시로', posted_on, week: mondayOf(posted_on), photo: pic(n), thumb: null, views: (n * 37) % 90 }
})
/** 한 주 콘텐츠 견본에 넣는 그 기간의 아이템. 모든 분류가 있어야 숫자로 결산하는 장이 채워짐 */
export const demoSpan = (from: string): WeekItem[] => ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째'].flatMap((nth, i) => THINGS.slice(0, 7 - (i % 5)).map(([cat, heading, body], k) => (
  { idx: 8000 + i * 10 + k, popup: POPUPS[(i + k) % 7], cat, heading: `${nth} ${heading}`, body, credit: '사진 더위클리', photo: `w${i * 10 + k}`, posted_on: from, views: i, place: '서울 성동구 예시로 1 (예시관)', starts: '2026-12-10', ends: '2027-01-10' })))

export function createDemoPopupItemApi(): PopupItemApi {
  const all = demoItems()
  return {
    async postedInfo() {
      const n = new Map<string, number>()
      for (const i of all) n.set(`${i.week}|${i.cat}`, (n.get(`${i.week}|${i.cat}`) ?? 0) + 1)
      return { counts: [...n].map(([k, c]) => [...k.split('|'), c] as [string, string, number]), used: { 8993: day(2), 8986: day(2) }, left: 6, at: new Date().toISOString() }
    },
    async findPosted(f) {
      const w = findWords(f.words), rows = all.filter(i => (!f.week || i.week === f.week) && (!f.cat || i.cat === f.cat) && w.every(x => `${i.popup} ${i.heading} ${i.body} ${i.place}`.includes(x)))
      return { rows: rows.slice(f.page * FIND_PAGE, (f.page + 1) * FIND_PAGE), total: rows.length }
    },
  }
}
