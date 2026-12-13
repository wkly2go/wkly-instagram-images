import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraFileName, cameraFolder, cameraLabel, isVideo, projectFromUrl, shotCount } from '../src/lib/cameraSave.ts'

const at = Date.UTC(2026, 10, 29, 2, 5, 7) // 11:05:07 KST

test('camera shots are filed by date and project', () => {
  assert.equal(cameraLabel({ code: 'AR2611-06', name: '우쑤한국사 / 팝업' }, '박기호'), 'AR2611-06 우쑤한국사 · 팝업')
  // no project = 팝업 취재 자료 (취재 자료 폴더) — never called 현장 사진 (2026-12-13)
  assert.equal(cameraLabel(null, '박기호'), '박기호 팝업 취재')
  assert.equal(cameraFolder(at, '박기호 팝업 취재'), '261129_박기호 팝업 취재')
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

test('records wait on the phone until the server has them', async () => {
  const { pendingAdd, pendingDrop, pendingRead } = await import('../src/lib/cameraSave.ts')
  const f = (id: string) => ({ id, name: `${id}.jpg`, mime: 'image/jpeg', size: 1 })
  const base = { shot_on: '2026-12-13', memo: null, project_id: 'p1', folder_url: 'u', in_project: true }
  let list = pendingAdd([], { ...base, folder_id: 'A', files: [f('1')] })
  list = pendingAdd(list, { ...base, folder_id: 'A', files: [f('1'), f('2')] })
  list = pendingAdd(list, { ...base, folder_id: 'B', files: [f('9')] })
  assert.deepEqual(list.map(x => [x.folder_id, x.files.map(y => y.id).join('')]), [['A', '12'], ['B', '9']])
  list = pendingDrop(list, 'A', ['1'])
  assert.deepEqual(list.map(x => [x.folder_id, x.files.map(y => y.id).join('')]), [['A', '2'], ['B', '9']])
  assert.deepEqual(pendingDrop(list, 'A', ['2']).map(x => x.folder_id), ['B'])
  assert.deepEqual(pendingRead(JSON.stringify(list)).length, 2)
  assert.deepEqual(pendingRead('not json'), [])
  assert.deepEqual(pendingRead(null), [])
  assert.deepEqual(pendingRead(JSON.stringify([{ folder_id: 'A', files: [] }, { nope: 1 }])), [])
})

test('default project: only my own recent uploads, never a teammate\'s', async () => {
  const { recentProject } = await import('../src/lib/cameraSave.ts')
  const now = Date.UTC(2026, 11, 13, 1, 0)
  const ago = (h: number) => new Date(now - h * 3600_000).toISOString()
  const rows = [
    { project_id: 'team', uploaded_by: 'kim', created_at: ago(1), files: [{ by: 'kim' }] },
    { project_id: null, uploaded_by: 'me', created_at: ago(2), files: [{ by: 'me' }] },
    { project_id: 'shared', uploaded_by: 'kim', created_at: ago(3), files: [{ by: 'kim' }, { by: 'me' }] },
    { project_id: 'old-style', uploaded_by: 'me', created_at: ago(5), files: [{}] },
  ]
  assert.equal(recentProject(rows, 'me', now), 'shared')
  assert.equal(recentProject(rows.slice(3), 'me', now), 'old-style')
  assert.equal(recentProject(rows.slice(0, 2), 'me', now), null)
  assert.equal(recentProject([{ project_id: 'p', uploaded_by: 'me', created_at: ago(40), files: [{ by: 'me' }] }], 'me', now), null)
})

test('field photos and popup coverage are kept apart', async () => {
  const front = await import('../src/lib/cameraSave.ts')
  const server = await import('../supabase/functions/field-photos-move/rules.ts')
  // the phone and the server must agree on what a camera record is
  assert.deepEqual(front.CAMERA_MEMOS, server.CAMERA_MEMOS)
  const { isFieldPhotoRow } = front
  assert.equal(isFieldPhotoRow({ in_project: true, project_id: 'p', memo: '휴대폰 카메라' }), true)
  assert.equal(isFieldPhotoRow({ in_project: false, project_id: 'p', memo: '휴대폰 앨범' }), true) // waiting to be moved
  assert.equal(isFieldPhotoRow({ in_project: false, project_id: null, memo: '휴대폰 카메라' }), false) // 팝업 취재 from the phone
  assert.equal(isFieldPhotoRow({ in_project: false, project_id: 'p', memo: '대표 인터뷰 15분' }), false) // 취재 자료 올리기 linked to a project
  assert.equal(isFieldPhotoRow({ project_id: null, memo: null }), false)

  const { plan, dayOf, canonical, DAY_FOLDER } = server
  const f = (id: string) => ({ id, name: `${id}.jpg`, mime: 'image/jpeg', size: 1 })
  const proj = { code: 'AR2610-11', drive_url: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp' }
  const base = { shot_on: '2026-12-12', memo: '휴대폰 카메라', project_id: 'p1', folder_id: 'old', in_project: false, projects: proj }
  const rows = [
    { ...base, id: 'move', files: [f('1aaaaaaaaaaaa'), f('bad id')] },
    { ...base, id: 'already', in_project: true, files: [f('1bbbbbbbbbbbb')] },
    { ...base, id: 'coverage-phone', project_id: null, projects: null, files: [f('1ccccccccccccc')] },
    { ...base, id: 'coverage-page', memo: '브랜드 담당자 인터뷰', files: [f('1ddddddddddddd')] },
    { ...base, id: 'no-folder', projects: { code: 'TW0000', drive_url: null }, files: [f('1eeeeeeeeeeee')] },
    { ...base, id: 'empty', files: [] },
  ]
  const got = plan(rows)
  assert.deepEqual(got.todo.map(j => [j.id, j.root, j.files.map(x => x.id)]), [['move', '1AbCdEfGhIjKlMnOp', ['1aaaaaaaaaaaa']]])
  assert.equal(got.skipped, 1)
  assert.equal(dayOf('2026-12-07'), '261207')
  assert.ok(DAY_FOLDER.test('261207_현장사진'))
  assert.ok(!DAY_FOLDER.test('261207_AR2610-11 포켓몬 팝업'))
  // two folders made at the same moment: the earlier one is used (NFD names from a Mac count as the same name)
  const twins = [
    { id: 'late', name: '261211_현장사진', createdTime: '2026-12-13T02:19:10.045Z' },
    { id: 'early', name: '261211_현장사진'.normalize('NFD'), createdTime: '2026-12-13T02:19:09.632Z' },
    { id: 'other', name: '261210_현장사진', createdTime: '2026-12-13T02:19:02.000Z' },
  ]
  assert.equal(canonical(twins, '261211_현장사진'), 'early')
  assert.equal(canonical(twins, '261209_현장사진'), null)
})
