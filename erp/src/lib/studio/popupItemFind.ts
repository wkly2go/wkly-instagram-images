// 팝업 아이템 찾기의 쪽 크기와 찾는 말 (서버와 체험 모드, 시험이 같이 씀)
export const FIND_PAGE = 48
/** 찾는 말: 낱말마다 이름 · 설명 · 팝업 어디에든 있어야 함. 검색식에 쓰이는 글자는 뺌 */
export const findWords = (s: string): string[] => s.replace(/[%_,()*\\"':.]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 5)
