// 글 하나를 홈페이지 글쓰기 화면에 채우고 저장한다. 열쇠와 비밀번호는 다루지 않고, 이 크롬에 로그인된 상태만 씀
const HOME = 'https://wkly.imweb.me', SITE = 'https://www.thewklyn.com'
const BOARDS = { feature: 'b202612286baf9a0147085', schedule: 'b2026030925ea8477b4971', interview: 'b20260309d9788d914e09d', trend: 'b20260309e7d32c8c996a3', 'POPUP-ITEMS': 'b20260309d4f0f2e4f828a' }
const sleep = ms => new Promise(r => setTimeout(r, ms))
let busy = false

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m?.type !== 'post' || sender.id !== chrome.runtime.id || !sender.url?.startsWith('https://wkly-erp.pages.dev/')) return
  if (busy) { reply({ ok: false, sure: true, error: '다른 글을 올리는 중입니다.' }); return }
  busy = true
  post(m.job).catch(e => ({ ok: false, sure: false, error: String(e?.message ?? e) })).then(reply).finally(() => { busy = false })
  return true
})

const run = async (tabId, func, args = []) => (await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args }))[0]?.result
async function loaded(tabId, want, ms) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) {
    const t = await chrome.tabs.get(tabId)
    if (t.status === 'complete' && want(t.url ?? '')) return t
  }
  return null
}

async function post(job) {
  const code = BOARDS[job.board]
  if (!code) return { ok: false, sure: true, error: '홈페이지 게시판을 알 수 없습니다.' }
  const tab = await chrome.tabs.create({ url: `${HOME}/${job.board}/?board=${code}&bmode=write`, active: false })
  let saved = false
  try {
    if (!(await loaded(tab.id, u => u.startsWith(`${HOME}/`), 60_000))) return { ok: false, sure: true, error: '글쓰기 화면이 열리지 않았습니다.' }
    const filled = await run(tab.id, fill, [job])
    if (!filled?.ok) return { ok: false, sure: true, error: filled?.error ?? '글쓰기 화면에 글을 넣지 못했습니다.' }
    saved = true
    await run(tab.id, save)
    const done = await loaded(tab.id, u => /[?&]bmode=view/.test(u) && /[?&]idx=\d+/.test(u), 60_000)
    if (!done) {
      const said = await run(tab.id, () => (window.__wklySaid ?? []).join(' ')).catch(() => '')
      return { ok: false, sure: false, error: said ? `홈페이지가 이렇게 답했습니다: ${said}`.slice(0, 280) : '저장을 눌렀지만 올라간 글로 넘어가지 않았습니다.' }
    }
    const idx = new URL(done.url).searchParams.get('idx')
    return { ok: true, url: `${SITE}/${job.board}/?bmode=view&idx=${idx}`, image: filled.image }
  } catch (e) {
    return { ok: false, sure: !saved, error: String(e?.message ?? e) }
  } finally { await chrome.tabs.remove(tab.id).catch(() => {}) }
}

// ── 아래 둘은 글쓰기 화면 안에서 돎 (바깥 이름을 쓰지 말 것)
async function fill(job) {
  const nap = ms => new Promise(r => setTimeout(r, ms))
  const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await nap(300)) { const v = f(); if (v) return v } return null }
  const no = error => ({ ok: false, error })
  try {
    window.__wklySaid = []
    window.alert = m => { window.__wklySaid.push(String(m)) }
    window.confirm = m => { window.__wklySaid.push(String(m)); return true }
    const ed = await until(() => window.FroalaEditor?.INSTANCES?.[0]?.image && document.querySelector('#post_subject') && window.FroalaEditor.INSTANCES[0], 25_000)
    if (!ed) return no(/작성 권한이 없습니다/.test(document.body.innerText) || window.__wklySaid.some(x => /권한|로그인/.test(x)) ? '홈페이지 로그인이 풀렸습니다. 이 크롬에서 홈페이지 관리자에 다시 로그인해 주세요.' : '글쓰기 화면을 찾지 못했습니다. 홈페이지에 관리자로 로그인되어 있는지 확인해 주세요.')
    // 같은 제목이 이미 있으면 올리지 않음 (아이템은 한 팝업의 글 제목이 모두 같아 빼고 봄)
    if (job.board !== 'POPUP-ITEMS') {
      const list = new DOMParser().parseFromString(await (await fetch(`/${job.board}/`, { credentials: 'include' })).text(), 'text/html'), flat = s => s.replace(/\s+/g, '')
      if (flat(list.body.textContent ?? '').includes(flat(job.title))) return no('홈페이지에 같은 제목의 글이 이미 있습니다. 그 글이 맞으면 주소를 적어 주세요.')
    }
    const pics = () => [...document.querySelectorAll('.fr-element img')].map(i => i.src).filter(s => s.startsWith('https://cdn.imweb.me/'))
    const urls = []
    for (const [n, data] of job.photos.entries()) {
      const had = new Set(pics()), bin = atob(data.slice(data.indexOf(',') + 1)), blob = Uint8Array.from(bin, c => c.charCodeAt(0))
      ed.events.focus(true)
      ed.image.upload([new File([blob], `wkly_${n + 1}.jpg`, { type: 'image/jpeg' })])
      const got = await until(() => pics().find(s => !had.has(s) && !urls.includes(s)), 40_000)
      if (!got) return no(`${n + 1}번째 사진이 홈페이지에 올라가지 않았습니다.`)
      urls.push(got)
    }
    const alt = job.title.replace(/[&<>"]/g, '')
    ed.html.set(job.html.replace(/\[\[사진 (\d+)\]\]/g, (_, n) => `<img src="${urls[n - 1]}" alt="${alt}" class="fr-fil fr-dib" style="width:100%;height:auto;">`))
    ed.events.trigger('contentChanged')
    const title = document.querySelector('#post_subject')
    title.value = job.title
    for (const t of ['input', 'change']) title.dispatchEvent(new Event(t, { bubbles: true }))
    if (job.board !== 'feature') { // 특집기사 게시판은 분류가 없음
      const li = await until(() => [...document.querySelectorAll('.category_dropdown li')].find(x => x.textContent.trim() === job.category), 5000)
      if (!li) return no(`홈페이지에 '${job.category}' 분류가 없습니다.`)
      for (const t of ['mousedown', 'mouseup', 'click']) (li.querySelector('a') ?? li).dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true }))
      await nap(600)
      const cat = document.querySelector('#category_type')?.value
      if (!cat || cat === '0') return no(`'${job.category}' 분류를 고르지 못했습니다.`)
    }
    // 목록에 보이는 대표 이미지는 첫 사진
    const cover = document.querySelector('input[name=represent_img]')
    if (cover && !(cover.value && urls[0].includes(cover.value))) { cover.value = new URL(urls[0]).pathname; cover.dispatchEvent(new Event('change', { bubbles: true })) }
    if (pics().length !== urls.length || title.value !== job.title || /\[\[사진|사진 넣기\]/.test(document.querySelector('.fr-element').textContent)) return no('글을 넣은 모양이 다릅니다. 저장하지 않았습니다.')
    if (!document.querySelector('button._save_post')) return no('저장 단추를 찾지 못했습니다.')
    return { ok: true, image: urls[0] }
  } catch (e) { return no(String(e?.message ?? e)) }
}
function save() { document.querySelector('button._save_post').click() }
