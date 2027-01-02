// 화면 오류를 개수로만 모음 (2027-01-02 · DB screen_error_add) — 누구의 화면인지, 적던 글이나 이름은 보내지 않는다
//  같은 오류는 화면을 연 동안 한 번만, 모두 더해 10번까지만 보냄. 보내지 못해도 화면에는 아무 영향이 없음
import { errorSink, type SendError } from './errorSink.ts'

const seen = new Set<string>()
/** 시험에서 처음부터 다시 */
export function bindScreenErrors(fn: SendError | null) { errorSink.send = fn; seen.clear() }

/** 오류 글에서 자료로 보일 수 있는 것을 뺌: 따옴표 속 · 주소 · 숫자. 한글이 든 글은 우리가 만든 안내라 이름이 섞일 수 있어 종류만 남김 */
export function errorNote(error: unknown): string {
  const e = error instanceof Error ? error : null
  const name = (e?.name || 'Error').replace(/[^A-Za-z]/g, '').slice(0, 40) || 'Error'
  const text = (e ? e.message : typeof error === 'string' ? error : '').split('\n')[0]
  if (!text) return name
  if (/[ㄱ-힣]/.test(text)) return `${name}: (안내 글)`
  const safe = text
    .replace(/"[^"]*"|`[^`]*`|“[^”]*”/g, '"…"')
    .replace(/'[^']*'/g, m => (/^'[A-Za-z_$][\w$]{0,30}'$/.test(m) ? m : "'…'"))
    .replace(/\b(?:https?|blob|data|file):\S+/gi, '(주소)')
    .replace(/\S+@\S+/g, '(주소)')
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, '(번호)')
    .replace(/\d+/g, '0')
  return `${name}: ${safe}`.slice(0, 200)
}

export function reportScreenError(area: string, error: unknown, build: string) {
  const { send } = errorSink
  if (!send) return
  const note = errorNote(error), key = `${area}\n${note}`
  if (seen.has(key) || seen.size >= 10) return
  seen.add(key)
  try { void Promise.resolve(send(build, area, note)).catch(() => undefined) } catch { /* 기록은 덤 */ }
}
