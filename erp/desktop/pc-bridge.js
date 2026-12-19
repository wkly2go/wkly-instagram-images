// 내 비서 ↔ 이 PC (2026-11-28 대표 지시 '내 PC도 모두 사용 가능하도록')
//  - 인트라넷 화면(로그인한 주인)이 비서의 요청을 받아 이 파일의 run() 을 부른다. 인트라넷 주소에서 온 요청만 받는다.
//  - 보기 · 읽기는 처음 한 번 물어보고 '다시 묻지 않기'를 고를 수 있다. 명령 실행은 매번 명령 글을 그대로 보여 주고 묻는다.
const { dialog, desktopCapturer, shell, screen, app } = require('electron')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFile, exec } = require('child_process')

const LABEL = {
  screenshot: '지금 화면을 캡처해 비서에게 보여 주기',
  windows: '열려 있는 창 목록 보기',
  chrome_tabs: '크롬에 열린 탭 목록(제목 · 주소) 보기',
  list_dir: '폴더 안 목록 보기',
  read_file: '파일 내용 읽기',
  find_files: '파일 이름으로 찾기',
  open: '파일 · 폴더 · 주소 열기',
  run: '명령 실행',
}
const ALWAYS_ASK = new Set(['run'])
const TEXT_MAX = 20000

const prefFile = () => path.join(app.getPath('userData'), 'pc-bridge.json')
const readPref = () => {
  try { return JSON.parse(fs.readFileSync(prefFile(), 'utf8')) } catch { return { skip: {} } }
}
const writePref = p => {
  try { fs.writeFileSync(prefFile(), JSON.stringify(p)) } catch { /* 못 적어도 다음에 다시 물으면 됨 */ }
}

/** 홈 폴더 안 경로만 (~/ 로 시작하거나 절대 경로). 홈 밖 · 숨김 열쇠 폴더는 거절 */
function safePath(input) {
  const home = os.homedir()
  const raw = String(input || '').trim() || home
  const full = path.resolve(raw.startsWith('~') ? path.join(home, raw.slice(1)) : raw)
  const rel = path.relative(home, full)
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('홈 폴더 안의 경로만 볼 수 있습니다.')
  if (/(^|[\\/])\.(ssh|gnupg|aws|config[\\/]gcloud|kube)([\\/]|$)/i.test(rel) || /(keychain|\.pem$|\.key$|id_rsa|\.env($|\.))/i.test(rel)) throw new Error('열쇠 · 비밀 값이 든 곳은 읽지 않습니다.')
  return full
}

async function ask(win, kind, detail) {
  const pref = readPref()
  if (!ALWAYS_ASK.has(kind) && pref.skip?.[kind]) return true
  const canSkip = !ALWAYS_ASK.has(kind)
  const r = await dialog.showMessageBox(win && !win.isDestroyed() ? win : undefined, {
    type: 'question',
    buttons: ['허용', '거절'],
    defaultId: 0,
    cancelId: 1,
    title: '내 비서 요청',
    message: `내 비서가 이 PC 에서 다음을 하려고 합니다.\n\n${LABEL[kind] || kind}`,
    detail: String(detail || '').slice(0, 1500),
    ...(canSkip ? { checkboxLabel: '이 종류는 다시 묻지 않기', checkboxChecked: false } : {}),
  })
  if (r.response !== 0) return false
  if (canSkip && r.checkboxChecked) writePref({ ...pref, skip: { ...(pref.skip || {}), [kind]: true } })
  return true
}

const sh = (file, args, timeout = 15000) => new Promise(resolve => execFile(file, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (err, out, errOut) => resolve({ ok: !err, out: String(out || ''), err: String(errOut || (err && err.message) || '') })))

async function chromeTabs() {
  if (process.platform === 'darwin') {
    const script = 'set out to ""\ntell application "Google Chrome"\nrepeat with w in windows\nrepeat with t in tabs of w\nset out to out & (title of t) & " | " & (URL of t) & linefeed\nend repeat\nend repeat\nend tell\nreturn out'
    const r = await sh('osascript', ['-e', script])
    if (!r.ok) throw new Error(`크롬 탭을 읽지 못했습니다. 맥 '시스템 설정 › 개인정보 보호 및 보안 › 자동화'에서 WKLY 인트라넷이 Google Chrome 을 제어하도록 허용해 주세요. (${r.err.slice(0, 160)})`)
    return r.out.trim() || '열린 크롬 탭이 없습니다.'
  }
  const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
  const tabs = sources.map(s => s.name).filter(n => /Chrome|Edge|Whale/i.test(n))
  return tabs.length ? `${tabs.join('\n')}\n\n(이 PC 에서는 창마다 지금 보이는 탭 제목만 알 수 있습니다.)` : '열린 브라우저 창을 찾지 못했습니다.'
}

async function walk(dir, word, out, depth) {
  if (depth > 5 || out.length >= 60) return
  let list = []
  try { list = await fs.promises.readdir(dir, { withFileTypes: true }) } catch { return }
  for (const d of list) {
    if (out.length >= 60) return
    if (d.name.startsWith('.') || d.name === 'node_modules' || d.name === 'Library') continue
    const full = path.join(dir, d.name)
    if (d.name.toLowerCase().includes(word)) out.push(full)
    if (d.isDirectory()) await walk(full, word, out, depth + 1)
  }
}

/** { kind, args } → { ok, text?, image?(dataURL) } */
async function run(win, cmd) {
  const kind = String(cmd?.kind || '')
  const a = cmd?.args || {}
  if (!LABEL[kind]) return { ok: false, text: `이 PC 프로그램이 모르는 요청입니다: ${kind}` }
  try {
    if (kind === 'screenshot') {
      if (!(await ask(win, kind, '화면에 보이는 것이 그대로 비서 대화에 사진으로 들어갑니다.'))) return { ok: false, denied: true, text: 'PC 에서 거절했습니다.' }
      const { width, height } = screen.getPrimaryDisplay().size
      const k = Math.min(1, 1920 / Math.max(width, height))
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(width * k), height: Math.round(height * k) } })
      const shot = sources[0]?.thumbnail
      if (!shot || shot.isEmpty()) throw new Error("화면을 캡처하지 못했습니다. 맥은 '시스템 설정 › 개인정보 보호 및 보안 › 화면 기록'에서 WKLY 인트라넷을 켜야 합니다.")
      return { ok: true, image: `data:image/jpeg;base64,${shot.toJPEG(72).toString('base64')}`, text: 'PC 화면 캡처' }
    }
    if (kind === 'windows') {
      if (!(await ask(win, kind, '열려 있는 창의 제목 목록을 비서에게 알려 줍니다.'))) return { ok: false, denied: true, text: 'PC 에서 거절했습니다.' }
      const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })
      return { ok: true, text: sources.map(s => s.name).filter(Boolean).slice(0, 60).join('\n') || '열린 창이 없습니다.' }
    }
    if (kind === 'chrome_tabs') {
      if (!(await ask(win, kind, '크롬에 열린 탭의 제목과 주소를 비서에게 알려 줍니다. 페이지 내용은 읽지 않습니다.'))) return { ok: false, denied: true, text: 'PC 에서 거절했습니다.' }
      return { ok: true, text: (await chromeTabs()).slice(0, TEXT_MAX) }
    }
    if (kind === 'list_dir') {
      const dir = safePath(a.path)
      if (!(await ask(win, kind, dir))) return { ok: false, denied: true, text: 'PC 에서 거절했습니다.' }
      const list = await fs.promises.readdir(dir, { withFileTypes: true })
      const rows = list.filter(d => !d.name.startsWith('.')).slice(0, 200).map(d => `${d.isDirectory() ? '[폴더] ' : ''}${d.name}`)
      return { ok: true, text: `${dir}\n${rows.join('\n') || '(비어 있음)'}${list.length > 200 ? `\n… 외 ${list.length - 200}개` : ''}` }
    }
    if (kind === 'read_file') {
      const file = safePath(a.path)
      if (!(await ask(win, kind, file))) return { ok: false, denied: true, text: 'PC 에서 거절했습니다.' }
      const st = await fs.promises.stat(file)
      if (st.isDirectory()) throw new Error('폴더입니다. list_dir 로 보세요.')
      if (/\.(png|jpe?g|webp|gif)$/i.test(file)) {
        if (st.size > 6 * 1024 * 1024) throw new Error('사진이 너무 큽니다 (6MB 까지).')
        const ext = path.extname(file).slice(1).toLowerCase().replace('jpg', 'jpeg')
        return { ok: true, image: `data:image/${ext};base64,${(await fs.promises.readFile(file)).toString('base64')}`, text: path.basename(file) }
      }
      if (st.size > 2 * 1024 * 1024) throw new Error('파일이 너무 큽니다 (글 파일 2MB 까지).')
      const buf = await fs.promises.readFile(file)
      if (buf.subarray(0, 4000).includes(0)) throw new Error('글 파일이 아니라 읽지 못합니다. open 으로 열어 화면 캡처로 보세요.')
      const text = buf.toString('utf8')
      return { ok: true, text: `${file}\n\n${text.slice(0, TEXT_MAX)}${text.length > TEXT_MAX ? '\n… (뒤는 잘림)' : ''}` }
    }
    if (kind === 'find_files') {
      const word = String(a.name || '').trim().toLowerCase()
      if (word.length < 2) throw new Error('찾을 이름을 두 글자 이상 적어 주세요.')
      const dir = safePath(a.path)
      if (!(await ask(win, kind, `'${word}' — ${dir} 아래`))) return { ok: false, denied: true, text: 'PC 에서 거절했습니다.' }
      const out = []
      await walk(dir, word, out, 0)
      return { ok: true, text: out.join('\n') || '찾지 못했습니다.' }
    }
    if (kind === 'open') {
      const target = String(a.target || '').trim()
      if (!target) throw new Error('무엇을 열지 적어 주세요.')
      if (!(await ask(win, kind, target))) return { ok: false, denied: true, text: 'PC 에서 거절했습니다.' }
      if (/^https?:\/\//i.test(target)) await require('./open-chrome').openLink(target)
      else {
        const err = await shell.openPath(safePath(target))
        if (err) throw new Error(err)
      }
      return { ok: true, text: `열었습니다: ${target}` }
    }
    if (kind === 'run') {
      const command = String(a.command || '').trim()
      if (!command) throw new Error('실행할 명령이 없습니다.')
      if (!(await ask(win, kind, `아래 명령을 이 PC 에서 그대로 실행합니다.\n\n${command}`))) return { ok: false, denied: true, text: 'PC 에서 거절했습니다.' }
      const r = await new Promise(resolve => exec(command, { timeout: 30000, maxBuffer: 2 * 1024 * 1024, cwd: os.homedir() }, (err, out, errOut) => resolve({ code: err ? (err.code ?? 1) : 0, out: String(out || ''), err: String(errOut || '') })))
      return { ok: r.code === 0, text: `$ ${command}\n(끝난 값 ${r.code})\n${(r.out + (r.err ? `\n[오류 출력]\n${r.err}` : '')).slice(0, 8000) || '(출력 없음)'}` }
    }
  } catch (e) {
    return { ok: false, text: e instanceof Error ? e.message : String(e) }
  }
  return { ok: false, text: '처리하지 못했습니다.' }
}

module.exports = { run, safePath, LABEL }
