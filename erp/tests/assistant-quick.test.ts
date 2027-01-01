import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { beforeEach, test } from 'node:test'
import { ASK_AI, fileAsk, filesFor, GROUPED_TOOLS, guessWrite, isBareFile, isDevWork, isRuleAnswer, isThanks, looksBack, match, pcGoesOn, QUICK_ASKS, RULE_NOTE, sameAsAi, skipsRules, THANKS_REPLY, toAi, toolsAside, trimHistory, wantsFile, withoutNote, type Intent } from '../supabase/functions/agent-chat/quick.ts'
import { type Look, MAILS, rangeOf, runRule } from '../supabase/functions/agent-chat/quickRun.ts'

// 문장은 모두 지어낸 것
const YES: Record<Exclude<Intent, 'thanks'>, string[]> = {
  schedule: ['오늘 일정', '오늘 일정 알려줘', '내일 일정 뭐야?', '이번 주 일정 좀 보여줘', '다음주 일정 정리해줘', '일정 알려 주세요', '오늘 약속 있어?', '비서야, 내일 스케줄 브리핑해줘', '오늘은 일정이 뭐 있어'],
  tasks: ['내 할 일', '내 할일 보여줘', '오늘 할 일 알려줘', '오늘 뭐 해야 해?', '이번 주 할 일 정리해줘', '남은 할 일'.replace('남은 ', ''), '내가 해야 할 일 뭐야', '오늘 브리핑 해줘', '내일 할 일 확인해줘'],
  late: ['지연된 일', '지연 업무', '밀린 할 일 알려줘', '내 지연된 일 있어?', '팀 지연 업무 보여줘', '기한 지난 일', '마감 지난 할 일 뭐야', '밀린 일 정리해줘'],
  approvals: ['결재 대기', '결재 대기 목록', '결재할 거 있어?', '승인 대기 건 알려줘', '대기 중인 결재', '밀린 결재 보여줘', '내가 결재할 거 뭐 있어', '결재 있어?'],
  mail: ['오늘 온 메일', '오늘 온 메일 알려줘', '어제 온 메일 보여줘', '새 메일 있어?', '오늘 메일 왔어?', '오늘 받은 메일 정리해줘', '오늘 들어온 메일 뭐야', '메일 온 거 있어?'],
  project: ['가나다카페 프로젝트 상태', '가나다카페 프로젝트 현황 알려줘', '가나다카페 프로젝트 어디까지 됐어?', '가나다카페 진행 상황', '가나다카페 진행 상황 알려줘', '라마 전시 프로젝트 상황 보여줘', 'TW-900 프로젝트 상태 뭐야', '가나다카페 진행 현황 확인해줘'],
  contact: ['가나다상사 전화번호', '가나다상사 연락처 알려줘', '홍가나 연락처', '홍가나 이메일 주소 알려줘', '가나다상사 전화번호 뭐야?', '라마목공 연락처 좀 알려줘', '라마목공 메일 주소', '홍가나 과장 연락처 보여줘'],
  find: ['가나다카페 견적서 찾아줘', '가나다카페 파일 찾아줘', '가나다상사 메일 찾아줘', '드라이브에서 가나다카페 도면 찾아줘', '라마 전시 제안서 어디 있어?', '가나다 계약서 어딨어', '라마목공 이메일 검색해줘', '인트라넷에서 가나다카페 찾아줘'],
  attendance: ['출근 현황', '오늘 출근 현황 알려줘', '누가 출근했어?', '오늘 누가 출근했어', '출근한 사람', '미출근자 알려줘', '팀원 출근 상황 보여줘', '출근 안 한 사람 있어?'],
  receivable: ['미수금', '미수금 알려줘', '받을 돈 얼마야?', '더위클리 미수금', '아트리어 받을 돈 알려줘', '못 받은 돈 있어?', '미수금 현황 보여줘', '미수금 목록'],
  payable: ['줄 돈', '줄 돈 얼마야', '미지급금 알려줘', '나갈 돈 정리해줘', '지급할 돈 있어?', '아트리어 미지급금', '더위클리 나갈 돈 알려줘', '미지급금 현황'],
  ads: ['어제 광고', '어제 광고 숫자 알려줘', '어제 광고 성과', '광고 어제 결과', '더위클리 어제 광고 성과 보여줘', '아트리어 어제 광고', '어제 광고 비용 알려줘', '어제 광고 수치 확인해줘'],
  ai_cost: ['AI 비용', '이번 달 AI 비용', '이번달 AI 비용 얼마야?', 'AI 사용량 알려줘', '클로드 비용', '콘솔 사용료 얼마야', '이번 달 AI 요금', 'ai 비용 보여줘'],
  howto: ['휴가 신청하는 법', '휴가 신청하는 방법 알려줘', '업무 일지 쓰는 법', '사진 보내는 법', '위클리 보드 사용법', '할 일 추가하는 방법', '주간 보고 쓰는 방법', '프로젝트 만드는 법'],
  dev: ['인트라넷 버튼 키워줘', '채팅창 글자 크기 키워줘', '왼쪽 메뉴 옮겨줘', '아이콘 바꿔줘', '글자 크기 줄여줘', '이 화면 수정해줘', '대시보드 버튼 없애줘', '비서 창 줄여줘'],
}
const NO: Record<Exclude<Intent, 'thanks'>, string[]> = {
  schedule: ['오늘 일정 잡아줘', '내일 일정 추가해줘', '오늘 일정 취소해줘', '일정 짜 줘', '오늘 일정 왜 바뀌었어', '김가나 일정', '내일 일정 옮겨줘', '마감까지 일정 짜 줘', '오늘 일정이랑 메일 정리해줘'],
  tasks: ['할 일 추가해줘', '이 내용으로 할 일 만들어 줘', '할 일을 단계로 나눠 줘', '내 할 일 다 완료해줘', '내일 할 일로 옮겨줘', '김가나 할 일', '할 일 우선순위 추천해줘', '여기서 내가 할 일 정리해 줘', '오늘 할 일 그리고 메일 알려줘'],
  late: ['지연된 일 완료 처리해줘', '지연 사유 알려줘', '밀린 일 내일로 미뤄줘', '왜 지연됐어', '지연 업무 담당에게 알림 보내줘', '일이 밀린 이유', '가나다카페 지연된 일', '지연된 일 어떻게 줄일까'],
  approvals: ['결재해줘', '결재 승인해줘', '결재 올려줘', '결재 대기 건 다 승인해줘', '결재 문서 만들어줘', '결재 대기 왜 이렇게 많아', '김가나 결재 대기', '결재 요청해줘'],
  mail: ['메일 보내줘', '메일 써줘', '오늘 온 메일 요약하고 답장 써줘', '오늘 온 메일 중에 급한 거', '네이버 메일 확인해줘', '개인 메일 알려줘', '오늘 온 메일 할 일로 만들어줘', '가나다상사에 메일 보내줘'],
  project: ['프로젝트 만들어줘', '가나다카페 프로젝트 상태 완료로 바꿔줘', '프로젝트 상태', '모든 프로젝트 상태', '지난 프로젝트 현황 비교해줘', '가나다카페 프로젝트 왜 늦어', '가나다카페 프로젝트 보고서 써줘', '이번 프로젝트 현황'],
  contact: ['연락처 추가해줘', '가나다상사에 연락해줘', '내가 보낸 업체 연락처', '김가나 계좌번호', '홍가나 주민번호', '연락처', '지난번 업체 연락처', '가나다상사 연락처 바꿔줘'],
  find: ['파일 찾아줘', '지난번 보낸 파일 찾아줘', '비슷한 사례 자료 찾아줘', '인터넷에서 가나 자료 찾아줘', '가나다카페 견적서 만들어줘', '가나다카페 견적서 찾아서 보내줘', '홍대 맛집 자료 찾아줘', '최근 계약서 찾아줘', 'PC에서 가나다 파일 찾아줘'],
  attendance: ['출근 처리해줘', '출근 시간 바꿔줘', '김가나 출근했어?', '어제 출근 현황', '출근부 만들어줘', '출근', '출근 현황 엑셀로 만들어줘', '왜 출근 안 했어'],
  receivable: ['미수금 독촉 메일 써줘', '미수금 완료 처리해줘', '가나다상사 미수금', '미수금 왜 늘었어', '미수금 등록해줘', '지난달 미수금', '미수금 분석해줘', '미수금 보고서 만들어줘'],
  payable: ['줄 돈 등록해줘', '미지급금 이체해줘', '가나다상사 줄 돈', '돈 보내줘', '나갈 돈 예측해줘', '지난달 미지급금', '줄 돈 왜 많아', '미지급금 엑셀로'],
  ads: ['어제 광고 꺼줘', '광고 성과', '지난주 광고 성과', '어제 광고 왜 비싸', '어제 광고 분석해줘', '광고 만들어줘', '어제 광고 예산 올려줘', '이번 달 광고비'],
  ai_cost: ['AI 비용 줄여줘', 'AI 비용 왜 많이 나와', '지난달 AI 비용', 'AI 한도 올려줘', 'AI 뉴스 알려줘', 'AI 비용 분석해줘', 'AI 비용 그래프로 만들어줘', 'AI 추천해줘'],
  howto: ['휴가 신청해줘', '돈 버는 방법 추천해줘', '왜 안 되는 거야', '어떻게 해야 해', '사진 보내줘', '업무 일지 써줘', '방법', '그거 하는 법'],
  dev: ['할 일 화면에 추가해줘', '보드 글자 바꿔줘', '프로젝트 이름 바꿔줘', '캡처 화면 저장해줘', '일정 옮겨줘', '화면 요약해줘', '메뉴판 디자인 문안 고쳐줘', '이 화면 내용으로 할 일 만들어 줘', '버튼 색을 골라줄래'],
}

test('규칙이 알아듣는 말과 비슷하지만 다른 말', () => {
  for (const [intent, list] of Object.entries(YES)) {
    assert.ok(list.length >= 8, intent)
    for (const t of list) assert.equal(match(t)?.intent, intent, t)
  }
  for (const [intent, list] of Object.entries(NO)) {
    assert.ok(list.length >= 8, intent)
    for (const t of list) assert.equal(match(t), null, `${t} → ${match(t)?.intent}`)
  }
})

test('파일이 있거나 길거나 여러 줄이거나 까닭을 묻는 말은 AI 에게', () => {
  assert.equal(match('오늘 일정', true), null)
  assert.equal(match('오늘 일정\n그리고 메일도'), null)
  assert.equal(match(`오늘 일정 ${'가나다 '.repeat(20)}`), null)
  for (const t of ['오늘 일정 왜 비었어', '어떻게 하면 할 일을 줄일까', '아니 오늘 일정 말고 내일', '']) assert.equal(match(t), null, t)
  for (const q of QUICK_ASKS) assert.ok(match(q), q)
})

test('AI에게 묻기: 화면 정보가 붙어 있어도 물음 앞에 표시가 들어가고 규칙을 건너뛴다', () => {
  assert.equal(toAi('오늘 일정'), `${ASK_AI}오늘 일정`)
  assert.equal(toAi('[화면] 홈 (/)\n제목: 가\n\n질문: 오늘 일정'), `[화면] 홈 (/)\n제목: 가\n\n질문: ${ASK_AI}오늘 일정`)
  assert.equal(toAi(`${ASK_AI}오늘 일정`), `${ASK_AI}오늘 일정`)
  assert.ok(skipsRules(toAi('오늘 일정')) && !skipsRules('오늘 일정'))
  assert.ok(isRuleAnswer(`가\n\n${RULE_NOTE}`) && withoutNote(`가\n\n${RULE_NOTE}`) === '가')
})

test('고맙다는 말은 짧게, 물음에 대한 네는 AI 가 이어 받는다', () => {
  for (const t of ['고마워', '감사합니다!', '수고했어', '땡큐~', '고맙습니다.']) assert.ok(isThanks(t, '저장할까요?'), t)
  for (const t of ['네 고마워요', '굿', '👍']) assert.ok(isThanks(t, '저장했습니다.') && !isThanks(t, '저장할까요?'), t)
  for (const last of ['이렇게 저장하겠습니다.', '확인 부탁드립니다.', '1안과 2안 중 골라 주십시오.', '진행 여부를 말씀해 주셔야 합니다.']) assert.ok(!isThanks('네', last), last)
  assert.ok(isThanks('네', THANKS_REPLY), '인사에 인사로 답한 것은 AI 를 부르지 않음')
  for (const t of ['네', '확인', 'ok', '알겠어']) {
    assert.ok(isThanks(t, '등록했습니다.'), t)
    assert.ok(!isThanks(t, '등록할까요?'), t)
    assert.ok(!isThanks(t, '원하시면 메일 초안을 쓰겠습니다.'), t)
  }
  for (const t of ['고마워 그리고 메일도 봐줘', '네 진행해줘', '확인해줘']) assert.ok(!isThanks(t, ''), t)
})

test('파일만 올린 글과 PC 결과', () => {
  assert.ok(isBareFile('📎 가.pdf', { path: 'x' }) && !isBareFile('이거 요약해줘', { path: 'x' }) && !isBareFile('📎 가.pdf', null))
  assert.match(fileAsk(['가.pdf']), /^'가\.pdf' 받았습니다/)
  assert.match(fileAsk(['가.jpg', '나.jpg']), /^파일 2개 받았습니다/)
  assert.ok(wantsFile('영수증 사진을 올려 주시면 읽겠습니다.') && !wantsFile(fileAsk(['가.pdf'])) && !wantsFile('파일을 저장했습니다.'))
  const at = (m: number) => new Date(Date.parse('2027-03-02T01:00:00Z') + m * 60_000).toISOString()
  const line = (user_id: string, content: string, m: number) => ({ user_id, content, created_at: at(m) })
  const ask = (q: string, r: string, m = 1) => pcGoesOn([line('me', q, 0), line('ai', '확인하겠습니다.', 0), line('me', r, m)], 'me')
  assert.ok(ask('내 화면 보고 알려줘', '[PC 결과] 화면 캡처\n…'))
  assert.ok(!ask('내 화면 보고 알려줘', '[PC 결과] 화면 캡처\n…', 11), '오래된 부탁')
  assert.ok(!ask('내 화면 보고 알려줘', '[PC 결과] 화면 캡처 — 하지 못함\n…'))
  assert.ok(!ask('계산기 열어줘', '[PC 결과] 열기\n…'))
  assert.ok(ask('계산기 열고 화면 보여줘', '[PC 결과] 열기\n…'))
  const loop = [line('me', '폴더 봐줘', 0), ...[1, 2, 3, 4].map(n => line('me', `[PC 결과] 폴더 목록\n${n}`, n))]
  assert.ok(pcGoesOn(loop.slice(0, 4), 'me') && !pcGoesOn(loop, 'me'), '네 번째부터는 멈춤')
})

test('AI 에게 보내는 대화 줄이기', () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({ user_id: i % 2 ? 'ai' : 'me', content: i % 2 ? `답 ${i}\n\n${RULE_NOTE}` : `[화면] 홈 (/)\n${'가'.repeat(900)}\n\n질문: 물음 ${i}`, created_at: '2027-03-02T01:00:00Z' }))
  rows.push({ user_id: 'me', content: '[화면] 홈 (/)\n지금 화면\n\n질문: 이 화면 요약해 줘', created_at: '2027-03-02T01:00:00Z' })
  const short = trimHistory(rows, '이 화면 요약해 줘', false)
  assert.equal(short.length, 12)
  assert.ok(short.slice(0, -1).every(r => !r.content.includes('[화면]') && !r.content.includes(RULE_NOTE)))
  assert.match(short[short.length - 1].content, /지금 화면/, '방금 물음의 화면은 그대로')
  assert.equal(trimHistory(rows, '아까 그거 다시', false).length, 30)
  assert.equal(trimHistory(rows, '요약해 줘', true).length, 30)
  assert.ok(looksBack('방금 말한 것') && !looksBack('내일 회의 준비해줘'))
  const file = { user_id: 'me', content: '📎 가.jpg', created_at: '', attachment: { path: 'p' } }
  const told = { user_id: 'ai', content: fileAsk(['가.jpg']), created_at: '' }
  const done = { user_id: 'ai', content: '읽었습니다.', created_at: '' }
  const now = (content: string) => ({ user_id: 'me', content, created_at: '' })
  assert.ok(filesFor([file, told, now('요약해 줘')], 'ai', '요약해 줘').includes(file), '무엇을 할지 물은 뒤의 말')
  assert.ok(filesFor([file, done, now('총액은?')], 'ai', '총액은?').includes(file), '바로 이어 묻는 말에는 사진을 함께 보냄')
  assert.ok(!filesFor([file, done, now('총액은?'), done, now('내일 회의 잡아줘')], 'ai', '내일 회의 잡아줘').includes(file), '앞에서 읽은 사진은 다시 보내지 않음')
  assert.ok(filesFor([file, done, now('사진 다시 봐줘')], 'ai', '사진 다시 봐줘').includes(file))
})

test('도구 묶음: 말에 맞는 것만, 앞의 말도 보고, 긴 부탁은 모두', () => {
  assert.ok(!toolsAside('이번 달 결제 정리해줘').has('list_payments') && toolsAside('회의 문구 다듬어줘').has('list_payments'))
  assert.ok(!toolsAside('응 그렇게 해줘', '드라이브 폴더를 옮길까요?').has('organize_drive'))
  assert.ok(!toolsAside('유튜브 열어줘').has('pc_command') && !toolsAside('보드에 그려줘').has('board_edit'))
  assert.equal(toolsAside('가'.repeat(401)).size, 0)
  const chat = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')
  for (const t of GROUPED_TOOLS) assert.ok(chat.includes(`name: '${t}'`), t)
})

test('쓰는 일은 짐작만 하고 AI 가 한 것과 견준다', () => {
  assert.deepEqual(guessWrite('내일까지 가나 견적 보내기 할 일로 추가해줘', '2027-03-02'), { intent: 'task_add', title: '가나 견적 보내기', due: '2027-03-03' })
  assert.deepEqual(guessWrite('가나 도면 검토 완료 처리해줘', '2027-03-02'), { intent: 'task_done', title: '가나 도면 검토', due: null })
  assert.equal(guessWrite('가나 미팅 업무 일지에 적어줘', '2027-03-02')?.intent, 'log_add')
  assert.equal(guessWrite('할 일 추가하고 메일도 써줘', '2027-03-02'), null)
  const g = guessWrite('1월 5일까지 가나 견적 보내기 할 일로 추가해줘', '2027-03-02')!
  assert.equal(g.due, '2028-01-05')
  const add = guessWrite('내일까지 가나 견적 보내기 할 일로 추가해줘', '2027-03-02')!
  assert.ok(sameAsAi(add, [{ name: 'list_tasks', input: {}, ok: true }, { name: 'create_task', input: { title: '가나 견적 보내기', due_date: '2027-03-03' }, ok: true }]))
  assert.ok(!sameAsAi(add, [{ name: 'create_task', input: { title: '가나 견적 보내기', due_date: '2027-03-04' }, ok: true }]))
  assert.ok(!sameAsAi(add, []))
})

// --- 답 만들기 ---
const today = '2027-03-02' // 화요일
const look = (over: Partial<Look> & { data?: Record<string, unknown> } = {}): Look & { calls: string[] } => {
  const calls: string[] = []
  return { calls, run: async name => { calls.push(name); const v = over.data?.[name]; if (v === undefined) throw new Error(name); return v }, today, me: { id: 'me', name: '가나' }, admin: false, ceo: false, ads: async () => [], spend: async () => ({ spent: 80, cap: 200 }), ...over }
}
const task = (n: number, due: string | null, more = {}) => ({ id: String(n), title: `할일 ${n}`, due_date: due, status: '할 일', assignee: '가나', ...more })
const reply = async (t: string, l: Look) => { const m = match(t)!; assert.ok(m, t); return await runRule(m, l) }
const short = (r: string | null) => { assert.ok(r); assert.ok(r.split('\n').length <= 8, r); return r }

test('날짜 범위', () => {
  assert.deepEqual(rangeOf('week', today), { from: '2027-03-02', to: '2027-03-07' })
  assert.deepEqual(rangeOf('next_week', today), { from: '2027-03-08', to: '2027-03-14' })
  assert.deepEqual(rangeOf('tomorrow', '2026-12-31'), { from: '2027-01-01', to: '2027-01-01' })
})

test('일정과 할 일: 여섯 줄까지, 나머지는 건수로', async () => {
  const tasks = Array.from({ length: 9 }, (_, i) => task(i, i < 2 ? '2027-03-01' : '2027-03-02'))
  const r = short(await reply('오늘 할 일', look({ data: { list_tasks: tasks } })))
  assert.match(r, /오늘 할 일은 9건입니다 \(지연 2건, 오늘 마감 7건\)/)
  assert.match(r, /외 4건/)
  const cal = short(await reply('오늘 일정', look({ ceo: true, data: { list_tasks: [task(1, today)], read_calendar: { events: [{ date: today, time: '10:00~11:00', title: '가 회의', place: null }] } } })))
  assert.match(cal, /오늘\(03\.02\) 일정 1건, 마감 할 일 1건/)
  assert.ok(cal.indexOf('10:00') < cal.indexOf('할일 1'))
  // 캘린더를 못 읽으면 없다고 하지 않고 못 읽었다고 적는다
  assert.match(short(await reply('오늘 일정', look({ ceo: true, data: { list_tasks: [] } }))), /읽지 못했습니다/)
  const member = look({ data: { list_tasks: [] } })
  await reply('오늘 일정', member)
  assert.deepEqual(member.calls, ['list_tasks'], '대표가 아니면 캘린더를 읽지 않음')
})

test('메일: 우리가 보낸 것과 다른 날 것은 뺀다', async () => {
  const m = (from_addr: string, sent_at: string, subject: string) => ({ from_name: '라마', from_addr, sent_at, subject, open: 'https://mail.google.com/x' })
  const r = short(await reply('오늘 온 메일', look({ data: { search_mail: { mails: [m('a@example.com', '2027-03-02T01:00:00Z', '받은 것 [급함]'), m('b@thewklyn.com', '2027-03-02T01:00:00Z', '보낸 것'), m('c@example.com', '2027-03-01T01:00:00Z', '어제 것')] } } })))
  assert.match(r, /1통입니다/)
  assert.match(r, /\[받은 것 급함\]\(https/)
  assert.doesNotMatch(r, /보낸 것|어제 것/)
})

test('프로젝트: 하나면 답하고, 여럿이면 고르게 하고, 없으면 없다고 한다', async () => {
  const p = (id: string, name: string) => ({ id, name, code: `TW-90${id}`, status: '진행', start_date: '2027-02-01', end_date: null, owner: '가나', client: null })
  const data = { list_projects: [p('1', '가나다 카페'), p('2', '라마 전시'), p('3', '라마 전시 2')], list_tasks: [task(1, '2027-03-01'), task(2, '2027-03-05')] }
  const one = short(await reply('가나다카페 프로젝트 상태', look({ data })))
  assert.match(one, /^가나다 카페: 진행/)
  assert.match(one, /남은 할 일: 2건 \(지연 1건\)/)
  assert.match(one, /종료일 없음/)
  assert.match(short(await reply('라마 프로젝트 상태', look({ data }))), /2개입니다\. 하나를 골라/)
  assert.match(short(await reply('바사 프로젝트 상태', look({ data }))), /찾지 못했습니다/)
  assert.equal(await reply('바사 진행 상황', look({ data })), null, '프로젝트인지 모르면 AI 에게')
})

test('찾기와 연락처: 낱말이 모두 맞는 것만', async () => {
  const f = (name: string) => ({ name, folder: '', modified: '2027-02-01', open: 'https://drive.google.com/x' })
  let n = 0
  const run = async () => (n++ ? { files: [f('가나다카페 최종 견적서.pdf'), f('라마 견적서.pdf')] } : { files: [] })
  const r = short(await runRule(match('가나다카페 견적서 찾아줘')!, { ...look(), run }))
  assert.match(r, /가나다카페 최종/)
  assert.doesNotMatch(r, /라마/)
  assert.match(short(await reply('가나 파일 찾아줘', look({ data: { intranet_search: { files: [] } } }))), /없습니다/)
  const c = short(await reply('라마목공 연락처', look({ data: { search_clients: [{ id: '1', name: '라마목공', phone: '02-000-0000', email: null }, { id: '2', name: '바사', memo: '라마목공 소개' }], intranet_search: { contacts: [] } } })))
  assert.match(c, /02-000-0000/)
  assert.doesNotMatch(c, /바사/)
})

test('돈 · 광고 · AI 비용: 관리자만, 두 회사는 따로', async () => {
  for (const t of ['미수금', '줄 돈', 'AI 비용', '어제 광고']) {
    const l = look({ data: { accounting: { total: 1, late_total: 1, count: 1, rows: [] }, attendance: [] }, ads: async () => { throw new Error('읽으면 안 됨') } })
    const said = short(await reply(t, l))
    assert.match(said, t === '어제 광고' ? /화면에서 확인/ : /관리자만/, t)
    assert.doesNotMatch(said, /\d/, t)
    assert.deepEqual(l.calls, [], t)
  }
  assert.doesNotMatch(short(await reply('미수금', look({ admin: true }))), /\d,\d{3}/, '대표가 아닌 관리자는 화면으로')
  const run = async (_: string, i: Record<string, unknown>) => ({ total: i.company === '더위클리' ? 12_000_000 : 3_000_000, late_total: 0, count: 2, rows: [] })
  const r = short(await runRule(match('미수금')!, look({ admin: true, ceo: true, run })))
  assert.match(r, /더위클리: 12,000,000/)
  assert.match(r, /아트리어: 3,000,000/)
  assert.doesNotMatch(r, /15,000,000/)
  const ad = (platform: string, campaign: string, date: string, cost: number | null) => ({ date, platform, campaign, clicks: 3, cost, conversions: 1 })
  const a = short(await reply('어제 광고 숫자', look({ admin: true, ads: async () => [ad('Naver', 'TW_가', '2027-03-01', 5000), ad('Meta', 'TW_나', '2027-02-25', 1), ad('Google', '[아트리어] 다', '2027-03-01', null)] })))
  assert.match(a, /더위클리 네이버: 비용 5,000/)
  assert.match(a, /더위클리 메타: 확인 안 됨/)
  assert.match(a, /아트리어 구글: 비용 확인 안 됨/)
  assert.match(short(await reply('AI 비용', look({ admin: true }))), /80\.0달러.*200달러의 40%/)
})

test('사용법: 안내 자료에 있는 것만', async () => {
  assert.match((await reply('휴가 신청하는 법', look()))!, /^출근 · 외근 · 휴가 신청/)
  assert.match((await reply('사진 보내는 법', look()))!, /^채팅/)
  for (const t of ['붕어빵 굽는 법', '휴가 취소하는 방법', '프로젝트 삭제하는 법', '비서 이름 바꾸는 법', 'AI 이미지 만드는 법']) assert.equal(await reply(t, look()), null, `${t}: 비슷한 안내로 답하지 않음`)
})

test('못 읽은 것은 없다고 하지 않고, 가리키는 말은 규칙이 맡지 않는다', async () => {
  const cal = short(await reply('오늘 일정', look({ ceo: true, data: { list_tasks: [] } })))
  assert.match(cal, /일정 확인 안 됨/)
  assert.doesNotMatch(cal, /일정 0건/)
  assert.equal(await reply('결재 대기', look({ data: { my_briefing: { approvals_to_decide: null } } })), null)
  assert.equal(await reply('가나 파일 찾아줘', look({ data: { intranet_search: {} } })), null)
  assert.equal(await reply('가나 연락처', look({ data: { search_clients: [], intranet_search: { contacts: null } } })), null)
  assert.match(short(await reply('출근 현황', look({ data: { attendance: [{ name: '가나', status: '출근', 출근: '09:00' }] } }))), /1명 가운데 1명/, '팀원 모두 화면에서 보는 것')
  for (const t of ['이 프로젝트 진행 상황', '여기 프로젝트 상태', '우리 프로젝트 상태', '이 업체 연락처', '담당자 연락처 알려줘', '그 사람 메일 찾아줘', '방금 파일 찾아줘', '현재 진행 상황']) assert.equal(match(t), null, t)
})

test('메일이 많은 날도 그날 것을 모두 센다', async () => {
  const mails = Array.from({ length: 80 }, (_, i) => ({ from_name: '라마', from_addr: 'a@example.com', sent_at: i < 45 ? '2027-03-02T01:00:00Z' : '2027-03-01T03:00:00Z', subject: `가 ${i}`, open: 'https://mail.google.com/x' }))
  const run = async (_: string, i: Record<string, unknown>) => ({ mails: mails.slice(0, Number(i.limit)) })
  const r = short(await runRule(match('어제 온 메일')!, { ...look(), run }))
  assert.match(r, /35통입니다/)
  assert.match(r, /외 30건 · \[메일함 열기\]/)
  assert.ok(MAILS > 80)
})

// --- 비서 전체 흐름: 가짜 DB 와 가짜 AI 로 AI 를 부른 횟수를 센다 ---
type Rec = Record<string, unknown>
const state = { use: 'ask', ai: 0, tools: [] as string[][], said: [] as string[], updates: [] as Rec[], notes: [] as Rec[], rules: [] as Rec[], rows: [] as Rec[], instruction: '', learned: 0 }
const CEO = { id: 'boss', name: '가나', title: '대표', role: 'admin', is_agent: false, active: true, today_status: '출근' }
const BOT = { id: 'bot', name: '가나 비서', title: '개인 비서', role: 'member', is_agent: true, active: true, today_status: '출근' }
const table = (name: string): Rec[] => ({
  profiles: [CEO, BOT],
  chat_rooms: [{ id: 'room', name: 'dm', members: ['boss', 'bot'] }],
  ai_agents: [{ profile_id: 'bot', owner_id: 'boss', private: true, role: '', instructions: '', tools: [], model: '꼼꼼', created_by: 'boss' }],
  chat_messages: state.rows,
  agent_instructions: [{ id: 'ins', agent_id: 'bot', instruction: state.instruction, status: '대기', created_by: 'boss' }],
} as Record<string, Rec[]>)[name] ?? []
class Q {
  name: string; w: ((r: Rec) => boolean)[] = []; mode = 'read'; body: Rec | Rec[] = {}; desc = false; n = 999
  constructor(name: string) { this.name = name }
  select() { return this } or() { return this } ilike() { return this } like() { this.w.push(() => false); return this } gte() { return this } lte() { return this } not() { return this } neq() { return this } is() { return this } in() { return this } contains() { return this }
  eq(k: string, v: unknown) { if (['id', 'profile_id', 'admin_only', 'user_id'].includes(k)) this.w.push(r => r[k] === v); return this }
  gt(k: string, v: number) { this.w.push(r => Number(r[k]) > v); return this }
  order(_: string, o?: { ascending?: boolean }) { this.desc = o?.ascending === false; return this }
  limit(n: number) { this.n = n; return this }
  insert(b: Rec) { this.mode = 'insert'; this.body = b; return this }
  update(b: Rec) { this.mode = 'update'; this.body = b; return this }
  upsert(b: Rec) { this.mode = 'upsert'; this.body = b; return this }
  delete() { this.mode = 'delete'; return this }
  rows() { const r = table(this.name).filter(x => this.w.every(f => f(x))); return (this.desc ? [...r].reverse() : r).slice(0, this.n) }
  maybeSingle() { return Promise.resolve({ data: this.rows()[0] ?? null, error: null }) }
  single() { return this.maybeSingle() }
  then(ok: (v: unknown) => unknown) {
    if (this.mode === 'insert' && this.name === 'chat_messages') state.said.push(String((this.body as Rec).content))
    if (this.mode === 'insert' && this.name === 'notifications') state.notes.push(this.body as Rec)
    if (this.mode === 'update' && this.name === 'agent_instructions') state.updates.push(this.body as Rec)
    if (this.name === 'assistant_learning') state.learned++
    return Promise.resolve({ data: this.mode === 'read' ? this.rows() : [], error: null }).then(ok)
  }
}
const g = globalThis as Rec
let serve: (r: Request) => Promise<Response>
g.Deno = { env: { get: (k: string) => (k === 'SUPABASE_URL' ? 'https://db.test' : 'k') }, serve: (f: typeof serve) => { serve = f } }
g.__sb = {
  from: (n: string) => new Q(n),
  rpc: (n: string, a: Rec) => {
    if (n === 'push_config_get') return Promise.resolve({ data: { hook_secret: 's' } })
    if (n === 'chat_rule_record') state.rules.push(a)
    if (n === 'ai_budget_state') {
      const stop = state.use === 'off' || (state.use === 'ask' && !a.p_asked)
      return Promise.resolve({ data: { ok: !stop, mode: stop ? 'stop' : 'normal', use: state.use, say: stop ? '지금은 AI 를 쓰지 않습니다.' : '', spent: 80, cap: 200 } })
    }
    return Promise.resolve({ data: null, error: null })
  },
  storage: { from: () => ({ download: () => Promise.resolve({ data: null, error: new Error('x') }) }) },
}
const final = () => { state.ai++; return { model: 'm', usage: {}, stop_reason: 'end_turn', content: [{ type: 'text', text: 'AI 답' }] } }
g.__Anthropic = Object.assign(class {
  messages = { create: async (p: Rec) => { state.tools.push((p.tools as Rec[] ?? []).map(t => String(t.name))); return final() }, stream: (p: Rec) => { state.tools.push((p.tools as Rec[]).map(t => String(t.name))); return { on() {}, finalMessage: async () => final() } } }
  beta = { messages: this.messages }
}, { BadRequestError: class extends Error {} })
const FAKE: Record<string, string> = { 'npm:ical.js@2.2.1': 'export default {}', 'npm:@anthropic-ai/sdk@0.134.0': 'export default globalThis.__Anthropic', 'npm:@supabase/supabase-js@2.45.4': 'export const createClient = () => globalThis.__sb' }
registerHooks({ resolve: (s, c, next) => (FAKE[s] ? { url: `data:text/javascript,${encodeURIComponent(FAKE[s])}`, shortCircuit: true } : next(s, c)) })
const realFetch = globalThis.fetch
globalThis.fetch = (async (u: string | URL | Request) => { if (String(u).startsWith('https://db.test/realtime')) return new Response('{}'); throw new Error(`밖으로 나감: ${u}`) }) as typeof realFetch
await import('../supabase/functions/agent-chat/index.ts')
const call = (b: Rec) => serve(new Request('https://x', { method: 'POST', headers: { 'x-push-secret': 's' }, body: JSON.stringify(b) }))
let seq = 0
const put = (user_id: string, content: string, attachment: Rec | null = null) => { state.rows.push({ id: ++seq, room_id: 'room', user_id, content, attachment, parent_id: null, created_at: new Date().toISOString() }); return seq }
const say = async (use: string, content: string, attachment: Rec | null = null) => { state.use = use; const message_id = put('boss', content, attachment); await call({ type: 'chat', message_id }); return state.said[state.said.length - 1] }
const order = async (use: string, instruction: string) => { state.use = use; state.instruction = instruction; await call({ type: 'instruction', id: 'ins' }); return state.updates[state.updates.length - 1] }
beforeEach(() => Object.assign(state, { ai: 0, tools: [], said: [], updates: [], notes: [], rules: [], rows: [], learned: 0 }))

test('흐름: 규칙이 아는 물음은 어느 설정에서도 AI 를 부르지 않는다', async () => {
  for (const use of ['off', 'ask', 'auto']) {
    const r = await say(use, '[화면] 홈 (/)\n가\n\n질문: 내 할 일')
    assert.match(r, /남은 할 일이 없습니다/)
    assert.ok(isRuleAnswer(r))
  }
  assert.equal(state.ai, 0)
  assert.deepEqual(state.rules.map(r => [r.p_mode, r.p_intent]), Array(3).fill(['live', 'tasks']))
  assert.doesNotMatch(JSON.stringify(state.rules), /할 일/, '글은 적지 않음')
})

test('흐름: 모르는 물음은 직접 물은 것이면 AI, AI 없이면 찾은 것만', async () => {
  assert.equal(await say('ask', '이 문장 다듬어 줘'), 'AI 답')
  assert.equal(state.ai, 1)
  assert.ok(state.tools[0].includes('more_tools') && !state.tools[0].includes('save_payment') && state.tools[0].includes('list_tasks'))
  assert.equal(state.learned, 0, '필요할 때만이면 저절로 배우지 않음')
  assert.match(await say('off', '이 문장 다듬어 줘'), /지금은 AI 를 쓰지 않습니다/)
  assert.equal(state.ai, 1)
})

test('흐름: AI에게 묻기는 규칙을 건너뛰고, 앞의 규칙 답을 틀림으로 적는다', async () => {
  assert.equal(await say('ask', toAi('오늘 일정')), 'AI 답')
  assert.equal(state.ai, 1)
  assert.equal(state.rules[0].p_mode, 'reask')
})

test('흐름: 고맙다 · 화면 고쳐 달라 · 파일만 · PC 결과는 AI 없이 끝난다', async () => {
  assert.match(await say('ask', '고마워'), /말씀해 주세요/)
  assert.match(await say('ask', '채팅창 글자 크기 키워줘'), /개발 업무는/)
  put('boss', '계산기 열어줘'); put('bot', '열겠습니다.')
  assert.match(await say('ask', '[PC 결과] 열기\n열었습니다'), /PC 에서 한 결과/)
  assert.match(await say('ask', '[PC 결과] 열기 — 하지 못함\n없음'), /하지 못했습니다/)
  const file = { path: 'a', name: '가.pdf', type: 'application/pdf' }
  assert.match(await say('ask', '📎 가.pdf', file), /무엇을 할까요/)
  assert.equal(state.ai, 0)
  put('bot', '열겠습니다.'); put('boss', '이거 읽어 줘')
  assert.equal(await say('ask', '📎 다.pdf', file), 'AI 답', '답을 받기 전에 올린 파일은 앞의 부탁에 이어짐')
  put('bot', '영수증 사진을 올려 주세요.')
  assert.equal(await say('ask', '📎 나.pdf', file), 'AI 답', '올려 달라고 한 파일은 이어서 읽음')
})

test('흐름: 예약된 일은 규칙으로 되면 완료, 안 되면 알림으로 전하고 보류', async () => {
  const ok = await order('ask', '[예약 · 매일 09:00] 아침\n\n내 할 일 알려줘')
  assert.equal(ok.status, '완료')
  assert.equal(state.notes[0].title, '알람 · 아침', '예약해 둔 물음의 답은 알람으로')
  assert.doesNotMatch(String(state.notes[0].body), /https:|AI 없이/)
  assert.equal(state.ai, 0)
  const held = await order('ask', '[예약 · 한 번] 가나에게 전화 1,000,000\n\n가나에게 전화하라고 말해 줘')
  assert.equal(held.status, '보류')
  assert.match(String(held.response), /알림으로 전했습니다/)
  assert.equal(state.ai, 0)
  assert.equal(state.notes[state.notes.length - 1].title, '알람 · 예약한 일', '제목에 금액을 적지 않음')
  assert.equal((await order('auto', '[예약 · 한 번] 전화\n\n문안을 다듬어 줘')).response, 'AI 답')
  assert.equal((await order('ask', '문안을 다듬어 줘')).response, 'AI 답', '사람이 바로 시킨 것은 AI')
  assert.equal(state.ai, 2)
})

test('투자유치 전문 AI 의 자리 규칙은 그대로', () => {
  const chat = readFileSync(new URL('../supabase/functions/agent-chat/index.ts', import.meta.url), 'utf8')
  assert.match(chat, /if \(solo\.silent\) return/)
  assert.match(chat, /if \(!expert\) \{\s*const quick = await replyWithoutAi/)
  assert.ok(isDevWork('인트라넷 메뉴 옮겨줘') && !isDevWork('프로젝트 메뉴 옮겨줘'))
})
