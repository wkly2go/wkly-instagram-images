#!/usr/bin/env node
// 더위클리 릴스 작업 처리기 (맥에서 늘 돌림 · 2026-11-27 · 새 편집 방식 2026-12-23)
//  인트라넷의 '영상 편집 요청'을 1분마다 확인 → 드라이브 촬영 원본을 읽어 장면 사진을 만들고
//  → 인트라넷 서버 함수(video-worker · Claude Console)가 이야기 · 장면 · 대사를 정하고
//  → reel/ (파이썬)이 흔들림 · 색을 고치고 제목 · 대사 · AI 목소리 · 마우스 포인터 · 효과음을 넣어 9:16 영상을 만든다.
//  · 글 쓰는 AI 는 이 맥에서 부르지 않는다 (2026-11-27 대표 지시 'ai들은 모두 클로드 콘솔에'). 목소리는 이 맥에 깔린 무료 모델(V44 편집실)
//  · 드라이브에 '온라인 전용'으로 있는 파일은 내려받고, 못 받은 파일은 숨기지 않고 화면에 적는다
//  · 포트폴리오 자동 업데이트도 이 처리기가 만든다 (portfolio/ · 2026-12-27 · 영상 요청이 없을 때)
//  · 원본은 읽기만 한다. 완성본은 같은 폴더의 '편집본' 폴더에 새 파일로 둔다 (기존 파일을 고치거나 지우지 않음)
//  · 설정: ~/.wkly-video-worker/config.json · 열쇠: ~/.wkly-video-worker/token (저장소에 넣지 않음) · 설치: install.sh
//  실행: node worker.mjs            (계속 돌기)
//        node worker.mjs --once     (한 번만 확인)
//        node worker.mjs --scan     (폴더 목록만 올리기)
//        WKLY_WORKER_DIR=<따로 설치한 폴더> node <그 폴더>/worker.mjs --job <요청.json>   (올리기 전 시험: 그 요청 하나만 · 대기 목록은 건드리지 않음 · config 의 function 으로 시험용 서버 함수를 씀)
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import fs from 'node:fs/promises'
import { createReadStream, existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { MISSING_LIMIT, PAID, SPACES, cleanTwo, clipTag, faceShots, jobFolders, keyRejected, proxySeconds, readLines, rematch, setPoints, setRings, setSpans, shotViews, spotsOf, spread, spreadEach, tidy, tidyLook, toCover, toRender, voiceKey, waitAfter, wantsPoint, yearRoots } from './reel-plan.mjs'
import { portfolioTick } from './portfolio/run.mjs'

const run = promisify(execFile)
const HOME = os.homedir()
const DIR = process.env.WKLY_WORKER_DIR || path.join(HOME, '.wkly-video-worker')
const cfg = JSON.parse(await fs.readFile(path.join(DIR, 'config.json'), 'utf8'))
const TOKEN = (await fs.readFile(path.join(DIR, 'token'), 'utf8')).trim()
const WORKER = cfg.worker || os.hostname()
const FFMPEG = cfg.ffmpeg || 'ffmpeg'
const FFPROBE = cfg.ffprobe || 'ffprobe'
const VIDEO_RE = /\.(mp4|mov|m4v)$/i
const OUT_DIR = '편집본'
const PYTHON = cfg.python || path.join(DIR, 'venv/bin/python')
/** V44 편집실 폴더 (목소리). 없으면 목소리 없이 만든다 */
const VOICE_HOME = cfg.voice_home || ''
/** 한 요청에서 원본을 내려받는 데 쓰는 시간 (받기 8 · 목소리 8 · 렌더 17분 — 40분이 넘으면 서버가 다시 대기로 돌린다) */
const FETCH_MS = 8 * 60e3

const log = (...a) => console.log(new Date().toISOString().slice(0, 19), ...a)

async function rpc(name, args) {
  const res = await fetch(`${cfg.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: cfg.anon, Authorization: `Bearer ${cfg.anon}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: TOKEN, ...args }),
  })
  const text = await res.text()
  if (keyRejected(res.status, text)) throw Object.assign(new Error('이 맥의 열쇠가 폐기되었거나 맞지 않습니다. 한 시간 뒤에 다시 확인합니다. 이 맥에서 쓰지 않으면 처리기를 끄고, 쓰려면 새 열쇠를 넣고 다시 켜 주세요.'), { key: true })
  if (!res.ok) throw new Error(`${name} ${res.status}: ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : null
}

/** 드라이브 안 폴더의 실제 자리. 없으면 undefined */
const placeOf = rel => spotsOf(rel).map(x => path.join(cfg.drive_root, x)).find(existsSync)

// ── 폴더 목록 (영상이 든 폴더만 · 파일을 열지 않고 이름 · 크기만 봄) ──
async function scanFolders() {
  const found = []
  async function walk(abs, rel, depth) {
    if (depth > 8 || found.length >= 1500) return
    let entries
    try { entries = await fs.readdir(abs, { withFileTypes: true }) } catch { return }
    let files = 0, bytes = 0, newest = 0
    for (const e of entries) {
      if (e.name.startsWith('.')) continue
      const p = path.join(abs, e.name)
      if (e.isDirectory()) { if (e.name !== OUT_DIR) await walk(p, rel ? `${rel}/${e.name}` : e.name, depth + 1) }
      else if (VIDEO_RE.test(e.name)) {
        try { const s = await fs.stat(p); files++; bytes += s.size; newest = Math.max(newest, s.mtimeMs) } catch { /* 건너뜀 */ }
      }
    }
    if (files > 0 && rel) found.push({ path: rel.normalize('NFC'), files, bytes, newest_at: new Date(newest).toISOString() })
  }
  for (const root of yearRoots(cfg.scan_roots)) { const at = placeOf(root); if (at) await walk(at, root, 0) }
  const n = await rpc('agent_video_folders_save', { p_worker: WORKER, p_folders: found })
  log(`폴더 ${found.length}곳 확인 · 저장 ${n}`)
}

// ── 편집 ──
async function probe(file) {
  const { stdout } = await run(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', file])
  const j = JSON.parse(stdout)
  return { duration: Number(j.format?.duration) || 0, width: j.streams?.[0]?.width || 0, height: j.streams?.[0]?.height || 0 }
}

async function listVideos(folderAbs) {
  const out = []
  async function walk(abs, depth) {
    const entries = await fs.readdir(abs, { withFileTypes: true })
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name, 'ko'))) {
      if (e.name.startsWith('.') || e.name === OUT_DIR) continue
      const p = path.join(abs, e.name)
      if (e.isDirectory()) { if (depth < 2) await walk(p, depth + 1) }
      else if (VIDEO_RE.test(e.name)) out.push(p)
    }
  }
  await walk(folderAbs, 0)
  return out
}

/** 서버가 받는 사진 한 장의 글자 수(base64 · video-worker/plan.ts MAX_IMAGE_CHARS 와 같게)와, 넘으면 차례로 낮춰 볼 화질. 한 장만 넘어도 그 팝업의 장면 확인이 통째로 빠졌음 (2026-12-27) */
const SHEET_CHARS = 280_000, SHEET_Q = ['9', '12', '16', '24']

/** 클립마다 장면 사진 8칸(4×2)을 한 장으로 */
async function contactSheet(clip, index, tmp, { from = 0, to = clip.duration, width = 240, name = 'clip' } = {}) {
  const cells = 8
  const step = Math.max((to - from) / cells, from || name !== 'clip' ? 0.1 : 0.5)
  const times = Array.from({ length: cells }, (_, i) => Math.min(clip.duration - 0.1, from + step * i + step / 2)).map(t => Math.max(0, Number(t.toFixed(1))))
  const file = path.join(tmp, `${name}${String(index + 1).padStart(2, '0')}.jpg`)
  for (const q of SHEET_Q) {
    await run(FFMPEG, ['-v', 'error', '-y', ...(from ? ['-ss', from.toFixed(2)] : []), '-i', clip.file, '-vf', `fps=1/${step.toFixed(3)},crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=${width}:-2,tile=4x2`, '-frames:v', '1', '-q:v', q, file], { timeout: 180000 })
    if (Math.ceil((await fs.stat(file)).size / 3) * 4 <= SHEET_CHARS) break
  }
  return { file, times }
}

/** 편집 지시서를 인트라넷 서버 함수에 묻는다 (서버가 Claude Console 로 장면 사진을 봄). 이 맥에서는 AI 를 부르지 않는다 */
async function askServer(job, clips, sheets, research, fix) {
  const body = {
    token: TOKEN, job_id: job.id, action: 'plan', form: 'two', hook: true, research, fix,
    clips: await Promise.all(clips.map(async (c, i) => ({ name: c.name, duration: Number(c.duration.toFixed(1)), times: sheets[i].times, image: (await fs.readFile(sheets[i].file)).toString('base64') }))),
  }
  return await post(body, '지시서 요청')
}

/** 그 팝업의 기사 · 기간 · 장소를 서버가 웹에서 찾는다. 못 찾아도 보이는 것만으로 만들고 그 사실을 적는다 */
async function lookUp(job) {
  let why = ''
  for (let n = 0; n < 2; n++) {
    try {
      const got = await post({ token: TOKEN, job_id: job.id, action: 'research' }, '기사 찾기')
      if (got.research) return { research: got.research, missed: got.research.articles.length ? '' : '이 팝업의 기사를 찾지 못해 영상에 보이는 것과 적어 주신 내용으로만 썼습니다.' }
      why = got.reason
      if (!got.again) break
    } catch (e) { why = e.message }
  }
  log('기사 찾기 실패:', why)
  return { research: null, missed: '기사를 찾지 못해 영상에 보이는 것과 적어 주신 내용으로만 썼습니다.' }
}

/** 커버에 쓸 사진들을 한 장으로 이어 올리고(고르는 화면이 이것으로 커버를 그림), 사진마다 눈이 갈 물건의 자리를 받는다. 못 해도 영상은 만든다 */
async function coverPhotos(job, plan, clips, tmp, fresh) {
  const list = plan.cover_photos ?? [], spec = path.join(tmp, 'photos.json'), out = path.join(tmp, 'photos.jpg')
  if (!list.length || (plan.photos && Date.now() - Date.parse(plan.photos.made) < 12 * 86400e3)) return
  try {
    await fs.writeFile(spec, JSON.stringify({ photos: list.map(p => ({ clip: clips[p.clip - 1].file, at: p.start, people: p.people, clear: p.clear })) }))
    await call(PYTHON, ['-m', 'reel.cover', spec, out, '--strip'], { cwd: DIR, env: { WKLY_FFMPEG: FFMPEG, WKLY_FFPROBE: FFPROBE }, timeout: 240e3 })
    plan.photos = { path: await uploadPreview(job.id, out, 'photos'), made: new Date().toISOString(), list }
    if (!fresh) return
    const images = await Promise.all(list.map(async (_, i) => (await fs.readFile(out.replace(/\.jpg$/, `.${i}.jpg`))).toString('base64')))
    const got = await post({ token: TOKEN, job_id: job.id, action: 'rings', photos: images }, '커버 자리 요청')
    if (!got.rings) log('커버 자리 실패:', got.reason)
    setRings(plan, list, got.rings)
  } catch (e) {
    log('커버 사진 실패:', e.message)
    if (fresh) setRings(plan, list, [])
  }
}

/** 장면 · 얼굴 사진을 묻는다. 답을 읽지 못하면 한 번만 더 */
async function askItems(job, clips, what) {
  for (let n = 1; ; n++) {
    const got = await post({ token: TOKEN, job_id: job.id, action: 'items', clips }, what)
    if (got.spans) return got.spans
    if (n === 2) throw new Error(got.reason)
    log(`${what} 다시 묻기:`, got.reason)
  }
}

/** 아이템 멘트가 말하는 물건이 정말 보이는 때, 지나가는 방문객 얼굴이 없는 때를 서버의 AI 에게 다시 확인한다 (2026-12-24 시험 편에서 다른 물건과 옆얼굴이 보임). 못 해도 처음 고른 장면으로 만든다 */
async function checkShots(job, plan, clips, tmp) {
  const views = shotViews(plan, clips)
  if (!views.length) return ''
  try {
    const list = []
    for (const [i, v] of views.entries()) {
      const { file, times } = await contactSheet(clips[v.clip - 1], i, tmp, { from: v.from, to: v.to, width: 288, name: 'item' })
      list.push({ name: v.name, duration: clips[v.clip - 1].duration, times, image: (await fs.readFile(file)).toString('base64') })
    }
    const gone = setSpans(plan, views, await askItems(job, list, '장면 확인'), clips)
    return gone.length ? `영상에서 또렷이 보이지 않${SPACES[plan.series] ? '을 수 있으니 봐 주실' : '아 뺀'} 아이템: ${gone.join(', ')}.` : ''
  } catch (e) { log('장면 확인 실패:', e.message); return '멘트가 말하는 물건이 장면에 보이는지 다시 확인하지 못했습니다. 완성본에서 한번 봐 주세요.' }
}

const UNSEEN = '지나가는 방문객 얼굴이 남았는지 다시 확인하지 못했습니다. 완성본에서 한번 봐 주세요.'
/** 지나가는 방문객 얼굴이 남았는지, 이 맥의 얼굴 찾기로 걸러 조각만 서버의 AI 에게 묻는다. 인쇄된 얼굴 · 화면 속 얼굴 · 꽃과 옷은 가리지 않는다 (2026-12-24 시험 편에서 멀리 앉은 사람을 놓침) */
async function checkFaces(job, plan, clips, tmp) {
  const shots = faceShots(plan, clips), file = path.join(tmp, 'faces.json')
  if (!shots.length) return ''
  try {
    await fs.writeFile(file, JSON.stringify({ shots }))
    const out = await call(PYTHON, ['-m', 'reel.faces', file, tmp], { cwd: DIR, env: { WKLY_FFMPEG: FFMPEG, WKLY_FFPROBE: FFPROBE }, timeout: 6 * 60e3 })
    const found = JSON.parse(out.trim().split('\n').pop())
    if (!found.length) return ''
    const list = await Promise.all(found.map(async f => ({ name: `조각: 얼굴처럼 보이는 곳 ${f.count}칸`, duration: 1, times: [], image: (await fs.readFile(f.file)).toString('base64') })))
    let more = 0
    for (const s of await askItems(job, list, '얼굴 확인')) { const f = found[s.view]; if (shots[f.shot].settle(f.spots, s.real?.length ? s.real : s.people ? f.spots.map((_, i) => i + 1) : [])) more++ }
    log(`얼굴 확인: ${found.length}컷 가운데 ${more}컷을 더 가림`)
    return ''
  } catch (e) { log('얼굴 확인 실패:', e.message); return UNSEEN }
}

async function post(body, what) {
  const res = await fetch(`${cfg.url}/functions/v1/${cfg.function || 'video-worker'}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.anon }, body: JSON.stringify(body), signal: AbortSignal.timeout(300000) })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || `${what} ${res.status}`)
  return j
}

/** 마우스 포인터가 누를 자리를 정한다 (2026-12-23 대표 '마우스 포인트를 아이템이나 공간에'). 완성본과 같은 화면을 서버의 AI 에게 보이고 물건의 자리를 받는다.
 *  두 번 해도 못 정하면 포인터 없이 만들고 그 사실을 화면에 적는다 (엉뚱한 곳을 가리키지 않는다) */
async function aim(job, plan, clips, voices, tmp) {
  if (plan.form === 'two') return ''
  if (!wantsPoint(plan)) { setPoints(plan, [], []); return '' }
  const file = path.join(tmp, 'aim.json')
  let why = ''
  try {
    await fs.writeFile(file, JSON.stringify(toRender(plan, clips, voices)))
    const out = await call(PYTHON, ['-m', 'reel.make', file, tmp, '--snaps'], { cwd: DIR, env: { WKLY_FFMPEG: FFMPEG, WKLY_FFPROBE: FFPROBE }, timeout: 8 * 60e3 })
    const snaps = JSON.parse(out.trim().split('\n').pop())
    const views = await Promise.all(snaps.map(async ({ file: f, ...s }) => ({ ...s, image: (await fs.readFile(f)).toString('base64') })))
    for (let n = 0; n < 2; n++) {
      const got = await post({ token: TOKEN, job_id: job.id, action: 'point', snaps: views }, '포인터 자리 요청')
      if (got.points && setPoints(plan, got.points, snaps)) return ''
      why = got.reason || '가리킬 물건을 찾지 못했습니다.'
      if (!got.again) break
    }
  } catch (e) { why = e.message }
  setPoints(plan, [], [])
  log('포인터 자리 실패:', why)
  return '마우스 포인터는 가리킬 자리를 정하지 못해 넣지 않았습니다.'
}

/** 명령을 돌리고 글을 받는다. 오래 걸리는 일이라 시간 한도를 둔다 */
function call(cmd, args, { input = '', timeout, env = {}, cwd, keep = true } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] })
    let out = '', err = ''
    const timer = setTimeout(() => child.kill('SIGKILL'), timeout)
    child.stdout.on('data', d => { if (keep) out += d })
    child.stderr.on('data', d => { err = (err + d).slice(-4000) })
    child.stdin.on('error', () => {})
    child.on('error', e => { clearTimeout(timer); reject(e) })
    child.on('close', code => { clearTimeout(timer); if (code === 0) resolve(out); else reject(new Error(err.trim().split('\n').pop() || `${path.basename(cmd)} 멈춤 (${code})`)) })
    child.stdin.end(input)
  })
}

/** 온라인 전용 파일은 끝까지 한 번 읽어야 맥에 내려온다. 두 번까지 다시 해 본다 */
async function download(file, until) {
  let why = ''
  for (let turn = 0; turn < 3; turn++) {
    const left = until - Date.now()
    if (left <= 0) return '내려받을 시간이 모자람'
    try {
      await call('/bin/cat', [file], { timeout: Math.min(left, 240e3), keep: false })
      return ''
    } catch (e) { why = String(e.message).replace(file, '').slice(0, 80) }
    await new Promise(r => setTimeout(r, 3000 * (turn + 1)))
  }
  return why || '내려받지 못함'
}

/** 저장 공간이 모자라면 받다가 멈추니 시작하기 전에 본다. 드라이브에서 내려올 촬영분 + 만드는 동안 쓰는 3GB */
async function roomFor(files) {
  const { bavail, bsize } = await fs.statfs(os.tmpdir())
  let need = 3e9
  for (const f of files) { const s = await fs.stat(f); need += Math.max(0, s.size - s.blocks * 512) }
  const free = bavail * bsize, gb = n => (n / 1e9).toFixed(1)
  if (free < need) throw new Error(`영상을 만드는 맥의 저장 공간이 모자랍니다. ${gb(need)}GB가 필요한데 ${gb(free)}GB 남았습니다. 맥에서 안 쓰는 파일을 비운 뒤 다시 요청해 주세요.`)
}

const VOICES = path.join(DIR, 'voices')
/** 말투가 다른 모양끼리는 같은 문장이라도 녹음을 나눠 둔다. TONE 은 말투(voice_cut.py STORY_STYLE)를 바꿀 때 함께 바꾼다 — 안 바꾸면 앞 말투의 녹음이 그대로 나온다 */
const TONE = 'bright'
const voiceAt = (b, form) => path.join(VOICES, `${createHash('sha256').update((form ? `${form}|${TONE}|` : '') + voiceKey(b)).digest('hex').slice(0, 24)}.wav`)

/** 대사를 문장마다 녹음한다. 사람이 고쳐 다시 만드는 것(kept)은 안 바뀐 문장의 앞 녹음을 그대로 쓴다. 목소리가 통째로 빠지면 완성으로 치지 않는다(voices null → processJob 이 실패로 알림) */
async function speak(plan, tmp, kept) {
  const voiceFile = b => voiceAt(b, plan.form)
  if (!plan.voice) return { voices: null, note: '' }
  const python = path.join(VOICE_HOME, '.venv/bin/python')
  if (!VOICE_HOME || !existsSync(python)) return { voices: null, note: '이 맥에서 목소리 도구를 찾지 못했습니다.' }
  await fs.mkdir(VOICES, { recursive: true })
  const have = plan.blocks.map(b => (kept && existsSync(voiceFile(b)) ? voiceFile(b) : null)), todo = have.flatMap((v, i) => (v ? [] : [i]))
  if (!todo.length) return { voices: have, note: '' }
  try {
    const lines = readLines(plan), out = await call(python, [path.join(DIR, 'reel/voice_bridge.py'), VOICE_HOME], { input: JSON.stringify({ out: tmp, form: plan.form, near: have.filter(Boolean), lines: todo.map(i => lines[i]) }), timeout: 15 * 60e3, env: { PATH: `${path.dirname(FFMPEG)}:${process.env.PATH}` } })
    const rows = JSON.parse(out.split('\n').find(l => l.startsWith('WKLY_VOICE ')).slice(11))
    const missing = rows.filter(r => !r).length
    if (missing > plan.blocks.length / 3) return { voices: null, note: '발음이 맞게 녹음되지 않았습니다.' }
    for (const [n, i] of todo.entries()) if (rows[n]) { await fs.copyFile(rows[n].path, voiceFile(plan.blocks[i])); have[i] = rows[n].path }
    return { voices: have, note: missing ? `대사 ${missing}개는 발음이 맞지 않아 글로만 나옵니다.` : '' }
  } catch (e) {
    log('목소리 실패:', e.message)
    return { voices: null, note: '목소리를 녹음하지 못했습니다.' }
  }
}

/** 한 달 지난 녹음은 지운다 (이 처리기가 만든 사본만) */
async function dropOldVoices() {
  for (const f of await fs.readdir(VOICES).catch(() => [])) {
    const s = await fs.stat(path.join(VOICES, f)).catch(() => null)
    if (s && f.endsWith('.wav') && Date.now() - s.mtimeMs > 30 * 86400e3) await fs.rm(path.join(VOICES, f), { force: true })
  }
}

/** 편집 화면에서 보는 작은 영상: 촬영분을 완성본과 같은 구도로 줄여 한 파일로 잇는다. 못 만들어도 영상은 살린다 */
async function makeProxy(job, plan, clips, tmp) {
  if (plan.proxy && Date.now() - Date.parse(plan.proxy.made) < 12 * 86400e3) return plan.proxy
  const until = Date.now() + 6 * 60e3
  try {
    const seconds = proxySeconds(clips, plan.blocks), parts = [], marks = []
    let at = 0
    const rate = Math.round(Math.min(500, 48 * 8e3 / seconds.reduce((a, b) => a + b, 0)))
    for (const [i, c] of clips.entries()) {
      const part = path.join(tmp, `proxy${i}.mp4`)
      await call(FFMPEG, ['-v', 'error', '-y', '-hwaccel', 'auto', '-i', c.file, '-t', String(seconds[i]), '-an', '-vf', 'fps=30,scale=360:640:force_original_aspect_ratio=increase,crop=360:640', '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', `${rate}k`, '-maxrate', `${rate * 2}k`, '-bufsize', `${rate * 2}k`, '-g', '10', '-pix_fmt', 'yuv420p', '-video_track_timescale', '15360', part], { timeout: Math.max(1000, until - Date.now()) })
      const { duration } = await probe(part)
      parts.push(`file '${part}'`); marks.push({ at: Number(at.toFixed(3)), seconds: Number(duration.toFixed(3)) })
      at += duration
    }
    const list = path.join(tmp, 'proxy.txt'), file = path.join(tmp, 'proxy.mp4')
    await fs.writeFile(list, parts.join('\n'))
    await call(FFMPEG, ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', file], { timeout: 60e3 })
    return { path: await uploadPreview(job.id, file, 'clips'), made: new Date().toISOString(), clips: marks }
  } catch (e) { log('편집용 영상 실패:', e.message); return undefined }
}

async function render(plan, clips, voices, tmp, more) {
  const file = path.join(tmp, 'plan.json'), final = path.join(tmp, 'final.mp4'), preview = path.join(tmp, 'preview.mp4'), voice = path.join(tmp, 'voice.m4a')
  await fs.writeFile(file, JSON.stringify(toRender(plan, clips, voices, more)))
  const out = await call(PYTHON, ['-m', 'reel.make', file, final, '--preview', preview, '--voice', voice], { cwd: DIR, env: { WKLY_FFMPEG: FFMPEG, WKLY_FFPROBE: FFPROBE }, timeout: 17 * 60e3 })
  return { final, preview, voice, made: JSON.parse(out.trim().split('\n').pop()) }
}

/** 고른 모양의 커버. 커버를 못 그려도 영상은 살린다 */
async function drawCover(plan, clips, tmp) {
  const file = path.join(tmp, 'cover.json'), cover = path.join(tmp, 'cover.png'), small = path.join(tmp, 'cover.jpg')
  try {
    await fs.writeFile(file, JSON.stringify(toCover(plan, clips)))
    await call(PYTHON, ['-m', 'reel.cover', file, cover, small], { cwd: DIR, env: { WKLY_FFMPEG: FFMPEG, WKLY_FFPROBE: FFPROBE }, timeout: 120e3 })
    return { cover, small }
  } catch (e) { log('표지 실패:', e.message); return null }
}

const TYPES = { video: 'video/mp4', cover: 'image/jpeg', photos: 'image/jpeg', clips: 'video/mp4', voice: 'audio/mp4' }
async function uploadPreview(jobId, file, kind = 'video') {
  const res = await fetch(`${cfg.url}/functions/v1/${cfg.function || 'video-worker'}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.anon }, body: JSON.stringify({ token: TOKEN, job_id: jobId, ...(kind === 'video' ? {} : { action: kind }) }) })
  const j = await res.json()
  if (!res.ok) throw new Error(j.error || `미리보기 주소 ${res.status}`)
  const size = (await fs.stat(file)).size
  const put = await fetch(j.upload_url, { method: 'PUT', headers: { 'Content-Type': TYPES[kind], 'Content-Length': String(size), 'x-upsert': 'true' }, body: createReadStream(file), duplex: 'half' })
  if (!put.ok) throw new Error(`미리보기 올리기 ${put.status}: ${(await put.text()).slice(0, 200)}`)
  return j.path
}

async function processJob(job) {
  log(`편집 시작: ${job.title} (${job.source_folder})`)
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wkly-video-'))
  try {
    const rel = job.source_folder.normalize('NFC'), folders = jobFolders(job, yearRoots(cfg.scan_roots)), many = folders?.length > 1
    if (!folders) throw new Error('허용된 촬영 폴더가 아닙니다.')
    const find = r => { const at = placeOf(r); if (!at) throw new Error(`드라이브에서 촬영 폴더를 찾지 못했습니다${many ? `: ${r.split('/').slice(-2).join('/')}` : '.'}`); return at }
    const folderAbs = find(rel), lists = [], names = new Map()
    for (const [i, r] of folders.entries()) {
      const files = await listVideos(find(r))
      if (!files.length) throw new Error(`폴더에 영상 파일이 없습니다${many ? `: ${r.split('/').slice(-2).join('/')}` : '.'}`)
      for (const f of files) names.set(f, many ? clipTag(i + 1, r, path.basename(f)) : path.basename(f).normalize('NFC'))
      lists.push(files)
    }
    // 클립이 많으면 고르게 뽑아 본다
    const picked = many ? spreadEach(lists) : spread(lists[0])
    await roomFor(picked)
    const clips = [], unread = [], until = Date.now() + FETCH_MS
    for (const file of picked) {
      const why = await download(file, until)
      if (why) { unread.push(names.get(file)); log('받지 못한 파일', path.basename(file), why); continue }
      try { const p = await probe(file); if (p.duration >= 1) clips.push({ file, name: names.get(file), ...p }) } catch (e) { unread.push(names.get(file)); log('읽지 못한 파일', path.basename(file), String(e.message).slice(0, 80)) }
    }
    if (!clips.length || unread.length > picked.length * MISSING_LIMIT) throw new Error(`촬영 영상 ${picked.length}개 중 ${unread.length || picked.length}개를 드라이브에서 내려받지 못했습니다.`)
    // 멘트를 사람이 확인한 요청이면 그 지시서 그대로 만든다
    const given = job.script ?? job.draft
    let plan = given ? rematch(given, clips, f => names.get(f)) : null
    if (plan) plan = tidy(plan, clips)
    if (given && !plan) throw new Error('멘트를 확인하는 사이 촬영 폴더의 영상이 바뀌었습니다. 다시 요청해 주세요.')
    if (!plan) {
      const course = job.look?.series === 'route', { research, missed } = course ? { research: null, missed: '' } : await lookUp(job), sheets = [] // ROUTE 는 여러 곳이라 기사를 찾지 않고 요청에 적힌 것만 쓴다
      let fix = '', ended = ''
      for (const [i, c] of clips.entries()) sheets.push(await contactSheet(c, i, tmp))
      // 멘트 없이 장면만 이은 영상은 완성본으로 남기지 않는다 (2026-12-23). 답을 못 읽은 때만 한 번 더 묻고, 그래도 없으면 실패로 알림
      const tries = SPACES[job.look?.series] ? 3 : 2 // 구성이 정해진 시리즈는 장면 수까지 맞아야 해서 한 번 더
      for (let n = 1; n <= tries && !plan; n++) {
        const got = await askServer(job, clips, sheets, research, fix)
        plan = got.plan ? cleanTwo(got.plan, clips, job.look?.series) : null
        if (plan) { ended = got.plan.ended ?? ''; break }
        fix = got.fix ?? (got.plan ? `빠진 장면이나 커버 문구가 있${SPACES[job.look?.series] ? '거나 멘트가 너무 깁' : '습'}니다. 순서와 칸을 모두 채웁니다.` : '')
        const why = got.reason || 'AI 가 쓴 지시서에 빠진 것이 있습니다.'
        log(`지시서 ${n}번째 실패:`, why)
        if (n === tries || (!got.plan && !got.again)) throw new Error(`${why} 멘트 없는 영상을 완성본으로 남기지 않고 멈췄습니다.`)
      }
      plan.look = tidyLook(job.look)
      if (job.look?.ad) plan.blocks.forEach(b => { b.source = PAID })
      const unseen = [await checkShots(job, plan, clips, tmp), await checkFaces(job, plan, clips, tmp)].filter(Boolean).join(' ')
      plan.research_note = [missed, ended && `${Number(ended.slice(5, 7))}월 ${Number(ended.slice(8))}일에 끝난 팝업이라 지난 일로 말합니다.`, !ended && !course && !plan.blocks.some(b => b.card?.kind === 'when') && '마지막 날을 확인하지 못해 영상에 날짜가 없습니다. 올리기 전에 확인해 주세요.', unseen].filter(Boolean).join(' ') || undefined
      await coverPhotos(job, plan, clips, tmp, true)
    } else if (plan.research_note?.includes(UNSEEN)) { // 앞서 AI 횟수가 모자라 얼굴을 확인하지 못한 편은 다시 만들 때 확인한다
      const still = await checkFaces(job, plan, clips, tmp)
      plan.research_note = [plan.research_note.replace(UNSEEN, '').trim(), still].filter(Boolean).join(' ')
    }
    if (given && plan.form === 'two' && job.review) await coverPhotos(job, plan, clips, tmp, false)
    plan.proxy = await makeProxy(job, plan, clips, tmp)
    if (job.review) {
      await rpc('agent_video_script_save', { p_id: job.id, p_plan: { ...plan, title_caption: plan.title, clips: clips.map(c => c.name), unread } })
      log('멘트 확인을 기다림:', job.title)
      return
    }

    let { voices, note } = await speak(plan, tmp, !!given)
    if (plan.voice && !voices) throw new Error(`${note} 목소리 없는 영상을 완성본으로 남기지 않고 멈췄습니다. 다시 요청해 주세요.`)
    if (plan.form === 'two' && plan.voice) {
      // 소리 없이 자막만 나오는 장면을 남기지 않는다: AI 가 쓴 아이템 · 설명 멘트는 빼고, 사람이 확인한 멘트나 여는 · 닫는 멘트, 구성이 정해진 시리즈면 멈춘다
      const mute = plan.blocks.filter((_, i) => !voices[i])
      if (mute.length && (given || SPACES[plan.series] || mute.some(b => b.role !== 'space') || !plan.blocks.some((b, i) => b.role === 'space' && voices[i]))) throw new Error(`이 멘트를 맞는 발음으로 녹음하지 못했습니다: '${mute[0].say}' 글을 조금 바꿔 다시 요청해 주세요.`)
      note = mute.length ? `발음이 맞게 녹음되지 않아 뺀 장면: ${mute.map(b => b.label || b.say.slice(0, 14)).join(', ')}.` : note
      plan.blocks = plan.blocks.filter((_, i) => voices[i]); voices = voices.filter(Boolean)
    }
    const missed = await aim(job, plan, clips, voices, tmp)
    const two = plan.form === 'two', cover = await drawCover(plan, clips, tmp)
    if (plan.series && !cover) throw new Error('커버를 그리지 못했습니다. 시리즈 릴스는 커버 화면으로 시작하므로 멈췄습니다. 다시 요청해 주세요.')
    const { final, preview, voice, made } = await render(plan, clips, voices, tmp, { cover_frame: two ? cover?.cover : undefined, keep: !!given?.hand })
    // 59초에 맞추느라 뺀 장면은 지시서와 녹음에서도 뺀다
    const gone = made.gone ?? [], heard = (voices ?? []).filter((_, i) => !gone.includes(i))
    const cut = gone.length ? `59초에 맞추느라 뺀 장면: ${gone.map(i => plan.blocks[i].label || plan.blocks[i].say.slice(0, 14)).join(', ')}.` : ''
    plan.blocks = plan.blocks.filter((_, i) => !gone.includes(i))
    const long = two && made.seconds > 59.1 ? '59초를 넘었습니다. 화면에서 고치기로 멘트를 줄이거나 장면을 빼 주세요.' : ''
    // 다시 고칠 때 편집 화면에서 들을 멘트 소리와 낱말마다의 때
    plan.blocks.forEach((b, i) => { b.heard = heard[i] ? { say: b.say, take: b.take ?? 0, at: made.spots[i], ...made.heard[i] } : undefined })
    plan.voice_track = made.voice ? await uploadPreview(job.id, voice, 'voice').catch(e => { log('멘트 소리 올리기 실패:', e.message); return null }) : null
    // 화면에 보여 줄 것: 무엇을 썼고 무엇을 못 썼는지
    Object.assign(plan, { title_caption: plan.title, clips: clips.map(c => c.name), segments: made.segments, clips_used: made.clips, voice: made.voice, voice_note: [note, missed, cut, long, plan.research_note, cover ? '' : '커버를 그리지 못했습니다.'].filter(Boolean).join(' '), unread })
    const outDir = path.join(folderAbs, OUT_DIR)
    await fs.mkdir(outDir, { recursive: true })
    const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(2, 16).replace(/[-:]/g, '').replace('T', '-')
    const safe = job.title.replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 60)
    const outFile = path.join(outDir, `${safe}_${stamp}.mp4`)
    await fs.copyFile(final, outFile, fs.constants.COPYFILE_EXCL)
    const previewPath = await uploadPreview(job.id, preview)
    if (cover) {
      await fs.copyFile(cover.cover, outFile.replace(/\.mp4$/, '_표지.png'), fs.constants.COPYFILE_EXCL)
      plan.cover.path = await uploadPreview(job.id, cover.small, 'cover').catch(e => { log('표지 미리보기 실패:', e.message); return null })
    }
    const duration = made.seconds
    await rpc('agent_video_job_finish', { p_id: job.id, p: { ok: true, plan, result_path: `${rel}/${OUT_DIR}/${path.basename(outFile)}`, preview_path: previewPath, duration_seconds: Number(duration.toFixed(1)) } })
    log(`완료: ${path.basename(outFile)} · ${duration.toFixed(1)}초 · 장면 ${plan.segments.length} · ${plan.by}`)
  } catch (e) {
    log('실패:', e.message)
    await rpc('agent_video_job_finish', { p_id: job.id, p: { ok: false, error: String(e.message).slice(0, 900) } }).catch(err => log('실패 기록도 못 함', err.message))
  } finally {
    await fs.rm(tmp, { recursive: true, force: true })
  }
}

async function tick() {
  for (let i = 0; i < 3; i++) {
    const job = await rpc('agent_video_job_claim', { p_worker: WORKER })
    if (!job) return
    await processJob(job)
  }
}

const arg = process.argv[2]
if (arg === '--scan') { await scanFolders(); process.exit(0) }
if (arg === '--once') { await tick(); process.exit(0) }
if (arg === '--job') { await processJob(JSON.parse(await fs.readFile(process.argv[3], 'utf8'))); process.exit(0) }
log(`작업 처리기 시작 (${WORKER})`)
let lastScan = 0
for (;;) {
  let wait = waitAfter()
  try {
    if (Date.now() - lastScan > 30 * 60e3) { await scanFolders(); await dropOldVoices(); lastScan = Date.now() }
    await tick()
    await portfolioTick({ rpc, url: cfg.url, anon: cfg.anon, token: TOKEN, python: PYTHON, fonts: path.join(DIR, 'reel/fonts'), chrome: cfg.chrome, log })
  } catch (e) { log('오류:', e.message); wait = waitAfter(e) }
  await new Promise(r => setTimeout(r, wait))   // 요청을 넣고 기다리는 시간 (2026-12-27 대표 '제작 시간 줄여' · 60초 → 15초)
}
