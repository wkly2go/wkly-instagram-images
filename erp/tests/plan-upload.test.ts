import test from 'node:test'
import assert from 'node:assert/strict'
import { isPdf, planBase, planDriveName, planPageName, uploadPlan } from '../src/lib/planUpload.ts'

test('PDF 판단 · 쪽 이름 · 드라이브 이름', () => {
  assert.equal(isPdf({ name: 'A.PDF', type: '' }), true)
  assert.equal(isPdf({ name: 'a.png', type: 'image/png' }), false)
  assert.equal(planBase('1층.평면.pdf'), '1층.평면')
  assert.equal(planBase('.png'), '도면')
  assert.equal(planPageName('평면', 1, 1), '평면')
  assert.equal(planPageName('평면', 3, 4), '평면 3쪽')
  assert.equal(planDriveName('scan01.pdf'), '도면_scan01.pdf')
  assert.equal(planDriveName('1층 평면도.pdf'), '1층 평면도.pdf')
  assert.equal(planDriveName('평면도.pdf'.normalize('NFD')), '평면도.pdf'.normalize('NFD'))
})

test('올리다 끊기면 오류를 그대로 알림 · 만든 도면은 거둠', async () => {
  const gone: string[] = []
  const api = {
    uploadSitePhoto: async () => ({ path: 'p', url: '' }),
    saveSitePlan: async () => { throw new Error('끊김') },
    deleteSitePlan: async (id: string) => void gone.push(id),
  } as never
  await assert.rejects(uploadPlan(api, 'x', new File(['a'], '평면.png', { type: 'image/png' })), /끊김/)
  assert.deepEqual(gone, [])
})
