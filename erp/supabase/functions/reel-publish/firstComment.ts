// 게시 직후 첫 댓글 (표 first_comments). 우리 계정의 게시물에만, 한 번만 단다
//  - 어느 게시물인지는 올린 주소의 번호가 우리 계정 목록에 있을 때만 정해진다 (남의 게시물에는 달 수 없음)
//  - 답을 못 받았거나 달린 것이 목록에 안 보이면 '확인 필요'. 저절로 다시 달지 않는다
//  - 열쇠와 댓글 글은 기록에 남기지 않는다
export const GRAPH = 'https://graph.instagram.com/v21.0'
export interface Claimed { review: string; body: string; url: string; at: string }
export interface Result { status: '대기' | '달림' | '실패' | '확인 필요'; id?: string; error?: string }
export const codeOf = (url: string) => /instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels)\/([\w-]+)/.exec(url)?.[1] ?? null
const LOOK = '인스타그램에서 댓글이 있는지 봐 주세요. 없으면 다시 저장하면 한 번 더 답니다.'
const why = (status: number, code?: number) => (status === 401 || code === 190 ? '인스타그램 연결이 끝났습니다. 외부 연결에서 다시 연결해 주세요.' : code === 10 || code === 200 ? '인스타그램 댓글 권한이 없습니다. 외부 연결에서 다시 연결해 주세요.' : `인스타그램이 댓글을 받지 않았습니다 (${code ?? status}). 해시태그 수를 줄이거나 직접 달아 주세요.`)

export async function putFirstComment(c: Claimed, token: string | null, call: typeof fetch = fetch, now = Date.now()): Promise<Result> {
  if (!token) return { status: '실패', error: '인스타그램을 아직 연결하지 않았습니다.' }
  const head = { Authorization: `Bearer ${token}` }, code = codeOf(c.url)
  if (!code) return { status: '실패', error: '게시물 주소를 알아볼 수 없습니다.' }
  // 막 올린 것은 목록에 늦게 나올 수 있어 30분까지는 다음 차례에 다시 찾는다 (아직 아무것도 달지 않았음)
  const later = (error: string): Result => (now - Date.parse(c.at) < 30 * 60_000 ? { status: '대기' } : { status: '실패', error })
  let media: string | undefined
  try {
    const r = await call(`${GRAPH}/me/media?limit=50&fields=id,permalink`, { headers: head, signal: AbortSignal.timeout(25_000), redirect: 'error' })
    const b = await r.json().catch(() => ({})) as { data?: { id: string; permalink?: string }[]; error?: { code?: number } }
    if (!r.ok || b.error) return r.status >= 500 ? later('인스타그램이 답하지 않아 게시물을 찾지 못했습니다.') : { status: '실패', error: why(r.status, b.error?.code) }
    media = b.data?.find(m => codeOf(m.permalink ?? '') === code)?.id
  } catch { return later('인스타그램이 답하지 않아 게시물을 찾지 못했습니다.') }
  if (!media) return later('우리 계정에서 이 게시물을 찾지 못했습니다.')

  let id: string | undefined
  try {
    const r = await call(`${GRAPH}/${encodeURIComponent(media)}/comments`, { method: 'POST', headers: { ...head, 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ message: c.body }), signal: AbortSignal.timeout(25_000), redirect: 'error' })
    const b = await r.json().catch(() => null) as { id?: string; error?: { code?: number } } | null
    if (b?.error && r.status < 500) return { status: '실패', error: why(r.status, b.error.code) }
    id = b?.id
  } catch { /* 달렸는지 모름 → 아래에서 목록을 본다 */ }
  // 받았다고 해도 해시태그가 많으면 보이지 않을 수 있어 실제로 있는지 한 번 본다
  try {
    const r = await call(`${GRAPH}/${encodeURIComponent(media)}/comments?limit=50&fields=id,text`, { headers: head, signal: AbortSignal.timeout(25_000), redirect: 'error' })
    const b = await r.json() as { data?: { id: string; text?: string }[] }
    const got = b.data?.find(x => (id ? x.id === id : x.text?.trim() === c.body.trim()))
    if (got) return { status: '달림', id: got.id }
  } catch { /* 못 봤으면 확인 필요 */ }
  return { status: '확인 필요', ...(id ? { id } : {}), error: `${id ? '댓글을 보냈지만 게시물에 보이지 않습니다.' : '댓글이 달렸는지 알 수 없습니다.'} ${LOOK}` }
}
