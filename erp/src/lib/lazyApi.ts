// 자료 읽는 코드를 그 화면이 처음 부를 때만 불러옴 (첫 화면 묶음 340KB 한도 · npm run check:bundle)
//  names 에는 그 API 의 함수를 모두 적을 것 — 빠지면 형식 검사에서 걸림

export function lazyApi<T extends object>(load: () => Promise<T>, names: Record<keyof T, 1>): T {
  let api: Promise<T> | null = null
  const get = () => (api ??= load().catch(e => { api = null; throw e }))
  const out: Record<string, unknown> = {}
  for (const n of Object.keys(names)) out[n] = async (...a: unknown[]) => ((await get()) as Record<string, (...x: unknown[]) => unknown>)[n](...a)
  return out as T
}
