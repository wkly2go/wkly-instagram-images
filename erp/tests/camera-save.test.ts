import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraFileName, cameraFolder, cameraLabel, projectFromUrl } from '../src/lib/cameraSave.ts'

const at = Date.UTC(2026, 10, 29, 2, 5, 7) // 11:05:07 KST

test('camera shots are filed by date and project', () => {
  assert.equal(cameraLabel({ code: 'AR2611-06', name: '우쑤한국사 / 팝업' }, '박기호'), 'AR2611-06 우쑤한국사 · 팝업')
  assert.equal(cameraLabel(null, '박기호'), '박기호 현장 사진')
  assert.equal(cameraFolder(at, '박기호 현장 사진'), '261129_박기호 현장 사진')
  assert.equal(cameraFileName(at, 'image.JPG'), '261129_110507.jpg')
  assert.equal(cameraFileName(at, 'blob', 2), '261129_110507_3.jpg')
})

test('a project screen decides the classification', () => {
  assert.equal(projectFromUrl('/projects', '?id=abc&view=x'), 'abc')
  assert.equal(projectFromUrl('/my', '?id=abc'), null)
})
