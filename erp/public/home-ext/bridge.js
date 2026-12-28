// 인트라넷 '홈페이지 올리기' 화면과 확장 사이의 다리. 다른 화면의 말은 듣지 않음
const version = chrome.runtime.getManifest().version
window.addEventListener('message', async e => {
  if (e.source !== window || e.origin !== location.origin || location.pathname !== '/home-post' || e.data?.wkly !== 'home-post') return
  const { n, type, job } = e.data
  const back = body => window.postMessage({ wkly: 'home-post-back', n, ...body }, location.origin)
  if (type === 'hello') return back({ ok: true, version })
  if (type !== 'post') return
  try { back(await chrome.runtime.sendMessage({ type: 'post', job })) }
  catch (err) { back({ ok: false, sure: false, error: `확장과 연결이 끊겼습니다: ${err?.message ?? err}` }) }
})
