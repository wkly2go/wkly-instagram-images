import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 제작소 알림은 대표에게 보내지 않는다 (2026-12-29 대표 지시)
const sql = readFileSync(new URL('../supabase/migrations/20261229110000_studio_alert_mute.sql', import.meta.url), 'utf8')
const [link, keep] = [...sql.matchAll(/!?~ '(\^[^']+)'/g)].map(m => new RegExp(m[1]))
const muted = (title: string, l: string) => link.test(l) && !keep.test(title)

test('제작소 화면으로 가는 알림만 거른다', () => {
  for (const [t, l] of [['검수 요청: 견본', '/review?id=1'], ['영상 편집 실패', '/ads?tab=video'], ['섭외 답: 견본', '/review?m=outreach'], ['내일까지 올릴 콘텐츠를 확인해 주세요', '/review?s=make']]) assert.ok(muted(t, l), t)
  for (const [t, l] of [['휴가 신청', '/team?view=leave'], ['기한 지난 결제', '/payments?st=late'], ['견본', '/reviews']]) assert.ok(!muted(t, l), t)
})
test('광고비와 대표 승인이 걸린 알림은 남긴다', () => {
  for (const t of ['[광고 집행] 끄지 못한 광고가 있습니다', '광고 집행안 승인을 기다립니다', '광고 승인 요청: 견본', '다음 주 광고 소재를 확인해 주세요']) assert.ok(!muted(t, '/review?s=ads'), t)
})
test('사람 id 를 적지 않고 권한은 건드리지 않는다', () => {
  assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-/.test(sql))
  assert.ok(!/set\s+(reviewers|makers)|\bdrop\b|\bdelete\b/i.test(sql))
})

test('대표 대신 받을 사람에게 한 번만 보낸다', () => {
  const next = readFileSync(new URL('../supabase/migrations/20261229120000_studio_alert_instead.sql', import.meta.url), 'utf8')
  assert.ok(next.includes('not (p.id = any (r.quiet))'), '받지 않는 사람에게 되돌아가지 않음')
  assert.ok(next.includes('not exists (select 1 from public.notifications n'), '같은 알림을 두 번 보내지 않음')
  assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-|\bdrop\b|\bdelete\b/i.test(next))
})
