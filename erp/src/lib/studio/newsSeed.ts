import { addDays } from '../date.ts'
import type { NewsEvent } from './newsSchedule.ts'

// 체험 전용 예시. 운영에서는 권한을 확인한 편집안에서만 원본을 읽는다.
const template = ['편집 회의', '취재 준비', '현장 취재', '원고 검토', '발행 점검', '주말 취재']

export const newsSeed: NewsEvent[] = Array.from({ length: 13 }, (_, week) =>
  template.slice(0, week % 3 === 2 ? 6 : 5).map((title, day) => {
    const date = addDays('2027-01-04', week * 7 + day)
    return {
      id: 'e438c66b-bb86-4bd2-9c9a-' + String(week * 7 + day).padStart(12, '0'),
      title: `${week + 1}주 ${title}`,
      starts_at: date + 'T01:00:00Z',
      ends_at: date + 'T02:00:00Z',
      location: '', details: '', status: 'tentative' as const, assignee: '', article_id: null,
    }
  }),
).flat()
