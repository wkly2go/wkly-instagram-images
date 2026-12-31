// 게시 글에 넣는 팔로워 · 조회수 규칙 (2026-12-27 대표 '콘텐츠 제작에 팔로워와 조회수 늘릴 수 있는 전략을 적용해')
//  - 우리 게시물은 저장 · 공유가 거의 없었음: 저장하거나 보낼 까닭 한 줄과 팔로우할 까닭 한 줄을 해시태그 바로 위에 넣는다
//  - 그 시리즈가 실제로 하는 일만 적음. 과장 · 새 사실 · 숫자를 넣지 말 것 · 이미 적혀 있으면 다시 넣지 않음
import type { Line } from './weekPlan'

export const HANDLE = '@theweekly_magazine'
const WHY: Record<Line, [keep: string, follow: string]> = {
  trend: ['이 흐름을 함께 볼 동료에게 보내 주세요.', '매일 오전 트렌드와 가 볼 공간을 한 편씩 올립니다.'],
  tour: ['저장해 두고 주말에 순서대로 걸어 보세요.', '매주 월요일 성수, 여의도, 홍대 팝업을 정리해 올립니다.'],
  interview: ['팝업을 준비하는 동료에게 보내 주세요.', '매주 브랜드 담당자의 이야기를 싣습니다.'],
  venue: ['장소를 찾는 동료에게 보내 주세요.', '매주 새로 소개할 대관 공간을 올립니다.'],
  howto: ['저장해 두고 다음 팝업을 기획할 때 꺼내 보세요.', '매주 홈페이지에 올린 팝업 아이템을 주제별로 모아 올립니다.'],
  curation: ['같이 갈 사람에게 보내 주세요.', '매주 다녀온 팝업을 골라 올립니다.'],
  route: ['저장해 두고 이번 주말에 이 순서로 걸어 보세요.', '팝업이 모인 지역을 걷는 코스를 매주 금요일에 올립니다.'],
  tips: ['저장해 두고 가기 전에 한 번 더 보세요.', '매주 현장에서 확인한 방법을 올립니다.'],
  spot: ['같이 사진 찍을 사람에게 보내 주세요.', '매주 사진 찍기 좋은 자리를 한 곳씩 올립니다.'],
}
/** 끝난 팝업에는 '가 보세요' 같은 말을 쓰지 않는다 */
const OVER: [string, string] = ['팝업을 준비하는 동료에게 보내 주세요.', WHY.curation[1]]

/** 저장 · 공유할 까닭과 팔로우할 까닭을 출처와 해시태그 앞에 넣은 게시 글. 사람이 이미 적었으면 그대로 */
export function grow(line: Line, caption: string, over = false): string {
  // 인터뷰는 대표가 정한 기존 형식 그대로(2026-12-30). 줄을 더 넣지 않음
  if (!caption.trim() || caption.includes(HANDLE) || (line === 'interview' && caption.startsWith('THE WEEKLY POP-UP NEWS'))) return caption
  const [keep, follow] = over && ['curation', 'tips', 'spot', 'route'].includes(line) ? OVER : WHY[line]
  const add = [/저장해|보내 주세요/.test(caption) ? '' : keep, `${follow} ${HANDLE}`].filter(Boolean).join('\n')
  const rows = caption.trimEnd().split('\n'), at = rows.findIndex(r => /^\s*(출처:|사진 제공|#\S)/.test(r))
  return (at < 0 ? [...rows, '', add] : [...rows.slice(0, at), add, '', ...rows.slice(at)]).join('\n').replace(/\n{3,}/g, '\n\n')
}
