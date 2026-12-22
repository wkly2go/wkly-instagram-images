import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSmartPath, parseSmartLink, smartLinks, SMART_LINK_MAX, SMART_LINK_SCAN } from '../src/lib/smartLink.ts'

const O = 'https://wkly-erp.pages.dev'

test('경로 → 종류 · id', () => {
  assert.deepEqual(parseSmartPath('/projects?id=p1'), { kind: 'project', id: 'p1', path: '/projects?id=p1' })
  assert.equal(parseSmartPath('/board?id=b-1')?.kind, 'board')
  assert.equal(parseSmartPath('/approvals?view=all&id=a1')?.kind, 'approval')
  assert.equal(parseSmartPath('/clients?id=c1')?.kind, 'client')
  const t = parseSmartPath('/projects?view=mine&task=t9')
  assert.equal(t?.kind, 'task')
  assert.equal(t?.id, 't9')
  assert.equal(parseSmartPath('/projects?id=p1&task=t2')?.kind, 'task')
})

test('대상을 가리키지 않는 주소는 null', () => {
  assert.equal(parseSmartPath('/projects'), null)
  assert.equal(parseSmartPath('/projects?view=payments'), null)
  assert.equal(parseSmartPath('/boards?id=b1'), null)
  assert.equal(parseSmartPath('/chat?room=r1'), null)
  assert.equal(parseSmartPath('/projects?id='), null)
  assert.equal(parseSmartPath('/projects?id=a b<script>'), null)
})

test('우리 주소만 — 바깥 주소는 카드 없음', () => {
  assert.equal(parseSmartLink(`${O}/projects?id=p1`, O)?.id, 'p1')
  assert.equal(parseSmartLink('wkly-erp.pages.dev/board?id=b1', 'http://127.0.0.1:5300')?.kind, 'board')
  assert.equal(parseSmartLink('http://127.0.0.1:5300/approvals?id=a1', 'http://127.0.0.1:5300')?.kind, 'approval')
  assert.equal(parseSmartLink('https://example.com/projects?id=p1', O), null)
  assert.equal(parseSmartLink(`${O}/c/abc?id=p1`, O), null)
  assert.equal(parseSmartLink('mailto:a@b.com', O), null)
})

test('글 속 주소 찾기 · 문장 부호 · 중복 · 최대 수', () => {
  const text = `이거 봐 주세요 ${O}/projects?id=p1. 그리고 [결재](${O}/approvals?id=a1) (${O}/projects?id=p1) https://naver.com/x?id=1 a@b.com`
  assert.deepEqual(smartLinks(text, O).map(l => `${l.kind}:${l.id}`), ['project:p1', 'approval:a1'])
  assert.equal(smartLinks(text, O)[0].path, '/projects?id=p1')
  // 후보는 넉넉히(SMART_LINK_SCAN) — 앞의 id 를 못 찾아도 뒤의 주소가 카드가 될 수 있게 · 보여 줄 때 SMART_LINK_MAX 로 자름
  const five = [1, 2, 3, 4, 5].map(n => `${O}/projects?id=p${n}`).join('\n')
  assert.deepEqual(smartLinks(five, O).map(l => l.id), ['p1', 'p2', 'p3', 'p4', 'p5'])
  const many = [1, 2, 3, 4, 5, 6, 7, 8].map(n => `${O}/projects?id=p${n}`).join('\n')
  assert.equal(smartLinks(many, O).length, SMART_LINK_SCAN)
  assert.ok(SMART_LINK_SCAN > SMART_LINK_MAX)
  assert.deepEqual(smartLinks('주소 없음', O), [])
  assert.deepEqual(smartLinks(null, O), [])
})

test('경로 끝 빗금은 떼고 저장 — 누르면 정해진 화면 주소로', () => {
  assert.deepEqual(parseSmartPath('/projects/?id=p1'), { kind: 'project', id: 'p1', path: '/projects?id=p1' })
  assert.equal(parseSmartPath('/board//?id=b1')?.path, '/board?id=b1')
  assert.equal(parseSmartPath('/projects/?view=mine&task=t9#x')?.path, '/projects?view=mine&task=t9#x')
  assert.equal(parseSmartLink(`${O}/approvals/?id=a1`, O)?.path, '/approvals?id=a1')
  assert.equal(smartLinks(`보세요 ${O}/clients/?id=c1.`, O)[0].path, '/clients?id=c1')
  // 빗금 있는 꼴과 없는 꼴은 같은 대상 — 한 번만
  assert.equal(smartLinks(`${O}/projects/?id=p1 ${O}/projects?id=p1`, O).length, 1)
})
