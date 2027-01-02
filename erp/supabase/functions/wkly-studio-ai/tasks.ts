// 화면과 서버가 같은 업무 목록을 사용한다. usage는 기존 한도·정산 분류다.
export const providers = { chatgpt: 'ChatGPT', claude: 'Claude' } as const
export const tasks = {
  plan: { label: '콘텐츠 기획', provider: 'chatgpt', usage: 'draft' },
  space: { label: '공간 콘셉트', provider: 'chatgpt', usage: 'draft' },
  draft: { label: '기사 초안', provider: 'chatgpt', usage: 'draft' },
  reel: { label: '릴스·피드', provider: 'chatgpt', usage: 'reel' },
  seo: { label: '검색 최적화', provider: 'chatgpt', usage: 'seo' },
  translate: { label: '번역', provider: 'chatgpt', usage: 'translate' },
  feasibility: { label: '실행 가능성 검토', provider: 'claude', usage: 'check' },
  check: { label: '게시 전 점검', provider: 'claude', usage: 'check' },
  edit: { label: '문장 교정', provider: 'claude', usage: 'check' },
  facts: { label: '행사 정보 정리', provider: 'claude', usage: 'facts' },
  summary: { label: '자료 요약', provider: 'claude', usage: 'summary' },
} as const
export type Task = keyof typeof tasks
export type Provider = keyof typeof providers
