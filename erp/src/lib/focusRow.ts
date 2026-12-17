// 알림 링크(?leave= · ?plan= · ?checkin=)가 가리키는 그 한 건으로 내려가기.
// 같은 목록이 휴대폰용 · PC용으로 두 번 그려질 수 있어 화면에 보이는 것을 고른다.
export function scrollToFocus(key: string, id: string): boolean {
  if (typeof document === 'undefined') return false
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-focus="${key}:${CSS.escape(id)}"]`))
  const el = all.find(e => e.offsetParent !== null) ?? all[0]
  if (!el) return false
  el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  return true
}
