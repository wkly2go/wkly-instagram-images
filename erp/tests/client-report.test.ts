import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE, buildClientReport, firstWeek, heldKind, leakRules, pagesOf, pickPhotos, reportFileName, reportLeaks, reportTasks, reportWeek, unsafe, type ReportSource, type ReportTask } from '../src/lib/clientReport.ts'

const task = (title: string, p: Partial<ReportTask> = {}): ReportTask => ({ title, status: '할 일', start_date: null, due_date: null, completed_at: null, origin_ref: null, ...p })
const rules = leakRules({
  vendors: ['(주)한결목재 (나시험)', '두빛', '목공', '가온금속 문견본 대표', 'ACE'], people: ['강예시', '윤솔'], clients: ['[시험] 새벽상점'], contacts: ['도보기', '구매 담당'],
})
const week = reportWeek('2026-12-30')

test('주는 월요일부터 일요일까지 · 월 · 화에는 지난주부터', () => {
  assert.deepEqual(week, { from: '2026-12-28', to: '2027-01-03', nextTo: '2027-01-10' })
  assert.equal(firstWeek('2026-12-29').from, '2026-12-21')
  assert.equal(firstWeek('2026-12-30').from, '2026-12-28')
  assert.equal(firstWeek('2027-01-03').from, '2026-12-28')
})

test('한 일은 한국 시각으로 그 주에 끝난 것만', () => {
  const { done } = reportTasks([
    task('월요일 0시', { status: '완료', completed_at: '2026-12-27T15:00:00Z' }), task('일요일 밤', { status: '완료', completed_at: '2027-01-03T14:59:00Z' }),
    task('지난 일요일', { status: '완료', completed_at: '2026-12-27T14:59:00Z' }), task('다음 월요일', { status: '완료', completed_at: '2027-01-03T15:00:00Z' }),
    task('안 끝난 일', { completed_at: '2026-12-30T01:00:00Z' }),
  ], week, '2026-12-30')
  assert.deepEqual(done, ['월요일 0시', '일요일 밤'])
})

test('사무 할 일은 빼고 공정표는 [공정] 을 떼고 넣음 · 같은 제목은 한 줄', () => {
  const at = { status: '완료' as const, completed_at: '2026-12-29T03:00:00Z' }
  const refs = ['bid:1:pt', 'bidpast:1', 'docfix:1', 'invoice:1', 'inquiry:1', 'studio:1', 'notif:1', 'chat:1']
  const { done } = reportTasks([...refs.map(r => task(r, { ...at, origin_ref: r })), task('[공정] 벽체 세우기', { ...at, origin_ref: 'design:1' }), task('벽체 세우기', at), task('바닥 청소', { ...at, origin_ref: 'template:popup' })], week, '2026-12-30')
  assert.deepEqual(done, ['벽체 세우기', '바닥 청소'])
})

test('다음 할 일: 오늘부터 다음 주 일요일까지 · 지난 날짜를 적지 않음', () => {
  const { next } = reportTasks([
    task('다음 주 설치', { start_date: '2027-01-05', due_date: '2027-01-07' }), task('내일 반입', { due_date: '2026-12-31' }), task('밀린 일', { due_date: '2026-12-20' }),
    task('밀렸지만 하는 중', { status: '진행 중', due_date: '2026-12-20' }), task('먼 일', { due_date: '2027-02-01' }), task('먼 진행', { status: '진행 중', start_date: '2027-02-01' }),
  ], week, '2026-12-30')
  assert.deepEqual(next, [{ text: '밀렸지만 하는 중', when: '진행 중' }, { text: '내일 반입', when: '12.31 (목)' }, { text: '다음 주 설치', when: '01.05 ~ 01.07' }])
  // 지난주를 보고하면 그다음 날부터
  assert.deepEqual(reportTasks([task('어제 일', { due_date: '2026-12-29' })], reportWeek('2026-12-22'), '2026-12-30').next, [{ text: '어제 일', when: '12.29 (화)' }])
})

test('고객에게 나가면 안 되는 글은 까닭과 함께 걸림', () => {
  const bad: [string, string][] = [
    ['조명 추가 500만', '금액'], ['1,200,000 확인', '금액'], ['자재 35,000원', '금액'], ['오백만원 협의', '금액'], ['₩90000', '금액'], ['4500000 송부', '금액'], ['4.5억 규모', '금액'], ['３００만원', '금액'],
    ['목재 원가 정리', '내부 낱말'], ['2차 견적 수정', '내부 낱말'], ['하도급 확인', '내부 낱말'], ['잔금 확인', '내부 낱말'], ['내부 검토', '내부 낱말'], ['외주 일정', '내부 낱말'], ['발주 넣기', '내부 낱말'],
    ['한결목재 반입', '업체 이름'], ['한결 목재 반입', '업체 이름'], ['나시험 방문', '업체 이름'], ['두빛에서 반입', '업체 이름'], ['가온금속 설치', '업체 이름'], ['문견본 미팅', '업체 이름'], ['ace 반입', '업체 이름'],
    ['강예시 현장 방문', '팀원 이름'], ['예시님 확인', '팀원 이름'], ['윤솔 촬영', '팀원 이름'], ['김 과장 통화', '사람 이름'], ['박대리님 확인', '사람 이름'], ['도보기 님 방문', '다른 거래처 담당자'], ['새벽상점 건과 같이', '다른 거래처 이름'],
    ['010-1234-5678 연락', '연락처'], ['01012345678', '연락처'], ['a@b.example 로 보내기', '연락처'], ['https://drive.example/x 참고', '연락처'], ['123-456-789012 입력', '연락처'], ...['추가금 협의', '금액 조정', '가격 협의', '계산서 발행', '세금계산서 확인', '청구서 발송', '선급금 확인', '착수금 받기', '제작비 확정', '시공비를 조정', '대관료 확인', '수수료 확인', '결제 대금 확인', '결제 기한 확인', '현관 비밀번호 1234', '고객 불만 정리', '대외비 자료 정리'].map((s): [string, string] => [s, '내부 낱말']),
    ...['추가 5백 협의', '간판 3천에 진행', '1.5천으로 조정', '폭 1,200,000원', '3만 매입'].map((s): [string, string] => [s, '금액']),
    ...['박 대표님 미팅', '박대표 통화', '김 이사님 확인', '김이사 통화', '이 기사님 방문', '김철수 대표님', '김철수 대표 미팅'].map((s): [string, string] => [s, '사람 이름']),
    ['현장_03.jpg 확인', '파일 이름'], ['IMG_2031 전달', '파일 이름'],
  ]
  for (const [s, why] of bad) assert.ok(unsafe(s, rules).some(x => x.startsWith(why)), `${s} → ${unsafe(s, rules).join(' / ') || '안 걸림'}`)
})

test('멀쩡한 현장 글은 걸리지 않음', () => {
  for (const s of ['벽체와 바닥 마감', '발주처 확인 회의', '내부 마감 공사', '목공 마무리', '매입 조명 설치', '대리석 상판 설치', '행사장 청소', '주차장 도색', 'PLACE 사인 설치', '1,200mm 가벽 설치', 'W1,200 x D600 집기', '방문객 2만 명 기준 동선', '공원 쪽 입구', '2027-01-05 오픈', '20270105 오픈', '두빛나 조명 연출', '원형 테이블 3개', '천 원단 교체', '경비실 위치 안내', '3층 엘리베이터 보양', '공사장 안전 점검', '정리 이사 일정', '신문 기사 스크랩', '전시 대표 이미지 설치', '설치 비품 반입', '설치비품 반입', '전구색 3,000K 조명', '1F 가벽 1,200 설치', '가로 3,600 세로 1,200', '쇼핑백 1,500매 제작', '굿즈 2,000세트', '전단 2만 매', '좌석 3백 개', '결제 카운터 설치', '키오스크 결제 화면 테스트', '할인 배너 부착', '영수증 포토부스 설치', '내부 회의실 도장', '가격표 부착'])
    assert.deepEqual(unsafe(s, rules), [], s)
})

const source = (p: Partial<ReportSource> = {}): ReportSource => ({ company: 'AR', name: '[시험] 겨울 팝업', week, done: [{ text: '벽체 세우기' }], next: [{ text: '조명 설치', when: '01.05 (화)' }], photos: [{ id: 'a', day: '2026-12-29' }], ...p })

test('보고에는 정해진 칸만 — 딸려 온 칸은 버리고, 있으면 만들지 못함', () => {
  const r = buildClientReport(source({
    done: [{ text: ' 벽체  세우기 ', memo: '원가 300만', assignee_id: 'x' } as { text: string }], next: [{ text: '조명 설치', when: '01.05 (화)', payee: '두빛' } as { text: string }],
    photos: [{ id: 'a', day: '2026-12-29', name: 'IMG_1.jpg', by: 'x' } as { id: string; day: string }],
  }))
  assert.deepEqual(r, { brand: '아트리어디자인스튜디오', name: '[시험] 겨울 팝업', from: week.from, to: week.to, done: ['벽체 세우기'], next: [{ text: '조명 설치', when: '01.05 (화)' }], photos: [{ id: 'a', day: '2026-12-29' }] })
  assert.deepEqual(reportLeaks(r, rules), [])
  assert.ok(reportLeaks({ ...r, memo: 'x' } as typeof r, rules).length)
  assert.ok(reportLeaks({ ...r, next: [{ text: '조명', when: '500만' }] }, rules).length)
  assert.ok(reportLeaks({ ...r, name: '겨울 팝업 (한결목재)' }, rules).length)
  assert.ok(reportLeaks({ ...r, done: ['잔금 300만'] }, rules).length)
})

test('파일 이름은 메일 첨부 확인(mail_files_look)에 걸리지 않음', () => {
  const n = reportFileName('2026-12-31')
  assert.equal(n, '진행보고_261231.pdf')
  assert.doesNotMatch(`01.협의자료/02.발신/20261231 - 기타 제출/${n}`, /견적|제안서|입찰|원가|실행|발주(?!처)|내부\s*(검토|용)|정산|급여|노무|이윤|마진|소득|매입|하도급|업체|참고/)
})

test('사진은 날마다 고르게 · 실측 · 하자 · 참고는 처음에 빼 둠', () => {
  const list = [...Array.from({ length: 20 }, (_, i) => ({ id: `a${i}`, day: '2026-12-29' })), { id: 'b0', day: '2026-12-30' }, { id: 'x', day: '2026-12-30', held: '실측' }]
  const got = pickPhotos(list)
  assert.equal(got.length, 9)
  assert.ok(got.includes('b0') && !got.includes('x'))
  assert.equal(new Set(got).size, 9)
  assert.deepEqual(pickPhotos([]), [])
  assert.equal(heldKind('03.현장일보/01.현장사진/261229_실측사진/원본'), '실측')
  assert.equal(heldKind('04.준공사진'), null)
})

const measure = (s: string, size: number) => s.length * size
test('쪽: 낱말을 끊지 않고, 모든 글과 사진이 쪽 안에 있고, 사진 비율이 그대로', () => {
  const long = '가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나다라마바사아자차카타파하'
  const done = [...Array.from({ length: 20 }, (_, i) => ({ text: `구역 ${i + 1} 벽체와 바닥 마감을 마치고 조명 위치를 다시 확인하고 정리` })), { text: long }]
  const size: Record<string, { w: number; h: number }> = {}
  const photos = Array.from({ length: 18 }, (_, i) => { size[`p${i}`] = i % 3 ? { w: 1200, h: 900 } : { w: 900, h: 1200 }; return { id: `p${i}`, day: '2026-12-29' } })
  const r = buildClientReport(source({ name: `${long} 팝업`, done, photos }))
  const pages = pagesOf(r, size, measure)
  assert.ok(pages.length > 2)
  const words = new Set([...`진행 보고 한 일 다음 할 일 현장 사진 ${r.brand} ${r.name} ${r.done.join(' ')} ${r.next.map(x => `${x.text} ${x.when}`).join(' ')}`.split(' ')])
  const seen: string[] = []
  for (const ops of pages) for (const o of ops) {
    if (o.k === 'text') {
      const w = measure(o.text, o.size)
      assert.ok(o.right ? o.x - w >= PAGE.m - 1 : o.x + w <= PAGE.w - PAGE.m + 1, `넘침: ${o.text}`)
      assert.ok(o.y > 0 && o.y < PAGE.h - 40)
      if (!/\d{4}\.\d\d|^\d+ \/ \d+$|^\d\d\.\d\d/.test(o.text)) for (const x of o.text.split(' ')) assert.ok(words.has(x), `낱말이 끊김: ${x}`)
    } else if (o.k === 'photo') {
      seen.push(o.id)
      assert.ok(o.x >= PAGE.m - 1 && o.x + o.w <= PAGE.w - PAGE.m + 1 && o.y + o.h < PAGE.h - 112)
      assert.ok(Math.abs(o.w / o.h - size[o.id].w / size[o.id].h) < 0.01)
    }
  }
  assert.deepEqual(seen, photos.map(p => p.id))
})

test('못 받은 사진은 자리를 비우지 않고 빠짐 · 내용이 적으면 한 쪽', () => {
  const pages = pagesOf(buildClientReport(source()), {}, measure)
  assert.equal(pages.length, 1)
  assert.ok(!pages[0].some(o => o.k === 'photo' || (o.k === 'text' && o.text === '현장 사진')))
})
