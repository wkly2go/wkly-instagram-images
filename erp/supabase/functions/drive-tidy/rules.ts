// 내 드라이브 맨 위에 무엇을 남길지 (2027-01-02 대표 '구글 드라이브에 이 폴더만 남겨두고 나머지는 보관폴더로 이동시켜') — 시험 tests/drive-tidy.test.ts
import { isYearGroup } from '../gdrive/folders.ts'

export type F = { id: string; name: string; mimeType: string; createdTime?: string }
export const FOLDER = 'application/vnd.google-apps.folder'
export const TIDY_NAME = '자료정리'

/** 나머지를 모으는 '#연도_보관' — 최근 해부터. 첫째가 새로 넣는 곳이고, 해가 바뀐 뒤에는 '자료정리'가 앞 해의 폴더에 있을 수 있음 */
export const archivesOf = <T extends F>(items: T[]): T[] =>
  items.filter(f => f.mimeType === FOLDER && /^#\d{4}_보관$/.test(f.name.normalize('NFC').trim())).sort((a, b) => b.name.localeCompare(a.name))

/**
 * 맨 위의 한 항목을 어디로: 'stay' 그대로 · 'box' 보관 폴더로(전부터 쓰던 폴더) · 'tidy' 자료정리로(새로 생긴 것)
 *  - 남기는 것은 연도 묶음과 보관 폴더뿐. 맥이 만드는 숨김 파일('.…')은 다시 생기므로 두고, 만든 지 2분이 안 된 것은 올라가는 중일 수 있어 기다림
 */
export function whereTo(f: F, o: { known: ReadonlySet<string>; now: number; linked: (id: string) => boolean }): 'stay' | 'box' | 'tidy' {
  const name = f.name.normalize('NFC').trim()
  if (name.startsWith('.') || (f.mimeType === FOLDER && isYearGroup(name)) || o.linked(f.id)) return 'stay'
  if (f.createdTime && Date.parse(f.createdTime) > o.now - 2 * 60_000) return 'stay'
  return f.mimeType === FOLDER && (o.known.has(f.id) || name === TIDY_NAME) ? 'box' : 'tidy'
}
