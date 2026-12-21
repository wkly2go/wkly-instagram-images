// 아트리어 근로자사업소득 관리 (2026-12-21 대표 지시) — 프로젝트 › 아트리어 프로젝트 아래
//  각 프로젝트 협력업체 관리의 '노무비'에 적은 줄이 저절로 모임(옮겨 적지 않음). 규칙 lib/laborPay.ts · lib/laborLedger.ts
import './LaborLedger.css'
import { useMemo, useState } from 'react'
import { Download, ExternalLink, FolderOpen, RefreshCw } from 'lucide-react'
import { useApp, useAsync } from '../lib/app'
import { manwon } from '../lib/date'
import { groupRows, personKey, shouldSwitch, sumRows, type LaborRow, type LaborSum } from '../lib/laborPay'
import { LABOR_FILE_KINDS, LABOR_FOLDER_ID, LABOR_FOLDER_URL, classifyLaborFile, colIndex, duplicateKey, isPrivatePath, exportName, laborRows, ledgerSheet, monthOf, type LaborFileKind } from '../lib/laborLedger'
import type { Project } from '../lib/types'
import { openLink } from './WebSearch'

type View = 'month' | 'person' | 'project' | 'agency' | 'files'
const VIEWS: [View, string][] = [['month', '월별 대장'], ['person', '사람별'], ['project', '프로젝트별'], ['agency', '인력사무소별'], ['files', '자료 폴더']]
const won = (n: number) => manwon(n) || '0'

export function LaborLedger({ projects, onOpen }: { projects: Project[]; onOpen: (projectId: string) => void }) {
  const { api, version, toast } = useApp()
  const ids = useMemo(() => new Set(projects.map(p => p.id)), [projects])
  const byId = useMemo(() => new Map(projects.map(p => [p.id, p])), [projects])
  const pname = (id: string) => { const p = byId.get(id); return p ? `${p.code ?? ''} ${p.name}`.trim() : '' }
  const { data: pays, loading } = useAsync(() => api.listPayments(), [version], [])
  const all = useMemo(() => laborRows(pays, ids), [pays, ids])
  const months = useMemo(() => [...new Set(all.map(r => monthOf(r.date)))].sort().reverse(), [all])
  const [month, setMonth] = useState<string>('')
  const [view, setView] = useState<View>('month')
  const m = month || months[0] || ''
  const rows = useMemo(() => (m === 'all' ? all : all.filter(r => monthOf(r.date) === m)), [all, m])
  const s = sumRows(rows)

  const exportXlsx = async () => {
    const X = await import('xlsx')
    const out = ledgerSheet(rows, pname, `사업소득대장 (${m === 'all' ? '전체' : `${m.slice(0, 4)}년 ${Number(m.slice(5, 7))}월`})`)
    const ws: Record<string, unknown> = {}
    for (const [a, c] of Object.entries(out.cells)) ws[a] = c.f ? { t: 'n', f: c.f } : c
    ws['!ref'] = out.ref
    ws['!merges'] = out.merges.map(r => X.utils.decode_range(r))
    ws['!cols'] = Array.from({ length: colIndex('AB') + 1 }, (_, i) => ({ wch: i === colIndex('AA') ? 34 : i === colIndex('E') || i === colIndex('C') ? 12 : 10 }))
    const wb = X.utils.book_new()
    X.utils.book_append_sheet(wb, ws as never, '사업소득대장')
    const buf = X.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    const a = document.createElement('a')
    a.href = url
    a.download = exportName(m === 'all' ? '' : m)
    document.body.appendChild(a)
    a.click()
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url) }, 1000)
    toast('엑셀을 내려받았습니다 — 주민등록번호 · 주소 칸은 드라이브 원본에서 채워 주세요.')
  }

  return (
    <div className="ll">
      <div className="ll-bar">
        <div className="ll-tabs" role="tablist">
          {VIEWS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}
        </div>
        <span className="grow" />
        {view !== 'files' && (
          <>
            <select className="ll-month" value={m} onChange={e => setMonth(e.target.value)} aria-label="집행 월">
              {months.map(x => <option key={x} value={x}>{x.slice(0, 4)}년 {Number(x.slice(5, 7))}월</option>)}
              <option value="all">전체 기간</option>
            </select>
            <button type="button" className="vs-up" disabled={!rows.length} onClick={() => void exportXlsx()} title="회사 양식(사업소득대장 · 수식 포함)으로 내려받기 — 주민번호 · 주소 칸은 비워 둠"><Download size={11} /> 엑셀 (사업소득대장)</button>
          </>
        )}
      </div>
      {view !== 'files' && <Tiles s={s} loading={loading} />}
      {view === 'month' && <MonthTable rows={rows} pname={pname} onOpen={onOpen} />}
      {view === 'person' && <Groups rows={rows} by={personKey} label="성명" extra={g => { const days = g.rows.reduce((n, r) => n + (r.info?.kind === '일용' ? r.info.days : 0), 0); return shouldSwitch({ kind: '일용', days }) ? <span className="ll-warn">일용 {days}일 · 사업소득 전환 검토</span> : null }} sub={g => [...new Set(g.rows.map(r => (r.p.project_id ? byId.get(r.p.project_id)?.code : '') ?? ''))].filter(Boolean).join(' · ')} />}
      {view === 'project' && <Groups rows={rows} by={r => r.p.project_id ?? ''} label="프로젝트" name={pname} onOpen={onOpen} />}
      {view === 'agency' && <Groups rows={rows} by={r => r.info?.agency || '직접 지급'} label="인력사무소" sub={g => g.key === '직접 지급' ? '근로자에게 바로 입금' : '입금 합계를 인력사무소로 한 번에'} />}
      {view === 'files' && <FolderView />}
      <p className="ll-note">
        각 프로젝트 › 협력업체 관리 › <b>노무비</b>에 적으면 여기에 저절로 모입니다(집행일 기준 월). 주민등록번호 · 주소는 인트라넷에 저장하지 않습니다 — 신고용 원본은 드라이브 근로자사업소득 엑셀에 두세요. 원천세 · 지급명세서 기한은 입출금 장부 › 세무 · 결산에서 봅니다.
      </p>
    </div>
  )
}

function Tiles({ s, loading }: { s: LaborSum; loading: boolean }) {
  const items: [string, string, string?][] = [
    ['인원 · 일수', `${s.n}명 · ${s.days}일`],
    ['사업소득 (지급 총액)', won(s.gross)],
    ['원천세 (소득세 + 주민세)', won(s.tax + s.local), `소득세 ${won(s.tax)} · 주민세 ${won(s.local)}`],
    ['고용보험 (일용 0.9%)', won(s.ins)],
    ['입금 합계', won(s.total), s.misc ? `잡비 ${won(s.misc)} 포함` : undefined],
    ['미지급', won(s.total - s.paid)],
  ]
  return (
    <div className="ll-tiles" aria-busy={loading}>
      {items.map(([k, v, t]) => (
        <div key={k} className="ll-tile" title={t}>
          <span>{k}</span>
          <b className={k === '미지급' && s.total - s.paid > 0 ? 'll-red' : ''}>{v}</b>
          {t && <small>{t}</small>}
        </div>
      ))}
      {s.legacy > 0 && <p className="ll-legacy">공제 계산 없이 금액만 적힌 예전 줄 {s.legacy}건은 입금 합계 · 미지급에만 들어갑니다.</p>}
    </div>
  )
}

function MonthTable({ rows, pname, onOpen }: { rows: LaborRow[]; pname: (id: string) => string; onOpen: (id: string) => void }) {
  if (!rows.length) return <p className="ll-empty">이 달에 적힌 노무비가 없습니다.</p>
  const sections: [string, LaborRow[]][] = [
    ['사업소득 (3.3%)', rows.filter(r => (r.info?.kind ?? (r.p.contract_type === '사업소득(3.3%)' ? '사업' : '일용')) === '사업')],
    ['일용근로소득', rows.filter(r => (r.info?.kind ?? (r.p.contract_type === '사업소득(3.3%)' ? '사업' : '일용')) === '일용')],
  ]
  return (
    <>
      {sections.filter(([, l]) => l.length).map(([title, list]) => {
        const t = sumRows(list)
        return (
          <section key={title} className="ll-sec">
            <h4>{title} <span>{list.length}명</span></h4>
            <table className="ll-table">
              <thead>
                <tr>
                  <th className="ll-d">집행일</th><th className="ll-proj">프로젝트</th><th className="ll-w">근무일자 · 업무</th><th className="ll-n">성명</th>
                  <th className="num ll-k">일수 × 단가</th><th className="num ll-m ll-g">사업소득</th><th className="num ll-m">공제</th><th className="num ll-m">입금액</th><th className="ll-a">대행</th><th className="ll-c">지급</th>
                </tr>
              </thead>
              <tbody>
                {list.map(r => {
                  const l = r.info
                  const paid = r.p.status === '완료' || !!r.p.paid_date
                  return (
                    <tr key={r.p.id} className={paid ? 'is-paid' : ''}>
                      <td className="ll-d">{r.date.slice(5).replace('-', '.')}</td>
                      <td className="ll-proj"><button type="button" className="ll-link" onClick={() => r.p.project_id && onOpen(r.p.project_id)} title={pname(r.p.project_id ?? '')}>{pname(r.p.project_id ?? '')}</button></td>
                      <td className="ll-w" title={l ? `${l.dates} ${l.job}` : r.p.title}>{l ? [l.dates, l.job].filter(Boolean).join(' · ') : r.p.title}</td>
                      <td className="ll-n">{r.p.payee}</td>
                      <td className="num ll-k">{l ? `${l.days} × ${l.rate.toLocaleString('ko-KR')}` : '–'}</td>
                      <td className="num ll-m ll-g">{l ? won(l.gross) : '–'}</td>
                      <td className="num ll-m" title={l ? [l.ins ? `고용보험 ${won(l.ins)}` : '', `소득세 ${won(l.tax)}`, `주민세 ${won(l.local)}`, l.other ? `기타 ${won(l.other)}` : ''].filter(Boolean).join(' · ') : '예전 줄 — 공제 정보 없음'}>{l ? won(l.deduct) : '–'}</td>
                      <td className="num ll-m"><b>{won(r.p.amount)}</b></td>
                      <td className="ll-a">{l?.agency || '직접'}</td>
                      <td className="ll-c">{paid ? '완료' : <span className="ll-red">예정</span>}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td className="ll-d">계</td><td className="ll-proj" /><td className="ll-w" /><td className="ll-n" />
                  <td className="num ll-k">{t.days}일</td>
                  <td className="num ll-m ll-g">{won(t.gross)}</td>
                  <td className="num ll-m">{won(t.ins + t.tax + t.local + t.other)}</td>
                  <td className="num ll-m"><b>{won(t.total)}</b></td>
                  <td className="ll-a" /><td className="ll-c" />
                </tr>
              </tfoot>
            </table>
          </section>
        )
      })}
    </>
  )
}

function Groups({ rows, by, label, name, sub, extra, onOpen }: {
  rows: LaborRow[]
  by: (r: LaborRow) => string
  label: string
  name?: (k: string) => string
  sub?: (g: { key: string; rows: LaborRow[] }) => string
  extra?: (g: { key: string; rows: LaborRow[] }) => React.ReactNode
  onOpen?: (k: string) => void
}) {
  const gs = groupRows(rows, by).sort((a, b) => b.sum.total - a.sum.total)
  if (!gs.length) return <p className="ll-empty">이 기간에 적힌 노무비가 없습니다.</p>
  return (
    <table className="ll-table ll-groups">
      <thead><tr><th>{label}</th><th className="num ll-k">건 · 일수</th><th className="num ll-m">사업소득</th><th className="num ll-m">원천세</th><th className="num ll-m">고용보험</th><th className="num ll-m">입금 합계</th><th className="num ll-m">미지급</th></tr></thead>
      <tbody>
        {gs.map(g => (
          <tr key={g.key}>
            <td>
              {onOpen && g.key ? <button type="button" className="ll-link" onClick={() => onOpen(g.key)}>{name ? name(g.key) : g.key}</button> : <b>{name ? name(g.key) || '프로젝트 없음' : g.key}</b>}
              {(sub || extra) && <div className="ll-sub">{sub?.(g)} {extra?.(g)}</div>}
            </td>
            <td className="num ll-k">{g.sum.n}건 · {g.sum.days}일</td>
            <td className="num ll-m">{won(g.sum.gross)}</td>
            <td className="num ll-m">{won(g.sum.tax + g.sum.local)}</td>
            <td className="num ll-m">{won(g.sum.ins)}</td>
            <td className="num ll-m"><b>{won(g.sum.total)}</b></td>
            <td className={`num ll-m${g.sum.total - g.sum.paid > 0 ? ' ll-red' : ''}`}>{won(g.sum.total - g.sum.paid)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** 드라이브 02.근로자사업소득 폴더를 종류별로 (열 때만 읽음 · 신분증 폴더는 열지 않음) */
function FolderView() {
  const { api } = useApp()
  const [n, setN] = useState(0)
  const { data, loading, error } = useAsync(async () => {
    if (!n) return null
    const tk = await api.driveAccessToken()
    if (!tk) throw new Error('회사 구글 드라이브 연결이 없습니다.')
    const { scanDriveFolder } = await import('../lib/folderScan')
    return scanDriveFolder(tk.token, [LABOR_FOLDER_ID], 4)
  }, [n], null)
  const grouped = useMemo(() => {
    const out = new Map<LaborFileKind, Map<string, { name: string; path: string; url?: string; dup: number; when?: string }[]>>()
    if (!data) return out
    const count = new Map<string, number>()
    for (const f of data.files) { const k = duplicateKey(f.file.name, f.file.size); count.set(k, (count.get(k) ?? 0) + 1) }
    for (const f of data.files) {
      if (isPrivatePath(f.path)) continue
      const dir = f.path.split(' › ').slice(0, -1).join(' › ')
      const c = classifyLaborFile(dir || f.path, f.file.name)
      const g = out.get(c.kind) ?? new Map()
      out.set(c.kind, g)
      g.set(c.group, [...(g.get(c.group) ?? []), { name: f.file.name, path: dir, url: f.file.webViewLink, dup: count.get(duplicateKey(f.file.name, f.file.size)) ?? 1, when: f.file.modifiedTime?.slice(0, 10) }])
    }
    return out
  }, [data])
  return (
    <div className="ll-files">
      <div className="ll-files-head">
        <button type="button" className="vs-up" onClick={() => openLink(LABOR_FOLDER_URL)}><FolderOpen size={11} /> 드라이브 02.근로자사업소득 열기 <ExternalLink size={10} /></button>
        <button type="button" className="vs-up" disabled={loading && n > 0} onClick={() => setN(x => x + 1)}><RefreshCw size={11} /> {n ? '다시 읽기' : '폴더 파일 읽어 보기'}</button>
        {data && <span className="ll-meta">파일 {data.files.filter(f => !isPrivatePath(f.path)).length}개 (신분증 등 개인 자료는 이름을 보이지 않음)</span>}
      </div>
      <div className="ll-rule">
        <b>정리 기준</b>
        <ol>
          <li><b>인트라넷이 원본 장부</b> — 사람 · 일수 · 단가 · 공제 · 입금액은 각 프로젝트 노무비에 한 번만 적고, 월별 대장 엑셀은 위 '엑셀 (사업소득대장)'로 만듭니다(같은 달 파일을 여러 판 만들지 않음).</li>
          <li><b>월별 근로자사업소득</b> — <code>[아트리어]근로자사업소득_YY년 M월.xlsx</code> 한 달에 한 파일(주민번호를 채운 신고용 판).</li>
          <li><b>노무비_연번 프로젝트</b> — 인력사무소가 보낸 노임 대장 · 청구서 · 위임장을 프로젝트마다 한 폴더에(사업자등록증 · 통장사본은 인력사무소마다 한 번).</li>
          <li><b>신분증 › YYMM 프로젝트</b> — 신분증 사본은 이 폴더 한곳에만(개인 자료라 인트라넷은 열지 않음).</li>
        </ol>
      </div>
      {error && <p className="ll-red">{error}</p>}
      {!n && <p className="ll-empty">'폴더 파일 읽어 보기'를 누르면 드라이브 파일을 종류별로 나눠 보여 줍니다(회사 계정으로 읽기만).</p>}
      {data && LABOR_FILE_KINDS.filter(k => grouped.get(k)?.size).map(k => (
        <section key={k} className="ll-sec">
          <h4>{k} <span>{[...grouped.get(k)!.values()].reduce((a, l) => a + l.length, 0)}개</span></h4>
          {[...grouped.get(k)!.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko', { numeric: true })).map(([g, files]) => (
            <div key={g} className="ll-fgroup">
              <span className="ll-fname">{g}{k === '월별 대장' && files.length > 1 ? <em className="ll-warn"> · 같은 달 {files.length}개</em> : null}</span>
              <span className="ll-flist">
                {files.map(f => (
                  <button key={f.path + f.name} type="button" className="ll-file" title={`${f.path} › ${f.name}${f.when ? ` · ${f.when}` : ''}`} onClick={() => f.url && openLink(f.url)}>
                    {f.name}{f.dup > 1 && <em className="ll-warn"> · {f.dup}곳에 같은 파일</em>}
                  </button>
                ))}
              </span>
            </div>
          ))}
        </section>
      ))}
      {data && data.skippedFolders.length > 0 && <p className="ll-note">열지 않은 개인 자료 폴더: {data.skippedFolders.join(' · ')}</p>}
    </div>
  )
}
