import type { ReactNode } from 'react'

/**
 * 긴 파일 · 폴더 이름의 줄 바꿈 자리 (CLAUDE.md '텍스트 정렬이 가장 중요한 규칙')
 *  '_' · '·' 뒤에서만 줄을 바꿀 수 있게 <wbr> 를 넣음 — '#ARTERIOR_202' / '6' 처럼 숫자 · 낱말 가운데서 끊기지 않게.
 *  '-' · '.' 는 연번(AR2612-01) · 날짜 · 확장자라 그대로 둠.
 */
export function breakName(name: string): ReactNode[] {
  return name.split(/(?<=[_·])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]))
}
/** 메일 주소는 '@' · '.' 뒤에서만 (2026-12-31 · 긴 주소가 칸 밖으로 잘리지 않게) */
export const breakAddr = (addr: string): ReactNode[] => addr.split(/(?<=[@.])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]))
