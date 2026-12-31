// 검색 개선 점검 규칙 (이름과 내용은 지어낸 것)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { audit, facts, josa, mark, period, popupTitle, wordsProblem, type Post } from '../supabase/functions/seo-desk/rules.ts'
import { effect, reach } from '../src/lib/seoDesk.ts'

const intro = '문구 브랜드 구름상점이 2027년 1월 2일부터 10일까지 성수 하늘창고에서 새해 팝업 ‘첫 장’을 연다.'
const body = (hours: string) => `${intro}이미지 출처: 공식 인스타그램라이프구름상점 팝업 - 첫 장 @하늘창고일정서울 성동구 | 2027.01.02(토) &ndash; 01.10(일)운영 ${hours}위치서울 성동구 하늘길 12, 하늘창고 2층네이버 지도 바로가기혜택프로그램🎁 다이어리 꾸미기 자리🎁 새해 엽서 쓰기구매 고객🎁 스티커 증정정보새해를 여는 팝업이다.`
const popup = (x: Partial<Post> = {}): Post => ({ id: 1, idx: 11, kind: 'popup', title: '구름상점 팝업 - 첫 장 @하늘창고', summary: body('11:00 &ndash; 20:00'), area: '성수', addr: '서울 성동구 하늘길 12', start: '2027-01-02', end: '2027-01-10', published: '2026-12-30T01:00:00Z',
  seo: { title: '구름상점 팝업 - 첫 장 @하늘창고', description: intro, geo_summary: intro, faq: [], keywords: [], at: '2026-12-30T02:00:00Z' }, ...x })

test('팝업은 글에 적힌 사실로 제목 · 질문과 답 · AI 요약을 채운다', () => {
  const f = audit(popup(), '2026-12-31')!
  assert.equal(f.after.title, '구름상점 팝업 첫 장 하늘창고 성수 (1.2~1.10)')
  assert.deepEqual(f.after.faq.map(x => x.q), ['구름상점 팝업은 어디에서 열리나요?', '구름상점 팝업은 언제까지 하나요?', '구름상점 팝업에서 무엇을 하나요?'])
  assert.match(f.after.faq[1].a, /2027년 1월 2일부터 10일까지 열립니다\. 운영 시간은 11:00~20:00입니다\./)
  assert.match(f.after.geo_summary, /하늘길 12, 하늘창고 2층이다/)
  assert.equal(f.after.description, intro)
  assert.deepEqual([f.need, wordsProblem(f.after)], [[], ''])
  assert.deepEqual([...new Set(f.issues.map(i => i.area))], ['SEO', 'AEO', 'GEO'])
  // 적용하고 나면 고칠 것이 없다
  assert.equal(audit(popup({ seo: { ...f.after, at: 'x' } }), '2026-12-31'), null)
})
test('요일마다 다르거나 회차가 있는 시간은 적지 않는다', () => {
  for (const h of ['화–금 17:00 – 21:30 / 토–일 14:00 – 21:30', '11:00 – 20:00 / 금–일 11:00 – 21:00', '카페 10:00 – 14:30 (2회)', '11:00 – 20:00매주 월요일 휴무', '매장 영업시간 기준']) assert.equal(facts({ summary: body(h), addr: null }).hours, '', h)
  assert.equal(facts({ summary: body('12:00 – 19:00 (입장 마감 18:30)'), addr: null }).hours, '12:00~19:00 (입장 마감 18:30)')
})
test('끝나는 팝업과 여러 곳을 모은 글은 건드리지 않는다', () => {
  assert.equal(audit(popup({ end: '2026-12-31' }), '2026-12-31'), null)
  const many = audit(popup({ title: '1월 서울 팝업 10곳: 기간과 입장 방법' }), '2026-12-31')
  assert.equal(many, null)
})
test('검색 문구가 없는 글은 글의 문장으로 채우고, 자료가 없으면 사람에게 남긴다', () => {
  const trend = audit({ ...popup(), kind: 'trend', title: '펼쳐 보는 공간', start: null, end: null, seo: null, summary: 'TREND REPORT✔ What?온라인으로 사던 다이어리를 매장에서 펼쳐 보고 고르는 사람이 늘었다. 성수의 문구 공간을 살폈다.#다이어리📮 현장에서' }, '2026-12-31')!
  assert.equal(trend.after.description, '온라인으로 사던 다이어리를 매장에서 펼쳐 보고 고르는 사람이 늘었다. 성수의 문구 공간을 살폈다.')
  assert.equal(trend.before, null)
  const space = audit({ ...popup(), kind: 'space', title: '구름 스튜디오', start: null, end: null, seo: null, summary: '구름 스튜디오[main][fp]' }, '2026-12-31')!
  assert.deepEqual(space.need, ['description', 'geo_summary'])
  assert.notEqual(wordsProblem(space.after), '')
})
test('설명의 기간이 글과 다르면 고쳐 쓰지 않고 사람에게 묻는다', () => {
  const p = popup({ end: '2027-02-28' }), f = audit({ ...p, seo: { ...p.seo!, description: '구름상점이 성수에서 새해 팝업을 연다. 1월 2일~1월 10일 하늘창고 2층에서 다이어리를 볼 수 있다.' } }, '2026-12-31')!
  assert.ok(f.need.includes('description') && !f.changed.includes('description'))
})
test('많이 보이는데 안 눌리는 글은 알리고, 숫자만 달라지면 같은 안으로 본다', () => {
  const ok = { ...audit(popup(), '2026-12-31')!.after, at: 'x' }, p = popup({ seo: ok }), seen = { impressions: 900, clicks: 2, position: 5 }
  const a = audit(p, '2026-12-31', seen)!, b = audit(p, '2026-12-31', { ...seen, impressions: 1400 })!
  assert.deepEqual(a.need, ['title'])
  assert.equal(mark(a), mark(b))
  assert.equal(audit(p, '2026-12-31', { ...seen, clicks: 60 }), null)
})
test('기간 · 조사 · 제목 길이', () => {
  assert.equal(period('2026-12-30', '2027-01-10'), '2026년 12월 30일부터 2027년 1월 10일까지')
  assert.equal(period('2027-01-28', '2027-02-02'), '2027년 1월 28일부터 2월 2일까지')
  assert.deepEqual(['마켓', '전시', 'NATURE'].map(josa), ['은', '는', '은(는)'])
  assert.ok(popupTitle(popup({ title: '아주 길고 긴 이름을 가진 브랜드 팝업 - 아주 길고 긴 부제를 가진 새해 행사 이야기 @하늘창고 별관' }))!.length <= 45)
  assert.equal(popupTitle(popup({ title: '구름 전시' })), null)
})
test('못 받은 숫자는 0 이 아니라 확인 안 됨', () => {
  assert.equal(effect({ was: { days: 3, impressions: 41.26, clicks: 1 }, now: null }, 'impressions'), '41.3 → 확인 안 됨')
  assert.deepEqual(reach({ decided_at: '2026-12-31T03:00:00Z', google_crawled_at: '2026-12-30T00:00:00Z', naver_sent_at: '2026-12-31T04:00:00Z', bing_sent_at: null }), { google: '읽기 전', naver: '알림', bing: '알릴 차례' })
})
test('예약은 점검만 하고, AI 를 부르지 않는다', async () => {
  const src = await readFile(new URL('../supabase/functions/seo-desk/index.ts', import.meta.url), 'utf8')
  const tick = src.slice(src.indexOf("body.action === 'tick'"), src.indexOf("const auth = "))
  assert.ok(tick.includes('scan()') && !tick.includes('wkly_seo_desk_put'))
  assert.doesNotMatch(src, /anthropic/i)
  assert.ok(src.indexOf("may.data !== true") < src.indexOf("=== 'apply'"))
})
