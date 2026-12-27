// 올리는 PC 에서 도는 일: 줄 선 글을 하나 받아 → 사진을 JPG 로 → 확장 프로그램에 넘기고 → 결과를 적음 (화면 pages/HomePost.tsx · 확장 public/home-ext)
import type { Api } from '../api'
import type { ReviewFile } from '../contentReview'

interface Back { wkly: string; n: string; ok: boolean; sure?: boolean; error?: string; version?: string; url?: string; image?: string }
function call(body: { type: 'hello' } | { type: 'post'; job: unknown }, ms: number): Promise<Back | null> {
  const n = crypto.randomUUID()
  return new Promise(done => {
    const end = (v: Back | null) => { clearTimeout(t); window.removeEventListener('message', on); done(v) }
    const on = (e: MessageEvent) => { if (e.source === window && e.origin === location.origin && e.data?.wkly === 'home-post-back' && e.data.n === n) end(e.data as Back) }
    const t = window.setTimeout(() => end(null), ms)
    window.addEventListener('message', on)
    window.postMessage({ wkly: 'home-post', n, ...body }, location.origin)
  })
}
export const extVersion = async () => (await call({ type: 'hello' }, 2000))?.version ?? ''

/** 가로 1600 까지 줄인 JPG. 홈페이지 글쓰기가 WebP 를 받지 않음 */
async function jpeg(url: string): Promise<string> {
  const r = await fetch(url)
  if (!r.ok) throw new Error('사진을 받지 못했습니다.')
  const b = await createImageBitmap(await r.blob()), k = Math.min(1, 1600 / b.width), c = document.createElement('canvas')
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k)
  const x = c.getContext('2d')!
  x.fillStyle = 'white'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close()
  return c.toDataURL('image/jpeg', 0.9)
}
const again = async (f: () => Promise<void>) => { for (let i = 0; ; i++) { try { return await f() } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 3000)) } } }

/** 한 번 돌기. 올린 글의 제목이나 까닭을 돌려줌 (할 것이 없으면 null) */
export async function runOnce(api: Api, version: string): Promise<{ title: string; url: string | null; error: string | null } | null> {
  const job = await api.claimHomePost(version)
  if (!job) return null
  let photos: string[]
  try { photos = await Promise.all(job.photos.map(async path => jpeg(await api.reviewFileUrl({ path } as ReviewFile)))) }
  catch (e) { const error = e instanceof Error ? e.message : '사진을 받지 못했습니다.'; await api.failHomePost(job.id, error, true); return { title: job.title, url: null, error } }
  // 답이 없으면 올라갔는지 모르니 '확인 필요'로
  const r = await call({ type: 'post', job: { ...job, photos } }, 280_000)
  if (r?.ok && r.url) { const url = r.url; await again(() => api.doneHomePost(job.id, url, r.image ?? null)); return { title: job.title, url, error: null } }
  const error = r?.error ?? '확장 프로그램이 답하지 않았습니다. 홈페이지에 올라갔는지 확인해 주세요.'
  await again(() => api.failHomePost(job.id, error.slice(0, 300), r?.sure === true))
  return { title: job.title, url: null, error }
}

export async function extZip(): Promise<Blob> {
  const { zipSync } = await import('fflate')
  const names = ['manifest.json', 'background.js', 'bridge.js']
  const files = await Promise.all(names.map(async n => { const r = await fetch(`/home-ext/${n}`); if (!r.ok) throw new Error('확장 프로그램을 받지 못했습니다.'); return [`wkly-home/${n}`, new Uint8Array(await r.arrayBuffer())] as const }))
  return new Blob([zipSync(Object.fromEntries(files)) as Uint8Array<ArrayBuffer>], { type: 'application/zip' })
}
