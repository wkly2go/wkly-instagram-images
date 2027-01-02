// 분석실 계산 (supabase/functions/studio-lab/rules.ts). 지어낸 영상만 씀
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDay, checkRule, compare, fansOf, findings, hotOf, hotTraits, mondayOf, newsOf, offLab, proposals, secondsOf, settledDay, SOURCES, titleOf, toTrends, traitOf, TRAITS, weekOf, type LabPost, type LabRule } from '../supabase/functions/studio-lab/rules.ts'
import { page, quoted, safe } from '../supabase/functions/studio-lab/page.ts'

let n = 0
const post = (day: string, open: string, views: number | null, more: Partial<LabPost> = {}): LabPost => ({ ref: `instagram:t${++n}`, media: 'instagram', url: `https://www.instagram.com/reel/t${n}/`, title: open, at: `${day}T06:00:00Z`, open, caption: '', series: '', sec: null, views, reach: null, likes: null, comments: null, saves: null, shares: null, watch: null, skip: null, subs: null, ...more })
const MANY = '시험동 팝업 세 곳, 어떤 순서가 좋을까요?', APPEAR = '시험동에 곰이 나타났습니다.'
const rule = (more: Partial<LabRule> = {}): LabRule => ({ id: 'r1', title: '규칙', why: '', status: '반영', decided_at: '2027-01-04T00:00:00Z', day: '2027-01-04', lab: { key: 'many', want: true, media: 'instagram', measure: 'views', base: 500 }, ...more })
const many = traitOf('many')!

test('날짜: 이틀이 지난 날이 든 주에 한 번만 들어간다', () => {
  assert.equal(mondayOf('2027-01-03'), '2026-12-28'); assert.equal(mondayOf('2027-01-04'), '2027-01-04'); assert.equal(addDay('2026-12-31', 1), '2027-01-01')
  // 토요일 밤 11시(한국)에 올린 것은 월요일 밤에 이틀째 → 다음 주
  assert.equal(settledDay({ at: '2027-01-02T14:00:00Z' }), '2027-01-04')
  const p = post('2027-01-02', MANY, 900, { at: '2027-01-02T14:00:00Z' })
  assert.equal(weekOf('2026-12-28', [p], [], []).media[0].posts + weekOf('2027-01-04', [p], [], []).media[0].posts, 1)
})

test('양쪽 네 편이 안 되면 차이를 말하지 않는다', () => {
  const few = [...[1, 2, 3].map(() => post('2027-01-05', MANY, 2000)), ...[1, 2, 3, 4].map(() => post('2027-01-05', APPEAR, 400))]
  assert.equal(compare(few, many, 'instagram', 'views'), null)
  const f = compare([...few, post('2027-01-05', MANY, 1800)], many, 'instagram', 'views')!
  assert.deepEqual([f.want, f.yes.n, f.no.n, f.yes.value, f.no.value, f.ratio], [true, 4, 4, 2000, 400, 5])
})

test('한 편만 크게 터진 것은 차이로 보지 않는다', () => {
  const list = [post('2027-01-05', MANY, 90000), post('2027-01-05', MANY, 1000), post('2027-01-05', MANY, 420), post('2027-01-05', MANY, 400), ...[400, 410, 420, 430].map(v => post('2027-01-05', APPEAR, v))]
  assert.ok(710 / 415 > 1.3, '그냥 견주면 이긴 것으로 보임')
  assert.equal(compare(list, many, 'instagram', 'views'), null)
})

test('노출 자체가 주마다 다른 것을 만든 방법의 차이로 읽지 않는다 (12월 틱톡)', () => {
  // 막힌 주에는 나타났습니다 꼴만, 풀린 주에는 코스만 올렸음
  const list = [...[1, 2, 3, 4, 5].map(v => post('2026-12-22', APPEAR, v)), ...[90, 95, 98, 100, 102].map(v => post('2026-12-29', MANY, v))]
  assert.equal(compare(list, many, 'instagram', 'views'), null)
  // 주마다 방향이 다르면 말하지 않는다
  const mixed = [...[900, 950].map(v => post('2026-12-22', MANY, v)), ...[300, 310].map(v => post('2026-12-22', APPEAR, v)), ...[200, 210, 220].map(v => post('2026-12-29', MANY, v)), ...[500, 510, 520].map(v => post('2026-12-29', APPEAR, v))]
  assert.equal(compare(mixed, many, 'instagram', 'views'), null)
})

test('모르는 값은 0 으로 세지 않는다', () => {
  const r = weekOf('2027-01-04', [post('2027-01-05', MANY, null), post('2027-01-05', '', 700)], [], [])
  assert.deepEqual([r.media[0].posts, r.media[0].views, r.media[0].skip, r.media[0].fans, r.media[1].views, r.media[1].posts], [1, 700, null, null, null, 0])
  assert.equal(many.has(post('2027-01-05', '', 700)), null, '첫 문장을 모르면 그 성격도 모름')
})

test('팔로워: 앞 주 끝과 그 주 끝을 견주고, 끝나지 않은 주는 가장 최근 값으로. 이틀 넘게 빈 날은 모름', () => {
  const d = (day: string, value: number, metric = 'followers') => ({ day, media: 'instagram', metric, value })
  assert.deepEqual(fansOf([d('2027-01-03', 100), d('2027-01-10', 130), d('2027-01-06', 40, 'follows'), d('2027-01-06', 10, 'unfollows')], 'instagram', '2027-01-04', '2027-01-10'), { fans: 130, gained: 30, joined: 40, left: 10 })
  assert.deepEqual(fansOf([d('2027-01-03', 100), d('2027-01-06', 97)], 'instagram', '2027-01-04', '2027-01-10'), { fans: 97, gained: -3, joined: null, left: null })
  assert.equal(fansOf([d('2026-12-20', 100), d('2027-01-10', 130)], 'instagram', '2027-01-04', '2027-01-10').gained, null)
})

const strong = [...[2000, 1900, 1800, 1700].map(v => post('2027-01-05', MANY, v)), ...[400, 420, 380, 410].map(v => post('2027-01-06', APPEAR, v))]
test('제안: 셋까지만, 이미 시험하거나 넉 주 안에 넘긴 성격은 다시 내지 않는다', () => {
  const found = findings(strong), list = proposals(found, [], '2027-01-11', strong)
  assert.ok(list.length >= 1 && list.length <= 3)
  assert.ok(list.every(p => p.title && p.why && p.lab.base === 1060 && p.url?.startsWith('https://')), JSON.stringify(list))
  const key = list[0].lab.key, one = (x: Partial<LabRule>) => [rule({ ...x, lab: { ...rule().lab, key } })]
  for (const x of [{ status: '제안' as const, decided_at: null }, { status: '넘김' as const, decided_at: '2027-01-05T00:00:00Z' }]) assert.ok(!proposals(found, one(x), '2027-01-11', strong).some(p => p.lab.key === key))
  assert.ok(proposals(found, one({ status: '넘김', decided_at: '2026-11-01T00:00:00Z' }), '2027-01-11', strong).some(p => p.lab.key === key))
  assert.equal(proposals(found, ['a', 'b', 'c'].map(k => rule({ id: k, lab: { ...rule().lab, key: k } })), '2027-01-11', strong).length, 0, '셋이 차면 더 내지 않음')
})
test('이미 거의 모두 그렇게 만들고 있으면 제안하지 않는다', () => {
  const later = [...strong, ...Array.from({ length: 8 }, (_, i) => post('2027-01-08', MANY, 1000 + i))]
  assert.ok(!proposals(findings(strong), [], '2027-01-11', later).some(p => p.lab.key === 'many'))
})
test('제안하는 말은 대본에 그대로 넣을 수 있고 금액 · 가격이 없다', () => {
  for (const t of TRAITS) { assert.ok(t.make || t.avoid); for (const s of [t.make, t.avoid].filter(Boolean)) assert.match(s, /기$/) }
  assert.equal(titleOf({ key: 'appear', want: true }), '', '나쁜 쪽을 하라고 하지 않음')
})

test('반영한 규칙: 세 편이 모여야 말하고, 같은 때 올린 다른 영상과 견준다', () => {
  const after = (v: number, open = MANY) => post('2027-01-06', open, v)
  assert.equal(checkRule(rule(), [after(900), after(950)]).verdict, '아직 모름')
  const good = checkRule(rule(), [after(900), after(950), after(990), post('2026-12-20', MANY, 10)])
  assert.deepEqual([good.verdict, good.made, good.kept, good.base, good.now], ['통함', 3, 3, 500, 950])
  // 그때 모든 영상이 함께 오른 것이면 규칙 덕분이 아님
  assert.equal(checkRule(rule(), [after(900), after(950), after(990), after(900, APPEAR), after(940, APPEAR), after(960, APPEAR)]).verdict, '차이 없음')
  assert.equal(checkRule(rule(), [after(200), after(210), after(190)]).verdict, '안 통함')
  assert.equal(checkRule(rule({ decided_at: null }), [after(900), after(950), after(990)]).verdict, '아직 모름')
})
test('배포하기 전: 규칙과 다른 것만 알리고, 모르면 알리지 않는다', () => {
  const r = [rule({ title: '몇 곳인지 말하기' }), rule({ id: 'r2', title: '기다리는 것', status: '제안' })]
  assert.deepEqual(offLab(r, { open: APPEAR, caption: '', sec: null }), ['몇 곳인지 말하기'])
  assert.deepEqual(offLab(r, { open: MANY, caption: '', sec: null }), []); assert.deepEqual(offLab(r, { open: '', caption: '', sec: null }), [])
})

test('요즘 쇼츠: 남의 팝업 영상만, 3분 이하만', () => {
  const v = (id: string, title: string, views: string, duration = 'PT30S', channelId = 'x') => ({ id, snippet: { title, channelTitle: '시험', channelId, publishedAt: '2027-01-01T00:00:00Z' }, statistics: { viewCount: views }, contentDetails: { duration } })
  const hot = hotOf([v('a', '팝업 3곳 추천 #팝업', '100'), v('b', '팝업 현장', '900'), v('c', '긴 팝업 영상', '9999', 'PT4M'), v('d', '고양이', '9999'), v('e', '우리 팝업', '9999', 'PT20S', 'UCITLe5OTpW8s3Y9iAmDYqEw'), v('b', '팝업 현장', '900')])
  assert.deepEqual(hot.map(h => h.id), ['b', 'a']); assert.ok(hot[1].traits.includes('many')); assert.deepEqual(hotTraits(hot), [], '여섯 편이 안 되면 모양을 말하지 않음')
  assert.deepEqual(['PT1M5S', 'PT45S', 'P0D', 'x'].map(secondsOf), [65, 45, 0, 0])
})
test('새 소식: 짧은 영상에 닿는 한 달 안의 글만', () => {
  const item = (t: string, d: string) => `<item><title><![CDATA[${t}]]></title><link>https://blog.youtube/x/</link><pubDate>${d}</pubDate></item>`
  const got = newsOf(`<rss>${item('New Shorts tools', 'Fri, 01 Jan 2027 10:00:00 GMT')}${item('Shorts in 2025', 'Wed, 01 Jan 2025 10:00:00 GMT')}${item('Our data centers', 'Fri, 01 Jan 2027 10:00:00 GMT')}</rss>`, '블로그', '2027-01-02')
  assert.deepEqual(got.map(x => [x.title, x.day]), [['New Shorts tools', '2027-01-01']]); assert.deepEqual(newsOf('<html>막힘</html>', 'x', '2027-01-02'), [])
})
test('조사 답: 오래됐거나 근거 없는 것, 미래 날짜를 버린다', () => {
  const ok = { rule: '첫 문장에서 얻는 것을 말하기', fact: '사실', goal: '팔로워', url: 'https://example.com/a', outlet: '매체', date: '2026-12-20', quote: 'this sentence is really on the page' }
  assert.equal(toTrends({ items: [ok, { ...ok, date: '2026-06-01' }, { ...ok, date: '2027-02-01' }, { ...ok, url: 'http://example.com' }, { ...ok, quote: '짧음' }] }, '2027-01-02').length, 1)
  assert.deepEqual(toTrends(null, '2027-01-02'), [])
})
test('근거 쪽: 공개 https 이름 주소만 열고, 옮겨 간 곳도 다시 본다', async () => {
  for (const bad of ['http://a.com', 'https://127.0.0.1/', 'https://localhost/', 'https://a.internal/', 'https://u:p@a.com/', 'https://[::1]/', 'https://a.com:8443/']) assert.throws(() => safe(bad), bad)
  const real = globalThis.fetch, seen: string[] = []
  globalThis.fetch = (async (u: string) => { seen.push(u); return u.endsWith('/go') ? new Response(null, { status: 302, headers: { location: 'https://169.254.169.254/x' } }) : new Response('<p>The first 3&nbsp;seconds of your reel are <b>engaging</b></p><script>secret words here now</script>', { headers: { 'content-type': 'text/html' } }) }) as never
  try {
    await assert.rejects(page('https://a.com/go')); assert.deepEqual(seen, ['https://a.com/go'])
    const text = await page('https://a.com/ok'); assert.ok(quoted('first 3 seconds of your reel are engaging', text)); assert.ok(!quoted('secret words here now', text)); assert.ok(!quoted('reel', text), '짧은 말은 근거가 아님')
  } finally { globalThis.fetch = real }
})
test('공식 안내 목록: 이름이 겹치지 않고 문장이 충분히 길다', () => {
  assert.equal(new Set(SOURCES.map(s => s.key)).size, SOURCES.length)
  for (const s of SOURCES) { assert.ok(s.quote.length >= 20 && s.url.startsWith('https://')); assert.doesNotThrow(() => safe(s.url)) }
})
