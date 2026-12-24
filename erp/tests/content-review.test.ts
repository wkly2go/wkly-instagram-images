import test from 'node:test'
import assert from 'node:assert/strict'
import { canDecide, filesLabel, filesOf, postedOn, releaseOf, reviewLine, reviewPath, spotLabel, statusLabel, uploadProblem, type Review, type ReviewFile } from '../src/lib/contentReview.ts'
import { captionFile, fileName, folderName, isVersionDir, kindOf, QUIET_MS, requestText, settled, type DriveFile } from '../supabase/functions/review-sync/rules.ts'

const file = (id: string, over: Partial<ReviewFile> = {}): ReviewFile => ({ id, version: 1, sort: 1, name: `${id}.jpg`, mime: 'image/jpeg', size: 10, path: id, drive_file_id: null, ...over })
const item = (id: string, over: Partial<Review> = {}): Review => ({ id, title: id, kind: '피드', caption: '', status: '검수 대기', version: 1, created_by: null, drive_folder_id: null, posted_url: null, posted_at: null, created_at: '', updated_at: '', files: [], notes: [], ...over })
const boss = { id: 'boss', role: 'admin' }, lead = { id: 'lead', role: 'member' }, staff = { id: 'staff', role: 'member' }

test('only reviewers decide, and not on their own work unless admin', () => {
  const roles = { makers: ['staff'], reviewers: ['lead'] }
  assert.equal(canDecide(lead, roles, { created_by: 'staff' }), true)
  assert.equal(canDecide(lead, roles, { created_by: 'lead' }), false)
  assert.equal(canDecide(staff, roles, { created_by: null }), false)
  assert.equal(canDecide(boss, roles, { created_by: 'boss' }), true)
})

test('home line: reviewers see what waits, makers see what to fix, others see nothing', () => {
  const roles = { makers: ['staff'], reviewers: ['lead'] }
  const list = [item('new'), item('old'), item('fix', { status: '수정 요청' })]
  assert.deepEqual(reviewLine(list, lead, roles), { text: '검수 대기 2건', sub: 'old 외 1건', to: '/review?id=old' })
  assert.equal(reviewLine(list, staff, roles)?.text, '수정 요청 1건')
  assert.equal(reviewLine(list, boss, roles), null)
  assert.equal(reviewLine(list, boss, { makers: [], reviewers: [] })?.text, '검수 대기 2건')
})

test('files of one version in order, and what a note points at', () => {
  const v = file('v', { mime: 'video/mp4', sort: 2 })
  const r = item('r', { files: [v, file('a'), file('x', { version: 2 })] })
  const files = filesOf(r, 1)
  assert.deepEqual(files.map(f => f.id), ['a', 'v'])
  assert.equal(filesLabel(files), '사진 1장, 영상 1개')
  assert.equal(spotLabel({ file_id: 'a', at_sec: null }, files), '1번째 사진')
  assert.equal(spotLabel({ file_id: 'v', at_sec: 72.4 }, files), '2번째 1:12')
  assert.equal(spotLabel({ file_id: 'gone', at_sec: 1 }, files), null)
})

test('uploads: wrong type, too big and no title are stopped before sending', () => {
  const ok = { name: 'a.mp4', type: 'video/mp4', size: 5 }
  assert.equal(uploadProblem('제목', [ok]), null)
  assert.match(uploadProblem('제목', [{ ...ok, name: 'a.mov', type: 'video/quicktime' }])!, /a\.mov/)
  assert.match(uploadProblem('제목', [{ ...ok, size: 101 * 1024 * 1024 }])!, /100MB/)
  assert.match(uploadProblem(' ', [ok])!, /제목/)
  assert.match(reviewPath('0'.repeat(36), 2, '1'.repeat(36), 'image/jpeg'), /^[0-9a-f-]{36}\/v2\/[0-9a-f-]{36}\.jpg$/)
})

const now = Date.parse('2026-12-22T06:00:00Z')
const d = (name: string, mimeType: string, ago: number, over: Partial<DriveFile> = {}): DriveFile => ({ id: name, name, mimeType, size: '10', createdTime: new Date(now - ago).toISOString(), modifiedTime: new Date(now - ago).toISOString(), ...over })

test('a drive folder is taken only when it has media and has gone quiet', () => {
  assert.equal(settled([d('1.jpg', 'image/jpeg', QUIET_MS + 1)], now), true)
  assert.equal(settled([d('1.jpg', 'image/jpeg', QUIET_MS + 1), d('2.jpg', 'image/jpeg', 1000)], now), false)
  // 예전에 만든 파일을 방금 옮겨 넣은 경우
  assert.equal(settled([d('1.jpg', 'image/jpeg', 1000, { modifiedTime: '2026-01-01T00:00:00Z' })], now), false)
  assert.equal(settled([d('글.txt', 'text/plain', QUIET_MS * 9)], now), false)
})

test('caption, kind, version folder names (맥의 풀어쓴 한글 포함)', () => {
  const nfd = '글.txt'.normalize('NFD')
  assert.equal(captionFile([d('a.txt', 'text/plain', 0), d(nfd, 'text/plain', 0)])?.name, nfd)
  assert.equal(captionFile([d('수정요청_v1_3.txt'.normalize('NFD'), 'text/plain', 0)]), null)
  assert.equal(kindOf([{ mimeType: 'image/jpeg' }, { mimeType: 'video/mp4' }]), '릴스')
  assert.equal(isVersionDir('V2', 2), true)
  assert.equal(isVersionDir('v12', 2), false)
  assert.equal(folderName('성수/팝업', '2026-12-22T16:00:00Z'), '261223 성수 팝업')
  assert.equal(fileName(3, 'a/b.jpg'), '03_a b.jpg')
})

test('the request file tells what to fix and where to put the next version', () => {
  const t = requestText({ title: '릴스', version: 1, body: '자막 위치', notes: [{ body: '너무 빨라요', at_sec: 12, file: 'a.mp4' }] })
  assert.match(t, /자막 위치/); assert.match(t, /- \[a\.mp4 0:12\] 너무 빨라요/); assert.match(t, /'v2' 폴더/)
})

const post = (service: 'instagram' | 'youtube' | 'tiktok', status: '올림' | '실패' | '예약', at = '1') => ({ id: service + at, review_id: 'r', version: 1, service, account: '', status, url: null, error: null, due_at: null, created_at: at })
test('올라간 것은 배포완료, 덜 올라간 채널이 있으면 일부 배포', () => {
  assert.equal(statusLabel(item('r', { status: '승인' })), '승인')
  assert.equal(statusLabel(item('r', { status: '게시함' })), '배포완료')
  assert.equal(statusLabel(item('r', { status: '게시함', posts: [post('instagram', '올림'), post('tiktok', '실패')] })), '일부 배포')
  assert.equal(statusLabel(item('r', { status: '게시함', posts: [post('tiktok', '실패'), post('tiktok', '올림', '2')] })), '배포완료')
  assert.equal(postedOn({ posts: [post('tiktok', '올림'), post('instagram', '올림'), post('youtube', '예약')] }), '인스타그램, 틱톡')
})
test('제작 요청이 배포된 것인지, 같은 촬영본의 다른 버전이 배포된 것인지', () => {
  const list = [item('a', { status: '게시함', reel_job_id: 'j1', source_folder: 'f' }), item('b', { status: '승인', reel_job_id: 'j3', source_folder: 'g' })]
  assert.deepEqual([releaseOf({ id: 'j1', source_folder: 'f' }, list)?.other, releaseOf({ id: 'j2', source_folder: 'f' }, list)?.other], [false, true])
  assert.equal(releaseOf({ id: 'j3', source_folder: 'g' }, list), null)
})
