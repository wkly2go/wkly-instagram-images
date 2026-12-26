// 관리 › 대표 확인 목록 (2026-12-19 대표 지시 '내가 할 일은 링크와 자세한 설명 · 마지막만 내가').
// 인트라넷이 대신 할 수 없는 일(바깥 사이트 로그인 · 신청 · 열쇠 넣기)만 모음. 끝났는지는 서버가 알려 줌(admin_owner_checklist).
export interface OwnerChecklistState {
  kma: boolean
  holiday: boolean
  calendar: boolean
  drive_connected_at: string | null
  anthropic_admin: boolean
  naver_mail: boolean
  figma_boards: number
  photos_no_project: number
  /** 입출금 장부의 마지막 거래일 (회사마다 · 없으면 null) — 2026-12-20 돈 흐름 닫기 */
  ledger_ar_last?: string | null
  ledger_tw_last?: string | null
  /** 무료 외부 감시가 /health 를 30분 안에 · 한 시간 6번 넘게 불렀는지 — 2026-12-20 */
  health_monitor?: boolean
}
export interface OwnerTask {
  id: string
  title: string
  why: string
  done: boolean
  /** 바깥 사이트 (새 창) */
  links: { label: string; href: string }[]
  /** 인트라넷 안 화면 */
  inApp?: { label: string; to: string }
  steps: string[]
  after: string
}

export const FIGMA_TEST_FILE = 'https://www.figma.com/design/rtWIhgScUBgrE114JCTlVd'

/** 장부가 밀렸다고 보는 날수 — 서버(private.acct_books_note)와 같아야 함 */
export const LEDGER_LAG_DAYS = 35
const dayMs = 86400000
const ledgerFresh = (last: string | null | undefined, today: string) =>
  !!last && (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / dayMs <= LEDGER_LAG_DAYS
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`

function ledgerTask(id: string, company: '아트리어' | '더위클리', last: string | null | undefined, today: string): OwnerTask {
  return {
    id, title: `${company} 통장 · 카드 내역 올리기`, done: ledgerFresh(last, today),
    why: `${company} 입출금 장부가 ${last ? `${md(last)} 에서 멈춰 있습니다` : '아직 비어 있습니다'}. 올리면 분류 · 계산서 대사 · 수금 줄 완료 처리가 저절로 이어지고, 부가세 신고 준비 숫자가 맞습니다.`,
    links: [],
    inApp: { label: '입출금 장부 › 회계 자료 열기', to: '/ledger?tab=folder' },
    steps: [
      `은행 인터넷뱅킹에서 ${last ? `${md(last)} 다음 날부터` : '올해 1월 1일부터'} 오늘까지 거래 내역을 엑셀로 내려받습니다 (법인 통장마다).`,
      '카드사에서 같은 기간 이용 내역(엑셀 또는 명세서 PDF)을 내려받습니다.',
      `아래 '입출금 장부 › 회계 자료'를 열고, 화면 위쪽 회사 고르기에서 '${company}'를 고릅니다.`,
      '\'은행 · 홈택스 파일 올리기\'에 받은 파일을 끌어다 놓습니다 (여러 개 한 번에).',
      '홈택스 세금계산서 목록(매출 · 매입)도 같은 자리에 올리면 계산서 대사가 맞춰집니다.',
    ],
    after: `올리는 즉시 분류되고, 입금이 계산서와 맞으면 결제 대장의 수금 줄이 자동으로 완료됩니다. 마지막 거래일이 ${LEDGER_LAG_DAYS}일 안이면 이 줄이 '끝남'으로 바뀝니다.`,
  }
}

export function ownerTasks(s: OwnerChecklistState, today: string = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)): OwnerTask[] {
  return [
    ledgerTask('ledger-ar', '아트리어', s.ledger_ar_last, today),
    ledgerTask('ledger-tw', '더위클리', s.ledger_tw_last, today),
    {
      id: 'health', title: '서버 밖 감시 등록 (무료)', done: !!s.health_monitor,
      why: '서버가 멈추면 서버 안의 지킴이도 같이 멈춥니다. 깃허브 감시는 깃허브가 붐비면 몇 시간씩 건너뛰어, 무료 외부 감시 서비스가 5분마다 인트라넷을 확인하고 멈추면 대표 메일로 알리게 합니다.',
      links: [{ label: 'UptimeRobot (무료 · 5분 간격)', href: 'https://uptimerobot.com' }],
      steps: [
        '회사 메일로 무료 가입합니다(결제 정보는 넣지 않습니다).',
        "새 감시(Monitor)를 만들고 종류는 HTTP(s), 주소는 https://wkly-erp.pages.dev/health 를 넣습니다.",
        '확인 간격은 5분, 알림 받을 곳은 대표 메일로 둡니다.',
        "저장합니다 — 정상이면 화면에 'Up'이 뜹니다.",
      ],
      after: "감시가 30분쯤 돌면 이 줄이 저절로 '끝남'으로 바뀝니다. 인트라넷이 멈추면 그 서비스가 메일을 보냅니다.",
    },
    {
      id: 'kma', title: '기상청 날씨 활용신청', done: s.kma,
      why: '위쪽 바 · 오늘 칸 날씨를 기상청 예보로 바꿉니다. 지금은 해외 무료 예보를 씁니다.',
      links: [{ label: '공공데이터포털 · 기상청_단기예보 조회서비스', href: 'https://www.data.go.kr/data/15084084/openapi.do' }],
      steps: [
        '공공데이터포털에 로그인합니다 — 회사가 이미 쓰는 그 계정(K-Startup · 조달청 자료를 받는 계정)이어야 합니다.',
        '오른쪽 위 \'활용신청\'을 누릅니다.',
        '활용 목적에 \'웹 사이트 개발\'을 고르고 내용에 \'사내 인트라넷 날씨 표시\'라고 적습니다.',
        '상세 기능은 모두 체크하고, 라이선스 동의에 체크합니다.',
        '\'활용신청\'을 누르면 바로 자동 승인됩니다 — 열쇠를 따로 넣을 필요는 없습니다.',
      ],
      after: '승인 뒤 3시간 안에 서버가 저절로 기상청 예보를 받기 시작하고, 이 줄이 \'끝남\'으로 바뀝니다.',
    },
    {
      id: 'holiday', title: '공휴일(특일 정보) 활용신청', done: s.holiday,
      why: '세무 일정 · 근태가 쓰는 공휴일을 정부 발표대로 해마다 저절로 맞춥니다. 지금은 2028년까지 손으로 넣은 표를 씁니다.',
      links: [{ label: '공공데이터포털 · 한국천문연구원_특일 정보', href: 'https://www.data.go.kr/data/15012690/openapi.do' }],
      steps: [
        '위 기상청과 같은 계정으로 로그인합니다.',
        '\'활용신청\' → 목적 \'웹 사이트 개발\' · 내용 \'사내 인트라넷 공휴일 달력\'.',
        '상세 기능 모두 체크 → 라이선스 동의 → \'활용신청\'(자동 승인).',
      ],
      after: '매달 1일 서버가 저절로 받습니다. 첫 수집이 끝나면 이 줄이 \'끝남\'으로 바뀝니다.',
    },
    {
      id: 'calendar', title: '구글 드라이브 다시 연결 (캘린더 읽기)', done: s.calendar,
      why: '내 비서가 대표 구글 캘린더 일정을 읽어 아침 브리핑에 넣으려면 캘린더 보기 권한이 한 번 더 필요합니다.',
      links: [{ label: '(권한 오류가 날 때만) 구글 클라우드 · Calendar API 켜기', href: 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com' }],
      inApp: { label: '인트라넷 드라이브 화면 열기', to: '/drive' },
      steps: [
        '아래 \'인트라넷 드라이브 화면 열기\'를 누릅니다 (PC 웹 브라우저에서).',
        '화면 위쪽 \'다시 연결\' 단추를 누릅니다.',
        '구글 계정은 info@thewklyn.com 을 고릅니다.',
        '권한 화면에서 \'캘린더 일정 보기\'를 포함해 모두 체크하고 \'계속\'을 누릅니다.',
      ],
      after: '끝나면 내 비서에게 \'이번 주 일정 브리핑해 줘\'라고 해 보세요. 권한 오류가 나면 위 구글 클라우드 링크에서 \'사용\'을 한 번 누르면 됩니다.',
    },
    {
      id: 'anthropic', title: 'Claude Console 관리자 열쇠 넣기', done: s.anthropic_admin,
      why: 'AI 에이전트가 실제로 쓴 돈(이번 달 · 지난달)을 Console 에서 그대로 받아 AI 팀·비용에 보여 줍니다. 지금은 인트라넷이 계산한 어림값입니다.',
      links: [{ label: 'Claude Console · Admin keys', href: 'https://platform.claude.com/settings/admin-keys' }],
      inApp: { label: 'AI 팀·비용 › Claude Console · 연결 열기', to: '/agents?tab=console' },
      steps: [
        'Claude Console 에 회사 관리자 계정으로 로그인합니다 (위 링크).',
        '\'Create admin key\'를 누르고 이름을 \'WKLY DESK 비용\'으로 적어 만듭니다.',
        '한 번만 보이는 열쇠(sk-ant-admin… 로 시작)를 복사합니다 — 대화창이나 메일에는 붙여 넣지 마세요.',
        '아래 \'AI 팀·비용 › Claude Console · 연결\'을 열고 \'Console 실제 비용\' 칸에 붙여 넣은 뒤 \'저장\'을 누릅니다.',
      ],
      after: '저장하는 순간 한 번 받아 보고, 그 뒤 하루 네 번 저절로 갱신합니다. 열쇠는 금고에만 들어가고 다시 보이지 않습니다.',
    },
    {
      id: 'naver', title: '네이버 메일 연결', done: s.naver_mail,
      why: '네이버 메일함의 메일을 인트라넷 메일 기록으로 가져와 프로젝트에 자동으로 붙입니다(읽기만 · 읽음 표시는 그대로).',
      links: [
        { label: '네이버 내정보 › 보안설정 (2단계 인증 · 애플리케이션 비밀번호)', href: 'https://nid.naver.com/user2/help/myInfoV2?m=viewSecurity' },
        { label: '네이버 메일 (환경설정 › POP3/IMAP 설정)', href: 'https://mail.naver.com/' },
      ],
      inApp: { label: '관리 › 네이버 메일 칸으로', to: '/admin#naver-mail' },
      steps: [
        '네이버 보안설정에서 \'2단계 인증\'을 켭니다 (이미 켜져 있으면 건너뜀).',
        '같은 화면 \'애플리케이션 비밀번호 관리\' → 종류 \'직접 입력\' · 이름 \'WKLY DESK\' → \'생성하기\' → 나온 비밀번호를 복사합니다.',
        '네이버 메일 › 환경설정 › POP3/IMAP 설정 › IMAP/SMTP 사용을 \'사용함\'으로 저장합니다.',
        '아래 \'관리 › 네이버 메일 칸\'에서 네이버 아이디와 방금 비밀번호를 넣고 \'연결 확인\'을 누릅니다.',
      ],
      after: '10분마다 새 메일을 가져옵니다. 가져온 메일은 팀원 모두가 보니, 개인 메일함은 그 칸에서 꺼 두세요.',
    },
    {
      id: 'figma', title: '피그마 실시간 연결 시험', done: s.figma_boards > 0,
      why: '피그마에서 고친 것이 위클리 보드에 저절로 따라오는지 회사 파일로 확인합니다. 예전에 연결한 협력사 파일은 주인이 내보내기를 막아 시험할 수 없습니다.',
      links: [{ label: '시험용 피그마 파일 (미리 만들어 둠 · 3장)', href: FIGMA_TEST_FILE }],
      inApp: { label: '위클리 보드 목록 열기', to: '/boards' },
      steps: [
        '아래 \'위클리 보드 목록 열기\'에서 아무 보드나 엽니다 (없으면 \'새 보드\').',
        '편집기 머리 \'피그마 연결\'을 누르고 이 주소를 붙여 넣습니다: ' + FIGMA_TEST_FILE,
        '페이지 \'연결 시험\'을 고르고 \'연결\'을 누릅니다 — 프레임 3장이 보드에 놓입니다.',
        '위 링크로 피그마를 열어 \'1. 표지\' 글을 고쳐 봅니다. 위클리 보드를 열어 둔 채 15~30초 기다립니다.',
      ],
      after: '보드 글이 따라 바뀌면 시험 끝입니다. 안 바뀌면 그 보드 \'피그마 연결\' 목록에 이유가 적힙니다 — 저에게 알려 주세요.',
    },
  ]
}

export const ownerLeft = (s: OwnerChecklistState, today?: string) => ownerTasks(s, today).filter(t => !t.done).length
