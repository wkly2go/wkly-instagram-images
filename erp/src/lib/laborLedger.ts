// 아트리어 근로자사업소득 관리 (2026-12-21 대표 지시 '각 프로젝트 노무비를 자동으로 모아 보기 · 02.근로자사업소득 폴더를 파악해 더 관리하기 쉽게 체계화')
//  - 모든 아트리어 프로젝트의 노무비 결제(payments · 공사구분 '노무비')를 한곳에 — 따로 옮겨 적지 않음
//  - 월별(집행일 기준) 사업소득대장 · 사람별 · 프로젝트별 · 인력사무소별
//  - 회사 양식과 같은 엑셀(사업소득대장 · 수식 포함)로 내보내기 — 주민번호 · 주소 칸은 비워 둠(인트라넷에 저장하지 않음)
//  - 드라이브 02.근로자사업소득 폴더 파일을 종류별로 나눠 보여 줌(신분증 폴더는 열지 않음)
import { rowsOfPayment, type LaborRow } from './laborPay.ts'
import type { Payment } from './types.ts'

/** 드라이브 'ARTERIOR_2026 › AR0000 현장 결제 대장 › 02.근로자사업소득' */
export const LABOR_FOLDER_ID = '15_gUIp39kOPSMHlp0EreQIXbeYQkntSi'
export const LABOR_FOLDER_URL = `https://drive.google.com/drive/folders/${LABOR_FOLDER_ID}`

/** 모아 볼 노무비 줄 (취소 · 예상 비용 제외) */
export function laborRows(payments: Payment[], projectIds: Set<string>): LaborRow[] {
  return payments
    .filter(p => p.category === '노무비' && p.direction === '지급' && p.status !== '취소' && !p.is_estimate && p.project_id && projectIds.has(p.project_id))
    .flatMap(rowsOfPayment)
    .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'ko'))
}

export const monthOf = (date: string) => date.slice(0, 7)

// ───────── 엑셀 내보내기 (회사 양식 '사업소득대장') ─────────

type Cell = { v?: string | number; f?: string; t?: 's' | 'n' }
export interface SheetOut {
  cells: Record<string, Cell>
  ref: string
  merges: string[]
}


/** 그 줄에 실제로 쓴 공제율 (지급한 해마다 다름 — 2026년 0.9% · 3% · 2027년 1.0% · 2%) */
const usedRate = (gross: number, held: number, den: number, rates: number[]) => rates.find(x => Math.floor((gross * x) / den / 10) * 10 === held) ?? rates[1]

/** 사업소득 · 일용근로 두 표를 회사 양식 칸 위치 그대로 (수식 포함) */
export function ledgerSheet(rows: LaborRow[], projectName: (id: string) => string, title = '사업소득대장'): SheetOut {
  const cells: Record<string, Cell> = {}
  const merges: string[] = []
  const put = (a: string, v: string | number | null | undefined) => { if (v !== null && v !== undefined && v !== '') cells[a] = typeof v === 'number' ? { v, t: 'n' } : { v, t: 's' } }
  const fx = (a: string, f: string) => { cells[a] = { f } }
  put('C1', title)
  let r = 2
  const head = (daily: boolean) => {
    put(`C${r}`, '근무일자'); put(`D${r}`, '업무구분'); put(`E${r}`, '소득자'); put(`F${r}`, '사업소득 인적사항')
    put(`L${r}`, '사업'); put(`M${r}`, '소득'); put(`N${r}`, '지급액'); put(`S${r}`, '공제 금액'); put(`W${r}`, '차감')
    put(`X${r}`, '식대·주차·잡비'); put(`Y${r}`, '총지급액'); put(`Z${r}`, '집행일'); put(`AA${r}`, '비고 (프로젝트 · 대행)'); put(`B${r}`, 'N')
    r++
    put(`B${r}`, 'O'); put(`E${r}`, '성명'); put(`F${r}`, '주민등록번호 (드라이브 원본)'); put(`H${r}`, '주소')
    put(`L${r}`, '수량'); put(`M${r}`, '단가'); put(`N${r}`, '사업소득')
    if (daily) { put(`S${r}`, '고용보험료'); put(`T${r}`, '소득세'); put(`U${r}`, '주민세'); put(`AB${r}`, '기타공제') }
    else { put(`S${r}`, '소득세'); put(`T${r}`, '주민세'); put(`U${r}`, '기타공제') }
    put(`V${r}`, '공제총액'); put(`W${r}`, '지급액')
    r++
  }
  const body = (list: LaborRow[], daily: boolean) => {
    const first = r
    list.forEach((x, i) => {
      const l = x.info
      put(`B${r}`, i + 1)
      put(`C${r}`, l?.dates || x.p.title || x.date)
      put(`D${r}`, l?.job || (daily ? '일용' : ''))
      put(`E${r}`, x.name)
      if (!l) {
        // 예전 줄: 금액만 적힘(이미 입금한 돈) — 수식으로 공제를 또 빼지 않고 값 그대로 · 비고에 '공제 확인'
        put(`N${r}`, x.amount); put(`V${r}`, 0); put(`W${r}`, x.amount); put(`X${r}`, 0); put(`Y${r}`, x.amount); put(`Z${r}`, x.date)
        put(`AA${r}`, [x.p.project_id ? projectName(x.p.project_id) : '', '예전 줄 — 금액만 적힘 · 공제 확인 필요'].filter(Boolean).join(' · '))
        r++
        return
      }
      put(`L${r}`, l.days)
      put(`M${r}`, l.rate)
      fx(`N${r}`, `M${r}*L${r}`)
      if (daily) {
        fx(`S${r}`, `ROUNDDOWN(N${r}*${usedRate(l.gross, l.ins, 1000, [9, 10]) / 10}%,-1)`)
        fx(`T${r}`, `IF(L${r}=0,0,L${r}*IF(ROUNDDOWN(MAX(M${r}-150000,0)*2.7%,-1)<1000,0,ROUNDDOWN(MAX(M${r}-150000,0)*2.7%,-1)))`)
        fx(`U${r}`, `IF(L${r}=0,0,L${r}*ROUNDDOWN(T${r}/L${r}*10%,-1))`)
        put(`AB${r}`, l.other)
        fx(`V${r}`, `SUM(S${r}:U${r})+AB${r}`)
      } else {
        fx(`S${r}`, `ROUNDDOWN(N${r}*${usedRate(l.gross, l.tax, 100, [3, 2])}%,-1)`)
        fx(`T${r}`, `ROUNDDOWN(S${r}*10%,-1)`)
        put(`U${r}`, l.other)
        fx(`V${r}`, `SUM(S${r}:U${r})`)
      }
      fx(`W${r}`, `N${r}-V${r}`)
      put(`X${r}`, l.misc)
      fx(`Y${r}`, `W${r}+X${r}`)
      put(`Z${r}`, x.date)
      put(`AA${r}`, [x.p.project_id ? projectName(x.p.project_id) : '', x.agency ? `${x.agency} 대행` : ''].filter(Boolean).join(' · '))
      r++
    })
    const last = r - 1
    put(`E${r}`, '계')
    if (list.length) for (const c of ['L', 'N', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', ...(daily ? ['AB'] : [])]) fx(`${c}${r}`, `SUM(${c}${first}:${c}${last})`)
    r += 2
  }
  const biz = rows.filter(x => (x.info?.kind ?? (x.p.contract_type === '사업소득(3.3%)' ? '사업' : '일용')) === '사업')
  const daily = rows.filter(x => !biz.includes(x))
  head(false)
  body(biz, false)
  put(`C${r}`, '일용근로소득  *7일이상 근무 시 사업소득 전환')
  r++
  head(true)
  body(daily, true)
  merges.push('C1:H1')
  return { cells, ref: `A1:AB${r}`, merges }
}

/** 열 이름 → 번호 (A = 0) */
export const colIndex = (c: string) => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1

export const exportName = (month: string) => `[아트리어]근로자사업소득_${month ? `${month.slice(2, 4)}년 ${Number(month.slice(5, 7))}월` : '전체'}.xlsx`

// ───────── 드라이브 폴더 정리 (02.근로자사업소득) ─────────

export type LaborFileKind = '양식' | '월별 대장' | '프로젝트 노무비' | '인력사무소 서류' | '예전 자료' | '기타'
export const LABOR_FILE_KINDS: LaborFileKind[] = ['월별 대장', '프로젝트 노무비', '인력사무소 서류', '양식', '예전 자료', '기타']

const AGENCY_DOC_RE = /노무비\s*(대장|청구서)|노임|위임장|사업자\s*등록증|통장\s*사본|공제\s*금액/

/** 파일 하나가 어느 칸인지 · 묶음 이름 (예: 월 · 프로젝트) */
export function classifyLaborFile(rawPath: string, rawName: string): { kind: LaborFileKind; group: string } {
  // 맥에서 만든 폴더 · 파일 이름은 한글이 풀어쓴 꼴(NFD)이라 먼저 모아 씀
  const path = rawPath.normalize('NFC')
  const name = rawName.normalize('NFC')
  const top = path.split(' › ')[0] ?? ''
  if (/^OLD$/i.test(top)) return { kind: '예전 자료', group: 'OLD' }
  if (/^00\.|지정\s*양식|양식/.test(name) && !/^월별/.test(top)) return { kind: '양식', group: '양식' }
  if (/^월별/.test(top) || (/근로자사업소득/.test(name) && /\d+\s*월/.test(name) && !/^노무비/.test(top))) {
    const m = name.match(/(\d+\s*[~∼-]\s*\d+\s*월(?:\s*통합)?|\d+\s*월)/)
    return { kind: '월별 대장', group: m ? m[1].replace(/\s+/g, '') : '월 모름' }
  }
  const proj = top.replace(/^노무비[_\s]*/, '').trim()
  if (/^노무비/.test(top)) return { kind: AGENCY_DOC_RE.test(name) ? '인력사무소 서류' : '프로젝트 노무비', group: proj || top }
  return { kind: '기타', group: top || '맨 위' }
}

/** 신분증 등 개인 자료 경로 — 목록에 이름을 보이지 않음 */
export const isPrivatePath = (path: string) => /신분증|주민등록|등본/.test(path.normalize('NFC'))

/** 같은 이름 · 크기 파일이 여러 곳에 있으면 중복으로 셈 */
export function duplicateKey(name: string, size?: string | number | null) {
  return `${name.normalize('NFC').replace(/\s*\(\d+\)(?=\.[^.]+$)/, '').toLowerCase()}|${size ?? ''}`
}
