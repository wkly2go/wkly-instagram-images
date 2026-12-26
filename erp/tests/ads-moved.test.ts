import assert from 'node:assert/strict'
import test from 'node:test'
import { adsMoved, STAGE_TABS, stageOfTab, stagePath } from '../src/lib/adsMoved.ts'

test('예전 광고·콘텐츠 주소는 모두 제작실의 새 자리로 (알림과 즐겨찾기가 계속 씀)', () => {
  const to = (q: string) => adsMoved(new URLSearchParams(q))
  assert.equal(to(''), '/review?s=board')
  assert.equal(to('tab=autopilot'), '/review?s=ads&tab=autopilot')
  assert.equal(to('tab=team'), '/review?s=ads&tab=team')
  assert.equal(to('tab=seo'), '/review?s=research')
  assert.equal(to('tab=competitors'), '/review?s=research&tab=competitors')
  assert.equal(to('tab=daily'), '/review?s=board&tab=daily')
  assert.equal(to('tab=platform&period=30&platform=Meta'), '/review?s=board&tab=platform&period=30&platform=Meta')
  assert.equal(to('period=7'), '/review?s=board&tab=summary&period=7')
  assert.equal(to('tab=daily&id=r1'), '/review?s=board&tab=daily&report=r1')
  assert.equal(to('tab=studio&id=c1'), '/review?s=ads&tab=plan&plan=c1')
  assert.equal(to('tab=studio&topic=%EC%97%B0%EB%A7%90'), '/review?s=ads&tab=plan&topic=%EC%97%B0%EB%A7%90')
  assert.equal(to('tab=content&item=g1'), '/review?m=text&item=g1')
  assert.equal(to('tab=video'), '/review?m=video'); assert.equal(to('tab=interview'), '/review?m=interview')
  // 없앤 '우리 소재'와 모르는 탭은 대시보드로
  assert.equal(to('tab=creatives'), '/review?s=board')
})
test('안쪽 탭은 단계마다 겹치지 않고 주소로 되돌아옴', () => {
  const all = Object.values(STAGE_TABS).flat().map(([k]) => k)
  assert.equal(new Set(all).size, all.length)
  for (const k of all) assert.ok(stagePath(k).startsWith(`/review?s=${stageOfTab(k)}`))
})
