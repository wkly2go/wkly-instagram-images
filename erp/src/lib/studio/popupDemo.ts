// 체험 모드의 팝업 예시 — 이름 · 장소 · 글 모두 지어낸 것
import { emptyItem, emptyPopup, type PopupItem } from './popup'
import { createPopupDemo, type PopupApi, type PopupRow } from './popupApi'

const near = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
const item = (id: string, cat: string, heading: string, body: string): PopupItem => ({ ...emptyItem(id, id), cat, heading, body })
/** 사진 자리에 그리는 간단한 그림 */
async function drawn(name: string): Promise<Blob> {
  const c = document.createElement('canvas'), x = c.getContext('2d')!, n = [...name].reduce((a, ch) => a + ch.charCodeAt(0), 0)
  c.width = 1200; c.height = 1600
  x.fillStyle = `hsl(${n * 37 % 360} 22% 82%)`; x.fillRect(0, 0, 1200, 1600)
  x.fillStyle = `hsl(${n * 37 % 360} 20% 64%)`; x.fillRect(0, 1180, 1200, 420)
  x.fillStyle = '#f6f4ef'; x.fillRect(260 + n % 80, 520, 620, 760)
  x.fillStyle = `hsl(${(n * 37 + 180) % 360} 30% 58%)`; x.beginPath(); x.arc(570, 760, 170, 0, Math.PI * 2); x.fill()
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('그림을 만들지 못했습니다.'))), 'image/jpeg', 0.9))
}
export function createDemoPopupApi(): PopupApi {
  const none = { permit_at: null, permit_note: '', home_review_id: null, home_doc: null, item_review_id: null, item_doc: null, item_hand: {}, updated_at: new Date().toISOString() }
  const lamp = { ...emptyPopup(), title: '예시 조명 가게 겨울 팝업', en: 'Example Lamp Shop Winter Pop-up', venue: '예시 전시장 1층', district: '서울 성동구', address: '서울 성동구 예시로 10', region: '성수', tag: '리빙', start: near(-3), end: near(12), hours: '매일 11:00 – 20:00', industry: '리빙', keywords: '#조명 #성수팝업',
    intro: '손으로 만든 유리 조명 서른 점을 방 세 곳에 나누어 걸었다. 방마다 밝기를 다르게 맞춰 같은 조명도 다르게 보인다.', info: '첫 방에는 탁상 조명을, 둘째 방에는 천장 조명을 두었다.\n마지막 방에서는 전구 색을 직접 골라 켜 볼 수 있다.\n이미지 출처: 예시 조명 가게 공식 인스타그램(@example)', note: '방의 밝기를 차례로 낮춰 눈이 어둠에 익은 뒤 마지막 조명을 보게 했다. 줄을 세우지 않고도 걷는 순서가 정해진다.', programs: '전구 색 고르기 체험', instagram: 'https://www.instagram.com/example/', official: 'https://example.com/lamp', sources: 'https://example.com/lamp', contact: 'press@example.com', cover: 'lamp-cover',
    items: [item('lamp1', 'VMD', '천장에 높이를 달리해 건 유리 조명', '천장 레일에 유리 조명 열두 점을 높이를 달리해 걸었다.'), item('lamp2', '인포데스크', '조명 상자를 쌓은 안내대', '빈 조명 상자를 두 단으로 쌓고 위에 나무 판을 올려 안내대로 썼다.'), item('lamp3', '포토스팟', '전구 색을 고르는 벽', '')] }
  const cup = { ...emptyPopup(), title: '예시 찻집 팝업', en: 'Example Tea House Pop-up', venue: '예시몰 지하 1층', district: '서울 송파구', address: '서울 송파구 예시로 20', region: '잠실', tag: 'F&B', start: near(-10), end: near(5), hours: '매일 10:30 – 22:00', industry: 'F&B', keywords: '#차 #잠실팝업',
    items: [item('cup1', '외부파사드', '찻잔 모양을 오려 낸 입구', '흰 판에서 찻잔 모양을 오려 내 입구로 썼다.'), item('cup2', '사인물', '나무 판에 새긴 차 이름', '나무 판에 차 이름을 새겨 선반마다 걸었다.'), item('cup3', '굿즈&기프트', '잔받침 네 종류', '천 잔받침 네 종류를 접시에 나누어 놓았다.')] }
  const rows: PopupRow[] = [
    { ...none, id: 'demo-popup-1', doc: lamp, starts: lamp.start, ends: lamp.end, revision: 1, permit: '요청함', links: {} },
    { ...none, id: 'demo-popup-2', doc: cup, starts: cup.start, ends: cup.end, revision: 1, permit: '필요 없음', permit_note: '더위클리가 찍은 사진', links: { cup1: 'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx=1', cup2: 'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx=2', cup3: 'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx=3' } },
    { ...none, id: 'demo-popup-3', doc: { ...lamp, title: '예시 향초 가게 팝업', contact: 'press@example.com', items: [] }, starts: lamp.start, ends: lamp.end, revision: 1, permit: '요청 전', links: { home: 'https://www.thewklyn.com/schedule/?bmode=view&idx=11' } },
    { ...none, id: 'demo-popup-4', doc: { ...lamp, title: '예시 그림책 전시', contact: '', items: [] }, starts: lamp.start, ends: lamp.end, revision: 1, permit: '요청 전', links: { home: 'https://www.thewklyn.com/schedule/?bmode=view&idx=12' } },
  ]
  for (const [n, c, e, d] of [['달빛 서원 예시 팝업 @성수 예시포탈', 22, 3, '2027-01-01'], ['행운 잡화 예시 팝업', 2, 6, '2027-01-01'], ['만두 사우나 예시 팝업 - 안경 X 두기 @예시몰 용산', 16, 6, '2027-01-01'], ['겨울 뷰티 예시 팝업', 7, 10, '2027-01-02'], ['별빛 마을 예시 팝업 @예시팩토리 성수', 35, 31, '2027-01-02']] as [string, number, number, string][]) rows.push({ ...none, id: n, doc: { ...cup, title: n, items: Array.from({ length: c }, (_, i) => item(n + i, 'VMD', '예시로 적은 아이템 제목 ' + i, '글')) }, starts: '2026-12-28', ends: `2027-01-${String(e).padStart(2, '0')}`, revision: 1, permit: '허락', links: c === 22 ? { [n + 0]: 'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx=9' } : {}, item_hand: Object.fromEntries(Array.from({ length: c }, (_, i) => [n + i, d])) })
  return createPopupDemo(rows, drawn)
}
