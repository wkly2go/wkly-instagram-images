// 고치면 1초 뒤 저절로 저장. 그사이 남이 고쳤으면 덮지 않고 멈춤 (인터뷰 기사 · 뉴스레터와 같은 방식)
import { useCallback, useEffect, useRef, useState } from 'react'
import { friendlyError } from '../../lib/api'

export type Saved = '저장됨' | '저장 중' | '저장 전' | '겹침' | '실패' | '시작 전'
export function useAutosave<T>(start: { doc: T; revision: number }, save: (revision: number, doc: T) => Promise<number>, onError: (msg: string) => void) {
  const [doc, setDocState] = useState(start.doc)
  const [saved, setSaved] = useState<Saved>(start.revision ? '저장됨' : '시작 전')
  const now = useRef(start), dirty = useRef(false), stuck = useRef(false), going = useRef<Promise<boolean> | null>(null), timer = useRef(0)
  const calls = useRef({ save, onError })
  useEffect(() => { calls.current = { save, onError } })
  /** 아직 저장하지 않은 것을 바로 저장. 다 저장했으면 true */
  const flush = useCallback((): Promise<boolean> => {
    window.clearTimeout(timer.current)
    going.current ??= (async () => {
      await Promise.resolve()
      try {
        while (dirty.current && !stuck.current) {
          dirty.current = false
          setSaved('저장 중')
          const revision = await calls.current.save(now.current.revision, now.current.doc)
          now.current = { ...now.current, revision }
        }
        if (!stuck.current) setSaved(now.current.revision ? '저장됨' : '시작 전')
        return !stuck.current
      } catch (e) {
        dirty.current = true
        const msg = friendlyError(e)
        if (msg.includes('그사이 다른 사람이')) { stuck.current = true; setSaved('겹침') } else { setSaved('실패'); calls.current.onError(msg) }
        return false
      } finally { going.current = null }
    })()
    return going.current
  }, [])
  const setDoc = useCallback((fn: (d: T) => T) => {
    now.current = { ...now.current, doc: fn(now.current.doc) }
    setDocState(now.current.doc)
    dirty.current = true
    if (!stuck.current) setSaved('저장 전')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void flush(), 1000)
  }, [flush])
  /** 한 번도 저장하지 않은 글도 저장 */
  const settle = useCallback(() => { if (!now.current.revision) dirty.current = true; return flush() }, [flush])
  const drop = useCallback(() => { window.clearTimeout(timer.current); dirty.current = false }, [])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty.current) { void flush(); e.preventDefault() } }
    window.addEventListener('beforeunload', warn)
    return () => { window.removeEventListener('beforeunload', warn); if (dirty.current) void flush() }
  }, [flush])
  return { doc, setDoc, saved, flush, settle, drop, latest: () => now.current.doc }
}
