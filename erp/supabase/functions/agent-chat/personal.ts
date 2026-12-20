// Personal accounts of the CEO (CEO request 2026-12-20 '내 개인 계정을 넣고 외부에 노출 안되게' · '여러가지 계정을 모두 관리' · '네이버 계정도').
// Google accounts: calendar · Gmail · Drive (read only). Naver accounts: mail over IMAP (read only, EXAMINE — read flags untouched).
// Nothing here is stored: the assistant reads on demand and answers only inside the owner's 1:1 chat.
import { Imap, quote } from '../naver-mail/imap.ts'
import { decodeWords, fetchMap, internalDate, parseAddress, parseHeaders, previewPart, snippet, walkStructure, type Val } from '../naver-mail/mime.ts'

export interface PersonalAccount { id: string; provider: 'google' | 'naver'; email: string; label: string | null }

/** pick accounts by the tool's `account` argument: '' | 'all' → every account of that provider; otherwise email / label / id */
export function pickAccounts(list: PersonalAccount[], want: string | null | undefined, provider?: 'google' | 'naver'): PersonalAccount[] {
  const pool = provider ? list.filter(a => a.provider === provider) : list
  const w = (want ?? '').trim().toLowerCase()
  if (!w || w === 'all' || w === 'personal') return pool
  return pool.filter(a => a.id === w || a.email.toLowerCase() === w || (a.label ?? '').toLowerCase() === w || a.email.toLowerCase().startsWith(w + '@'))
}

/** short public description for the model (no secrets) */
export const describe = (a: PersonalAccount) => ({ account: a.email, label: a.label, kind: a.provider === 'google' ? '개인 구글 (캘린더 · 메일 · 드라이브)' : '개인 네이버 (메일)' })

const NAVER_SKIP = /(휴지통|스팸|임시|trash|spam|junk|draft)/i

async function naverConnect(user: string, pass: string): Promise<Imap> {
  const conn = await Deno.connectTls({ hostname: 'imap.naver.com', port: 993 })
  const imap = new Imap(conn, 20_000)
  await imap.greeting()
  await imap.cmd(`LOGIN ${quote(user.replace(/@naver\.com$/i, ''))} ${quote(pass)}`, true)
  return imap
}

/** IMAP date (DD-Mon-YYYY) for `days` ago */
export function sinceDate(days: number, now = Date.now()): string {
  const d = new Date(now - days * 86400_000)
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]
  return `${d.getUTCDate()}-${m}-${d.getUTCFullYear()}`
}

/** does a mail header line match the words? (all words, case-insensitive) */
export function matches(text: string, query: string | null | undefined): boolean {
  const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const t = text.toLowerCase()
  return words.every(w => t.includes(w))
}

/** list recent Naver mail (INBOX + sent) and filter by words locally — IMAP Korean SEARCH is unreliable */
export async function naverList(user: string, pass: string, opts: { query?: string | null; days?: number; limit?: number }) {
  const days = Math.min(Math.max(opts.days ?? 30, 1), 365)
  const limit = Math.min(Math.max(opts.limit ?? 15, 1), 30)
  const imap = await naverConnect(user, pass)
  try {
    const out: { id: string; folder: string; from: string | null; to: string | null; subject: string; date: string | null; attachments: string[] }[] = []
    for (const box of ['INBOX', '보낸메일함']) {
      try { await imap.cmd(`EXAMINE ${quote(box)}`) } catch { continue }
      const rs = await imap.cmd(`UID SEARCH SINCE ${sinceDate(days)}`)
      const uids: number[] = []
      for (const r of rs) if (String(r.data[0]).toUpperCase() === 'SEARCH') for (const x of r.data.slice(1)) { const n = Number(x); if (n > 0) uids.push(n) }
      const take = uids.sort((a, b) => b - a).slice(0, 200)
      for (let i = 0; i < take.length; i += 50) {
        const part = take.slice(i, i + 50)
        const fr = await imap.cmd(`UID FETCH ${part.join(',')} (UID INTERNALDATE BODYSTRUCTURE BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])`)
        for (const r of fr) {
          if (String(r.data[1]).toUpperCase() !== 'FETCH') continue
          const m = fetchMap(r.data[2] ?? null)
          const hk = Object.keys(m).find(k => k.startsWith('BODY[HEADER'))
          const h = parseHeaders(String(hk ? m[hk] ?? '' : ''))
          const subject = h['subject'] ? decodeWords(h['subject']) : '(제목 없음)'
          const from = parseAddress(h['from']), to = parseAddress(h['to'])
          const line = `${subject} ${from.name ?? ''} ${from.email ?? ''} ${to.email ?? ''}`
          if (!matches(line, opts.query)) continue
          const att = walkStructure(m.BODYSTRUCTURE ?? null).filter(p => p.attachment && p.name).map(p => p.name as string)
          out.push({ id: `${box}:${m.UID}`, folder: box === 'INBOX' ? '받은메일함' : box, from: from.name ? `${from.name} <${from.email}>` : from.email, to: to.email, subject, date: internalDate(String(m.INTERNALDATE ?? '')), attachments: att.slice(0, 10) })
        }
      }
    }
    try { await imap.cmd('LOGOUT') } catch { /* ignore */ }
    out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    return out.slice(0, limit)
  } finally { imap.close() }
}

/** open one Naver mail (id = "<folder>:<uid>") — text body only, up to `max` chars */
export async function naverRead(user: string, pass: string, id: string, max = 12000) {
  const m0 = id.match(/^(.+):(\d+)$/)
  if (!m0) throw new Error('메일 id 가 올바르지 않습니다. personal_mail 목록의 id 를 그대로 넣어 주세요.')
  const [, box, uid] = m0
  if (NAVER_SKIP.test(box)) throw new Error('그 메일함은 읽지 않습니다.')
  const imap = await naverConnect(user, pass)
  try {
    await imap.cmd(`EXAMINE ${quote(box)}`)
    const fr = await imap.cmd(`UID FETCH ${uid} (UID INTERNALDATE BODYSTRUCTURE BODY.PEEK[HEADER.FIELDS (FROM TO CC SUBJECT DATE)])`)
    const row = fr.find(r => String(r.data[1]).toUpperCase() === 'FETCH')
    if (!row) throw new Error('그 메일을 찾지 못했습니다.')
    const m = fetchMap(row.data[2] ?? null)
    const hk = Object.keys(m).find(k => k.startsWith('BODY[HEADER'))
    const h = parseHeaders(String(hk ? m[hk] ?? '' : ''))
    const parts = walkStructure(m.BODYSTRUCTURE ?? null)
    const pp = previewPart(parts)
    let body = ''
    if (pp) {
      const br = await imap.cmd(`UID FETCH ${uid} (BODY.PEEK[${pp.path}]<0.60000>)`)
      const fm = br.map(r => fetchMap((r.data[2] ?? null) as Val)).find(x => Object.keys(x).some(k => k.startsWith('BODY[')))
      const k = fm && Object.keys(fm).find(x => x.startsWith('BODY['))
      if (fm && k) body = snippet(String(fm[k] ?? ''), pp, max)
    }
    try { await imap.cmd('LOGOUT') } catch { /* ignore */ }
    return {
      id, from: h['from'] ? decodeWords(h['from']) : null, to: h['to'] ? decodeWords(h['to']) : null, cc: h['cc'] ? decodeWords(h['cc']) : null,
      subject: h['subject'] ? decodeWords(h['subject']) : null, date: internalDate(String(m.INTERNALDATE ?? '')),
      body, cut: body.length >= max, attachments: parts.filter(p => p.attachment && p.name).map(p => p.name as string).slice(0, 20),
    }
  } finally { imap.close() }
}

/** login check for a new Naver account (no mail read) */
export async function naverCheck(user: string, pass: string): Promise<void> {
  const imap = await naverConnect(user, pass)
  try { try { await imap.cmd('LOGOUT') } catch { /* ignore */ } } finally { imap.close() }
}
