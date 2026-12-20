// THE WKLY 인트라넷 서비스 워커
//   - 설치(PWA)용. 데이터는 항상 서버에서 받으므로 캐시하지 않음.
//   - 웹 푸시: 인트라넷 창을 닫아 둬도 채팅·알림을 PC 알림으로 띄우고, 누르면 해당 화면을 연다.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
// 드라이브 영상 이어 받기 (2026-12-11): <video> 는 인증 머리말을 못 붙이므로, 화면이 넘긴 회사 계정 열쇠를 여기서 붙여 드라이브에 대신 요청함
// 같은 주소의 /__drive-media/<파일 id> 만 다룸 · 열쇠는 메모리에만(저장 안 함) · 없으면 401 → 화면이 통째 받기로 바꿈
let driveToken = ''
self.addEventListener('message', e => {
  if (!e.data || e.data.type !== 'drive-token') return
  driveToken = String(e.data.token || '')
  if (e.ports && e.ports[0]) e.ports[0].postMessage('ok')
})
async function driveMedia(req, u) {
  if (!driveToken) return new Response('', { status: 401 })
  const id = u.pathname.slice('/__drive-media/'.length)
  const headers = { Authorization: 'Bearer ' + driveToken }
  const range = req.headers.get('range')
  if (range) headers.Range = range
  const r = await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true', { headers })
  if (!r.ok) return new Response('', { status: r.status })
  const out = new Headers({ 'Content-Type': u.searchParams.get('type') || r.headers.get('content-type') || 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store' })
  const len = r.headers.get('content-length')
  if (len) out.set('Content-Length', len)
  if (r.status === 206) {
    // Content-Range 는 다른 주소 응답에서 못 읽을 수 있어 요청 범위 · 길이 · 전체 크기로 다시 적음
    const m = /bytes=(\d+)-(\d*)/.exec(range || '')
    const size = Number(u.searchParams.get('size')) || 0
    const start = m ? Number(m[1]) : 0
    const end = len ? start + Number(len) - 1 : m && m[2] ? Number(m[2]) : size - 1
    out.set('Content-Range', r.headers.get('content-range') || 'bytes ' + start + '-' + end + '/' + (size || '*'))
  }
  return new Response(r.body, { status: r.status, headers: out })
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (u.origin !== self.location.origin || !u.pathname.startsWith('/__drive-media/')) return
  e.respondWith(driveMedia(e.request, u).catch(() => new Response('', { status: 502 })))
})

self.addEventListener('push', e => {
  let d = {}
  try {
    d = e.data ? e.data.json() : {}
  } catch {
    d = { title: 'THE WKLY', body: e.data ? e.data.text() : '' }
  }
  e.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      // 지금 그 채팅방을 보고 있으면 띄우지 않음
      if (d.kind === 'chat' && wins.some(w => w.focused && w.visibilityState === 'visible' && w.url.includes(`room=${d.room}`))) return
      await self.registration.showNotification(d.title || 'THE WKLY', {
        body: d.body || '',
        tag: d.tag,
        renotify: !!d.tag,
        // 소리 켜기 · 누를 때까지 화면에 남김 (놓치지 않게)
        silent: false,
        requireInteraction: true,
        vibrate: [300, 120, 300, 120, 300],
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        lang: 'ko',
        data: { url: d.url || '/' },
      })
    })(),
  )
})

self.addEventListener('notificationclick', e => {
  e.notification.close()
  const target = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin)
  // 알림(notify-번호)을 눌러 들어가면 화면이 그 알림을 읽음으로 바꾸게 번호를 넘김
  const nid = /^notify-(\d+)$/.exec(e.notification.tag || '')
  if (nid) target.hash = `n=${nid[1]}`
  const url = target.href
  e.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      // 빠른 기록 창(/quick)보다 본 창을 우선
      const main = wins.find(w => !new URL(w.url).pathname.startsWith('/quick')) || wins[0]
      if (main) {
        await main.focus()
        if ('navigate' in main) await main.navigate(url).catch(() => undefined)
        return
      }
      await self.clients.openWindow(url)
    })(),
  )
})
