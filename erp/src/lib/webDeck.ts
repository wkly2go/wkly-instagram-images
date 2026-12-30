// 효과 버전(움직이는 웹 포트폴리오) 열기 — 회사 자료실의 '….web.zip' 한 파일을 풀지 않고 그대로 보여 준다 (2026-12-27 대표 '만들어')
//  - 주소 /w/<보관함 서명 주소를 줄인 것>/<zip 안의 파일>. 서명 주소를 가진 사람만 열 수 있고, 서명이 끝나면 함께 닫힌다
//  - Pages 함수(functions/w)가 zip 에서 그 파일 자리만 받아 돌려준다. 회사 자료 보관함 말고 다른 곳은 열지 않는다
const BUCKET = '/storage/v1/object/sign/company-files/'
const DECK_ORIGIN = 'https://hophgcpszenrvchvbkav.supabase.co'

export const webDeckPath = (signedUrl: string, file = 'index.html') => {
  const at = signedUrl.indexOf(BUCKET)
  if (at < 0) throw new Error('보관함 주소가 아닙니다.')
  const bytes = new TextEncoder().encode(signedUrl.slice(at + BUCKET.length))
  return `/w/${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}/${file}`
}

/** 줄인 것 → 보관함 서명 주소. 팀 자료 · 관리자 자료의 .web.zip 이 아니면 null */
export function deckSource(key: string, origin = DECK_ORIGIN): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))
    const m = /^((?:team|admin)\/[^?#\\]+)\?token=([\w.-]+)$/.exec(text)
    if (!m || /(^|\/)\.{1,2}(\/|$)/.test(decodeURIComponent(m[1]))) return null
    return `${origin}${BUCKET}${m[1]}?token=${m[2]}`
  } catch { return null }
}

export interface ZipEntry { at: number; size: number; full: number; method: number }
/** zip 끝부분(중앙 목록)에서 파일 자리를 읽는다. tail 이 모자라면 필요한 시작 자리를 돌려준다 */
export function readZipList(tail: Uint8Array, total: number): Map<string, ZipEntry> | { from: number } | null {
  const v = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  let e = tail.length - 22
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--
  if (e < 0) return null
  const count = v.getUint16(e + 10, true), from = v.getUint32(e + 16, true), base = total - tail.length
  if (from >= total) return null
  if (from < base) return { from }
  const out = new Map<string, ZipEntry>(), text = new TextDecoder()
  let p = from - base
  for (let i = 0; i < count; i++) {
    if (p + 46 > tail.length || v.getUint32(p, true) !== 0x02014b50) return null
    const name = v.getUint16(p + 28, true)
    out.set(text.decode(tail.subarray(p + 46, p + 46 + name)), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), full: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) })
    p += 46 + name + v.getUint16(p + 30, true) + v.getUint16(p + 32, true)
  }
  return out
}

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', svg: 'image/svg+xml',
  webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', avif: 'image/avif', woff2: 'font/woff2', woff: 'font/woff', mp4: 'video/mp4',
}
/** 인트라넷과 같은 주소에서 나가므로 늘 가둔다(sandbox) — 로그인 정보 · 화면에 닿지 못하고 밖으로 보내지도 못함. 이 머리말을 풀지 말 것 */
export const deckHeaders = (name: string, origin: string): Record<string, string> => ({
  'Content-Type': TYPES[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream',
  'Content-Security-Policy': `sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src ${origin} 'unsafe-inline' data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors ${origin}`,
  'Access-Control-Allow-Origin': '*', // 가둔 화면은 출처가 없어 글꼴 · 마스크 그림에 필요
  'Cache-Control': 'private, max-age=21600',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
})

type List = Map<string, ZipEntry>
const lists = new Map<string, Promise<List | null>>() // 같은 서버가 살아 있는 동안만
const TAIL = 131072
const no = (status: number) => new Response(status === 404 ? '열 수 없는 주소입니다.' : '잠시 뒤 다시 열어 주세요.', { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } })
const part = (url: string, range: string) => fetch(url, { headers: { Range: `bytes=${range}` } })

async function readList(url: string): Promise<List | null> {
  const get = async (range: string) => {
    const r = await part(url, range)
    const total = Number(r.headers.get('content-range')?.split('/')[1])
    if (r.status !== 206 || !total) { await r.body?.cancel(); return null }
    return { bytes: new Uint8Array(await r.arrayBuffer()), total }
  }
  const tail = await get(`-${TAIL}`)
  let list = tail && readZipList(tail.bytes, tail.total)
  if (tail && list && 'from' in list && tail.total - list.from < 4_000_000) {
    const more = await get(`${list.from}-${tail.total - 1}`)
    list = more && readZipList(more.bytes, more.total)
  }
  return list instanceof Map ? list : null
}

/** /w/<서명>/<파일> 에 답한다 (Pages 함수 functions/w). store 는 시험용 */
export async function deckResponse(request: Request, store = DECK_ORIGIN): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return no(405)
  const { pathname, origin } = new URL(request.url)
  const [, , key, ...rest] = pathname.split('/')
  let name: string
  try { name = decodeURIComponent(rest.join('/')) } catch { return no(404) }
  const url = deckSource(key ?? '', store)
  if (!url || !name) return no(404)
  if (!lists.has(url)) {
    if (lists.size > 20) lists.clear()
    lists.set(url, readList(url).catch(() => null))
  }
  const list = await lists.get(url)!
  if (!list) { lists.delete(url); return no(404) }
  const e = list.get(name)
  if (!e || (e.method !== 0 && e.method !== 8)) return no(404)
  const headers = deckHeaders(name, origin)
  if (request.method === 'HEAD') return new Response(null, { headers })
  if (!e.size) return new Response('', { headers })
  // 파일 앞머리(30 + 이름 + 덧붙임)를 함께 받아 잘라 낸다. 덧붙임 길이는 받아 봐야 알아 넉넉히 받음
  const head = 30 + new TextEncoder().encode(name).length, r = await part(url, `${e.at}-${e.at + head + e.size + 1023}`)
  if (r.status !== 206) { await r.body?.cancel(); lists.delete(url); return no(r.status >= 500 ? 503 : 404) }
  const all = new Uint8Array(await r.arrayBuffer()), v = new DataView(all.buffer)
  if (all.length < 30 || v.getUint32(0, true) !== 0x04034b50) return no(404)
  const from = 30 + v.getUint16(26, true) + v.getUint16(28, true), body = all.subarray(from, from + e.size)
  if (body.length !== e.size) return no(404)
  if (e.method === 0) return new Response(body, { headers })
  return new Response(new Response(body).body!.pipeThrough(new DecompressionStream('deflate-raw')), { headers })
}
