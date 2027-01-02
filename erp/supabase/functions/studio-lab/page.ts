// 근거로 든 쪽을 서버가 직접 읽는다 (auto-writer/page.ts 와 같은 방식 · 그 파일은 제작실 코드를 줄줄이 끌어와 따로 둠)
//  공개된 https 이름 주소만. 옮겨 가는 주소도 매번 다시 확인한다
export function safe(raw: string): string {
  const u = new URL(raw), h = u.hostname.toLowerCase()
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(h) || /\.(local|internal|localhost|home|lan)$/.test(h)) throw new Error('열 수 없는 주소')
  return u.href
}
const plain = (html: string) => html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')
/** 글자만 남김: 따옴표 모양 · 빈칸 · 기호가 달라도 같은 문장으로 본다 */
const squash = (s: string) => s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, ' ').normalize('NFKC').toLowerCase().replace(/[^0-9a-z가-힣]/g, '')
export const quoted = (quote: string, text: string) => { const q = squash(quote); return q.length >= 12 && squash(text).includes(q) }
const PAGE_MAX = 3_000_000
/** 읽지 못하면 빈 글 */
export async function page(url: string): Promise<string> {
  let at = safe(url)
  for (let i = 0; i < 4; i++) {
    const r = await fetch(at, { redirect: 'manual', headers: { Accept: 'text/html', 'Accept-Language': 'en,ko;q=0.8', 'User-Agent': 'Mozilla/5.0 (compatible; source-check)' }, signal: AbortSignal.timeout(12_000) })
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null
    if (to) { await r.body?.cancel(); at = safe(new URL(to, at).href); continue }
    if (!r.ok || !r.body || !/text\/html|xhtml/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return '' }
    const parts: Uint8Array[] = []
    let size = 0
    for await (const c of r.body) { parts.push(c); if ((size += c.length) > PAGE_MAX) break }
    const all = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer()), set = /charset=["']?([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? 'utf-8'
    try { return plain(new TextDecoder(set).decode(all)) } catch { return plain(new TextDecoder().decode(all)) }
  }
  return ''
}
