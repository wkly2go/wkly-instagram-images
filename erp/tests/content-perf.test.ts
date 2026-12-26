// 대시보드 계산 (lib/contentPerf · lib/traffic)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { boardRows, categoryOf, channelLatest, filterRows, fitRows, groupRows, latest, mediaViews, noViews, postRef, sinceLabel, titleIn, type PerfDay, type PostPerf } from '../src/lib/contentPerf.ts'
import { adLines, trafficLines, trafficTotal, type TrafficRow } from '../src/lib/traffic.ts'
import { mediaGroups } from '../src/lib/adPlanMedia.ts'
import type { Review } from '../src/lib/contentReview.ts'

const day = (d: string, views: number | null): PerfDay => ({ d, at: `${d}T00:35:00Z`, views, ad_views: null, reach: null, likes: null, comments: null, saves: null, shares: null, watch: null })
const perf = (url: string, days: PerfDay[], at = '2026-12-24T03:00:00Z'): PostPerf => ({ ref: postRef(url)!, media: postRef(url)!.split(':')[0] as PostPerf['media'], url, title: '제목', published_at: at, days })
const IG = 'https://www.instagram.com/reel/AbC_1/', YT = 'https://www.youtube.com/shorts/abcdef12345'
const review = (posts: { media: string; url: string; label: string }[], status = '게시함') => ({ id: 'r1', title: '릴스', kind: '릴스', status, posted_at: '2026-12-24T03:00:00Z', updated_at: '2026-12-24T03:00:00Z', posted_url: null, posts: [], links: posts }) as unknown as Review

test('주소가 달라도 같은 게시물이면 같은 이름', () => {
  assert.equal(postRef('https://www.instagram.com/p/AbC_1/?igsh=x'), postRef(IG))
  assert.equal(postRef('https://www.youtube.com/watch?v=abcdef12345'), postRef(YT))
  assert.equal(postRef('https://example.com/a'), null)
})
test('배포 기록과 잰 숫자가 한 줄로 이어지고, 매체에만 있는 글도 빠지지 않음', () => {
  const rows = boardRows([review([{ media: 'instagram', url: IG, label: '' }, { media: 'youtube', url: YT, label: '' }]), review([], '검수 중')], [perf(IG, [day('2026-12-24', 100), day('2026-12-25', 150)]), perf('https://www.instagram.com/p/Only1/', [day('2026-12-25', 5)])])
  assert.equal(rows.length, 2)
  const r = rows.find(x => x.review)!
  assert.deepEqual(mediaViews(r, 'instagram'), { count: 1, measured: 1, views: 150, up: 50 })
  // 못 잰 값은 0 이 아니라 빈칸
  assert.equal(mediaViews(r, 'youtube').views, null)
  assert.equal(latest(perf(IG, [day('2026-12-24', 7), day('2026-12-25', null)]), 'views')!.day, '2026-12-24')
})
test('기간 · 매체 · 이름으로 거르고, 조회 순은 매체 하나일 때만', () => {
  const rows = boardRows([], [perf(IG, [day('2026-12-25', 1)], '2026-12-25T00:00:00Z'), perf('https://www.instagram.com/p/Old1/', [day('2026-12-25', 900)], '2026-12-01T00:00:00Z')])
  const now = Date.parse('2026-12-25T09:00:00Z'), f = { days: null, media: null, text: '', sort: 'views' as const }
  assert.equal(filterRows(rows, { ...f, days: 7 }, now).length, 1)
  assert.equal(filterRows(rows, f, now)[0].key, postRef(IG))
  assert.equal(filterRows(rows, { ...f, media: 'instagram' }, now)[0].key, 'instagram:Old1')
  assert.equal(filterRows(rows, { ...f, media: 'tiktok' }, now).length, 0)
  assert.equal(sinceLabel('2026-12-25T08:00:00Z', now), '1시간 지남')
})
test('계정 숫자는 마지막 값과 앞 기록의 차이', () => {
  assert.deepEqual(channelLatest([{ day: '2026-12-25', media: 'instagram', metric: 'followers', value: 12 }, { day: '2026-12-24', media: 'instagram', metric: 'followers', value: 10 }], 'instagram', 'followers'), { day: '2026-12-25', value: 12, up: 2 })
})
test('유입: 마지막 날 값 · 앞날 차이 · 7일 합, 없는 날은 빈칸', () => {
  const t = (d: string, name: string, visitors: number): TrafficRow => ({ day: d, source: 'home', dim: 'portal', name, metrics: { visitors } })
  const { day: d, lines } = trafficLines([t('2026-12-24', '네이버', 30), t('2026-12-23', '네이버', 20), t('2026-12-17', '네이버', 99), t('2026-12-23', '다음', 3)], 'home', 'portal', 'visitors')
  assert.equal(d, '2026-12-24')
  assert.deepEqual(lines, [{ name: '네이버', value: 30, up: 10, week: 50 }, { name: '다음', value: null, up: null, week: 3 }])
  assert.equal(trafficTotal([], 'gsc'), null)
})
test('광고: 회사 · 매체마다 마지막으로 받은 날과 7일 합', () => {
  const [m, a, g] = adLines([{ date: '2026-12-21', platform: 'Meta', campaign: '대관', cost: 100, clicks: 1 }, { date: '2026-12-21', platform: 'Meta', campaign: '팝업', cost: 50, clicks: 2 }, { date: '2026-12-10', platform: 'Meta', campaign: '팝업', cost: 999, clicks: 9 }, { date: '2026-12-20', platform: 'Google', campaign: '검색', cost: 10, clicks: null }, { date: '2026-12-22', platform: 'Google', campaign: '[아트리어] 검색', cost: 30, clicks: 4 }])
  assert.deepEqual([a.company, a.platform, a.day, a.weekCost], ['아트리어', 'Google', '2026-12-22', 30])
  assert.deepEqual(m, { company: '더위클리', platform: 'Meta', day: '2026-12-21', cost: 150, clicks: 3, weekCost: 150, weekClicks: 3 })
  assert.equal(g.day, '2026-12-20')
})
test('자동 운영이 꺼져 있으면 수치만 받고 판단하지 않음', () => {
  const src = readFileSync(new URL('../supabase/functions/ad-autopilot/index.ts', import.meta.url), 'utf8')
  assert.match(src, /= off \? \[\] : judge\(/)
  assert.match(src, /if \(!off && [^\n]*fatigue\(/)
})
test('카테고리: 영상 먼저, 나머지는 제목의 정해진 말로, 모르면 그 밖의 게시물', () => {
  const at = (title: string, url: string, kind = '') => categoryOf({ title, kind, posts: [{ ref: url, media: postRef(url)!.split(':')[0] as PostPerf['media'], url, label: '', perf: null }] })
  const P = 'https://www.instagram.com/p/A1/', H = 'https://www.thewklyn.com/x?idx=1'
  assert.equal(at('러퓸 팝업', IG, '릴스'), '릴스 · 쇼츠')
  assert.equal(at('도서관에 산타가', 'https://www.youtube.com/watch?v=abcdef12345'), '릴스 · 쇼츠')
  assert.equal(at('TREND NOW 책을 권하는 팝업', H, '홈페이지'), 'TREND NOW')
  assert.equal(at('THE WEEKLY POP-UP NEWS | BRAND INTERVIEW', P), '브랜드 인터뷰')
  assert.equal(at('팝업 아이템 탑토이 12건', H, '홈페이지'), '팝업 아이템')
  assert.equal(at('성수역 도보 5분, 대형 공간이 있다고요?', P), '공간 소개')
  assert.equal(at('| 성수 12월 4주차 팝업리스트', P), '팝업리스트')
  assert.equal(at('여의도 1월 1주차 팝업순례', P), '팝업리스트')
  assert.equal(at("WHAT'S CURATION 이번 주에 끝나는 팝업", P), '큐레이션')
  assert.equal(at("WHAT'S VENUE 새로 문 연 공간", P), '공간 소개')
  assert.equal(at('HOW TO 줄이 막히지 않는 포토존', P), '하우투')
  assert.equal(at('팬톤이 올해의 컬러를 발표했습니다.', P), '그 밖의 게시물')
  assert.equal(titleIn('TREND NOW', 'TREND NOW 책을 권하는 팝업'), '책을 권하는 팝업')
  const rows = boardRows([], [perf(P, [day('2026-12-25', 1)]), perf(IG, [day('2026-12-25', 1)])])
  assert.deepEqual(groupRows(rows).map(g => [g.cat, g.rows.length]), [['릴스 · 쇼츠', 1], ['그 밖의 게시물', 1]])
})
test('집행안 금액을 회사마다 묶고 합이 그대로', () => {
  const media = [{ name: '더위클리 · 메타', amount: 460000 }, { name: '아트리어 · 구글 검색', amount: 300000 }, { name: '더위클리 · 네이버 검색', amount: 300000 }, { name: '예비', amount: 200000, note: '먼저' }], g = mediaGroups(media)
  assert.deepEqual(g.map(x => [x.name, x.amount, x.lines.length]), [['더위클리', 760000, 2], ['아트리어', 300000, 1], ['예비', 200000, 0]])
  assert.equal(media[0].name, '더위클리 · 메타')
})
test('한 화면: 줄 수 안에서 묶음마다 두 줄 이상, 남는 자리는 차례로', () => {
  const used = (counts: number[], show: number[]) => counts.reduce((s, c, i) => s + 1 + show[i] + (show[i] < c ? 1 : 0), 0)
  for (const [counts, lines] of [[[8, 12, 13, 4, 1, 3, 1], 30], [[2, 1, 5, 1, 2], 20], [[40], 18]] as [number[], number][]) { const show = fitRows(counts, lines); assert.ok(used(counts, show) <= lines, String(show)); assert.ok(show.every((n, i) => n >= Math.min(2, counts[i]) && n <= counts[i])) }
  assert.deepEqual(fitRows([2, 1, 5, 1, 2], 20), [2, 1, 5, 1, 2])
  assert.deepEqual(fitRows([9, 9], 3), [2, 2])
})
test('조회가 비었을 때: 갓 올린 글은 집계 전, 그 뒤로도 비면 확인 안 됨', () => {
  const now = Date.parse('2026-12-25T03:00:00Z')
  assert.equal(noViews('2026-12-25T00:10:00Z', now), '집계 전'); assert.equal(noViews('2026-12-24T13:36:00Z', now), '확인 안 됨'); assert.equal(noViews(null, now), '확인 안 됨')
})
test('휴대폰용 매체 줄 모양은 한 화면(.one)에서 켜지지 않음 (표 칸과 섞이면 이름과 숫자가 겹침)', () => {
  const css = readFileSync(new URL('../src/components/PostBoard.css', import.meta.url), 'utf8')
  const block = css.split('@container posts (max-width: 600px) {')[1].split('\n}')[0].trim().split('\n')
  assert.ok(block.length > 5); for (const line of block) assert.match(line.trim(), /^\.pb:not\(\.one\) /)
})
