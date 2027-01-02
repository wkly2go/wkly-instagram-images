// 드라이브 화면(늦게 불러옴)에서만 씀 — gdrive/folders.ts 는 첫 화면 묶음에 들어가므로 거기 두지 않음
/**
 * 드라이브 화면에서 새 폴더 · 올리기가 되는 곳인지 (2027-01-02): 올해부터의 연도 묶음(#PROJECT · #WKLY · #RESEARCH) 안.
 * 보관 폴더와 지난 해 묶음 · 그 밖의 자료는 읽기만. names = 맨 위부터 지금 폴더까지의 이름
 */
export function canAddIn(names: string[], year = new Date().getFullYear()): boolean {
  const flat = names.map(n => n.normalize('NFC').trim())
  if (flat.some(n => /^#\d{4}_보관$/.test(n))) return false
  return flat.some(n => Number(/^#(?:PROJECT|ARTERIOR|WKLY|RESEARCH)_(\d{4})$/.exec(n)?.[1] ?? 0) >= year)
}

/** 연도 묶음 · 지난 해 보관 폴더 (왼쪽 목록의 표시) */
export const isGroup = (name: string) => /^#((PROJECT|ARTERIOR|WKLY|RESEARCH)_\d{4}|\d{4}_보관)$/.test(name.normalize('NFC').trim())
