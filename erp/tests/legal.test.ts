// 법률 검토: 사례의 짝, DB 와 화면의 필수 항목, 저절로 찾는 것, 모든 승인 길에 기록이 먼저 들어가는지
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { LAWS, TOPICS } from '../src/lib/studio/legal.ts'
import { CHECKS, legalDone, legalScan, LEGAL_STOP, needs } from '../src/lib/studio/legalRules.ts'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const sql = read('supabase/migrations/20270101140000_content_legal_check.sql')

test('주제마다 되는 예와 안 되는 예가 함께 있고, 근거 주소가 모두 쓰인다', () => {
  for (const t of TOPICS) { assert.ok(t.cases.some(c => c.v === '됨') && t.cases.some(c => c.v === '안 됨'), t.name); for (const c of t.cases) assert.ok(c.what && c.why && c.do, t.name) }
  const used = new Set(TOPICS.flatMap(t => t.cases.flatMap(c => c.law ?? [])))
  for (const [k, l] of Object.entries(LAWS)) { assert.ok(used.has(k as never), k); assert.match(l.url, /^https:\/\//) }
})
test('필수 항목이 DB 와 같다', () => {
  const arrays = [...sql.slice(sql.indexOf('legal_needs(p_kind')).matchAll(/array\[([^\]]+)\]/g)].slice(0, 2).map(m => m[1].match(/[a-z]+/g))
  assert.deepEqual(needs('릴스'), arrays[0]); assert.deepEqual(needs('스토리'), arrays[0])
  for (const k of ['피드', '홈페이지', '뉴스레터', '기타']) assert.deepEqual(needs(k), arrays[1])
  assert.ok(sql.includes(LEGAL_STOP))
})
test('하나라도 비면 마친 것이 아니고, 글은 해당 없음으로 넘길 수 없다', () => {
  const all = Object.fromEntries(CHECKS.map(c => [c.key, 'ok'])) as never as Record<string, 'ok' | 'none' | undefined>
  assert.ok(legalDone('릴스', all))
  for (const c of CHECKS) assert.equal(legalDone('릴스', { ...all, [c.key]: undefined }), false, c.key)
  assert.ok(legalDone('피드', { ...all, sound: undefined })); assert.equal(legalDone('피드', { ...all, sound: undefined }, true), false)
  assert.equal(legalDone('피드', { ...all, text: 'none' }), false)
})
test('글에서 쓰지 못하는 자료를 찾는다', () => {
  for (const t of ['출처: 팝플리', '자료 팝가', '사진 재판매 및 DB 금지', '이미지 출처: 구글', '사진: 네이버 이미지', '문의 010-1234-5678']) assert.equal(legalScan(t).stop.length, 1, t)
  for (const t of ['성수 팝업가이드', '케이팝가수 전시', '사진: 더위클리 촬영.', '이미지 출처: 브랜드 공식 인스타그램', '대표번호 02-123-4567']) assert.deepEqual(legalScan(t), { stop: [], warn: [] }, t)
  assert.equal(legalScan('성수 맛집\n음식을 제공받았습니다').warn.length, 1)
  assert.equal(legalScan('<p>음식을 제공받았습니다</p><p>성수 맛집</p>').warn.length, 0)
})
test('승인하는 화면마다 검토 기록을 먼저 남긴다', () => {
  for (const f of ['components/studio/AutoWeek.tsx', 'components/studio/ReelPublish.tsx', 'lib/studio/homeSend.ts', 'pages/Review.tsx']) {
    const s = read(`src/${f}`)
    for (const m of s.matchAll(/decideReview\([^)]*(true|, ok, )[^)]*\)/g)) assert.ok(s.slice(Math.max(0, m.index - 160), m.index).includes('legalOk('), `${f}: ${m[0]}`)
  }
  for (const f of ['LetterCheck', 'LetterFrame']) { const s = read(`src/components/studio/${f}.tsx`); assert.ok(s.indexOf('legalOk(') > 0 && s.indexOf('legalOk(') < s.indexOf('bookLetter('), f) }
})
