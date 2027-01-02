// 인사 서류 바로 만들기 (2027-01-02 대표 '기타 서류들은 클릭만하면 바로 작성 되게 만들어')
//  등록된 인사 정보로 채운 서류를 화면에서만 만든다 — 저장 · 발송 · AI 없음. 주민등록번호는 넣지 않는다(모르는 칸은 빈 줄)
export const HR_FORMS = ['재직증명서', '경력증명서', '개인정보 동의서', '비밀유지 서약서', '야간 · 휴일근로 동의서', '사직서'] as const
export type HrFormKind = (typeof HR_FORMS)[number]
export interface HrFormPerson { name: string; company?: string | null; dept?: string | null; rank?: string | null; joined_on?: string | null; birthday?: string | null; address?: string | null; phone?: string | null; employee_no?: string | null }
export interface HrFormMore { on: string; purpose?: string; ended_on?: string | null; job?: string }

const FIRM: Record<string, { name: string; addr: string; no: string }> = {
  아트리어: { name: '주식회사 아트리어디자인스튜디오', addr: '서울시 금천구 디지털로 178 B동 815', no: '302-88-02334' },
  더위클리: { name: '더위클리컴퍼니 주식회사', addr: '서울시 마포구 성지길 25-11 3층 B066호', no: '218-87-03900' },
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const day = (s: string) => { const [y, m, d] = s.split('-').map(Number); return `${y}년 ${m}월 ${d}일` }
const line = (w = 12) => `<i style="width:${w}em"></i>`
const val = (s: string | null | undefined, w?: number) => (s?.trim() ? esc(s.trim()) : line(w))
const when = (s: string | null | undefined) => (s ? day(s) : line(9))
const li = (a: string[]) => `<ol>${a.map(x => `<li>${x}</li>`).join('')}</ol>`
const rows = (a: [string, string][]) => `<table class="kv">${a.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>`

/** 일한 기간 — 끝나는 날까지 넣어 셈 */
export function workedFor(from: string, to: string): string {
  const [y, m, d] = from.split('-').map(Number), end = new Date(`${to}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 1)
  const n = (end.getUTCFullYear() - y) * 12 + end.getUTCMonth() + 1 - m - (end.getUTCDate() < d ? 1 : 0)
  return n < 1 ? '1개월 미만' : [n >= 12 && `${Math.floor(n / 12)}년`, n % 12 && `${n % 12}개월`].filter(Boolean).join(' ')
}

/** 이 서류에 필요한데 등록되지 않은 것 */
export function formMissing(kind: HrFormKind, p: HrFormPerson, more: HrFormMore): string[] {
  const cert = kind === '재직증명서' || kind === '경력증명서'
  return ([['회사', p.company], ['생년월일', p.birthday], ['직급', p.rank, cert || kind === '사직서'], ['입사일', p.joined_on, cert || kind === '사직서'], ['주소', p.address, kind !== '사직서'], ['연락처', p.phone, !cert], ['퇴사일', more.ended_on, kind === '경력증명서']] as [string, string | null | undefined, boolean?][])
    .filter(([, v, need = true]) => need && !v?.trim()).map(([k]) => k)
}

function body(kind: HrFormKind, p: HrFormPerson, more: HrFormMore): string {
  const f = FIRM[p.company ?? ''], firm = f ? esc(f.name) : line(16), name = esc(p.name), date = `<p class="date">${day(more.on)}</p>`
  const mine = `${date}<table class="sign"><tr><th>회사</th><th>직원</th></tr><tr><td>${firm}<br>${f ? esc(f.addr) : ''}<br>대표이사 박기호 (인)</td><td>성명 ${name} (서명)<br>생년월일 ${when(p.birthday)}<br>주소 ${val(p.address, 16)}<br>연락처 ${val(p.phone, 10)}</td></tr></table>`
  if (kind === '재직증명서' || kind === '경력증명서') {
    const end = kind === '경력증명서' ? more.ended_on : null
    return rows([['성명', name], ['생년월일', when(p.birthday)], ['주소', val(p.address, 20)], ['회사', firm], ['소속 · 직급', [p.dept, p.rank].filter(Boolean).map(x => esc(x!)).join(' · ') || line()], ['담당 업무', val(more.job, 20)], [kind === '경력증명서' ? '근무 기간' : '재직 기간', `${when(p.joined_on)} ~ ${kind === '경력증명서' ? when(end) : '현재'}${p.joined_on && (kind === '재직증명서' || end) ? ` (${workedFor(p.joined_on, end ?? more.on)})` : ''}`], ['용도', val(more.purpose, 12)]])
      + `<p class="say">위와 같이 ${kind === '경력증명서' ? '근무했음을' : '재직하고 있음을'} 증명합니다.</p>${date}<div class="firm"><b>${firm}</b><br>${f ? `사업자등록번호 ${f.no}<br>${esc(f.addr)}<br>` : ''}대표이사 박기호 (인)</div>`
  }
  if (kind === '개인정보 동의서') return `<p>${firm}는 직원의 개인정보를 아래와 같이 다룹니다.</p><h2>1. 동의 없이 처리하는 정보</h2><p>근로계약을 이행하거나 법에서 정한 의무를 지키는 데 필요한 정보입니다.</p>
<table><tr><th>항목</th><th>목적</th><th>보관 기간</th></tr><tr><td>성명, 생년월일, 주소, 연락처, 계좌번호</td><td>근로계약, 임금 지급, 연락</td><td>퇴직 후 3년</td></tr><tr><td>학력, 경력, 자격</td><td>배치와 인사 관리</td><td>퇴직 후 3년</td></tr><tr><td>근태, 휴가, 임금 기록</td><td>임금 계산, 법정 기록</td><td>법에서 정한 기간</td></tr><tr><td>주민등록번호</td><td>소득세와 사회보험 신고</td><td>각 법령에서 정한 기간</td></tr></table>
<p>주민등록번호는 이 서류에 적지 않고, 신고에 필요한 서류로만 따로 받습니다.</p><h2>2. 선택해서 동의하는 정보</h2>
<table><tr><th>항목</th><th>목적</th><th>보관 기간</th><th>동의 여부</th></tr>${[['비상연락처', '사고 때 연락', '퇴직할 때까지'], ['경조사에 필요한 가족 정보', '경조사 지원', '지원이 끝날 때까지'], ['얼굴 사진', '조직도, 사원증', '퇴직할 때까지'], ['홍보물에 나오는 사진 · 영상', '회사 소개, 채널 게시', `${line(3)}년`]].map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}<td class="nw">□ 동의 □ 동의 안 함</td></tr>`).join('')}</table>
<p>동의하지 않아도 임금과 근로조건에 불이익이 없고, 그 항목의 지원이나 게시만 하지 않습니다. 동의한 뒤에도 언제든 거둘 수 있습니다.</p>${mine}`
  if (kind === '비밀유지 서약서') return `<p>${name}은(는) ${firm}에서 일하며 알게 된 비밀에 관해 다음을 지키겠습니다.</p>${li(['회사의 비밀은 공개되지 않았고 회사가 비밀로 관리하는 정보입니다. 견적과 원가, 거래처와 고객 정보, 공개 전 디자인 · 도면 · 기획안, 회사가 비밀로 표시한 자료를 말합니다.', '이미 공개된 정보, 입사 전부터 알던 정보, 일반적인 업무 지식과 경험은 비밀이 아닙니다.', '비밀은 업무에만 쓰고, 회사의 허락 없이 밖에 알리거나 복사해 가져가지 않습니다.', '퇴직할 때 회사 자료와 계정을 돌려주고, 개인 기기에 남은 회사 자료를 지웁니다.', `이 의무는 퇴직한 뒤 ${line(3)}년 동안 이어집니다. 영업비밀은 그 비밀이 유지되는 동안 법에 따릅니다.`, '임금 체불, 안전, 성희롱 등 법 위반을 관계 기관에 알리거나 상담하는 것은 이 서약에 어긋나지 않습니다.', '위반하면 실제로 생긴 손해에 대해 법에 따라 책임집니다.'])}${mine}`
  if (kind === '야간 · 휴일근로 동의서') return `${rows([['대상 업무', val(more.job, 22)], ['기간', `${line(9)} ~ ${line(9)} (1년 이내)`], ['시간', '□ 밤 10시 ~ 오전 6시 &nbsp; □ 휴일']])}${li(['위 업무에 필요한 때 야간 · 휴일근로를 하는 데 동의합니다.', '사정이 있으면 그때마다 거절할 수 있고, 동의는 언제든 거둘 수 있습니다.', '수당은 근로계약서와 근로기준법에 따라 받습니다.'])}<p>임신 중이거나 출산한 지 1년이 지나지 않은 분, 18세 미만인 분에게는 이 동의서를 쓰지 않습니다. 고용노동부장관의 인가가 따로 필요합니다.</p>${mine}`
  return `${rows([['성명', name], ['생년월일', when(p.birthday)], ['소속 · 직급', [p.dept, p.rank].filter(Boolean).map(x => esc(x!)).join(' · ') || line()], ['입사일', when(p.joined_on)], ['퇴직하려는 날', when(more.ended_on)], ['사유', line(22)]])}<p class="say">위와 같이 퇴직하고자 하니 처리해 주시기 바랍니다.</p>${li(['퇴직하는 날까지 맡은 일을 인계합니다.', '회사 자료와 장비, 계정을 돌려줍니다.', '이 서류는 본인의 뜻으로 직접 씁니다.'])}${date}<div class="firm">제출하는 사람 ${name} (서명)<br>연락처 ${val(p.phone, 10)}</div><p class="to">${firm} 귀중</p>`
}

const STYLE = `@page{size:A4;margin:18mm 17mm}*{box-sizing:border-box}html{background:#fff}body{margin:0;font-family:Pretendard,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#000;font-size:10.5pt;line-height:1.65;word-break:keep-all;overflow-wrap:break-word}@media screen{body{padding:28px 30px}}
h1{font-size:19pt;text-align:center;letter-spacing:.12em;margin:2mm 0 9mm}h2{font-size:11.5pt;margin:5mm 0 1.5mm;break-after:avoid}p{margin:0 0 2.5mm}ol{margin:3mm 0;padding-left:6mm}li{margin:0 0 1.6mm}
table{width:100%;border-collapse:collapse;margin:1mm 0 4mm;font-size:10pt}th,td{border:1px solid #777;padding:1.8mm 2.5mm;text-align:left;vertical-align:middle}th{background:#f0f0f0;font-weight:600}tr{break-inside:avoid}.kv th{width:30mm;white-space:nowrap}.kv td{padding:2.6mm 3mm}.nw{white-space:nowrap}
i{display:inline-block;border-bottom:1px solid #000;height:1em;max-width:100%}.say{text-align:center;margin:10mm 0;font-size:11.5pt}.date{text-align:center;margin:9mm 0 6mm}.firm{text-align:center;line-height:1.9;break-inside:avoid}.firm b{font-size:13pt}.sign td{width:50%;vertical-align:top;line-height:1.9}.to{margin-top:10mm;font-size:12pt;font-weight:600}`

export function hrFormHtml(kind: HrFormKind, p: HrFormPerson, more: HrFormMore): string {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(`${kind} - ${p.name}`)}</title><style>${STYLE}</style></head><body><h1>${esc(kind)}</h1>${body(kind, p, more)}</body></html>`
}
