/** VAT handling for payment stage cards (CEO 2026-11-19 '부가세 포함일 경우 -10%' → 2026-11-30 '부가세 별도일때 자동 계산').
 *  Stored values never change meaning: amount = money actually exchanged (VAT included), vat = VAT inside it.
 *  The mode only decides how the typed number is read and what the amount box shows. */
export type VatMode = '포함' | '별도' | '없음'
export const VAT_MODES: { mode: VatMode; label: string }[] = [
  { mode: '포함', label: '부가세 포함' },
  { mode: '별도', label: '부가세 별도 +10%' },
  { mode: '없음', label: '부가세 없음' },
]

/** typed number under a mode → stored amount (total) and vat */
export function vatFromInput(typed: number, mode: VatMode): { amount: number; vat: number } {
  if (!typed) return { amount: 0, vat: 0 }
  if (mode === '별도') {
    const amount = Math.round(typed * 1.1)
    return { amount, vat: amount - typed }
  }
  if (mode === '포함') return { amount: typed, vat: typed - Math.round(typed / 1.1) }
  return { amount: typed, vat: 0 }
}

/** number the amount box shows: supply price in 별도 mode, total otherwise */
export const vatInputValue = (amount: number, vat: number, mode: VatMode) => (mode === '별도' ? amount - vat : amount)

/** switch the mode of a saved payment */
export function vatSwitch(amount: number, vat: number, from: VatMode, to: VatMode): { amount: number; vat: number } {
  if (from === to) return { amount, vat }
  if (to === '없음') return { amount: from === '별도' ? amount - vat : amount, vat: 0 }
  if (vat > 0) return { amount, vat } // 포함 ↔ 별도: same money, only the display changes
  return vatFromInput(amount, to) // from 없음: 포함 splits the total, 별도 adds 10% on top
}

/** mode to show for a saved payment: data decides VAT or not, the remembered pick decides 포함 vs 별도 */
export const vatModeOf = (vat: number, picked?: VatMode): VatMode => (vat > 0 ? (picked === '별도' ? '별도' : '포함') : '없음')

const KEY = 'wkly-vat-mode'
export function loadVatModes(): Record<string, VatMode> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, VatMode>
  } catch {
    return {}
  }
}
export function saveVatMode(id: string, mode: VatMode) {
  try {
    const m = loadVatModes()
    m[id] = mode
    const keys = Object.keys(m)
    for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete m[k]
    localStorage.setItem(KEY, JSON.stringify(m))
  } catch {
    /* storage may be unavailable */
  }
}
