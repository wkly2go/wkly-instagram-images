import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraFileName, cameraFolder, cameraLabel, isVideo, projectFromUrl, shotCount } from '../src/lib/cameraSave.ts'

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

test('video clips keep a video extension and are counted apart from photos', () => {
  assert.equal(cameraFileName(at, 'IMG_0012.MOV', 0, 'video/quicktime'), '261129_110507.mov')
  assert.equal(cameraFileName(at, 'blob', 0, 'video/mp4'), '261129_110507.mp4')
  assert.equal(cameraFileName(at, 'blob', 1, 'video/webm;codecs=vp9'), '261129_110507_2.webm')
  assert.equal(cameraFileName(at, 'blob', 0, 'video/unknown'), '261129_110507.mp4')
  assert.equal(isVideo({ type: '', name: 'a.mp4' }), true)
  assert.equal(isVideo({ type: 'image/jpeg', name: 'a.jpg' }), false)
  assert.equal(shotCount([{ type: 'image/jpeg', name: 'a.jpg' }, { type: 'video/mp4', name: 'b.mp4' }]), '사진 1장 · 영상 1개')
  assert.equal(shotCount([{ type: 'video/mp4', name: 'b.mp4' }]), '영상 1개')
})
