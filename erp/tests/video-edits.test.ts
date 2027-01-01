import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jobFolders, keyRejected, spotsOf, waitAfter, yearRoots } from '../tools/video-worker/reel-plan.mjs'
import { readFileSync } from 'node:fs'
import { failHelp, folderLabel, folderMismatch, roleLabel, scriptOf, scriptProblem, videoInputProblem, videoMadeLine, workerState } from '../src/lib/videoEdits.ts'

// 영상 편집 요청 (2026-11-27): 인트라넷은 요청만 쌓고, 맥 작업 처리기가 열쇠로 정해진 함수만 부른다
const sql = readFileSync(new URL('../supabase/migrations/20261127160000_video_edit_jobs.sql', import.meta.url), 'utf8')
const worker = readFileSync(new URL('../tools/video-worker/worker.mjs', import.meta.url), 'utf8')

test('작업 처리기는 5분 안에 다녀갔을 때만 켜진 것으로 본다', () => {
  const now = Date.parse('2026-11-27T07:00:00Z')
  assert.equal(workerState(null, now), 'never')
  assert.equal(workerState('2026-11-27T06:57:00Z', now), 'on')
  assert.equal(workerState('2026-11-27T06:40:00Z', now), 'off')
})

test('촬영 폴더 이름: 끝이 "원본"이면 한 단계 위 이름을 함께 보여 준다', () => {
  const l = folderLabel('#WKLY_2026/01. 매거진 촬영본/11월/성수/4주차_팝업/원본')
  assert.equal(l.name, '4주차_팝업 / 원본')
  assert.match(l.parent, /성수$/)
  assert.equal(folderLabel('#WKLY_2026/03. 영상 제작/인터뷰').name, '인터뷰')
})

test('요청은 제목과 폴더가 있어야 한다', () => {
  const base = { title: '성수', source_folder: 'a/b', template: 'cuts' as const, instructions: '', target_seconds: 20, review_script: true }
  assert.equal(videoInputProblem(base), null)
  assert.match(videoInputProblem({ ...base, title: ' ' })!, /제목/)
  assert.match(videoInputProblem({ ...base, source_folder: '' })!, /폴더/)
})

test('표는 로그인 없는 사람에게 닫혀 있고, 팀원은 넣기만 (고치기는 서버 함수로만)', () => {
  assert.match(sql, /revoke all on public\.video_edit_jobs, public\.video_source_folders from anon/)
  assert.match(sql, /grant select, insert on public\.video_edit_jobs to authenticated/)
  assert.doesNotMatch(sql, /grant[^;]*update[^;]*video_edit_jobs/)
  assert.match(sql, /status = '대기'\s+and worker is null and plan is null/)
})

test('작업 처리기 함수는 모두 열쇠를 먼저 확인한다', () => {
  for (const name of ['agent_video_folders_save', 'agent_video_job_claim', 'agent_video_job_finish', 'agent_video_job_check']) {
    const at = sql.indexOf(`function public.${name}`)
    const body = sql.slice(at, sql.indexOf('end $$;', at))
    assert.match(body, /begin\s+perform public\.agent_token_check\(p_token, 'video_worker'\)/, name)
  }
  const token = readFileSync(new URL('../supabase/migrations/20261127161000_video_worker_token.sql', import.meta.url), 'utf8')
  assert.match(token, /private\.video_worker_check\(p_token\)/)
})

test('작업 처리기: 원본은 읽기만 · 완성본은 편집본 폴더에 새 파일 · 허용 폴더 밖은 거절', () => {
  assert.doesNotMatch(worker, /fs\.(unlink|rm)\((?!tmp|path\.join\(VOICES, )/)
  assert.match(worker, /COPYFILE_EXCL/)
  assert.match(worker, /jobFolders\(job, yearRoots\(cfg\.scan_roots\)\)/)
  for (const source_folder of ['#W/팝업 아이템/../비밀', '#다른곳/영상']) assert.equal(jobFolders({ source_folder }, ['#W/팝업 아이템']), null)
  assert.deepEqual(jobFolders({ source_folder: '#W/팝업 아이템/가/영상' }, ['#W/팝업 아이템']), ['#W/팝업 아이템/가/영상'])
  assert.match(worker, /허용된 촬영 폴더가 아닙니다/)
})

test('끝난 요청은 만든 사람에게만 알리고 제목에 금액이 없다', () => {
  assert.match(sql, /perform public\.notify\(v_job\.created_by, '시스템',\s+case when v_ok then '영상 편집 완료' else '영상 편집 실패' end/)
})

test('제목과 폴더가 다른 팝업이면 알려 준다 (막지는 않음)', () => {
  const path = '#WKLY_2026/01. 매거진 촬영본/팝업 아이템/12월/20261218/하이브 응원봉 팝업 /영상'
  assert.equal(folderMismatch('하이브 응원봉 팝업', path), false)
  assert.equal(folderMismatch('하이브 응원봉 팝업', path.normalize('NFD')), false)
  assert.equal(folderMismatch('바닐라코 팝업 둘러보기', path), true)
  assert.equal(folderMismatch('팝업 릴스', path), false)
  assert.equal(folderMismatch('성수', ''), false)
})

test('완성본 한 줄: 몇 개를 썼고 목소리가 들어갔는지', () => {
  assert.equal(videoMadeLine({ by: 'claude', segments: [{ clip: 1, start: 0, duration: 1, caption: '' }], clips_used: 9, voice: true }), '컷 1개 · 촬영 영상 9개 사용 · AI 목소리 · AI 가 이야기와 장면을 정했습니다')
  assert.match(videoMadeLine({ by: 'rule', segments: [] }), /^컷 0개 · AI 를 쓰지 못해/)
})

test('멘트 확인: 자리 이름 · 비울 수 있는 것은 공간 소개뿐', () => {
  const plan = { cover: { name: 'HYBE 응원봉', tags: [], lines: [] }, blocks: [{ role: 'open' as const, label: '', say: '가' }, { role: 'brand' as const, label: 'HYBE', say: '나' }, { role: 'space' as const, label: '비디오 월', say: '다' }, { role: 'space' as const, label: '단상', say: '라' }, { role: 'close' as const, label: '', say: '마', facts: [['기간', '12.15 – 12.27']] as [string, string][] }] }
  assert.deepEqual(plan.blocks.map((_, i) => roleLabel(plan.blocks, i)), ['시작 멘트', '브랜드 소개 · HYBE', '공간 소개 · 비디오 월', '공간 소개 · 단상', '마지막 멘트'])
  const s = scriptOf(plan)
  assert.deepEqual(s.facts, [['주소', ''], ['기간', '12.15 – 12.27'], ['운영', '']])
  assert.equal(scriptProblem(plan, { ...s, says: ['가', '나', '', '라', '마'] }), null)
  assert.match(scriptProblem(plan, { ...s, says: ['가', '', '다', '라', '마'] })!, /비울 수 없습니다/)
  assert.match(scriptProblem(plan, { ...s, says: ['가', '나', '', ' ', '마'] })!, /하나는/)
  assert.match(scriptProblem(plan, { ...s, cover: { ...s.cover, name: '' } })!, /표지/)
})

test('멘트 확인 DB: 맥 함수는 열쇠를 먼저 보고, 팀원 함수는 로그인 없는 사람에게 닫혀 있다', () => {
  const review = readFileSync(new URL('../supabase/migrations/20261223230000_video_script_review.sql', import.meta.url), 'utf8')
  assert.match(review, /agent_video_script_save[\s\S]*?begin\s+perform private\.video_worker_check\(p_token\)/)
  assert.match(review, /revoke all on function public\.video_script_confirm\(uuid, jsonb\) from public, anon/)
  assert.match(review, /if not public\.is_active_member\(\)/)
})

test('실패 안내: 기술 말 대신 이유와 할 일', () => {
  assert.match(failHelp('읽을 수 있는 영상이 없습니다.').why, /드라이브에서 내려받지 못/)
  assert.match(failHelp('촬영 영상 24개 중 20개를 드라이브에서 내려받지 못했습니다.').why, /24개 중 20개/)
  assert.match(failHelp('폴더에 영상 파일이 없습니다.').why, /영상이 없습니다/)
  assert.match(failHelp('드라이브에서 이 촬영 폴더를 찾지 못했습니다.').todo, /새로 골라/)
  assert.match(failHelp('Segmentation fault').todo, /Segmentation fault/)
  assert.ok(failHelp(null).todo)
  assert.match(failHelp('영상을 만드는 맥의 저장 공간이 모자랍니다. 맥에서 안 쓰는 파일을 비운 뒤 다시 요청해 주세요.').todo, /비운 뒤/)
  assert.equal(failHelp('목소리를 녹음하지 못했습니다. 목소리 없는 영상을 완성본으로 남기지 않고 멈췄습니다.').why, '목소리를 녹음하지 못했습니다.')
  assert.deepEqual(failHelp('이번 달 AI 한도에 닿아 멘트를 쓰지 못했습니다. 멘트 없는 영상을 완성본으로 남기지 않고 멈췄습니다.'), { why: '이번 달 AI 한도에 닿아 멘트를 쓰지 못했습니다.', todo: 'AI 사용 한도를 확인한 뒤 다시 요청을 눌러 주세요.' })
})

test('폐기한 열쇠를 거절당하면 한 시간에 한 번만 다시 확인한다', () => {
  const no = JSON.stringify({ code: '28000', details: null, hint: null, message: '유효하지 않은 열쇠입니다.' })
  assert.equal(keyRejected(403, no), true)
  assert.equal(keyRejected(403, '{"code":"42501","message":"permission denied"}'), false)
  assert.equal(keyRejected(500, no), false)
  assert.equal(waitAfter(), 15e3)
  assert.equal(waitAfter(new Error('fetch failed')), 15e3, '잠깐 끊긴 것은 곧 다시')
  assert.equal(waitAfter(Object.assign(new Error('열쇠'), { key: true })), 3600e3)
  assert.match(worker, /if \(keyRejected\(res\.status, text\)\) throw/)
  assert.match(worker, /wait = waitAfter\(e\)/)
})

test('해가 바뀌면 새해 취재 자료도 읽고, 보관 폴더로 옮긴 지난해 촬영본도 전에 적은 주소로 찾는다', () => {
  const old = '#WKLY_2026/01. 매거진 촬영본'
  assert.deepEqual(yearRoots([old], 2026), [old])
  assert.deepEqual(yearRoots([old], 2028), [old, '#WKLY_2027/01. 취재 자료', '#WKLY_2027/03. 영상 제작', '#WKLY_2028/01. 취재 자료', '#WKLY_2028/03. 영상 제작'].map(x => x.normalize('NFC')))
  assert.ok(jobFolders({ source_folder: '#WKLY_2027/01. 취재 자료/팝업 아이템/01월/20270108_성수/가/영상' }, yearRoots([old], 2027)))
  assert.ok(spotsOf(`${old}/가`).includes(`#2026_보관/${old}/가`.normalize('NFC')))
  assert.equal(spotsOf('다른 폴더/가').some(x => x.includes('_보관')), false)
})
