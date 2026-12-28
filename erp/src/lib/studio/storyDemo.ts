// 체험 모드의 팝업 기사. 메모리에서만, 이름 · 장소 · 글 모두 지어낸 것
import { ApiError } from '../api'
import { emptyStory, type StoryDoc } from './story'
import type { ChannelOpen, StoryApi, StoryRow } from './storyApi'
import { demoTrash } from './trashApi'

export function storyDemo(): StoryDoc {
  const p = (id: string, cap: string) => ({ from: 'popup' as const, id, cap })
  return {
    ...emptyStory(), series: 'WHAT’S CURATION', region: '성수', title: '예시 조명 가게 겨울 팝업, 방마다 밝기를 다르게 맞춘 공간',
    lead: '예시 조명 가게가 2027년 1월 31일까지 성수동 예시 전시장에서 겨울 팝업을 연다. 유리 조명 서른 점을 방 세 곳에 나누어 걸었다.',
    cover: p('lamp1', ''),
    key: [{ text: '팝업은 2026년 12월 12일부터 2027년 1월 31일까지 열린다.', asof: '2026-12-28', from: '예시 조명 가게 공식 안내', url: 'https://example.com/lamp' }, { text: '방은 세 곳이고 유리 조명은 서른 점이다.', asof: '2026-12-27', from: '더위클리 현장 확인', url: '' }],
    facts: '기간: 2026년 12월 12일 ~ 2027년 1월 31일\n운영 시간: 매일 11:00 ~ 20:00\n장소: 예시 전시장 1층, 서울 성동구 예시로 10\n입장: 무료',
    parts: [
      { h: '첫 방: 탁상 조명을 눈높이에', body: '입구 바로 안쪽 방에는 탁상 조명을 허리 높이 선반에 놓았다. 앉은 자리에서 보는 높이와 같다.', steps: '', photo: p('lamp1', '허리 높이 선반에 놓은 탁상 조명') },
      { h: '둘째 방: 천장에 높이를 달리해', body: '천장 레일에 유리 조명 열두 점을 높이를 달리해 걸었다. 낮은 것은 머리 위 한 뼘까지 내려온다.', steps: '', photo: p('lamp2', '높이를 달리해 건 유리 조명') },
      { h: '안내대: 빈 상자를 쌓은 자리', body: '빈 조명 상자를 두 줄로 쌓아 안내대로 썼다.', steps: '상자 겉면의 제품 이름이 보이게 돌려 쌓았다.\n윗면에는 유리판을 얹었다.', photo: p('lamp3', '조명 상자를 쌓은 안내대') },
    ],
    more: { h: '나가는 길: 고른 조명을 켜 보는 자리', body: '출구 옆에는 전구 색을 바꿔 켜 볼 수 있는 탁자가 있다.', photos: [p('lamp4', '전구 색을 바꾸는 탁자'), p('lamp5', '출구 옆 진열장'), p('lamp6', '포장대')] },
    see: '방마다 밝기를 다르게 맞춰 같은 조명도 다르게 보인다. 파는 물건이 적을 때 방을 나누는 방법을 볼 수 있다.',
    photoBy: '더위클리', sources: '예시 조명 가게 공식 안내 https://example.com/lamp\n더위클리 현장 확인 (2026년 12월 27일)', act: { label: '예약하기', url: 'https://example.com/book' },
  }
}
export function createDemoStoryApi(): StoryApi {
  const at = () => new Date().toISOString()
  let rows: StoryRow[] = [{ id: 'demo-story', doc: storyDemo(), publish_on: null, revision: 1, home_review_id: null, home_doc: null, updated_at: at() }]
  let open: ChannelOpen[] = [{ review_id: 'demo-open-1', title: '예시 찻집 팝업 릴스', kind: '릴스', posted_at: at(), urls: { instagram: 'https://www.instagram.com/reel/example/', youtube: 'https://www.youtube.com/shorts/example' } }]
  const find = (id: string) => rows.find(x => x.id === id)
  return {
    async listStories() { return rows.map(({ id, publish_on, home_review_id, updated_at, doc }) => ({ id, publish_on, home_review_id, updated_at, title: doc.title, series: doc.series, region: doc.region })) },
    async story(id) { return structuredClone(find(id) ?? null) },
    async storyOfReview(id) { return structuredClone(rows.find(x => x.home_review_id === id) ?? null) },
    async saveStory(id, revision, publish_on, doc) {
      const r = find(id)
      if ((r?.revision ?? 0) !== revision) throw new ApiError('그사이 다른 사람이 고쳤습니다. 새로 불러온 뒤 이어서 고쳐 주세요.')
      const v = { doc: structuredClone(doc), publish_on, revision: revision + 1, updated_at: at() }
      if (r) Object.assign(r, v); else rows = [{ id, home_review_id: null, home_doc: null, ...v }, ...rows]
      return revision + 1
    },
    async linkStoryHome(id, review, doc) { Object.assign(find(id)!, { home_review_id: review, home_doc: structuredClone(doc) }) },
    async removeStory(id) { const r = find(id); if (!r) throw new ApiError('이미 지웠거나 없는 자료입니다.'); rows = rows.filter(x => x !== r); demoTrash('story', id, r.doc.title || '제목 없음', () => { rows = [r, ...rows] }) },
    async photosOfPopup(popup) { return (popup === 'demo-popup-1' ? ['lamp1', 'lamp2', 'lamp3', 'lamp4', 'lamp5', 'lamp6'] : ['cup1', 'cup2']).map(id => ({ id, popup_id: popup, name: `${id}.jpg`, path: id })) },
    async howtoList() { return [] },
    async channelOpen() { return open },
    async linkChannel(review, url) { if (!/idx=\d+/.test(url)) throw new ApiError('홈페이지 글 주소를 붙여 넣어 주세요. 주소에 idx=번호가 있어야 합니다.'); open = open.filter(x => x.review_id !== review) },
  }
}
