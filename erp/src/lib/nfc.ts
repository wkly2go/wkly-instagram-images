// 한글 이름 견주기 · 낱말 나눠 찾기 (2026-12-31)
// 맥에서 올린 파일 이름은 한글이 풀어쓴 꼴(NFD)로 저장돼 있어 눈에는 같아도 글자가 다름 → 저장된 값은 그대로 두고 견줄 때만 맞춤
export const nfc = (s: string | null | undefined): string => (s ?? '').normalize('NFC')
/** 견줄 때 쓰는 꼴: 모아쓴 한글 · 소문자 */
export const plain = (s: string | null | undefined): string => nfc(s).toLowerCase()
/** 찾는 글을 띄어쓰기로 나눔 ('오브제 견적' → 오브제 · 견적) */
export const searchWords = (q: string | null | undefined): string[] => [...new Set(plain(q).split(/\s+/).filter(Boolean))]
/** 모든 낱말이 이 칸들(이름 · 경로 · 거래처 …) 어딘가에 있는지 */
export const hasWords = (texts: (string | null | undefined)[], q: string): boolean => {
  const t = texts.map(plain).join('\n')
  return searchWords(q).every(w => t.includes(w))
}

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'
const chosung = (s: string) =>
  [...s].map(c => {
    const code = c.charCodeAt(0) - 0xac00
    return code >= 0 && code < 11172 ? CHO[Math.floor(code / 588)] : c
  }).join('').replace(/\s/g, '')
const isCho = (q: string) => /^[ㄱ-ㅎ\s]+$/.test(q)
const wordIn = (t: string, cho: () => string, w: string) => t.includes(w) || (isCho(w) && cho().includes(w))

/**
 * 통합 검색 점수: 3 그 글로 시작 · 2 글이 그대로 들어 있음 · 1.8 모든 낱말이 이름에 · 1.5 초성 · 1.2 모자란 낱말이 딸린 정보(거래처 · 프로젝트 이름)에 · 0 없음
 * names = 그 줄의 이름들, more = 낱말이 둘 이상일 때만 함께 보는 딸린 정보(이것만으로는 나오지 않음)
 */
export function searchScore(names: (string | null | undefined)[], q: string, more: (string | null | undefined)[] = []): number {
  const list = names.filter(Boolean).map(plain), k = plain(q).trim()
  if (!list.length) return 0
  if (!k) return 1
  if (list.some(t => t.startsWith(k))) return 3
  if (list.some(t => t.includes(k))) return 2
  if (isCho(k) && list.some(t => chosung(t).includes(k.replace(/\s/g, '')))) return 1.5
  const words = searchWords(k)
  if (words.length < 2) return 0
  const own = list.join('\n'), ownCho = () => chosung(own)
  const left = words.filter(w => !wordIn(own, ownCho, w))
  if (!left.length) return 1.8
  if (left.length === words.length) return 0
  const rest = more.map(plain).join('\n'), restCho = () => chosung(rest)
  return left.every(w => wordIn(rest, restCho, w)) ? 1.2 : 0
}

/** PostgREST or() 한 묶음: 낱말 하나가 이 칸들 가운데 어디든(모아쓴 꼴 · 풀어쓴 꼴 모두). % _ \ 는 글자 그대로, 쉼표 · 괄호 · 따옴표는 따옴표 안에 */
export function ilikeOr(cols: string[], word: string): string {
  const like = (w: string) => `%${w.replace(/[\\%_]/g, '\\$&').replace(/\*/g, '_')}%`.replace(/[\\"]/g, '\\$&')
  return [...new Set([word.normalize('NFC'), word.normalize('NFD')])].flatMap(w => cols.map(c => `${c}.ilike."${like(w)}"`)).join(',')
}
