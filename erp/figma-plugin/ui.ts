// 더위클리 보드 연결 — 플러그인 창 (통신 담당: 보드와 같은 방송 방에 들어가 말을 나름)
import { RealtimeClient } from '@supabase/realtime-js'
import { bridgeTopic, gatherer, packets, pickLead, PLUGIN_V, readPair, type FromBoard, type FromPlugin } from '../src/lib/figmaBridge.ts'
/* eslint-disable @typescript-eslint/no-explicit-any */
const URL_ = '__WKLY_SB_URL__', KEY = '__WKLY_SB_KEY__'
const me = Math.random().toString(36).slice(2, 12)
const $ = (id: string) => document.getElementById(id)!
const up = (m: unknown) => parent.postMessage({ pluginMessage: m }, '*')
const boards = new Map<string, { at: number; focus: boolean; v: number }>()
let lead: string | null = null, who = '피그마', fileKey: string | null = null, room: { send(to: string | null, m: FromPlugin): void; close(): void } | null = null, joined = false
/** 창 높이 = 보이는 내용의 높이. 문서 높이를 재면 창 높이가 도로 들어가 인사할 때마다 조금씩 길어짐 (2027-01-02) */
let tall = 0
function fit() {
  let end = 0
  for (const c of document.body.children) { const b = c.getBoundingClientRect(); if (b.height) end = Math.max(end, b.bottom + scrollY) }
  const h = Math.ceil(end) + 14
  if (h !== tall) { tall = h; up({ size: h }) }
}
function draw(err = '') {
  const on = !!room
  $('join').hidden = on; $('on').hidden = !on
  $('state').textContent = !joined ? '보드와 연결하는 중입니다.' : lead ? '위클리 보드와 연결됨' : boards.size ? '열려 있는 보드 화면이 예전 것입니다. 인트라넷에서 그 보드를 새로고침해 주세요.' : '보드를 기다리는 중입니다. 인트라넷에서 그 보드를 열어 주세요.'
  $('state').className = lead ? 'ok' : ''
  $('err').textContent = err; $('err').hidden = !err
  fit()
}
const hi = () => {
  const now = Date.now()
  for (const [id, b] of boards) if (now - b.at > 40_000) boards.delete(id)
  lead = pickLead(boards, lead)
  room?.send(null, { t: 'hi', name: who, lead, v: PLUGIN_V }); draw($('err').textContent || '')
}
/** 지금 이어진 번호 — 끊어도 칸에 남겨 두어 '연결하기'만 누르면 되게 (앞에 - 를 붙여 적은 것은 끊어 둔 것) */
let pair = ''
function enter(code: string, keep: boolean) {
  const p = readPair(code)
  if (!p) { draw('짝 번호가 아닙니다. 보드의 ‘피그마 연결’에서 ‘번호 복사’를 다시 눌러 주세요.'); return }
  if (fileKey && fileKey !== p.key) { draw('다른 피그마 파일의 짝 번호입니다. 보드의 ‘피그마에서 열기’로 연 파일에서 켜 주세요.'); return }
  room?.close()
  const gather = gatherer(me)
  const client = new RealtimeClient(`${URL_.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: KEY } })
  const ch = client.channel(bridgeTopic(p.code)!, { config: { broadcast: { self: false }, presence: { key: me, enabled: true } } })
  let chain: Promise<unknown> = Promise.resolve()
  ch.on('broadcast', { event: 'm' }, ({ payload }: any) => {
    const g = gather(payload)
    if (!g) return
    const m = g.msg as FromBoard
    if (m.t === 'here') {
      const fresh = !boards.has(g.from), was = lead
      boards.set(g.from, { at: Date.now(), focus: m.focus, v: Number(m.v) || 1 })
      // 지금 보고 있는 보드 화면이 있으면 그 화면과 주고받음 (예전 화면은 빼고)
      lead = pickLead(boards, lead, g.from)
      if (lead !== was || (fresh && !lead)) { room?.send(null, { t: 'hi', name: who, lead, v: PLUGIN_V }); draw() }
      return
    }
    if (m.t === 'bye') { boards.delete(g.from); if (lead === g.from) { lead = null; hi() } return }
    if (g.from === lead) up({ hear: m })
  }).subscribe((s: string) => { joined = s === 'SUBSCRIBED'; if (joined) { void ch.track({}); hi() } else draw(s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' ? '인터넷 연결을 확인해 주세요. 저절로 다시 이어집니다.' : '') })
  room = {
    send(to, m) { for (const k of packets(me, to, m)) chain = chain.then(() => (joined ? ch.send({ type: 'broadcast', event: 'm', payload: k }) : undefined)).catch(() => undefined) },
    close() { this.send(null, { t: 'bye' }); void chain.then(() => client.disconnect()); joined = false; boards.clear(); lead = null },
  }
  pair = code
  if (keep) up({ pair })
  draw()
}
setInterval(() => { if (room && joined) hi() }, 12_000)
addEventListener('pagehide', () => room?.send(null, { t: 'bye' }))
$('join').addEventListener('submit', e => { e.preventDefault(); enter(($('code') as HTMLInputElement).value, true) })
$('off').addEventListener('click', () => { room?.close(); room = null; up({ pair: pair && `-${pair}` }); ($('code') as HTMLInputElement).value = pair; draw() })
addEventListener('message', e => {
  const m = (e.data as any)?.pluginMessage
  if (!m) return
  if (m.init) { who = m.init.name; fileKey = m.init.key; const was = String(m.init.pair || ''); if (was[0] === '-') { ($('code') as HTMLInputElement).value = was.slice(1); draw() } else if (was) enter(was, false); else draw() }
  if (m.say) { const s = m.say as FromPlugin; room?.send(lead, s); if (s.t === 'err') draw(s.why); else if (s.t === 'snap') draw() }
})
up({ ready: true })
