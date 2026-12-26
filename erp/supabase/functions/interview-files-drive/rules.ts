// 인터뷰 자료를 드라이브 어디에 어떤 이름으로 둘지 (시험 tests/interview-drive.test.ts)
export interface Row { id: string; path: string; name: string; mime: string | null; brand: string | null; created_at: string; tries: number }
export const clean = (s: string, n: number) => s.normalize('NFC').replace(/[\\/:*?"<>|\r\n\t]+/g, '·').replace(/\s+/g, ' ').trim().slice(0, n)
/** 회사 자료실 (인트라넷) / 더위클리 / 자료 / 인터뷰 자료 / <브랜드> */
export const placeOf = (r: Pick<Row, 'brand'>) => ['더위클리', '자료', '인터뷰 자료', clean(r.brand ?? '', 60) || '브랜드 미정']
/** 앞에 받은 날(한국 시각) — 확장자는 길이를 줄여도 남긴다 */
export function nameOf(r: Pick<Row, 'name' | 'created_at'>) {
  const d = new Date(Date.parse(r.created_at) + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '')
  const m = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/s.exec(r.name.trim())!
  return `${d}_${clean(m[1], 120) || '파일'}${m[2] ?? ''}`
}
