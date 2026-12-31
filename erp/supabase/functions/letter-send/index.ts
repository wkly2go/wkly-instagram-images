// 더위클리 레터 발송 (2026-12-31 대표가 카드에서 '확인하면 10시에 자동 발송'을 고름 · DB 20261231238000_letter_send)
//  - approve : 관리자가 화면에서 본 글 그대로(hash) 예약. 사람이 누를 때만 — 예약 작업 · AI 가 부르는 길을 만들지 말 것
//  - count   : 받을 사람 수만
//  - run     : 월요일 10시대에 DB 예약이 부름(x-sync-key). 확인한 호가 있을 때만 홈페이지 함수 wkly-letter 로 넘긴다
//  구독자 주소는 여기 오지 않는다. 열쇠는 금고에만 있고 답 · 기록에 넣지 않는다
import { createClient } from 'npm:@supabase/supabase-js@2.117.3'
import { letterIssues, type LetterDoc } from '../../../src/lib/studio/letter.ts'
import { canBook, letterHash, letterMail } from '../../../src/lib/studio/letterSend.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const URL_ = Deno.env.get('SUPABASE_URL')!
const HOME_FN = 'https://qtfxdqvrqtwuswjriosj.supabase.co/functions/v1/wkly-letter'
const sb = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }
class Told extends Error {}
interface Counts { readers: number; notice: number; sent: number; failed: number; left: number; error?: string }

async function secret(name: string): Promise<string> {
  const { data } = await sb.rpc('traffic_secret_get', { p_name: name })
  return typeof data === 'string' ? data : ''
}
async function home(body: Record<string, unknown>, ms: number): Promise<Counts> {
  const key = await secret('HOME_LETTER_KEY')
  if (!key) throw new Told('홈페이지 메일 연결이 아직 없습니다.')
  const r = await fetch(HOME_FN, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-letter-key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) })
  const d = await r.json().catch(() => null) as Counts | null
  if (!r.ok || !d) { console.error('letter-send home', r.status, d?.error); throw new Told('홈페이지 메일 기능이 답하지 않았습니다.') }
  return d
}
async function run() {
  const { data, error } = await sb.rpc('letter_send_take')
  if (error) { console.error('letter-send take', error.code); return }
  const s = (data as { issue: string; subject: string; html: string; body: string }[])[0]
  if (!s) return
  const done = (p_sent: number, p_failed: number | null, p_left: number | null, p_note: string | null) => sb.rpc('letter_send_done', { p_issue: s.issue, p_sent, p_failed, p_left, p_note })
  try {
    let c: Counts | null = null
    for (let i = 0; i < 2; i++) {
      const was = c?.sent
      c = await home({ action: 'send', issue: s.issue, subject: s.subject, html: s.html, text: s.body }, 60_000)
      if (!c.left || c.sent === was) break
    }
    await done(c!.sent, c!.failed, c!.left, c!.left ? `${c!.left}명이 남아 5분 뒤 이어서 보냅니다.` : c!.failed ? `${c!.failed}명은 주소 문제로 보내지 못했습니다.` : null)
  } catch (e) { await done(0, null, null, e instanceof Told ? e.message : '보내는 중에 끊겼습니다. 5분 뒤 다시 합니다.') }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST 요청만 받습니다.' }, 405)
  try {
    const b = await req.json().catch(() => ({})) as { action?: string; issue?: string; review?: string; version?: number; hash?: string }
    if (b.action === 'run') {
      const want = await secret('GDRIVE_SYNC_KEY')
      if (!want || req.headers.get('x-sync-key') !== want) return json({ error: '열쇠가 맞지 않습니다.' }, 403)
      EdgeRuntime.waitUntil(run().catch(() => console.error('letter-send run')))
      return json({ ok: true }, 202)
    }
    const caller = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } })
    const [{ data: admin }, { data: who }] = await Promise.all([caller.rpc('is_admin'), caller.auth.getUser((req.headers.get('Authorization') ?? '').replace(/^Bearer /, ''))])
    if (admin !== true || !who.user) return json({ error: '레터 발송은 관리자만 확인할 수 있습니다.' }, 403)
    const issue = b.issue ?? ''
    if (!/^\d{4}-\d{2}-\d{2}$/.test(issue)) return json({ error: '호를 확인해 주세요.' }, 400)
    if (b.action === 'count') { const c = await home({ action: 'count', issue }, 15_000); return json({ readers: c.readers, notice: c.notice }) }
    if (b.action !== 'approve') return json({ error: '없는 기능입니다.' }, 400)
    if (!canBook(issue, Date.now())) throw new Told('월요일 호만, 그날 오전 10시 전까지 확인할 수 있습니다.')
    const { data: n } = await sb.from('newsletters').select('sent_doc,review_id').eq('id', issue).maybeSingle()
    const doc = n?.sent_doc as LetterDoc | null
    if (!doc || n!.review_id !== b.review || await letterHash(doc, issue) !== b.hash) throw new Told('그사이 내용이나 화면이 바뀌었습니다. 새로 고쳐 다시 확인해 주세요.')
    const bad = letterIssues(doc).find(x => x.block)
    if (bad) throw new Told(bad.text)
    const m = letterMail(doc, issue)
    const { error } = await sb.rpc('letter_send_put', { p_user: who.user.id, p_issue: issue, p_review: b.review, p_version: b.version, p_doc: doc, p_subject: m.subject, p_html: m.html, p_body: m.text })
    if (error) throw new Told(['22023', '40001', '42501'].includes(error.code) ? error.message : '예약하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
    return json({ ok: true })
  } catch (e) {
    if (e instanceof Told) return json({ error: e.message }, 409)
    console.error('letter-send', e instanceof Error ? e.message : 'error')
    return json({ error: '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 500)
  }
})
