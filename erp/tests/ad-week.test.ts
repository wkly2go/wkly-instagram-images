import { test } from 'node:test'
import assert from 'node:assert/strict'
import { call, collect, freshFirst, lacking, nextMonday, NEED, request, resultLines, sumUp, toItem, type Idea, type WeekPhoto } from '../supabase/functions/ad-creative-week/week.ts'

const photo = (id: string, more: Partial<WeekPhoto> = {}): WeekPhoto => ({ id, title: '대관 공간 내부', source: '대관 공간', origin: 'https://www.thewklyn.com/space', width: 1200, height: 1200, has_text: false, active: true, image_url: '', ...more }) as WeekPhoto
const idea = (channel: Idea['channel'], title: string, more: Partial<Idea> = {}): Idea => ({
  channel, photo: 1, page: 'space', title, body: channel === 'instagram' ? '공간마다 도면과 상권 분석을 함께 정리합니다.' : '',
  description: channel === 'instagram' ? '도면과 상권 분석을 함께' : '공간마다 도면과 위치, 상권 분석을 함께 비교해 보세요.', lines: channel === 'instagram' ? ['팝업 열 공간', '상권까지 보고 고르기'] : [], why: '까닭', ...more })
const WEEK = '2027-01-11'
const good = [idea('instagram', '팝업 공간 고르는 기준'), idea('instagram', '팝업 기획 상담', { page: 'inquiry' }), idea('google', '팝업 대관 상권 분석'), idea('google', '팝업 담당자 인터뷰', { page: 'interview' }), idea('naver', '팝업 공간 비교하기'), idea('naver', '팝업 운영 상담', { page: 'inquiry' })]

test('다음 월요일은 한국 날짜로 센다', () => {
  assert.equal(nextMonday(Date.parse('2027-01-08T00:10:00Z')), '2027-01-11')
  assert.equal(nextMonday(Date.parse('2027-01-10T15:30:00Z')), '2027-01-18') // 한국은 이미 월요일
  assert.equal(nextMonday(Date.parse('2027-01-10T14:30:00Z')), '2027-01-11') // 한국 일요일 밤
})
test('규칙을 지킨 초안은 매체마다 정한 개수만 담는다', () => {
  const r = collect([], [...good, idea('google', '팝업 공간 문의')], [photo('a')], WEEK, [])
  assert.deepEqual(r.problems, [])
  assert.equal(r.items.length, Object.values(NEED).reduce((a, b) => a + b))
  assert.deepEqual(lacking(r.items), [])
  assert.match(r.items[0].landing, /^https:\/\/www\.thewklyn\.com\/space\?utm_source=instagram&utm_medium=paid&utm_campaign=wkly_week_20270111$/)
})
test('숫자 · 금지 브랜드 · 긴 글 · 같은 제목은 담지 않고 까닭을 남긴다', () => {
  const r = collect([], [idea('google', '팝업 공간 98곳 비교'), idea('naver', '포켓몬 팝업 공간'), idea('instagram', '팝업 공간', { lines: ['이미지에 얹기에는 아주 긴 글입니다'] }), idea('google', '팝업 대관 상담')], [photo('a')], WEEK, ['팝업 대관, 상담'])
  assert.equal(r.items.length, 0)
  assert.equal(r.problems.length, 4)
  assert.deepEqual(lacking(r.items), ['instagram 2개', 'google 2개', 'naver 2개'])
})
test('작은 사진은 인스타그램에, 글자 있는 사진은 검색광고에 쓰지 않고 없는 번호도 막는다', () => {
  assert.equal(toItem(idea('instagram', 'ㄱ'), [photo('a', { width: 635, height: 635 })], WEEK), null)
  assert.equal(toItem(idea('google', 'ㄱ'), [photo('a', { has_text: true })], WEEK), null)
  assert.equal(toItem(idea('google', 'ㄱ', { photo: 9 }), [photo('a')], WEEK), null)
  assert.equal(toItem(idea('google', 'ㄱ'), [photo('a', { active: false })], WEEK), null)
})
test('덜 쓴 사진이 먼저, 성과는 캠페인별로 더하되 아트리어와 적은 노출은 뺀다', () => {
  assert.deepEqual(freshFirst([photo('a'), photo('b')], ['a']).map(p => p.id), ['b', 'a'])
  const d = (campaign: string, impressions: number, clicks: number) => ({ platform: 'Google', campaign, impressions, clicks })
  const lines = resultLines(sumUp([d('대관', 200, 4), d('대관', 200, 4), d('[아트리어] 검색', 900, 90), d('작은 것', 10, 5)]))
  assert.deepEqual(lines, ['Google | 대관 | 클릭률 2.00%'])
  assert.match(request([photo('a')], lines, [], ['더 짧게']), /돌려보내며 남긴 말\]\n더 짧게/)
})
test('함수는 매체를 부르거나 광고를 켜지 않는다', async () => {
  const { readFile } = await import('node:fs/promises')
  const src = await readFile(new URL('../supabase/functions/ad-creative-week/index.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /graph\.facebook|googleads|searchad|ad_plan|fetch\(/)
})
test('도구를 강제로 고르지 않는다 (이 모델은 400 으로 거절)', () => {
  const c = call('글')
  assert.equal(c.tool_choice.type, 'auto')
  assert.match(c.system, /반드시 save_ads/)
  assert.ok(c.max_tokens >= 16000)
})
