// 금액 입력 칸 — 숫자만 받고 콤마는 저절로 (2026-12-13 대표 지시 '금액 관련 내용은 텍스트 사용하지 말고 숫자만 · 콤마는 자동으로')
//  값을 state 로 다루지 않는 칸(defaultValue + onBlur 저장)에 onInput 으로 붙여 씀. 커서는 오른쪽 숫자 개수를 지켜 제자리에 둠.

/** 글자에서 숫자만 남겨 콤마를 붙임 · 맨 앞 '-' 는 allowMinus 일 때만 남김 · caret = 고친 뒤 커서 자리 */
export function commaFormat(raw: string, caret: number = raw.length, allowMinus = false): { text: string; caret: number } {
  const minus = allowMinus && /^\s*[-−]/.test(raw) ? '-' : ''
  const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
  const body = digits ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''
  const text = minus + body
  const right = raw.slice(Math.max(0, Math.min(caret, raw.length))).replace(/\D/g, '').length
  let pos = text.length
  for (let seen = 0; pos > minus.length && seen < right; ) if (/\d/.test(text[--pos])) seen++
  // 숫자 바로 앞의 콤마 뒤에 서지 않게 (예: '1,|234' → '1|,234' 가 아니라 숫자 앞)
  return { text, caret: right === 0 ? text.length : pos }
}

/** <input onInput={commaInput}> — 치는 대로 콤마 */
export function commaInput(e: { currentTarget: HTMLInputElement }) {
  const el = e.currentTarget
  const next = commaFormat(el.value, el.selectionStart ?? el.value.length, el.dataset.minus === '1')
  if (next.text === el.value) return
  el.value = next.text
  try {
    el.setSelectionRange(next.caret, next.caret)
  } catch {
    /* 커서를 못 옮기는 입력 종류면 그대로 */
  }
}
