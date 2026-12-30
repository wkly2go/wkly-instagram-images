import { useEffect, useRef, useState } from 'react'
import { RefreshCw, Sparkles, Wrench } from 'lucide-react'
import { useApp } from '../lib/app'
import { addDays, shortDate, todayKey } from '../lib/date'
import { autoImproveNote, improveInstruction, remeasureInstructions, type SeoTarget } from '../lib/seoInstructions'
import { seoNoteGroups, seoNoteShort } from '../lib/seoNote'
import { seoAdvice, seoRecommendations, serverChecked } from '../lib/seoRecommendations'
import { SEO_KINDS, type SeoCheck, type SeoKind, type SeoStatus } from '../lib/types'
import { Board, BoardHead, type BoardCol } from './Board'
import { ReportBody } from './Reports'
import { Badge, Chip, Linkify, type Tone } from './ui'
import './SeoPanel.css'

/** 검색 노출 점검 — 세 가지 엔진별로 무엇을 재는지와 최근 측정값 */
const KIND_INFO: Record<SeoKind, { title: string; desc: string; tone: Tone; items: string[] }> = {
  SEO: {
    title: 'SEO · 검색 엔진 최적화',
    desc: '구글 · 네이버 검색 결과에 우리 사이트가 얼마나 잘 잡히는가',
    tone: 'blue',
    items: ['구글 색인 페이지 수', '핵심 키워드 순위 (팝업 제작 · 전시 부스 · 공간 디자인)', '사이트 속도 (LCP · Core Web Vitals)', '모바일 적합성', '메타 제목 · 설명 완성도', '구조화 데이터 (Organization · LocalBusiness)', '백링크 수 · 참조 도메인', '네이버 검색 노출 (블로그 · 플레이스 · 사이트)', '구글 비즈니스 프로필 완성도'],
  },
  AEO: {
    title: 'AEO · 답변 엔진 최적화',
    desc: '질문형 검색에 우리 글이 바로 답으로 뽑히는가 (AI 오버뷰 · 스니펫 · 지식스니펫)',
    tone: 'acid',
    items: ['질문·답변의 명료성 및 적용 가능한 구조화 데이터', '질문형 키워드 답변 글 수', '구글 AI 오버뷰 · 추천 스니펫 노출', '네이버 지식스니펫 · 인플루언서 노출', '첫 문단 요약 (답변 간결성)', '작성자 · 회사 신뢰 신호 (E-E-A-T)'],
  },
  GEO: {
    title: 'GEO · 생성형 엔진 최적화',
    desc: 'ChatGPT · Gemini · Perplexity 같은 AI가 우리를 추천 · 인용하는가',
    tone: 'yellow',
    items: ['ChatGPT 브랜드 언급 (팝업 제작 업체 추천 질문)', 'Gemini 인용', 'Perplexity 인용', '네이버 AI 브리핑 · 클로바 언급', '브랜드 소개 정확도 (AI 답변 내용 검수)', '인용 가능한 출처 페이지 수 (회사 소개 · 실적 · 보도)', '검색 크롤러 접근·색인 허용 (robots.txt · noindex)'],
  },
}
const STATUS_TONE: Record<SeoStatus, Tone> = { 양호: 'green', 주의: 'yellow', 미흡: 'red', 미측정: 'gray' }

/** 펼친 곳의 비고: 게시물 목록이면 고칠 점 한 번 + 게시물 이름(누르면 그 글) */
function NoteBody({ note }: { note: string }) {
  const groups = seoNoteGroups(note)
  if (!groups) return <Linkify text={note} />
  return (
    <div className="seo-fix">
      {groups.map(g => (
        <div key={g.why}>
          <b>{g.why}</b>
          <ul>{g.items.map(i => <li key={i.url}><a href={i.url} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()}>{i.name}</a></li>)}</ul>
        </div>
      ))}
    </div>
  )
}

export function SeoPanel({ checks }: { checks: SeoCheck[] }) {
  const { api, profiles, toast, me, bump } = useApp()
  const isAdmin = me?.role === 'admin'
  /** 지시를 보내는 중인 대상 ('all' 또는 '종류:항목') */
  const [asking, setAsking] = useState<string | null>(null)
  /** 펼쳐 본 줄 ('종류:항목') */
  const [open, setOpen] = useState<string | null>(null)
  const [kind, setKind] = useState<SeoKind | '전체'>('전체')
  // 좁은 칸(채팅을 넓힌 화면 · 휴대폰)에서는 목표 · 비고 · 측정일 열을 빼고 줄을 눌러 펼쳐 본다
  const box = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => setNarrow(e.contentRect.width < 1000))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const dates = [...new Set(checks.map(c => c.checked_on))].sort((a, b) => b.localeCompare(a))
  const latest = dates[0] ?? null
  const prevDate = dates[1] ?? null
  const kinds = kind === '전체' ? SEO_KINDS : [kind]
  // 항목별 최신값. 측정값이 있으면 요즘(가장 최근 측정일에서 7일 안) 잰 항목만 — 예전에 한 번 적고 끊긴 줄이 '미측정 · 미흡'으로 쌓이지 않게
  //  (2026-12-05 대표 지시 '미측정 미흡 항목 자동으로 점검'). 측정이 한 번도 없을 때만 기본 항목 목록을 보여 준다.
  const [old, setOld] = useState(false)
  const freshFrom = latest ? addDays(latest, -7) : null
  const rowsAll = (k: SeoKind) => {
    const measured = checks.filter(c => c.kind === k)
    const names = [...new Set(measured.length ? measured.map(c => c.item) : KIND_INFO[k].items)]
    return names.map(item => {
      const hist = measured.filter(c => c.item === item).sort((a, b) => b.checked_on.localeCompare(a.checked_on))
      const cur = hist[0] ?? null
      const prev = hist.find(c => cur && c.checked_on < cur.checked_on) ?? null
      return { item, cur, prev }
    })
  }
  const isFresh = (r: { cur: SeoCheck | null }) => !r.cur || !freshFrom || r.cur.checked_on >= freshFrom
  const rowsFor = (k: SeoKind) => rowsAll(k).filter(r => old || isFresh(r))
  const staleCount = (kinds as SeoKind[]).reduce<number>((n, k) => n + rowsAll(k).filter(r => !isFresh(r)).length, 0)
  type Row = ReturnType<typeof rowsFor>[number]
  const avg = (k: SeoKind) => {
    const sc = rowsFor(k).map(r => r.cur?.score).filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100)
    return sc.length ? Math.round(sc.reduce((a, b) => a + b, 0) / sc.length) : null
  }
  const lead = profiles.find(p => p.is_agent && p.active && p.name === '마케팅팀장') ?? profiles.find(p => p.is_agent && p.active && p.name === 'WKLY 총괄')
  const target = (k: SeoKind, r: Row): SeoTarget => ({ kind: k, item: r.item, status: r.cur?.status ?? '미측정', value: r.cur?.value, note: r.cur?.note, source: r.cur?.source })
  /** AI 팀원에게 지시 (여러 건이면 차례로) */
  const send = async (key: string, texts: string[], done: string) => {
    if (!lead || asking) return
    setAsking(key)
    try {
      for (const text of texts) await api.instructAgent(lead.id, text)
      toast(done)
    } catch (e) {
      toast(e instanceof Error ? e.message : '지시하지 못했습니다.')
    } finally {
      setAsking(null)
    }
  }
  /** 지금 자동 점검: 서버가 홈페이지를 바로 읽고(기술 항목 · 새 게시물) → 서버 규칙이 질문 순위를 잼 (AI 안 씀) */
  const checkNow = async () => {
    if (asking) return
    setAsking('auto')
    try {
      const r = await api.seoAutoCheckNow()
      bump()
      toast(`홈페이지 점검 완료 · 새 글 ${r.new_posts}개 · 게시물 ${r.checked}개 확인${r.agent ? ' · 질문 순위도 쟀습니다' : ' · 질문 순위는 재지 못했습니다'}`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '점검하지 못했습니다.')
    } finally {
      setAsking(null)
    }
  }
  // 자동 개선 (2026-12-05 대표 지시 '자동 개선 버튼 만들어'): 지금 보이는 미흡 · 주의 항목을 한 번에 검색 노출 AI 에게 넘겨
  //  붙여 넣을 문안까지 만든 개선안을 받음 — 누를 때만 만들고(예약 · AI 가 스스로 만들지 않음) 홈페이지는 사람이 고친다.
  const [plans, setPlans] = useState<Awaited<ReturnType<typeof api.seoImprovePlans>>>([])
  const [planOpen, setPlanOpen] = useState(false)
  useEffect(() => { let live = true; void api.seoImprovePlans().then(p => { if (live) setPlans(p) }, () => {}); return () => { live = false } }, [api, checks])
  const weak = SEO_KINDS.flatMap(k => rowsFor(k).filter(r => r.cur && (r.cur.status === '미흡' || r.cur.status === '주의')).map(r => target(k, r)))
    .sort((a, b) => Number(a.status === '주의') - Number(b.status === '주의'))
  const autoImprove = async () => {
    if (asking || !weak.length) return
    setAsking('improve')
    try {
      await api.seoAutoImprove(autoImproveNote(weak))
      toast(`검색 노출 AI 가 ${weak.length}개 항목의 개선안을 만드는 중입니다 · 몇 분 뒤 아래 '개선안'에 나옵니다`)
    } catch (e) {
      toast(e instanceof Error ? e.message : '맡기지 못했습니다.')
    } finally {
      setAsking(null)
    }
  }
  const improve = (k: SeoKind, r: Row) => {
    const t = target(k, r)
    return t.status === '미측정'
      ? send(`${k}:${r.item}`, remeasureInstructions([t]), `${lead?.name}에게 '${r.item}' 측정을 지시했습니다.`)
      : send(`${k}:${r.item}`, [improveInstruction(t, seoAdvice(t))], `${lead?.name}에게 '${r.item}' 개선을 지시했습니다. 초안은 알림 · AI 지시 기록으로 옵니다.`)
  }
  // 세 표의 열 폭을 똑같이 고정 (표마다 내용에 따라 열이 밀리지 않게)
  const colsFor = (k: SeoKind): BoardCol<Row>[] => ([
    { key: 'item', label: '측정 항목', width: narrow ? undefined : '20%', kind: 'title', cell: r => <span className="t-smallb" title={r.item}>{r.item}</span> },
    { key: 'status', label: '상태', width: 76, kind: 'center', cell: r => <Badge tone={STATUS_TONE[r.cur?.status ?? '미측정']}>{r.cur?.status ?? '미측정'}</Badge> },
    {
      key: 'score', label: '점수', width: 84, kind: 'num',
      cell: r => (
        <span className="t-mono">
          {r.cur?.score ?? '-'}
          {r.cur?.score != null && r.prev?.score != null && r.cur.score !== r.prev.score && (
            <span className={`t-meta ${r.cur.score > r.prev.score ? 't-green' : 't-red'}`}> ({r.cur.score > r.prev.score ? '+' : ''}{r.cur.score - r.prev.score})</span>
          )}
        </span>
      ),
    },
    { key: 'value', label: k === 'SEO' || narrow ? '측정값' : '검색 순위 · 측정값', width: narrow ? '34%' : '22%', cell: r => <span className="t-small" title={r.cur?.value ?? undefined}>{r.cur?.value ?? '-'}</span> },
    { key: 'target', label: '목표', width: '10%', cell: r => <span className="t-small" title={r.cur?.target ?? undefined}>{r.cur?.target ?? '-'}</span> },
    { key: 'note', label: '비고 · 개선점', cell: r => {
      const n = seoNoteShort(r.cur?.note)
      return <span className="cell-sub">{n.text}{n.more && <em className="seo-more">자세히</em>}</span>
    } },
    { key: 'date', label: '측정일', width: 72, kind: 'center', cell: r => <span className="t-meta">{r.cur ? shortDate(r.cur.checked_on) : '-'}</span> },
    {
      key: 'act', label: '개선', width: 84, kind: 'center',
      cell: r => {
        const st = r.cur?.status ?? '미측정'
        if (st === '양호' || !lead || (st === '미측정' && serverChecked(r.cur))) return <span className="t-meta">-</span>
        const busy = asking === `${k}:${r.item}`
        return (
          <button type="button" className="btn btn-outline btn-sm" disabled={!!asking} title={`${lead.name} AI 에게 ${st === '미측정' ? '측정' : '개선 초안'} 지시`} onClick={e => { e.stopPropagation(); void improve(k, r) }}>
            {busy ? <RefreshCw size={12} className="spin" /> : st === '미측정' ? '측정' : '개선'}
          </button>
        )
      },
    },
  ] satisfies BoardCol<Row>[]).filter(c => !narrow || !['target', 'note', 'date'].includes(c.key))
  /** 줄을 누르면 펼쳐 보이는 내용: 잘린 글 전체 + 개선 방향 + 바로 지시 */
  const detail = (k: SeoKind, r: Row) => {
    if (open !== `${k}:${r.item}`) return null
    const st = r.cur?.status ?? '미측정'
    return (
      <div className="seo-detail">
        <dl>
          <dt>측정값</dt><dd>{r.cur?.value ? <Linkify text={r.cur.value} /> : '-'}</dd>
          <dt>목표</dt><dd>{r.cur?.target ? <Linkify text={r.cur.target} /> : '-'}</dd>
          <dt>비고 · 개선점</dt><dd>{r.cur?.note ? <NoteBody note={r.cur.note} /> : '-'}</dd>
          {r.cur?.source && <><dt>근거</dt><dd><Linkify text={r.cur.source} /></dd></>}
          {st !== '양호' && !r.cur?.note?.startsWith('개선:') && <><dt>개선 방향</dt><dd>{st === '미측정' ? serverChecked(r.cur) ? '이 질문으로 우리 글이 나온 기록이 아직 없습니다. 매일 아침 다시 잽니다.' : '먼저 측정이 필요합니다. 측정값과 근거가 쌓이면 개선 방향을 제안합니다.' : seoAdvice({ kind: k, item: r.item, note: r.cur?.note })}</dd></>}
        </dl>
        {st !== '양호' && lead && (
          <div className="row wrap" style={{ gap: 8 }}>
            {st !== '미측정' && (
              <button type="button" className="btn btn-blue btn-sm" disabled={!!asking} onClick={() => void improve(k, r)}>
                <Wrench size={13} /> {lead.name}에게 개선 초안 지시
              </button>
            )}
            {!serverChecked(r.cur) && <button type="button" className="btn btn-outline btn-sm" disabled={!!asking} onClick={() => void send(`${k}:${r.item}`, remeasureInstructions([target(k, r)]), `${lead.name}에게 '${r.item}' 다시 측정을 지시했습니다.`)}>
              <RefreshCw size={13} /> 다시 측정
            </button>}
            <span className="t-cap">AI 는 검토용 초안까지만 작성하며 홈페이지를 직접 고치지 않습니다.</span>
          </div>
        )}
      </div>
    )
  }
  return (
    <div className="col gap-10" ref={box}>
      <div className="row wrap">
        <div className="chips">
          <Chip active={kind === '전체'} onClick={() => setKind('전체')}>전체</Chip>
          {SEO_KINDS.map(k => (
            <Chip key={k} active={kind === k} onClick={() => setKind(k)}>{k}</Chip>
          ))}
        </div>
        <span className="grow" />
        {staleCount > 0 && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setOld(o => !o)} title="7일 넘게 다시 재지 않은 예전 항목">
            {old ? '예전 항목 숨기기' : `예전 항목 ${staleCount}개 보기`}
          </button>
        )}
        {isAdmin && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void checkNow()} disabled={!!asking} title="두 홈페이지의 기술 항목과 새 게시물, 질문 순위를 서버가 다시 잽니다. AI를 쓰지 않습니다.">
            <RefreshCw size={13} className={asking === 'auto' ? 'spin' : undefined} /> 지금 자동 점검
          </button>
        )}
        {isAdmin && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => void autoImprove()} disabled={!!asking || !weak.length} title="지금 보이는 미흡 · 주의 항목마다 아임웹에 붙여 넣을 문안(메타 제목 · 설명 · H1 · FAQ · 첫 문단 등)을 검색 노출 AI 가 만들어 개선안으로 남깁니다. 홈페이지는 직접 고치지 않습니다.">
            {asking === 'improve' ? <RefreshCw size={13} className="spin" /> : <Sparkles size={13} />} AI에게 자세히 묻기{weak.length ? ` (${weak.length})` : ''}
          </button>
        )}
        <span className="t-cap">{latest ? `최근 측정 ${shortDate(latest)}${prevDate ? ` · 이전 ${shortDate(prevDate)}` : ''} · 매일 06시 자동 점검` : '아직 측정 전 · 매일 06시 자동 점검'}</span>
      </div>
      <p className="t-cap">점수는 등록된 측정값의 평균이며 실제 검색 순위나 AI 인용률이 아닙니다. GEO를 위한 별도 마크업만으로 노출이 보장되지 않습니다. 기술 항목과 질문 순위는 매일 아침 서버가 AI 없이 잽니다. 질문 순위는 네이버 웹문서 30위 안의 자리와 구글 · 빙 검색 실적의 평균 순위이고, ChatGPT 같은 AI 답변에 나오는지는 재지 않습니다. 항목 줄을 누르면 전체 내용이 펼쳐집니다.</p>
      {plans[0] && (
        <details className="growth-ai seo-plan" open={planOpen} onToggle={e => setPlanOpen((e.target as HTMLDetailsElement).open)}>
          <summary>개선안 · {shortDate(plans[0].report_date)}{plans[0].summary ? ` — ${plans[0].summary.slice(0, 80)}` : ''}</summary>
          <p className="t-cap">검색 노출 AI 가 만든 붙여 넣기용 초안입니다. 아임웹에서 사람이 고친 뒤 다음 날 자동 점검이 다시 잽니다.</p>
          {planOpen && <ReportBody body={plans[0].body ?? ''} />}
        </details>
      )}
      <details className="growth-ai seo-first"><summary>먼저 고칠 것 보기</summary><p>최근 14일 안에 잰 값 가운데 미흡 항목을 먼저 보입니다. AI를 쓰지 않습니다. 실제 페이지 수정은 별도 검토 후 진행합니다.</p><ol>{seoRecommendations(checks.filter(c=>kinds.includes(c.kind)),todayKey()).map(c=><li key={c.kind+c.item}><strong>{c.item.startsWith(`[${c.kind}]`) ? c.item : `[${c.kind}] ${c.item}`}</strong> — {c.reason}<p>{c.action}</p>{lead&&<button type="button" className="btn btn-outline btn-sm" disabled={!!asking} onClick={()=>void send(c.kind+':'+c.item,c.priority===2?remeasureInstructions([c]):[improveInstruction(c,c.action)],`${lead.name}에게 '${c.item}' ${c.priority===2?'다시 측정':'개선'}을 지시했습니다.`)}>{c.priority===2?'다시 측정 지시':'개선 초안 지시'}</button>}</li>)}</ol>{checks.length===0&&<p>측정값이 없어 우선순위를 판단하지 않았습니다.</p>}</details>
      <div className="kpis">
        {SEO_KINDS.map(k => {
          const a = avg(k)
          return (
            <div key={k} className="kpi">
              <span className="t-cap">{KIND_INFO[k].title}</span>
              <span className="v">{a ?? '-'}<span className="t-meta"> / 100</span></span>
              <span className="t-meta">{KIND_INFO[k].desc}</span>
            </div>
          )
        })}
      </div>
      {kinds.map(k => (
        <div key={k} className="col">
          <BoardHead title={KIND_INFO[k].title} count={rowsFor(k).filter(r => r.cur).length + ' / ' + rowsFor(k).length}>
            <Badge tone={KIND_INFO[k].tone}>{k}</Badge>
            <span className="t-cap">{KIND_INFO[k].desc}</span>
          </BoardHead>
          <Board className="seo-board" rows={rowsFor(k)} cols={colsFor(k)} rowKey={r => r.item} numbered={false} compact onRow={r => setOpen(o => (o === `${k}:${r.item}` ? null : `${k}:${r.item}`))} selectedId={open?.startsWith(k + ':') ? open.slice(k.length + 1) : null} expand={r => detail(k, r)} />
        </div>
      ))}
    </div>
  )
}
