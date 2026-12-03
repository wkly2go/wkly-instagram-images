/** Share only in-flight requests for JSON data; give each caller its own mutable result. */
export function createPendingReads() {
  const pending = new Map<string, Promise<unknown>>()
  let scope: string | null = null
  let authRevision = 0
  return {
    setScope(next: string | null) {
      if (scope === next) return
      scope = next
      authRevision++
      pending.clear()
    },
    clear() { pending.clear() },
    run<T>(key: string, load: () => Promise<T>): Promise<T> {
      const revision = authRevision
      const forCaller = (request: Promise<unknown>) => request.then(value => {
        if (revision !== authRevision) throw new Error('로그인 상태가 변경되었습니다. 다시 불러와 주세요.')
        return structuredClone(value as T)
      })
      const existing = scope ? pending.get(key) : undefined
      if (existing) return forCaller(existing)
      const request = Promise.resolve().then(load).then(value => {
        if (revision !== authRevision) throw new Error('로그인 상태가 변경되었습니다. 다시 불러와 주세요.')
        return value
      }).finally(() => {
        if (pending.get(key) === request) pending.delete(key)
      })
      if (scope) pending.set(key, request)
      // Consumers may sort arrays or edit nested drafts; sharing those objects would leak edits.
      return forCaller(request)
    },
  }
}

/**
 * 같은 순간에 몰린 호출만 한 요청으로 묶는 열쇠 (2026-12-03 채팅방 요약이 한 화면에서 여러 번 불리던 것)
 *  - 첫 호출 뒤 windowMs 안에 온 호출은 같은 열쇠 → 진행 중 요청을 함께 씀
 *  - 그 뒤 호출은 새 열쇠 → 새로 불러옴 (새 메시지 뒤 오래된 응답을 돌려쓰지 않음)
 */
export function createBurstKey(prefix: string, windowMs = 150, now: () => number = () => Date.now()) {
  let startedAt = -Infinity
  let n = 0
  return () => {
    const t = now()
    if (t - startedAt > windowMs) {
      startedAt = t
      n++
    }
    return `${prefix}:${n}`
  }
}
