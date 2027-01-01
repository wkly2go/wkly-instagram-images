// 저절로 쓴 원고 체험 모드 — AI 를 부르지 않는다. 글과 곳은 모두 지어낸 예시
import { ApiError } from '../api'
import type { Draft, DraftApi } from './draftApi'
import { weekOf } from './model'
import { weekSpots, type Line } from './weekPlan'

const day = (n: number) => new Date(Date.now() + 9 * 3600_000 + n * 86400_000).toISOString().slice(0, 10)
const base: Omit<Draft, 'id' | 'day'> = { kind: 'post', line: 'curation', form: '', status: '확인 대기', stage: '끝', title: '', topic: null, doc: null, checks: [], note: '', error: '', article_id: null, url: null, revision: 1, updated_at: new Date().toISOString() }
const BODY = `[예시] 가나 상점은 성수동 골목 안쪽 1층에 있다. 길에서 보이는 유리창은 한 면뿐이고, 그 앞에 높이 2m의 모자 조형물을 세웠다. 지나가는 사람은 간판보다 조형물을 먼저 본다.

## 입구에서 계산대까지 한 방향

문을 열면 왼쪽 벽을 따라 진열대가 이어진다. 방문객은 벽을 보며 안쪽으로 걷고, 끝에서 돌아 가운데 탁자를 지나 나온다. 들어오는 사람과 나가는 사람이 부딪히지 않게 가운데를 비웠다.

- 왼쪽 벽: 털실 견본과 완성품
- 안쪽: 직접 떠 보는 자리 6석
- 가운데: 한정 상품 탁자

## 떠 보는 자리를 안쪽에 둔 까닭

체험 자리는 가장 안쪽에 있다. 밖에서 손이 움직이는 모습이 보이고, 기다리는 사람은 진열대 앞에서 상품을 본다. 줄이 길로 나가지 않는다.

## 기획자가 가져갈 점

매장이 작으면 체험 자리를 입구에 두기 쉽다. 이곳은 반대로 두어 기다리는 시간을 진열대 앞에서 쓰게 했다. 의자는 여섯 개지만 뒤에 선 사람까지 손을 볼 수 있다.`
const doc = (title: string, lead: string) => ({ title, lead, body: BODY, info: [['기간', '2027.01.04 ~ 2027.01.17'], ['위치', '서울 성동구 가나로 1'], ['운영', '11:00 – 20:00']] as [string, string][], photos: [], tags: ['성수팝업', '체험매장', '팝업동선'] })

export function createDemoDraftApi(): DraftApi {
  let list: Draft[] = [
    { ...base, id: 'demo-draft-1', kind: 'trend', line: 'trend', day: day(2), status: '확인 대기', title: '[예시] 손으로 떠서 완성하는 가방', article_id: 'demo-trend-1',
      topic: { topic: '[예시] 손뜨개 가방', angle: '뜨는 과정을 보여 주는 매장이 늘었다.', space: '', facts: [{ text: '[예시] 가나 백화점은 12월 1일부터 뜨개 매장 두 곳을 한 층에 모았다.', proofs: [{ url: 'https://example.com/1', outlet: '예시신문', date: '2026-12-02', quote: '12월 1일부터 뜨개 매장 두 곳을 한 층에' }, { url: 'https://example.com/2', outlet: '예시경제', date: '2026-12-03', quote: '뜨개 매장 두 곳이 나란히 문을 열었다' }] }] } },
    { ...base, id: 'demo-draft-2', kind: 'trend', line: 'trend', day: day(3), status: '쓰는 중', stage: '확인', asked_at: new Date().toISOString() },
    { ...base, id: 'demo-draft-3', day: day(1), title: '[예시] 모자부터 보이는 가게, 가나 상점의 여섯 자리', doc: doc('[예시] 모자부터 보이는 가게, 가나 상점의 여섯 자리', '[예시] 가나 상점은 1월 17일까지 성수동에서 뜨개 상점을 연다. 입구의 조형물과 안쪽 체험 자리를 한 방향 동선으로 이었다.') },
    { ...base, id: 'demo-draft-4', line: 'venue', form: '이번 달 신규', day: day(1), status: '고칠 것', title: '[예시] 천장 높이 5m, 새로 나온 대관 공간', checks: ['자료에 없는 숫자가 있습니다: 5m'], doc: doc('[예시] 천장 높이 5m, 새로 나온 대관 공간', '[예시] 성수동에 새로 나온 1층 대관 공간이다. 유리창이 길을 향해 두 면으로 열린다.') },
    { ...base, id: 'demo-draft-5', line: 'howto', form: 'DISPLAY', day: day(0), status: '확인 대기', title: '[예시] 이번 주 팝업의 진열, 네 가지로 나뉜다', doc: doc('[예시] 이번 주 팝업의 진열, 네 가지로 나뉜다', '[예시] 성수역 3번 출구에서 시작해 걸어서 이어지는 네 곳을 골랐다.') },
  ]
  const put = (id: string, x: Partial<Draft>) => { list = list.map(d => (d.id === id ? { ...d, ...x, updated_at: new Date().toISOString() } : d)) }
  const find = (id: string) => { const d = list.find(x => x.id === id); if (!d) throw new ApiError('없는 글입니다.'); return d }
  // 한 주 편성 체험의 편(autoWeekDemo 의 demo-a번호)과 잇는다
  const week = weekOf(new Date(Date.now() + 2 * 86400_000)), spots = weekSpots(week)
  const tie = (id: string, line: Line, form?: string) => {
    const n = spots.findIndex(s => s.line === line && (form === undefined || s.form === form) && s.day >= day(0)), s = spots[n]
    if (s) put(id, { slot_id: `demo-a${n}`, form: s.form, day: s.day, slot: { status: '확인 대기', day: s.day, hm: s.hm, review_id: null, studio_id: `demo-auto-${n}`, job_id: null } })
  }
  tie('demo-draft-4', 'venue'); tie('demo-draft-5', 'howto')
  return {
    async listDrafts() { return list.filter(d => d.status !== '내림') },
    async draft(id) { return list.find(d => d.id === id) ?? null },
    async draftOfReview(review) { return list.find(d => d.home_review_id === review) ?? null },
    async linkDraftHome(id, review, revision, d) { if (find(id).revision !== revision) throw new ApiError('그사이 글이 바뀌었습니다. 새로 불러온 뒤 다시 확인해 주세요.'); put(id, { status: '확인함', home_review_id: review, home_doc: d }) },
    async saveDraft(id, revision, d, checks) { if (find(id).revision !== revision) throw new ApiError('그사이 바뀌었습니다. 새로 불러온 뒤 이어서 고쳐 주세요.'); put(id, { doc: d, title: d.title, checks, status: checks.length ? '고칠 것' : '확인 대기', revision: revision + 1 }); return revision + 1 },
    async askTrend(on) {
      if (list.some(d => d.kind === 'trend' && d.day === on && d.asked_at)) throw new ApiError('이미 맡긴 날입니다.')
      list = [...list, { ...base, id: `demo-draft-${on}`, kind: 'trend', line: 'trend', day: on, status: '대기', stage: '조사', asked_at: new Date().toISOString() }]
    },
    async setDraft(id, to, x = {}) {
      find(id)
      if (to === '게시함' && !/^https:\/\/www\.thewklyn\.com\/\S+$/.test(x.url ?? '')) throw new ApiError('홈페이지 글 주소를 적어 주세요.')
      put(id, to === '다시 쓰기' ? { status: '대기', checks: [], error: '', note: x.note ?? '' } : { status: to, ...(to === '게시함' ? { url: x.url } : {}) })
    },
  }
}
