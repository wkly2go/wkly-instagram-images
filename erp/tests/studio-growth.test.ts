import assert from 'node:assert/strict'
import { test } from 'node:test'
import { grow, HANDLE } from '../src/lib/studio/growth.ts'
import { WEEK } from '../src/lib/studio/weekPlan.ts'
import { areaTag, bodyFor, draftPost } from '../src/lib/reelPublish.ts'
import { dated, seriesText } from '../supabase/functions/video-worker/reel.ts'

test('게시 글에는 저장이나 공유할 까닭과 팔로우할 까닭이 출처와 해시태그 앞에 한 번씩 들어간다', () => {
  for (const line of new Set(WEEK.map(w => w.line))) {
    const t = grow(line, '첫 줄\n둘째 줄\n\n출처: 시험일보(2026-12-01)\n#하나 #둘')
    assert.match(t, /저장해|보내 주세요/)
    assert.ok(t.indexOf(HANDLE) < t.indexOf('출처:') && t.indexOf('출처:') < t.indexOf('#하나'), line)
    assert.equal(grow(line, t), t)
    assert.doesNotMatch(t, /\n{3}|!/)
  }
})
test('사람이 적어 둔 까닭은 겹치지 않고, 빈 글은 비워 두고, 끝난 팝업에는 가 보라고 하지 않는다', () => {
  assert.equal(grow('curation', '볼 것\n친구에게 보내 주세요.\n#a').match(/보내 주세요/g)!.length, 1)
  assert.equal(grow('curation', ''), '')
  assert.doesNotMatch(grow('curation', '볼 것\n#a', true), /같이 갈/)
})
test('해시태그는 글에 나온 동네만, 다섯 개까지', () => {
  assert.equal(areaTag('성수에서 27일까지'), '성수팝업')
  assert.equal(areaTag('어딘가에서'), '')
  const d = draftPost({ series: 'curation', blocks: [{ role: 'open', say: '잠실에 시험 팝업이 열렸습니다.' }, { role: 'brand', label: '시험' }, { role: 'close', say: '무엇이 궁금하세요?' }] }, '시험')
  assert.match(d.caption, /#잠실팝업/)
  assert.equal(bodyFor('instagram', grow('curation', d.caption)).match(/#/g)!.length, 5)
})
test('올리는 날에 따라 틀리는 기간 말은 다시 쓰게 한다', () => {
  const say = (s: string) => dated({ blocks: [{ role: 'space', say: s }] })
  for (const s of ['오늘이 마지막 날입니다.', '내일까지만 열려요.', '이번 주말까지 볼 수 있어요.', '이번 주에 끝나요.']) assert.notEqual(say(s), '', s)
  for (const s of ['12월 27일까지 열려요.', '오늘은 성수에 왔어요.', '매일 밤 10시까지 열립니다.']) assert.equal(say(s), '', s)
  assert.match(seriesText('tips'), /저장해 두면/)
})
