// 근거로 든 쪽을 서버가 직접 읽는다 (원고 자동 작성 auto-writer · 댓글 답글 comment-reply 가 같이 씀)
//  공개된 https 주소만, 옮겨 가는 주소도 매번 다시 확인한다
import { safeUrl } from '../connect/mcp.ts'
import { plain } from './rules.ts'

const PAGE_MAX = 3_000_000
/** 읽지 못하면 빈 글 */
export async function page(url: string): Promise<string> {
  let at = safeUrl(url)
  for (let i = 0; i < 4; i++) {
    const r = await fetch(at, { redirect: 'manual', headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (compatible; source-check)' }, signal: AbortSignal.timeout(12_000) })
    const to = r.status >= 300 && r.status < 400 ? r.headers.get('location') : null
    if (to) { await r.body?.cancel(); at = safeUrl(new URL(to, at).href); continue }
    if (!r.ok || !r.body || !/text\/html|xhtml/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return '' }
    const parts: Uint8Array[] = []
    let size = 0
    for await (const c of r.body) { parts.push(c); if ((size += c.length) > PAGE_MAX) break }
    const all = new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer()), head = new TextDecoder().decode(all.slice(0, 2000))
    const set = /charset=["']?([\w-]+)/i.exec(`${r.headers.get('content-type')} ${head}`)?.[1] ?? 'utf-8'
    try { return plain(new TextDecoder(set).decode(all)) } catch { return plain(new TextDecoder().decode(all)) }
  }
  return ''
}
