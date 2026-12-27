import test from 'node:test'
import assert from 'node:assert/strict'
import { dailyTiles, firstSentence, publicSummary, viewsGained, type DailyInput } from '../src/lib/dailyBoard.ts'
import type { PostPerf } from '../src/lib/contentPerf.ts'

const post = (media: PostPerf['media'], published_at: string, views: Record<string, number | null>): PostPerf => ({
  ref: `${media}:${published_at}${JSON.stringify(views)}`, media, url: '', title: '', published_at,
  days: Object.entries(views).map(([d, v]) => ({ d, at: `${d}T10:00:00Z`, views: v, ad_views: null, reach: null, likes: null, comments: null, saves: null, shares: null, watch: null })),
})
const empty: DailyInput = { posts: [], traffic: [], ads: [], inquiries: null }
const pick = (x: DailyInput, company: string, key: string, day = '2026-12-27') => dailyTiles(day, x).find(b => b.company === company)!.tiles.find(t => t.key === key)!

test('하루에 늘어난 조회: 전날 값과의 차이, 그날 올린 것은 전부, 전날 값이 없는 예전 게시물은 뺌', () => {
  const posts = [
    post('instagram', '2026-12-20T01:00:00Z', { '2026-12-25': 100, '2026-12-26': 150 }),
    post('instagram', '2026-12-25T15:30:00Z', { '2026-12-26': 900 }), // 한국 시간 12/26 00:30
    post('instagram', '2026-11-01T01:00:00Z', { '2026-12-26': 5000 }),
    post('instagram', '2026-12-10T01:00:00Z', { '2026-12-25': 80, '2026-12-26': 79 }), // 매체가 줄여 고친 값
    post('youtube', '2026-12-26T01:00:00Z', { '2026-12-26': 70 }),
  ]
  assert.equal(viewsGained(posts, 'instagram', '2026-12-26'), 950)
  assert.equal(viewsGained(posts, 'youtube', '2026-12-26'), null) // 전날 잰 것이 없으면 모름
  assert.equal(viewsGained(posts, 'instagram', '2026-12-25'), null)
})

test('늦게 나오는 검색은 자기 날짜로, 못 받은 값은 0 이 아니라 null', () => {
  const g = (day: string, clicks: number) => ({ day, source: 'gsc' as const, dim: 'total', name: '전체', metrics: { clicks } })
  const t = pick({ ...empty, traffic: [g('2026-12-24', 78), g('2026-12-25', 67)] }, '더위클리', 'search')
  assert.deepEqual([t.day, t.value, t.prev, t.bars.length, t.bars[6].v, t.bars[0].v], ['2026-12-25', 67, 78, 7, 67, null])
  assert.deepEqual(dailyTiles('2026-12-27', empty).flatMap(b => b.tiles.map(x => x.value)), Array(9).fill(null))
  // 지난 보고를 고르면 그 뒤에 들어온 값은 보이지 않음
  assert.equal(pick({ ...empty, traffic: [g('2026-12-25', 67)] }, '더위클리', 'search', '2026-12-25').value, null)
})

test('광고비는 회사마다 따로, 들어온 매체를 함께 적음', () => {
  const ads = [['Google', '[아트리어] 검색', 7815], ['Google', '[아트리어] 디맨드젠', 3341], ['Naver', '파워링크', 0]].map(([platform, campaign, cost]) => ({ date: '2026-12-26', platform, campaign, cost }) as DailyInput['ads'][number])
  const ar = pick({ ...empty, ads }, '아트리어', 'ad'), tw = pick({ ...empty, ads }, '더위클리', 'ad')
  assert.deepEqual([ar.value, ar.note, tw.value, tw.note], [11156, '구글 값', 0, '네이버 값'])
})

test('문의는 한국 날짜로 세고 리포트 신청은 뺌', () => {
  const inquiries = [{ site: 'TW', kind: '문의', submitted_at: '2026-12-25T15:10:00Z' }, { site: 'TW', kind: '리포트 신청', submitted_at: '2026-12-26T03:00:00Z' }]
  assert.equal(pick({ ...empty, inquiries }, '더위클리', 'inquiry').value, 1)
  assert.equal(pick({ ...empty, inquiries }, '아트리어', 'inquiry').value, 0)
})

test('화면 글: 첫 문장만, 계정 정보와 작업 메모는 뺌', () => {
  assert.equal(firstSentence('릴스가 912회로 가장 많습니다. 유튜브는 688회입니다.'), '릴스가 912회로 가장 많습니다.')
  const text = publicSummary('결과: 광고비 125,085\n사용자 지시: "바꿔"\n접속: 맥에어, 계정 820-001-7292(a@b.com)\n광고를 껐습니다. 광고 계정 221765205357653. 받기는 정상입니다.')
  assert.equal(text, '결과: 광고비 125,085\n광고를 껐습니다.\n받기는 정상입니다.')
})
