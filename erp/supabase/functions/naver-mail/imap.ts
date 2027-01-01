// Minimal IMAP4rev1 client for one job: read mail headers and short previews over TLS.
// The parser (parseResponse) is pure and tested from Node; the client needs a byte stream (Deno.connectTls in production).
import type { Val } from './mime.ts'

export interface Resp { tag: string; raw: string; data: Val[] }

const SP = 0x20, CR = 0x0d, LF = 0x0a
const latin1 = (b: Uint8Array, s: number, e: number) => { let o = ''; for (let i = s; i < e; i += 4096) o += String.fromCharCode(...b.subarray(i, Math.min(e, i + 4096))); return o }

/**
 * Parse one full response starting at `pos`. Returns null when more bytes are needed.
 * Tagged responses, continuations and untagged status lines (OK/NO/BAD/BYE/PREAUTH) are kept as raw text;
 * other untagged responses are parsed into atoms (binary strings), NIL (null) and nested lists, with literals inlined.
 */
export function parseResponse(b: Uint8Array, pos: number): { resp: Resp; next: number } | null {
  const lineEnd = b.indexOf(LF, pos)
  if (lineEnd < 0) return null
  const first = latin1(b, pos, lineEnd).replace(/\r$/, '')
  const tag = first.split(' ', 1)[0]
  const kind = first.split(' ', 3)[1]?.toUpperCase() ?? ''
  if (tag !== '*' || ['OK', 'NO', 'BAD', 'BYE', 'PREAUTH'].includes(kind)) {
    // a status line may still end in a literal (rare) — not used by the commands we send
    return { resp: { tag, raw: first, data: [] }, next: lineEnd + 1 }
  }
  let i = pos + 2 // after "* "
  const stack: Val[][] = [[]]
  const push = (v: Val) => stack[stack.length - 1].push(v)
  while (true) {
    if (i >= b.length) return null
    const c = b[i]
    if (c === CR && b[i + 1] === LF) { i += 2; break }
    if (c === LF) { i += 1; break }
    if (c === CR && i + 1 >= b.length) return null
    if (c === SP) { i++; continue }
    if (c === 0x28) { const l: Val[] = []; push(l); stack.push(l); i++; continue } // (
    if (c === 0x29) { if (stack.length > 1) stack.pop(); i++; continue } // )
    if (c === 0x22) { // "quoted"
      let s = ''; let j = i + 1
      for (; j < b.length; j++) {
        if (b[j] === 0x5c && j + 1 < b.length) { s += String.fromCharCode(b[j + 1]); j++; continue }
        if (b[j] === 0x22) break
        s += String.fromCharCode(b[j])
      }
      if (j >= b.length) return null
      push(s); i = j + 1; continue
    }
    if (c === 0x7b || (c === 0x7e && b[i + 1] === 0x7b)) { // {n} or ~{n} literal
      const open = c === 0x7e ? i + 1 : i
      const close = b.indexOf(0x7d, open)
      if (close < 0) return null
      const n = Number(latin1(b, open + 1, close).replace(/\+$/, ''))
      let start = close + 1
      if (b[start] === CR) start++
      if (b[start] === LF) start++
      else if (start >= b.length) return null
      if (start + n > b.length) return null
      push(latin1(b, start, start + n)); i = start + n; continue
    }
    // atom — '[' … ']' kept whole (BODY[HEADER.FIELDS (FROM TO)]<0>), stops at space, parens, CRLF
    let j = i; let depth = 0
    for (; j < b.length; j++) {
      const d = b[j]
      if (d === 0x5b) depth++
      else if (d === 0x5d) depth--
      else if (depth <= 0 && (d === SP || d === 0x28 || d === 0x29 || d === CR || d === LF)) break
    }
    if (j >= b.length) return null
    const atom = latin1(b, i, j)
    push(atom.toUpperCase() === 'NIL' ? null : atom); i = j
  }
  return { resp: { tag: '*', raw: first, data: stack[0] }, next: i }
}

/** 네이버 IMAP 은 '아이디'만 받음 — '아이디@naver.com'으로 보내면 로그인을 거절함 (2027-01-01) */
export function loginId(user: string): string { return user.trim().replace(/@naver\.com$/i, '') }

/** 아이디 · 비밀번호가 거절되면 예약은 여섯 시간 쉼 (10분마다 틀린 비밀번호로 두드리면 네이버가 계정을 막을 수 있음) · 다른 오류는 바로 다음 예약에 다시 */
export function retryAt(error: string | null | undefined, now: number): string | undefined {
  return /^로그인 실패/.test(error ?? '') && /\[AUTH|authentication failed|password/i.test(error ?? '') ? new Date(now + 6 * 3600_000).toISOString() : undefined
}

export function quote(s: string): string { return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"' }

interface Stream { read(p: Uint8Array): Promise<number | null>; write(p: Uint8Array): Promise<number>; close(): void }

export class Imap {
  private buf = new Uint8Array(0)
  private pos = 0
  private n = 0
  private conn: Stream
  private timeoutMs: number
  private who: string
  constructor(conn: Stream, timeoutMs = 25_000, who = '네이버') { this.conn = conn; this.timeoutMs = timeoutMs; this.who = who }

  private async fill(): Promise<void> {
    const chunk = new Uint8Array(64 * 1024)
    const read = this.conn.read(chunk)
    let timer: number | undefined
    const timeout = new Promise<never>((_r, rej) => { timer = setTimeout(() => rej(new Error(`${this.who} 메일 서버 응답이 없습니다.`)), this.timeoutMs) as unknown as number })
    const got = await Promise.race([read, timeout]).finally(() => clearTimeout(timer))
    if (got === null) throw new Error(`${this.who} 메일 서버가 연결을 끊었습니다.`)
    const rest = this.buf.subarray(this.pos)
    const next = new Uint8Array(rest.length + got)
    next.set(rest); next.set(chunk.subarray(0, got), rest.length)
    this.buf = next; this.pos = 0
  }
  async next(): Promise<Resp> {
    while (true) {
      const r = parseResponse(this.buf, this.pos)
      if (r) { this.pos = r.next; return r.resp }
      await this.fill()
    }
  }
  async greeting(): Promise<void> {
    const r = await this.next()
    if (!/^\* (OK|PREAUTH)/i.test(r.raw)) throw new Error(`${this.who} 메일 서버 인사가 이상합니다: ` + r.raw.slice(0, 80))
  }
  /** send one command; returns its untagged responses; throws on NO/BAD */
  async cmd(text: string, secretArgs = false): Promise<Resp[]> {
    const tag = `A${++this.n}`
    await this.conn.write(new TextEncoder().encode(`${tag} ${text}\r\n`))
    const out: Resp[] = []
    while (true) {
      const r = await this.next()
      if (r.tag === tag) {
        if (!/^\S+ OK/i.test(r.raw)) {
          const why = r.raw.replace(/^\S+ /, '').slice(0, 160)
          throw new Error(secretArgs ? `로그인 실패: ${why}` : `${text.split(' ')[0]} 실패: ${why}`)
        }
        return out
      }
      if (r.tag === '*') out.push(r)
    }
  }
  close() { try { this.conn.close() } catch { /* already closed */ } }
}
