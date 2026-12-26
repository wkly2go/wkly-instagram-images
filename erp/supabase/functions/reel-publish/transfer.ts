// 큰 영상 옮기기 (2026-12-26 대표 '인트라넷에서 영상 배포가 안된다 정검해서 고쳐')
//  함수가 쓸 수 있는 메모리는 256MB 뿐이다. 영상을 통째로 받아 두 곳에 보내다 멈춘 적이 있어(96MB · Memory limit exceeded) 조각씩 받아 조각씩 보낸다
//  Buffer: tus 방식 · 요청 하나에 100MB 까지 · 영상 1GB 까지 (developers.buffer.com/guides/hosting-media.html)
type Fetch = typeof fetch
export interface Source { size: number; part(from: number, to: number): Promise<Uint8Array<ArrayBuffer>> }
/** 조각 크기. 유튜브는 256KB 의 배수여야 한다 */
export const PART = 5 * 1024 * 1024
/** 사람에게 그대로 보여 줄 까닭 */
export class TransferError extends Error {}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))

export const blobSource = (b: Blob): Source => ({ size: b.size, part: async (from, to) => new Uint8Array(await b.slice(from, to).arrayBuffer()) })

/** 범위를 정해 읽는 원본. 유튜브와 Buffer 가 같은 조각을 나란히 쓰므로 마지막 두 조각만 기억한다 */
export function rangeSource(size: number, get: (range: string) => Promise<Response>, pause = 1500): Source {
  const kept = new Map<string, Promise<Uint8Array<ArrayBuffer>>>()
  const read = async (from: number, to: number) => {
    let status = 0
    for (let n = 0; n < 3; n++) {
      if (n) await wait(pause * n)
      try {
        const r = await get(`bytes=${from}-${to - 1}`)
        status = r.status
        if (r.status === 206 || (r.status === 200 && from === 0 && to === size)) {
          // 받는 대로 한 자리에 채운다 (arrayBuffer 는 같은 양을 한 번 더 쓴다)
          const b = new Uint8Array(to - from)
          let n = 0
          for await (const c of r.body!) { if (n + c.length <= b.length) b.set(c, n); n += c.length }
          if (n === b.length) return b
        } else {
          await r.body?.cancel()
          if (r.status < 500 && r.status !== 429) break
        }
      } catch { /* 끊기면 다시 */ }
    }
    throw new TransferError(`드라이브에서 원본을 받지 못했습니다${status && status !== 206 ? ` (${status})` : ''}.`)
  }
  return {
    size,
    part(from, to) {
      const k = `${from}-${to}`, had = kept.get(k)
      if (had) return had
      const p = read(from, to)
      kept.set(k, p)
      p.catch(() => kept.delete(k))
      if (kept.size > 2) kept.delete(kept.keys().next().value!)
      return p
    },
  }
}

/** 파일 하나를 Buffer 보관함에. 돌려받은 번호를 채널들이 같이 쓴다 */
export async function toBufferStore(k: string, org: string, name: string, file: Source, f: Fetch = fetch, pause = 2000): Promise<string> {
  const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)))
  const head = { Authorization: `Bearer ${k}`, 'Tus-Resumable': '1.0.0' }, bytes = { 'Content-Type': 'application/offset+octet-stream' }
  const bad = (r: Response) => new TransferError(r.status === 401 || r.status === 403 ? '채널 열쇠에 파일 올리기 권한(assets:write)이 없습니다. 권한을 넣어 새로 만든 열쇠를 등록해 주세요.'
    : r.status === 413 ? '파일이 너무 커서 Buffer 가 받지 않았습니다.' : r.status === 429 ? 'Buffer 에 올리는 횟수가 많았습니다. 몇 분 뒤에 다시 해 주세요.' : `파일을 Buffer 로 보내지 못했습니다 (${r.status}).`)
  const done = async (r: Response) => {
    const b = await r.json().catch(() => ({})) as { id?: string; status?: string }
    if (!b.id) throw new TransferError('Buffer 가 파일 번호를 주지 않았습니다.')
    if (b.status === 'failed') throw new TransferError('Buffer 가 이 파일을 읽지 못했습니다.')
    return b.id
  }
  const whole = file.size <= PART
  const open = await f('https://uploads.buffer.com/uploads', {
    method: 'POST', signal: AbortSignal.timeout(90_000), ...(whole ? { body: await file.part(0, file.size) } : {}),
    headers: { ...head, ...(whole ? bytes : {}), 'Upload-Length': String(file.size), 'Upload-Metadata': `filename ${b64(name)},organizationId ${b64(org)}` },
  }).catch(() => { throw new TransferError('Buffer 에서 답이 오지 않았습니다. 다시 올려 주세요.') })
  if (!open.ok) throw bad(open)
  if (whole) return done(open)
  const place = open.headers.get('location')
  await open.body?.cancel()
  if (!place) throw new TransferError('Buffer 가 올릴 자리를 주지 않았습니다.')
  const to = new URL(place, 'https://uploads.buffer.com/uploads').href
  // 열쇠를 다른 곳에 보내지 않는다
  if (new URL(to).origin !== 'https://uploads.buffer.com') throw new TransferError('Buffer 가 알 수 없는 주소를 주었습니다.')
  let from = 0, fails = 0
  while (from < file.size) {
    const end = Math.min(from + PART, file.size), body = await file.part(from, end)
    let r: Response | null = null
    try { r = await f(to, { method: 'PATCH', headers: { ...head, ...bytes, 'Upload-Offset': String(from) }, body, signal: AbortSignal.timeout(90_000) }) } catch { /* 아래에서 어디까지 갔는지 묻는다 */ }
    if (r?.ok) {
      if (end === file.size) return done(r)
      const at = Number(r.headers.get('upload-offset') ?? NaN)
      await r.body?.cancel()
      from = at > from && at <= end ? at : end
      fails = 0
      continue
    }
    if (r && r.status < 500 && r.status !== 409 && r.status !== 423) throw bad(r)
    await r?.body?.cancel()
    if (++fails > 3) break
    await wait(pause * fails)
    const h = await f(to, { method: 'HEAD', headers: head, signal: AbortSignal.timeout(20_000) }).catch(() => null), at = Number((h?.ok && h.headers.get('upload-offset')) || NaN)
    // 다 갔는데 번호만 못 받았으면 새로 올려야 한다 (아직 게시 전이라 두 번 올라가지 않는다)
    if (at >= file.size) break
    if (at >= 0) from = at
  }
  throw new TransferError('Buffer 로 보내다 끊겼습니다. 다시 올려 주세요.')
}
