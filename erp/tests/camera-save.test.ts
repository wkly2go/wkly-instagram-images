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

test('album photos from several days are split into one folder per shooting day', async () => {
  const { shotDays, shotOn } = await import('../src/lib/cameraSave.ts')
  const now = Date.UTC(2026, 11, 12, 3, 0, 0) // 12/12 12:00 KST
  const d11a = Date.UTC(2026, 11, 11, 1, 0, 0) // 12/11 10:00 KST
  const d11b = Date.UTC(2026, 11, 11, 14, 59, 0) // 12/11 23:59 KST
  const d12 = Date.UTC(2026, 11, 11, 15, 1, 0) // 12/12 00:01 KST
  const days = shotDays([{ lastModified: d11b }, { lastModified: d12 }, { lastModified: d11a }, { lastModified: 0 }, { lastModified: now + 86_400_000 }], now)
  assert.deepEqual(days.map(d => shotOn(d.ms)), ['2026-12-12', '2026-12-11'])
  assert.equal(days[0].files.length, 3) // 00:01 · missing time · future time → today
  assert.deepEqual(days[1].files.map(f => f.lastModified), [d11a, d11b])
})

test('드라이브 폴더가 연결된 프로젝트는 그 프로젝트의 현장사진 폴더로 (날짜는 한국 시각)', async () => {
  const { hasDriveFolder, siteDay } = await import('../src/lib/cameraSave.ts')
  assert.equal(hasDriveFolder({ drive_url: 'https://drive.google.com/drive/folders/1CfWhonQkGenxrpoEKJLJ9rakhWnrOwVN' }), true)
  assert.equal(hasDriveFolder({ drive_url: 'https://drive.google.com/file/d/abc/view' }), false)
  assert.equal(hasDriveFolder({ drive_url: null }), false)
  assert.equal(hasDriveFolder(null), false)
  // 2026-12-12 23:30 UTC = 한국 12월 13일 08:30
  assert.equal(siteDay(Date.UTC(2026, 11, 12, 23, 30)), '261213')
})
