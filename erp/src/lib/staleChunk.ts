// 배포 뒤 예전 화면이 지워진 조각 파일을 부를 때 나는 오류인지 (브라우저마다 글이 다름 · components/ErrorBoundary.tsx)
export const isStaleChunkError = (e: unknown): boolean =>
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading (CSS )?chunk [\w-]+ failed/i.test(
    e instanceof Error ? `${e.name} ${e.message}` : String(e),
  )


// 새 버전으로 다시 열기 (2026-12-24 '새 버전으로 열어도 계속 같은 안내'):
//  배포가 퍼지는 사이 아직 없는 조각 파일을 부르면 서버가 첫 화면(HTML)을 대신 주면서 '1년 보관'을 붙여,
//  브라우저가 그 틀린 답을 계속 꺼내 써서 새로고침해도 안내가 다시 나왔다. 서버 쪽은 public/assets/404.html 이 막고(404 · 보관 안 함),
//  이미 틀린 답을 보관한 컴퓨터는 여기서 지금 버전의 파일 목록(/asset-list.json · vite.config.ts)을 보며 그 파일만 다시 받는다.
//  로그인 정보 · 임시 저장(localStorage 등)은 건드리지 않는다.
const WAIT_MS = 10_000

/** 보관된 답이 그 파일이 맞는지 — 조각 파일 자리에 온 첫 화면(HTML)이나 오류 답이면 틀린 것 */
export const isWrongAsset = (r: { ok: boolean; headers: { get(name: string): string | null } }): boolean =>
  !r.ok || /text\/html/i.test(r.headers.get('content-type') ?? '')

/** 브라우저에 잘못 보관된 조각 파일만 다시 받음 · 다시 받은 수 */
export async function refetchWrongAssets(get: typeof fetch = fetch): Promise<number> {
  const list = await get(`/asset-list.json?t=${Date.now()}`, { cache: 'no-store' })
  const files = (await list.json()) as string[]
  const done = await Promise.all(
    files.map(async f => {
      // 보관된 것만 봄(서버에 묻지 않음) — 없으면 오류나 504 가 오고, 그 파일은 새로고침 때 저절로 받음
      const kept = await get(`/${f}`, { cache: 'only-if-cached', mode: 'same-origin' }).catch(() => null)
      if (!kept || kept.status === 504 || !isWrongAsset(kept)) return 0
      await get(`/${f}`, { cache: 'reload' })
      return 1
    }),
  )
  return done.reduce<number>((a, b) => a + b, 0)
}

/** 사람이 단추를 눌렀을 때만 부름: 잘못 보관된 파일을 고치고 서비스 워커도 새로 확인한 뒤 새로고침 */
export async function openLatest(): Promise<void> {
  const fix = Promise.allSettled([refetchWrongAssets(), navigator.serviceWorker?.getRegistration('/').then(r => r?.update())])
  await Promise.race([fix, new Promise(done => setTimeout(done, WAIT_MS))])
  window.location.reload()
}

/** 서버에 올라간 버전 번호 (못 받으면 null) */
export async function latestId(): Promise<string | null> {
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
    if (!r.ok) return null
    return ((await r.json()) as { id?: string }).id ?? null
  } catch {
    return null
  }
}
