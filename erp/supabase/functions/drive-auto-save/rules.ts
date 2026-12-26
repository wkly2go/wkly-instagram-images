// 인터뷰 자료 · 위클리 보드 사진을 드라이브 어디에 어떤 이름으로 둘지 (시험 tests/interview-drive.test.ts)
export interface Row { id: string; path: string; name: string; mime: string | null; brand: string | null; created_at: string; tries: number }
export const clean = (s: string, n: number) => s.normalize('NFC').replace(/[\\/:*?"<>|\r\n\t]+/g, '·').replace(/\s+/g, ' ').trim().slice(0, n)
/** 회사 자료실 (인트라넷) / 더위클리 / 자료 / 인터뷰 자료 / <브랜드> */
export const placeOf = (r: Pick<Row, 'brand'>) => ['더위클리', '자료', '인터뷰 자료', clean(r.brand ?? '', 60) || '브랜드 미정']
const dayOf = (at: string) => new Date(Date.parse(at) + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, '')
/** 앞에 받은 날(한국 시각) — 확장자는 길이를 줄여도 남긴다 */
export function nameOf(r: Pick<Row, 'name' | 'created_at'>) {
  const m = /^(.*?)(\.[A-Za-z0-9]{1,8})?$/s.exec(r.name.trim())!
  return `${dayOf(r.created_at)}_${clean(m[1], 120) || '파일'}${m[2] ?? ''}`
}

export interface BoardRow { path: string; key: string; board_id: string; project_id: string; title: string | null; drive_url: string | null; mime: string | null; created_at: string; tries: number }
export const folderKey = (name: string) => name.normalize('NFC').replace(/\s+/g, '').toLowerCase()
export const rootOf = (url: string | null) => url?.match(/\/folders\/([A-Za-z0-9_-]{10,})/)?.[1] ?? null
/** <프로젝트 폴더> / 01.협의자료 / 위클리 보드 / <보드 이름> — 현장 사진 폴더에는 넣지 않는다 */
export const boardPlaceOf = (r: Pick<BoardRow, 'title'>) => ['01.협의자료', '위클리 보드', clean(r.title ?? '', 60) || '제목 없음']
/** 보드에는 사진 이름이 남지 않으므로 날짜 + 사진 표시 앞 8자 */
export const boardNameOf = (r: Pick<BoardRow, 'path' | 'key' | 'created_at'>) => `${dayOf(r.created_at)}_보드 사진_${r.key.split('/')[1].slice(0, 8)}.${r.path.split('.').pop()}`
