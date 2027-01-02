// 양방향 연결의 방송 방 (보드 쪽) — 짝 번호를 아는 쪽끼리만 · 저장 없음
import type { SupabaseClient } from '@supabase/supabase-js'
import { bridgeTopic, gatherer, packets } from './figmaBridge.ts'
import type { BridgeRoom } from './figmaBridgeBoard.ts'

type Hear = (from: string, msg: { t: string }) => void
export function openBridgeRoom(sb: SupabaseClient, code: string, me: string, on: Hear): BridgeRoom {
  const topic = bridgeTopic(code)
  if (!topic) return { send() {}, close() {} }
  const gather = gatherer(me)
  const ch = sb.channel(topic, { config: { broadcast: { self: false } } })
  let ready = false
  let chain: Promise<unknown> = Promise.resolve()
  ch.on('broadcast', { event: 'm' }, ({ payload }) => { const g = gather(payload); if (g) on(g.from, g.msg) })
    // 플러그인 창이 닫히면 방에서 나갔다고 바로 알려 줌 (인사는 못 하고 닫히는 일이 많음) · 다시 들어온 것이 겹쳐 남아 있으면 나간 것이 아님
    .on('presence', { event: 'leave' }, ({ key, currentPresences }) => { if (key && key !== me && !currentPresences?.length) on(key, { t: 'gone' }) })
    .subscribe(s => { ready = s === 'SUBSCRIBED' })
  return {
    // 나눠 보낼 때 순서를 지킴. 아직 들어가기 전에 보낸 것은 버림 (플러그인이 12초마다 인사하므로 다시 이어짐)
    send(to, msg) { for (const p of packets(me, to, msg)) chain = chain.then(() => (ready ? ch.send({ type: 'broadcast', event: 'm', payload: p }) : undefined)).catch(() => undefined) },
    close() { void chain.then(() => sb.removeChannel(ch)) },
  }
}
/** 화면 확인용: 같은 브라우저 안에서만 */
export function openDemoBridgeRoom(code: string, me: string, on: Hear): BridgeRoom {
  const gather = gatherer(me)
  const ch = new BroadcastChannel(bridgeTopic(code) ?? 'fb-none')
  ch.onmessage = e => { const g = gather(e.data); if (g) on(g.from, g.msg) }
  return { send(to, msg) { for (const p of packets(me, to, msg)) ch.postMessage(p) }, close() { ch.close() } }
}
