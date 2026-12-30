import test from 'node:test'
import assert from 'node:assert/strict'
import type { Review, ReviewFile } from '../src/lib/contentReview.ts'
import { IMAGE_MAX, PUBLISH_MAX } from '../src/lib/reelPublish.ts'
import {
  emptyBrief, exactVersion, localTime, newCopy, perThousand, submission, toInstant, usable, visitFact,
  type Article, type Draft,
} from '../src/lib/studio/newsDesk.ts'
import type { Visit } from '../src/lib/studio/newsField.ts'
import { emptyStory, type StoryDoc } from '../src/lib/studio/story.ts'
import type { StoryRow } from '../src/lib/studio/storyApi.ts'

const now = '2027-05-04T07:30:00Z', today = '2027-05-04'
function file(id: string, sort: number, mime = 'image/jpeg', version = 2): ReviewFile {
  return { id, name: id, mime, sort, version, size: 5000, path: id, drive_file_id: null }
}
function fixture() {
  const doc: StoryDoc = {
    ...emptyStory(), title: '예시 팝업의 입장 안내가 바뀐 날', region: '서울', writer: '현장 취재팀',
    lead: '서울의 예시 전시장이 4일부터 입장 안내를 1층으로 옮겼다.', facts: '운영 시간: 오전 10시부터 오후 5시까지',
    cover: { from: 'studio', id: 'cover', cap: '입구 전경' },
    parts: [
      { h: '첫 안내 표지', body: '실내에 있던 안내판을 입구에서도 볼 수 있다.', steps: '',
        photo: { from: 'studio', id: 'door', cap: '1층 안내판' } },
      { h: '입장 시간 확인', body: '방문 전 운영 시각과 입장 마감 여부를 함께 확인해야 한다.', steps: '', photo: null },
    ],
    sources: '공식 안내 https://example.org/info', see: '입구에서 표지판까지 이동하는 동안 대기 동선을 살필 수 있다.',
    key: [{ text: '입장 안내는 1층에 있다.', asof: today, from: '현장 취재팀', url: '' }],
  }
  const home: Review = {
    id: 'homepage', title: doc.title, caption: '', status: '검수 대기', kind: '홈페이지', version: 2,
    created_at: now, updated_at: now, created_by: 'writer', drive_folder_id: null, posted_at: null, posted_url: null,
    files: [file('door', 2), file('old', 0, 'image/jpeg', 1), file('cover', 1), file('cover-wide', 0)], notes: [],
  }
  const reel: Review = { ...home, id: 'video', kind: '릴스', status: '승인', files: [file('clip', 0, 'video/mp4')] }
  const story: StoryRow = { id: 'story', revision: 3, updated_at: now, publish_on: null, doc, home_doc: structuredClone(doc), home_review_id: home.id }
  const draft: Draft = {
    brief: { ...emptyBrief, facts: true, privacy: true, reply: true, rights: true, credit: '현장 취재팀', relation: 'none',
      evidence: '검토 자료 2027-05-04', memo: '내부 기록' },
    publish_at: '2027-05-04T15:00:00.000Z', rights_until: '2027-05-05', visits: [],
    social: [newCopy('instagram', doc, reel), newCopy('youtube', doc, reel), newCopy('tiktok', doc, reel)],
  }
  const reviews = [home, reel]
  const submit = () => submission(draft, story, reviews, today)
  const article = (): Article => ({
    ...submit(), id: 'a', title: doc.title, revision: 2, story_id: story.id, updated_at: now, created_by: 'writer', updated_by: 'writer',
    status: 'review', approved_by: null, approved_at: null,
  })
  return { doc, home, reel, reviews, draft, story, submit, article }
}

test('검수함의 최신 판본에서 대표 가로·원본·단락 사진을 순서대로 연결한다', () => {
  const { submit, doc, draft } = fixture()
  const data = submit()
  assert.equal(data.home_version, 2)
  assert.equal(data.home_review_id, 'homepage')
  assert.deepEqual(data.home_post?.photos, ['cover-wide', 'cover', 'door'])
  assert.equal(data.home_post?.board, 'feature')
  assert.equal(data.home_post?.source_id, 'story')
  assert.deepEqual(data.home_post?.html.match(/\[\[사진 \d+\]\]/g), ['[[사진 1]]', '[[사진 2]]', '[[사진 3]]'])
  assert.deepEqual(data.social.map(c => c.service), ['instagram', 'youtube', 'tiktok'])
  assert.match(data.social[0].body, /원문 \{\{url\}\}/)
  assert.doesNotMatch(JSON.stringify([data.social, data.home_post]), /검토 자료|내부 기록/)
  doc.title = '수정된 제목'
  draft.brief.credit = '수정된 출처'
  assert.notEqual(data.story_doc?.title, doc.title)
  assert.notEqual(data.brief.credit, draft.brief.credit)
})

test('다른 판본·누락·영상·중복 사진과 사용 기한이 지난 원고는 검수 요청을 막는다', () => {
  const { submit, home, doc, draft } = fixture()
  const files = home.files
  for (const replace of [files.slice(1), [...files, file('extra', 3)], [file('video', 2, 'video/mp4'), ...files.slice(1)],
    [file('cover', 2), ...files.slice(1)]]) {
    home.files = replace
    assert.throws(submit, /사진/)
  }
  home.files = files
  for (const expiry of ['2027-05-04', '2027-05-00', '2028-02-30']) {
    draft.rights_until = expiry
    assert.throws(submit, /사용 기한/)
  }
  draft.rights_until = null
  assert.doesNotThrow(submit)
  draft.publish_at = 'invalid'
  assert.throws(submit, /발행 시각/)
  doc.lead += ' 검수 전 새 문장'
  assert.throws(submit, /최신 원고/)
})

test('공시는 기사와 모든 채널의 첫머리에 있어야 하며 확인 사항도 빠짐없이 검사한다', () => {
  const { submit, doc, draft, story, reel } = fixture()
  const notice = '이 기사는 제작비를 지원받은 광고입니다.'
  draft.brief.relation = 'ad'
  draft.brief.disclosure = notice
  assert.throws(submit, /첫 문단/)
  doc.lead = notice + ' ' + doc.lead
  story.home_doc = structuredClone(doc)
  assert.throws(submit, /채널별 문구/)
  draft.social = [newCopy('instagram', doc, reel)]
  assert.doesNotThrow(submit)
  for (const key of ['facts', 'privacy', 'rights', 'reply'] as const) {
    draft.brief[key] = false
    assert.throws(submit, /확인 사항/)
    draft.brief[key] = true
  }
})

test('채널별 소재 형식과 크기, 중복 선택, 본문과 제목 한도를 검사한다', () => {
  const { submit, doc, draft, reel } = fixture()
  const ig = draft.social[0]
  draft.social = [ig, ig]
  assert.throws(submit, /한 번씩/)
  draft.social = [{ ...ig, body: '가'.repeat(2201) }]
  assert.throws(submit, /인스타그램/)
  draft.social = [{ ...newCopy('youtube', doc, reel), title: '가'.repeat(101) }]
  assert.throws(submit, /100자/)
  draft.social = [{ ...newCopy('youtube', doc, reel), title: '', body: '설명' }]
  assert.throws(submit, /제목/)
  draft.social = []
  assert.doesNotThrow(submit)
  const feed: Review = { ...reel, kind: '피드', files: [file('img', 0)] }
  assert.equal(usable(feed, 'instagram'), true)
  assert.equal(usable(feed, 'tiktok'), false)
  feed.files[0].size = IMAGE_MAX + 1
  assert.equal(usable(feed, 'instagram'), false)
  reel.files[0].size = PUBLISH_MAX + 1
  assert.equal(usable(reel, 'youtube'), false)
})

test('검수 중 파일 수·순서, 상태, 판본과 채널 승인이 달라지면 원본 일치 판정을 철회한다', () => {
  const { story, reviews, article, home, reel } = fixture()
  const a = article()
  const matches = () => exactVersion(a, story, reviews)
  assert.equal(matches(), true)
  home.files.push(file('extra', 4))
  assert.equal(matches(), false)
  home.files.pop()
  home.files[0].sort = -1
  assert.equal(matches(), false)
  home.files[0].sort = 2
  home.status = '수정 요청'
  assert.equal(matches(), false)
  home.status = '승인'
  assert.equal(matches(), true)
  reel.status = '수정 요청'
  assert.equal(matches(), false)
  reel.status = '승인'
  home.version++
  assert.equal(matches(), false)
  home.version--
  story.doc.parts[0].body += ' 다른 내용'
  assert.equal(matches(), false)
})

test('공개용 집계에는 관찰 수와 차이만 담고 메모·행사·근거·장소는 담지 않는다', () => {
  const visit: Visit = {
    site: 'S1', date: '2027-05-04', venue: '내부장소', eventId: '내부행사', method: 'line', result: 'entered',
    evidence: '내부증거', notes: '내부메모', start: '12:48', end: '13:06', holiday: false,
    estimate: 'point', low: 15, high: null,
  }
  assert.equal(visitFact([]), null)
  assert.equal(visitFact([{ ...visit, holiday: true }]), null)
  const fact = visitFact([visit, { ...visit, date: '2027-05-08', estimate: 'range', low: 12, high: 18 }])
  assert.equal(fact?.asof, '2027-05-08')
  assert.match(fact!.text, /비교할 수 있는 곳은 1곳/)
  assert.match(fact!.text, /중앙값은 3분/)
  assert.match(fact!.text, /범위 안내 1건 중 1건/)
  assert.doesNotMatch(JSON.stringify(fact), /내부|S1|12:48|13:06/)
})

test('한국 시간으로 예약하고 UTC로 저장하며 연도 변경과 잘못된 입력도 처리한다', () => {
  assert.equal(localTime('2026-12-31T15:00:00.000Z'), '2027-01-01T00:00')
  assert.equal(localTime('2027-01-01T00:01:00+09:00'), '2027-01-01T00:01')
  assert.equal(toInstant('2027-01-01T00:00'), '2026-12-31T15:00:00.000Z')
  assert.equal(localTime(null), '')
  assert.equal(localTime('invalid'), '')
  for (const input of ['', '2027-02-29T10:00', '2027-05-04T24:00', '2027-05-04T01:02Z']) assert.equal(toInstant(input), null)
})

test('도달 1,000회당 저장·공유는 미수집과 실측 0을 구분한다', () => {
  assert.equal(perThousand(null, 100), '—')
  assert.equal(perThousand(0, null), '—')
  assert.equal(perThousand(0, 100), '0건')
  assert.equal(perThousand(1, 0), '—')
  assert.equal(perThousand(4, 993), '4.03건')
})
