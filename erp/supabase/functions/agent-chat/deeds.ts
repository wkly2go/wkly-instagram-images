// 메뉴마다 비서가 설명하고 대신 하는 일 (2027-01-02 대표 '인트라넷 내부의 ai가 모든 작동을 설명하고 대신 하는 구조로 만들어')
//  - 비서의 규칙 답(quickRun.ts) · AI 의 사용법 도구(intranet_help) · 비서 창 · 사용법 화면이 이 한 장을 같이 씀. 설명에는 AI 를 쓰지 않는다
//  - 메뉴를 새로 만들면 여기에도 한 칸을 넣는다. 없는 도구를 적으면 시험(tests/assistant-deeds.test.ts)이 막는다
//  - 이 파일은 아무것도 import 하지 않고, 도구의 권한을 바꾸지 않는다. 지금 되는 것만 적는다
export interface Deed {
  /** 이렇게 말하면 된다. ( ) 안은 바꿔 말할 곳 */
  say: string
  tool: string
  /** do = 말하면 바로 함 · draft = 준비까지만, 보내기나 반영은 사람이 */
  how: 'do' | 'draft'
  /** boss = 대표와의 1:1 대화에서만 */
  boss?: true
}
export interface MenuDeeds { label: string; path: string; what: string; deeds: Deed[]; /** 사람이 화면에서 직접 하는 것 */ self: string[]; admin?: true }
const d = (say: string, tool: string, how: Deed['how'] = 'do'): Deed => ({ say, tool, how })
const b = (say: string, tool: string, how: Deed['how'] = 'do'): Deed => ({ say, tool, how, boss: true })

/** 열쇠 = 메뉴 키 (components/Shell.tsx TABS 의 key) */
export const DEEDS: Record<string, MenuDeeds> = {
  home: { label: '홈', path: '/', what: '회사 전체의 마감, 지연, 결재를 한눈에 봅니다.', deeds: [d('오늘 브리핑 해 줘', 'my_briefing'), d('지연된 일 알려 줘', 'list_tasks')], self: ["'나를 기다리는 것'을 위에서부터 처리하기"] },
  my: { label: '개인 업무', path: '/my', what: '내 할 일과 업무 일지를 적고 처리합니다.', deeds: [d('(견적 확인) 내일 할 일로 넣어 줘', 'create_task'), d('(견적 확인) 완료로 바꿔 줘', 'update_task'), d('(현장 미팅) 했다고 일지에 적어 줘', 'add_work_log')], self: ['개인 일정은 달력에서 직접 적기(나만 봄)'] },
  reportTemplates: { label: '리서치', path: '/research', what: '모아 둔 트렌드, 사례, 거래처 자료를 봅니다.', deeds: [d('(성수 팝업) 리서치 자료 찾아 줘', 'intranet_search'), d('이 자료로 할 일 만들어 줘', 'create_task')], self: ['자료를 프로젝트나 거래처에 붙이기'] },
  approvals: { label: '보고서', path: '/approvals', what: '결재를 올리고 승인하거나 반려합니다.', deeds: [d('결재 대기 알려 줘', 'my_briefing'), d('(촬영 소품 구입) 결재 올려 줘', 'request_approval'), b('(촬영 소품) 결재 승인해 줘', 'decide_approval')], self: ["견적서·제안서·계약서는 '열어서 확인'으로 파일을 본 뒤 누르기"] },
  chat: { label: '채팅', path: '/chat', what: '사람, 프로젝트, 비서와 이야기합니다.', deeds: [d('(담당자)에게 (회의 시간 바뀜) 알려 줘', 'notify_person')], self: ['팀원에게 보내는 대화는 직접 쓰기'] },
  projects: { label: '프로젝트', path: '/projects', what: '프로젝트의 일정, 할 일, 결제, 자료, 대화를 한곳에서 봅니다.', deeds: [d('(프로젝트 이름) 프로젝트 진행 상황 알려 줘', 'list_projects'), d('(이름) 프로젝트 만들어 줘', 'save_project'), d('(프로젝트 이름) 기간을 (1월 말까지)로 바꿔 줘', 'save_project'), b('(1월 임대료) 결제 대장에 적어 줘', 'save_payment')], self: ['메일 보내기와 외부 공유는 내용을 보고 직접 누르기'] },
  drive: { label: '드라이브', path: '/drive', what: '구글 드라이브의 프로젝트 폴더와 받은 자료를 봅니다.', deeds: [d('(프로젝트 이름) 계약서 파일 찾아 줘', 'intranet_search'), b('이 파일을 (프로젝트 이름) 폴더에 저장해 줘', 'save_to_project_folder'), b('(파일 이름) 열어서 요약해 줘', 'read_drive_file')], self: ['파일을 끌어다 놓아 올리기'] },
  boards: { label: '위클리 보드', path: '/boards', what: '여럿이 함께 그리고 적는 보드입니다.', deeds: [d('(보드 이름) 보드 요약해 줘', 'board_read'), d('(보드 이름) 보드에 (할 일 목록) 그려 줘', 'board_edit')], self: ['외부인과 공유하기', 'PDF로 내려받기'] },
  company: { label: '회사 자료실', path: '/company', what: '회사 자료, 양식, 프로그램 구독을 모아 둡니다.', deeds: [b('구독 목록 알려 줘', 'list_subscriptions'), b('(프로그램 이름) 구독 등록해 줘', 'save_subscription')], self: ['자료 올리기', '사업계획서 폴더 열기(승인과 1회용 비밀번호)'] },
  team: { label: '업무·근태', path: '/team', what: '업무 일지, 주간 보고, 출근, 휴가를 봅니다.', deeds: [d('출근 현황 알려 줘', 'attendance'), d('(금요일) 연차 신청해 줘', 'request_leave'), d('(내일 오전) 외근 신청해 줘', 'request_work_plan'), d('이번 주 일지로 주간 보고 초안 써 줘', 'my_work_logs', 'draft'), b('(담당자) 휴가 승인해 줘', 'decide_leave')], self: ['출근 누르기'] },
  site: { label: '현장 실측', path: '/site', what: '현장 사진 위에 치수를 적고 도면에 자리를 표시합니다.', deeds: [d('(현장 실측) 내일 할 일로 넣어 줘', 'create_task')], self: ['사진 찍기', '치수 적기'] },
  design: { label: '설계 프로젝트', path: '/design', what: '설계 안, 수량, 견적, 공정을 만듭니다.', deeds: [d('(설계안 검토) 모레 할 일로 넣어 줘', 'create_task')], self: ['수량과 견적 확정하기'] },
  designOrders: { label: '실행·발주', path: '/design-orders', admin: true, what: '실행 내역과 발주서, 손익을 봅니다.', deeds: [d('(목공 발주) 내일 할 일로 넣어 줘', 'create_task')], self: ['발주 확정하기'] },
  designCards: { label: '검토함', path: '/design-cards', what: '들어온 견적과 단가를 확인합니다.', deeds: [d('(견적 검토) 오늘 할 일로 넣어 줘', 'create_task')], self: ['단가 확정하기'] },
  designPrices: { label: '단가', path: '/design-prices', what: '판매 단가와 실행 단가를 봅니다.', deeds: [d('(단가 갱신) 할 일로 넣어 줘', 'create_task')], self: ['단가 고치기'] },
  ilwi: { label: '일위대가', path: '/ilwi', what: '재료비, 노무비, 경비로 일위대가를 계산합니다.', deeds: [d('(일위대가 확인) 할 일로 넣어 줘', 'create_task')], self: ['품과 단가 고치기'] },
  designVendors: { label: '협력사', path: '/design-vendors', what: '시공사와 협력업체를 모아 봅니다.', deeds: [d('(업체 이름) 연락처 알려 줘', 'search_clients')], self: ['새 업체 등록하기'] },
  designMaterials: { label: '자재', path: '/design-materials', what: '마감재와 자재 코드, 스펙을 봅니다.', deeds: [d('(자재 확인) 할 일로 넣어 줘', 'create_task')], self: ['자재 등록하기'] },
  designLearn: { label: '학습 자료', path: '/design-learn', what: '도면 세트와 스펙북 표본을 모아 둡니다.', deeds: [d('(도면 정리) 할 일로 넣어 줘', 'create_task')], self: ['표본 올리기'] },
  agents: { label: 'AI 팀·비용', path: '/agents', what: 'AI 사용량과 한도, 켜고 끄기를 정합니다.', deeds: [b('에이전트 목록 알려 줘', 'list_api_agents')], self: ['AI 켜고 끄기', '한도 바꾸기'] },
  review: { label: '콘텐츠 제작실', path: '/review', what: '기사, 카드, 릴스를 만들고 검수해 배포합니다.', deeds: [d('(기사 제목) 검토할 일 오늘로 넣어 줘', 'create_task'), d('(행사 이름) 자료 찾아 줘', 'intranet_search')], self: ['검수와 배포 누르기'] },
  ledger: { label: '입출금 장부', path: '/ledger', admin: true, what: '두 회사의 입출금을 회사별로 봅니다.', deeds: [b('받을 돈 알려 줘', 'accounting'), b('줄 돈 알려 줘', 'accounting')], self: ['은행 파일 올리기', '분류 확인하기'] },
  interviewQuestions: { label: '인터뷰 질문 은행', path: '/interview-questions', admin: true, what: '서면 인터뷰 질문을 모으고 인터뷰지를 만듭니다.', deeds: [b('(브랜드 이름) 인터뷰 메일 초안 써 줘', 'save_mail_draft', 'draft')], self: ['질문 고르기', '인터뷰지 보내기'] },
  gov: { label: '정부지원사업', path: '/gov', admin: true, what: '공고를 모아 회사별로 맞는지 봅니다.', deeds: [b('마감이 가까운 지원사업 알려 줘', 'gov_read')], self: ['신청서 내기'] },
  connect: { label: '외부 연결', path: '/connect', admin: true, what: '바깥 서비스의 계정과 열쇠를 연결합니다.', deeds: [], self: ['로그인과 열쇠 넣기(비서에게 말하지 마세요)'] },
  admin: { label: '관리', path: '/admin', admin: true, what: '팀원, 백업, 자동으로 도는 일을 관리합니다.', deeds: [b('(담당자) 직함을 (팀장)으로 바꿔 줘', 'update_person')], self: ['계정 만들기', '백업 받기'] },
  leads: { label: '연락처 검토함', path: '/leads', what: '모은 연락처를 거래처로 올릴지 정합니다.', deeds: [d('(회사 이름) 연락처 알려 줘', 'search_clients')], self: ['거래처로 올리기'] },
  sales: { label: '영업·수주', path: '/sales', what: '문의, 영업 기회, 입찰 공고를 봅니다.', deeds: [d('(회사 이름) 메일 찾아 줘', 'search_mail'), b('(회사 이름)에 보낼 제안 메일 초안 써 줘', 'save_mail_draft', 'draft')], self: ['영업 묶음 승인하기', '메일 보내기'] },
}

const flat = (s: string) => s.toLowerCase().replace(/[\s·.,]/g, '')
/** 메뉴 이름이 똑같을 때만 (띄어쓰기와 가운뎃점은 상관없음) */
export const menuKey = (name: string): string | null => Object.keys(DEEDS).find(k => flat(DEEDS[k].label) === flat(name)) ?? null
/** 비서 창에서 누르는 물음 */
export const deedAsk = (label: string): string => `${label}에서 뭐 해 줄 수 있어`

/** 이 사람에게 보일 일만 */
const mine = (m: MenuDeeds, ceo: boolean) => m.deeds.filter(x => ceo || !x.boss)

/** AI 없이 적는 설명. key 가 없으면 메뉴 전체. 볼 수 없는 메뉴면 null */
export function explainDeeds(key: string | null, who: { admin: boolean; ceo: boolean }): string | null {
  if (!key) {
    const rows = Object.values(DEEDS).filter(m => (who.admin || !m.admin) && mine(m, who.ceo).length)
    return ['메뉴마다 이렇게 말씀하시면 됩니다.', ...rows.map(m => `· ${m.label}: "${mine(m, who.ceo)[0].say}"`), `메뉴 하나를 자세히 보려면 "${deedAsk('프로젝트')}"처럼 물어보세요. ( ) 안은 바꿔 말씀하시면 됩니다.`].join('\n')
  }
  const m = DEEDS[key]
  if (!m || (m.admin && !who.admin)) return null
  const list = mine(m, who.ceo), now = list.filter(x => x.how === 'do'), draft = list.filter(x => x.how === 'draft')
  return [
    `${m.label}: ${m.what}`,
    ...(now.length ? ['말씀하시면 바로 하는 일', ...now.map(x => `· "${x.say}"`)] : []),
    ...(draft.length ? ['준비까지만 하는 일', ...draft.map(x => `· "${x.say}"`)] : []),
    ...(list.length ? [] : ['이 메뉴에서 제가 대신 하는 일은 없습니다.']),
    '화면에서 직접 하시는 일', ...m.self.map(x => `· ${x}`),
    `[${m.label} 열기](${m.path})`,
  ].join('\n')
}

/** AI 의 사용법 도구가 받는 것: 물음에 이름이 든 메뉴 두 개까지 */
export function menusIn(question: string, who: { admin: boolean; ceo: boolean }) {
  const q = flat(question)
  return Object.values(DEEDS).filter(m => (who.admin || !m.admin) && flat(m.label).length >= 2 && q.includes(flat(m.label))).slice(0, 2)
    .map(m => ({ menu: m.label, open: m.path, what: m.what, can_do: mine(m, who.ceo).map(x => ({ say: x.say, tool: x.tool, until: x.how === 'draft' ? '준비까지만' : '끝까지' })), person_does: m.self }))
}
