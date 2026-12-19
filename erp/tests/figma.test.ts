import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanNodeIds, framesOf, isWide, parseFigmaUrl, rastersToFetch, rateInfo, rateMessage, refusalMessage, safeNodeId, textOf } from '../supabase/functions/figma/parse.ts'
import { figmaEmbedUrl, isWide as isWideUi } from '../src/lib/figma.ts'

test('피그마 주소 읽기: 피그잼 · 디자인 · 슬라이드 · 가지 · 노드', () => {
  assert.deepEqual(parseFigmaUrl('https://www.figma.com/board/AbCdEf1234567890/WKLY-회의?node-id=12-34&t=x'), { key: 'AbCdEf1234567890', kind: 'board', nodeId: '12:34' })
  assert.equal(parseFigmaUrl('https://www.figma.com/design/AbCdEf1234567890/x')?.kind, 'design')
  assert.equal(parseFigmaUrl('https://figma.com/file/AbCdEf1234567890/x')?.kind, 'design')
  assert.equal(parseFigmaUrl('https://www.figma.com/slides/AbCdEf1234567890/x')?.kind, 'slides')
  assert.equal(parseFigmaUrl('https://www.figma.com/design/AbCdEf1234567890/branch/ZyXw9876543210/x')?.key, 'ZyXw9876543210')
  assert.equal(parseFigmaUrl('https://evil.com/board/AbCdEf1234567890/x'), null)
  assert.equal(parseFigmaUrl('https://www.figma.com/community/file/123'), null)
  assert.equal(parseFigmaUrl('아무 글'), null)
})

test('프레임 목록: 페이지마다 맨 위 프레임 · 섹션만, 슬라이드 줄 안까지', () => {
  const doc = { children: [
    { name: '페이지 1', children: [
      { id: '1:2', name: '표지', type: 'FRAME', absoluteBoundingBox: { width: 1920, height: 1080 } },
      { id: '1:3', name: '포스트잇', type: 'STICKY' },
      { id: '1:4', name: '아이디어', type: 'SECTION', absoluteBoundingBox: { width: 3000, height: 2000 } },
    ] },
    { name: '슬라이드', children: [{ id: '2:1', type: 'SLIDE_GRID', children: [{ id: '2:2', type: 'SLIDE_ROW', children: [{ id: '2:3', name: '1', type: 'SLIDE', absoluteBoundingBox: { width: 1920, height: 1080 } }] }] }] },
  ] }
  const f = framesOf(doc)
  assert.deepEqual(f.map(x => x.id), ['1:2', '1:4', '2:3'])
  assert.equal(f[0].page, '페이지 1')
  assert.deepEqual(framesOf(null), [])
})

test('보드 글 모으기 · 한도', () => {
  const doc = { children: [{ characters: ' 첫 메모 ', children: [{ characters: '둘째' }, { characters: '' }] }] }
  assert.equal(textOf(doc), '첫 메모\n둘째')
  assert.equal(textOf(doc, 3).length, 3)
})

test('16:9 판정 · 화면과 서버가 같음', () => {
  for (const [w, h] of [[1920, 1080], [1280, 720], [1000, 1000], [0, 0], [1920, 1100]] as const) assert.equal(isWide(w, h), isWideUi(w, h))
  assert.equal(isWide(1920, 1080), true)
  assert.equal(isWide(1080, 1920), false)
})

test('노드 id 정리 · 보기 주소', () => {
  assert.deepEqual(cleanNodeIds(['1:2', '1-2', '3:4', 'x', 5, '1:2;3:4']), ['1:2', '3:4', '1:2;3:4'])
  assert.deepEqual(cleanNodeIds('1:2'), [])
  assert.match(figmaEmbedUrl('https://www.figma.com/board/Ab/x'), /^https:\/\/www\.figma\.com\/embed\?embed_host=wkly-erp&url=https%3A%2F%2Fwww\.figma\.com%2Fboard%2FAb%2Fx$/)
})

test('섹션 안 슬라이드를 섹션 뒤에 펼침', async () => {
  const { expandSections } = await import('../supabase/functions/figma/parse.ts')
  const top = [
    { id: '1:1', name: 'cover', type: 'FRAME', page: 'P', w: 1920, h: 1080 },
    { id: '2:1', name: '제안서', type: 'SECTION', page: 'P', w: 9000, h: 2000 },
  ]
  const kids = { '2:1': { children: [
    { id: '2:2', name: '01', type: 'FRAME', absoluteBoundingBox: { width: 1920, height: 1080 } },
    { id: '2:3', name: '메모', type: 'STICKY' },
    { id: '1:1', name: 'dup', type: 'FRAME' },
  ] } }
  const out = expandSections(top, kids)
  assert.deepEqual(out.map(f => f.id), ['1:1', '2:1', '2:2'])
  assert.equal(out[2].page, 'P › 제안서')
  assert.equal(out[2].w, 1920)
  assert.equal(expandSections(top, kids, 2).length, 2)
})

test('피그마 거절 글: 내보내기 막힌 파일은 열쇠 문제가 아니라고 알려 줌', () => {
  assert.match(refusalMessage('{"status":403,"err":"File not exportable"}'), /주인이/)
  assert.doesNotMatch(refusalMessage('{"status":403,"err":"File not exportable"}'), /열쇠가 만료/)
  assert.match(refusalMessage('{"status":403,"err":"Invalid token"}'), /열쇠가 만료/)
  assert.match(refusalMessage(''), /거절했습니다/)
})

test('실시간 맞추기: 이미 있는 그림은 빼고 · 요청 한도 응답을 읽음', () => {
  const rasters = [{ id: '1:5' }, { id: '1:6' }, { id: 'I1:7;2:3' }]
  assert.deepEqual(rastersToFetch(rasters, undefined), { want: rasters, kept: 0 })
  assert.deepEqual(rastersToFetch(rasters, ['1_5', safeNodeId('I1:7;2:3'), 7]), { want: [{ id: '1:6' }], kept: 2 })
  const h = (m: Record<string, string>) => ({ get: (k: string) => m[k] ?? null })
  assert.deepEqual(rateInfo(h({ 'retry-after': '37', 'x-figma-rate-limit-type': 'high', 'x-figma-plan-tier': 'pro' })), { retry_after: 37, low: false, plan: 'pro' })
  assert.deepEqual(rateInfo(h({ 'retry-after': '1728000', 'x-figma-rate-limit-type': 'low' })), { retry_after: 1728000, low: true, plan: '' })
  assert.equal(rateInfo(h({})).retry_after, 120)
  assert.match(rateMessage({ retry_after: 37, low: false }), /1분 뒤/)
  assert.match(rateMessage({ retry_after: 1728000, low: true }), /보기.*좌석.*20일 뒤/s)
})
