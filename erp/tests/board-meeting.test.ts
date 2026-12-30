import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { bulletLines, bulletOf, toggleBullets, type PEl } from '../src/lib/boardProps.ts'
import { chunkText, durationLabel, emptyMeeting, meetingDay, meetingNames, minutesSlides, minutesText, recordOnly } from '../src/lib/boardMeeting.ts'
import { parseMeetingTodos } from '../src/lib/meetingTodos.ts'
import { meetingDirs, meetingFileOk } from '../supabase/functions/drive-upload/submitDocs.ts'

const el = (id: string, o: Partial<PEl> = {}): PEl => ({ id, type: 'text', x: 100, y: 0, width: 200, height: 40, version: 1, versionNonce: 1, fontSize: 20, ...o })

test('bullets: every non-empty line gets "· ", a second press takes them off, indent and blank lines stay', () => {
  assert.equal(bulletLines('가\n\n  나', true), '· 가\n\n· 나')
  assert.equal(bulletLines('· 가\n- 나\n1. 다', false), '가\n나\n다')
  assert.equal(bulletLines('· 가\n나', true), '· 가\n· 나')
})

test('toggleBullets edits the picked text (and text inside a picked shape), widening free text', () => {
  const els = [el('t', { text: '부스 크기\n동선', originalText: '부스 크기\n동선', autoResize: true }), el('r', { type: 'rectangle' }), el('b', { containerId: 'r', text: '안', originalText: '안' })]
  assert.equal(bulletOf(els, ['t']), false)
  const on = toggleBullets(els, ['t', 'r'], 5)
  const t = on.find(e => e.id === 't')!
  assert.equal(t.originalText, '· 부스 크기\n· 동선')
  assert.equal(t.width, 200 + 11)
  assert.equal(on.find(e => e.id === 'b')!.text, '· 안')
  assert.equal(bulletOf(on, ['t', 'r']), true)
  const off = toggleBullets(on, ['t', 'r'], 6)
  assert.equal(off.find(e => e.id === 't')!.originalText, '부스 크기\n동선')
  assert.equal(toggleBullets(els, ['r-none']), els)
})

test('meeting files: KST day folder, names by start time, only audio / text allowed', () => {
  const start = Date.UTC(2026, 11, 21, 1, 5) // 10:05 KST
  assert.equal(meetingDay(start), '20261221')
  assert.deepEqual(meetingNames(start, 'audio/webm;codecs=opus'), { audio: '261221_1005_회의녹음.webm', transcript: '261221_1005_받아쓰기.txt', minutes: '261221_1005_회의록.txt' })
  assert.deepEqual(meetingDirs('20261221'), ['01.협의자료', '03.회의록', '261221_회의'])
  assert.ok(meetingFileOk('audio/mp4') && meetingFileOk('text/plain') && !meetingFileOk('image/png'))
  assert.equal(durationLabel(30), '1분 미만')
  assert.equal(durationLabel(3720), '1시간 2분')
})

test('minutes text keeps the "할 일" section the approvals screen turns into tasks', () => {
  const f = { ...emptyMeeting('바나코 부스'), who: '김, 이', decisions: '목재 마감', todos: '견적서 보내기 · 김 · 12/24', transcript: '부스 크기 이야기' }
  const txt = minutesText(f, { startMs: Date.UTC(2026, 11, 21, 1, 5), sec: 600, audioUrl: 'https://drive.google.com/file/d/x/view' })
  assert.match(txt, /^회의록 · 바나코 부스\n일시: 2026-12-21 10:05 \(10분\)/)
  assert.match(txt, /결정 사항:\n· 목재 마감/)
  const todos = parseMeetingTodos(txt, [{ id: 'u1', name: '김' }] as never, '2026-12-21')
  assert.equal(todos.length, 1)
})

test('minutes slides: one meeting slide, long talk split into extra slides', () => {
  assert.equal(minutesSlides({ ...emptyMeeting('a'), transcript: '짧은 말' }, 0).length, 1)
  const long = Array.from({ length: 40 }, (_, i) => `${i + 1}번째 말은 이렇게 길게 이어집니다`).join('\n')
  const s = minutesSlides({ ...emptyMeeting('a'), transcript: long }, 0)
  assert.equal(s[0].layout, 'meeting')
  assert.ok(s.length >= 3)
  assert.ok(chunkText(long).every(c => c.length <= 520))
})

test('iPad and iPhone record only: speech recognition would mute the recorder there', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
  assert.equal(recordOnly(mac, 5), true) // iPadOS Safari reports itself as a Mac
  assert.equal(recordOnly('Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1', 5), true)
  assert.equal(recordOnly('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', 5), true)
  assert.equal(recordOnly(mac, 0), false)
  assert.equal(recordOnly('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36', 10), false)
  assert.equal(recordOnly('Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36', 5), false)
})
