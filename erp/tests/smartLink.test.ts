import test from 'node:test'
import assert from 'node:assert/strict'
import { parseSmartPath, parseSmartLink, smartLinks, SMART_LINK_MAX } from '../src/lib/smartLink.ts'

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
  const many = [1, 2, 3, 4, 5].map(n => `${O}/projects?id=p${n}`).join('\n')
  assert.equal(smartLinks(many, O).length, SMART_LINK_MAX)
  assert.deepEqual(smartLinks('주소 없음', O), [])
  assert.deepEqual(smartLinks(null, O), [])
})
