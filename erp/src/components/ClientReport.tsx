// 고객용 진행 보고 (2026-12-31) — 그 주에 끝난 일 · 다음 할 일 · 현장 사진을 미리 채워 두고, 사람이 보고 PDF 로 만들어 메일에 붙임 (보내기는 메일 창에서 사람이)
//  금액 · 업체 · 사람 이름 같은 줄은 처음부터 꺼 두고, 켜거나 고쳐도 걸리는 동안에는 만들지 못함 · 저절로 만들거나 알리지 않음
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, Download, Mail, Plus } from 'lucide-react'
import { Button, Modal } from './ui'
import { friendlyError } from '../lib/api'
import { useApp } from '../lib/app'
import { addDays, todayKey } from '../lib/date'
import { MAX_LINE, MAX_NAME, MAX_PHOTOS, buildClientReport, cleanLine, dayText, firstWeek, heldKind, leakRules, pickPhotos, reportLeaks, reportTasks, reportWeek, unsafe, type LeakRule, type ReportWeek } from '../lib/clientReport'
import type { ReportPdf } from '../lib/clientReportPdf'
import { dayGroups, fieldKind, pathDay, siteFolders, viewableFiles } from '../lib/fieldPhotos'
import { serverDriveToken, uploadLarge } from '../lib/gdrive'
import { openCompose } from '../lib/mailCompose'
import { mailCompanyOf } from '../lib/mailRules'
import { kstDay as kstDayOf } from '../lib/siteDaily'
import { kstDay, vendorNamesOf } from '../lib/submitDocs'
import type { Client, FieldUpload, Project, SiteFolderRow, Task } from '../lib/types'
import './ClientReport.css'

const pdf = () => import('../lib/clientReportPdf')
interface Photo { id: string; name: string; mime: string; day: string; held: string | null }
interface Line { id: number; text: string; when?: string; on: boolean }
let ids = 0

/** 글 길이만큼 늘어나는 한 줄 칸 (긴 글이 잘리지 않게 · 줄 바꿈은 빈칸으로) */
function Grow({ value, max, label, onChange, focus }: { value: string; max: number; label: string; onChange: (s: string) => void; focus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px` }
    fit()
    let w = el.clientWidth
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; fit() } })
    ro.observe(el)
    return () => ro.disconnect()
  }, [value])
  return <textarea ref={ref} className="textarea crp-in" rows={1} value={value} maxLength={max} aria-label={label} autoFocus={focus} onChange={e => onChange(cleanLine(e.target.value))} />
}

function Lines({ title, list, rules, onChange }: { title: string; list: Line[]; rules: LeakRule[]; onChange: (l: Line[]) => void }) {
  const set = (id: number, p: Partial<Line>) => onChange(list.map(x => (x.id === id ? { ...x, ...p } : x)))
  const [added, setAdded] = useState(0)
  return (
    <section className="crp-sec" aria-label={title}>
      <h3 className="crp-h">{title} <span>{list.filter(x => x.on && x.text.trim()).length}줄</span></h3>
      {!list.length && <p className="crp-note">적힌 할 일이 없습니다. 보고할 내용이 있으면 줄을 더해 주세요.</p>}
      <ul className="crp-lines">
        {list.map(x => {
          const why = unsafe(x.text, rules)
          return (
            <li key={x.id} className={x.on ? 'on' : ''}>
              <input type="checkbox" checked={x.on} onChange={e => set(x.id, { on: e.target.checked })} aria-label={`${x.text || '새 줄'} 넣기`} />
              <Grow value={x.text} max={MAX_LINE} label={`${title} 내용`} focus={x.id === added} onChange={text => set(x.id, { text })} />
              {x.when && <span className="crp-when">{x.when}</span>}
              {why.length > 0 && <p className={`crp-why${x.on ? ' stop' : ''}`}>{x.on ? '고치거나 빼 주세요' : '빼 두었습니다'} · {why.join(' · ')}</p>}
            </li>
          )
        })}
      </ul>
      <button type="button" className="btn btn-outline btn-sm crp-add" onClick={() => { setAdded(++ids); onChange([...list, { id: ids, text: '', on: true }]) }}><Plus size={13} /> 줄 더하기</button>
    </section>
  )
}

export function ClientReport({ project: p, tasks, clients, onClose }: { project: Project; tasks: Task[]; clients: Client[]; onClose: () => void }) {
  const { api, profiles, toast } = useApp()
  const demo = api.mode === 'demo'
  const today = todayKey()
  const [week, setWeek] = useState<ReportWeek>(() => firstWeek(today))
  const [name, setName] = useState(cleanLine(p.name).trim().slice(0, MAX_NAME))
  const [rules, setRules] = useState<LeakRule[] | null>(null)
  const [bad, setBad] = useState<string | null>(null)
  const [again, setAgain] = useState(0)
  const [site, setSite] = useState<{ uploads: FieldUpload[]; folders: SiteFolderRow[]; bad: boolean } | null>(null)
  const [done, setDone] = useState<Line[]>([])
  const [next, setNext] = useState<Line[]>([])
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const [cut, setCut] = useState(false) // 일부 폴더의 사진을 못 읽음
  const [picked, setPicked] = useState<string[]>([])
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const extra = useRef<{ previews: Record<string, string>; turns: Record<string, number> }>({ previews: {}, turns: {} })
  const [turns, setTurns] = useState<Record<string, number>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [view, setView] = useState<{ urls: string[] } | null>(null)
  const made = useRef<{ key: string; pdf: ReportPdf } | null>(null)
  const start = useRef(tasks)

  // 막을 이름을 모두 받아야 만들 수 있음 (못 받으면 업체 이름이 든 줄을 알아볼 수 없음)
  useEffect(() => {
    let alive = true
    setBad(null)
    void Promise.all([api.listPayments({ projectId: p.id }), api.listBudgetLines(p.id), api.listContacts()]).then(([pay, lines, contacts]) => {
      if (!alive) return
      const plain = (s: string) => s.replace(/\s+/g, '')
      const others = clients.filter(c => c.id !== p.client_id && !plain(p.name).includes(plain(c.name)))
      const workers = pay.flatMap(x => (x.labor as { workers?: { name?: string }[] } | null)?.workers ?? []).map(w => String(w?.name ?? ''))
      const mine = clients.find(c => c.id === p.client_id)?.name.trim()
      setRules(leakRules({
        vendors: [...vendorNamesOf(pay, lines), ...workers].filter(x => x.trim() !== mine), people: profiles.map(x => x.name),
        clients: others.map(c => c.name), contacts: contacts.filter(c => others.some(o => o.id === c.client_id)).map(c => c.name),
      }))
    }).catch(e => alive && setBad(friendlyError(e)))
    return () => { alive = false }
    // 여는 동안 다른 사람이 고쳐도 쓰던 글이 바뀌지 않게 한 번만 받음
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, p.id, again])
  useEffect(() => {
    let alive = true
    void Promise.all([api.listFieldUploads(30, p.id).catch(() => null), api.listSiteFolders(p.id).catch(() => null)])
      .then(([u, f]) => alive && setSite({ uploads: u ?? [], folders: f ?? [], bad: !u || !f }))
    return () => { alive = false }
  }, [api, p.id])

  useEffect(() => {
    if (!rules) return
    const t = reportTasks(start.current, week, today)
    const line = (x: { text: string; when?: string }): Line => ({ id: ++ids, ...x, on: !unsafe(x.text, rules).length })
    setDone(t.done.map(text => line({ text })))
    setNext(t.next.map(line))
  }, [rules, week, today])

  // 그 주에 찍은 사진: 날짜 묶음 + 그 밖의 현장 폴더(준공 · 날짜 폴더) · 실측 · 하자 · 참고 폴더는 보이되 고르지 않음
  useEffect(() => {
    if (!site) return
    let alive = true
    const made: string[] = []
    setPhotos(null)
    setCut(false)
    void (async () => {
      let list: Photo[] = []
      const inWeek = (d: string) => d >= week.from && d <= week.to
      const g = dayGroups(site.uploads, siteFolders(site.folders))
      const seen = new Set(site.uploads.flatMap(r => (r.files ?? []).map(f => f.id)))
      const add = (f: { id: string; name: string; mime: string }, day: string, held: string | null) => { if (fieldKind(f.mime) === 'image' && inWeek(day)) list.push({ id: f.id, name: f.name, mime: f.mime, day, held }) }
      if (!demo) {
        for (const d of g.days) for (const f of d.files) add(f, d.day, null)
        const near = g.rest.filter(f => (pathDay(f.path) ? inWeek(f.when) : f.when >= week.from)).slice(0, 24)
        const got = await Promise.all(near.map(f => api.listFolderMedia(p.id, f.id).catch(() => null)))
        if (alive) setCut(got.includes(null))
        near.forEach((f, i) => {
          const files = got[i] ?? []
          const when = new Map(files.map(x => [x.id, pathDay(f.path) ?? kstDayOf(x.modified_at)]))
          for (const x of viewableFiles(files.map(x => ({ id: x.id, name: x.name.normalize('NFC'), mime: x.mime_type ?? '', size: x.size ?? 0 })))) if (!seen.has(x.id)) add(x, when.get(x.id) ?? '', heldKind(f.path))
        })
      } else list = [0, 1, 2, 3, 4].map(i => ({ id: `demo-${i}`, name: '', mime: 'image/jpeg', day: addDays(week.from, Math.floor(i / 2)), held: i === 4 ? '실측' : null }))
      list.sort((a, b) => Number(!!a.held) - Number(!!b.held) || a.day.localeCompare(b.day))
      list = list.slice(0, 120)
      if (!alive) return
      setPhotos(list)
      setPicked(pickPhotos(list))
      if (!list.length) return
      if (demo) {
        const m = await pdf()
        const urls = await Promise.all(list.map(async (f, i) => [f.id, URL.createObjectURL(await m.demoPhoto(i))] as const))
        made.push(...urls.map(x => x[1]))
        if (alive) setThumbs(Object.fromEntries(urls))
        else made.forEach(URL.revokeObjectURL)
        return
      }
      const key = list.map(f => f.id)
      const [token, previews, turned] = await Promise.all([serverDriveToken(() => api.driveAccessToken()), api.fieldPreviewUrls(key).catch(() => ({})), api.fieldTurns(key).catch(() => ({}))])
      if (!alive) return
      extra.current = { previews, turns: turned }
      setTurns(turned)
      setThumbs(previews)
      const left = key.filter(id => !(previews as Record<string, string>)[id])
      if (!token || !left.length) return
      const { driveThumb } = await pdf()
      // 한 번에 4장씩만 물음
      await Promise.all([0, 1, 2, 3].map(async () => {
        for (let id = left.shift(); id && alive; id = left.shift()) {
          const url = await driveThumb(id, token, 480), at = id
          if (url && alive) setThumbs(t => ({ ...t, [at]: url }))
        }
      }))
    })()
    return () => { alive = false; made.forEach(URL.revokeObjectURL) }
  }, [api, p.id, site, week, demo])

  useEffect(() => {
    // 미리 보기는 첫 쪽부터 · 돌아오면 맨 위부터
    document.querySelector('.dialog:has(.crp, .crp-pages) > .inner')?.scrollTo(0, 0)
    return () => view?.urls.forEach(URL.revokeObjectURL)
  }, [view])

  const doc = useMemo(() => buildClientReport({ company: mailCompanyOf(p), name, week, done: done.filter(x => x.on), next: next.filter(x => x.on), photos: (photos ?? []).filter(f => picked.includes(f.id)).sort((a, b) => a.day.localeCompare(b.day)) }), [p, name, week, done, next, photos, picked])
  const stop = rules ? [...new Set(reportLeaks(doc, rules))] : []
  const empty = !doc.done.length && !doc.next.length && !doc.photos.length
  const why = bad ? '업체와 담당자 이름을 불러오지 못해 만들 수 없습니다.' : !rules || !photos ? '자료를 불러오는 중입니다.'
    : !doc.name ? '프로젝트 이름을 적어 주세요.' : stop.length ? `고객에게 보이면 안 되는 글이 있습니다 (${stop.join(' · ')})` : empty ? '넣을 내용을 골라 주세요.' : null
  const toMail = !demo && !!p.drive_url

  /** 미리 본 것과 저장하는 것이 같은 파일이게, 바뀐 것이 없으면 만든 것을 다시 씀 */
  const make = async (): Promise<ReportPdf> => {
    const key = JSON.stringify(doc)
    if (made.current?.key === key) return made.current.pdf
    const m = await pdf()
    const x = extra.current
    const token = demo ? null : await serverDriveToken(() => api.driveAccessToken())
    const out = await m.makeReportPdf(doc, rules!, today, id => {
      const f = photos!.find(q => q.id === id)!
      return demo ? m.demoPhoto(Number(id.slice(5))) : m.drivePhoto(f, token, x.turns[id] ?? 0, x.previews[id])
    }, setBusy)
    if (out.missed.length) {
      setPicked(l => l.filter(id => !out.missed.includes(id)))
      throw new Error(`사진 ${out.missed.length}장을 받지 못해 뺐습니다. 확인하고 다시 눌러 주세요.`)
    }
    made.current = { key, pdf: out }
    return out
  }
  const act = (work: (r: ReportPdf) => Promise<void> | void) => async () => {
    if (busy || why) return
    setBusy('PDF 만드는 중')
    try { await work(await make()) } catch (e) { toast(friendlyError(e)) } finally { setBusy(null) }
  }
  const look = act(r => setView({ urls: r.pages.map(b => URL.createObjectURL(b)) }))
  const save = act(r => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(r.file)
    a.download = r.file.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  })
  const mail = act(async ({ file }) => {
    const step = (n: number) => setBusy(`드라이브에 저장하는 중 ${Math.round(n * 100)}%`)
    step(0)
    const s = await api.submitDocStart(p.id, '기타 제출', { name: file.name, mime: file.type, size: file.size, day: kstDay() })
    if (!s) throw new Error('이 프로젝트는 드라이브 폴더가 아직 없습니다. 내려받아 보내 주세요.')
    const g = await uploadLarge('', file, s.folder_id, async () => s.url, step)
    if (!g.id) throw new Error('올린 뒤 파일 정보를 받지 못했습니다.')
    await api.submitDocDone(p.id, { file_id: g.id, folder_id: s.folder_id })
    onClose()
    openCompose({ projectId: p.id, files: [{ src: 'drive', id: g.id, name: file.name }], start: '진행 보고' })
  })
  const toggle = (id: string) => {
    if (!picked.includes(id) && picked.length >= MAX_PHOTOS) return toast(`사진은 ${MAX_PHOTOS}장까지 넣을 수 있습니다.`)
    setPicked(l => (l.includes(id) ? l.filter(x => x !== id) : [...l, id]))
  }
  const weeks: [string, ReportWeek][] = [['지난주', reportWeek(addDays(today, -7))], ['이번 주', reportWeek(today)]]

  // 본문 칸 안에 그리면 창 위아래가 그 칸에 잘림
  return createPortal(
    <Modal over wide title="진행 보고" onClose={() => !busy && onClose()} actions={<>
      <p className={`crp-state${stop.length || bad ? ' stop' : ''}`} role="status">
        {busy ?? why ?? (toMail ? '만들면 드라이브에 저장하고 메일 쓰기 창에 붙입니다.' : demo ? '체험 모드에서는 미리 보기와 내려받기만 됩니다.' : '드라이브 폴더가 아직 없어 내려받기만 됩니다.')}
        {bad && <> <button type="button" className="link-btn" onClick={() => setAgain(n => n + 1)}>다시</button></>}
      </p>
      {view ? <Button kind="outline" disabled={!!busy} onClick={() => setView(null)}>고치기</Button> : <Button kind={toMail ? 'outline' : 'primary'} disabled={!!busy || !!why} onClick={() => void look()}>미리 보기</Button>}
      <Button kind={!toMail && view ? 'primary' : 'outline'} disabled={!!busy || !!why} onClick={() => void save()}><Download size={13} /> 내려받기</Button>
      {toMail && <Button kind="primary" disabled={!!busy || !!why} onClick={() => void mail()}><Mail size={13} /> PDF 만들고 메일 쓰기</Button>}
    </>}>
      {view ? <div className="crp-pages">{view.urls.map((u, i) => <img key={u} src={u} alt={`진행 보고 ${i + 1}쪽`} />)}</div> : (
        <div className="crp" {...(busy ? { inert: '' } : {})}>
          <div className="crp-top">
            <div className="seg" role="group" aria-label="보고할 주">
              {weeks.map(([label, w]) => <button key={label} type="button" className={w.from === week.from ? 'on' : ''} aria-pressed={w.from === week.from} onClick={() => w.from !== week.from && setWeek(w)}>{label}</button>)}
            </div>
            <span className="crp-note">{dayText(week.from)} ~ {dayText(week.to)}</span>
          </div>
          <label className="crp-name"><span>보고서에 적을 프로젝트 이름</span><Grow value={name} max={MAX_NAME} label="보고서에 적을 프로젝트 이름" onChange={setName} /></label>
          {rules ? <>
            <Lines title="한 일" list={done} rules={rules} onChange={setDone} />
            <Lines title="다음 할 일" list={next} rules={rules} onChange={setNext} />
          </> : <p className="crp-note">{bad ?? '할 일을 불러오는 중입니다.'}</p>}
          <section className="crp-sec" aria-label="현장 사진">
            <h3 className="crp-h">현장 사진 <span>{picked.length}장 · {MAX_PHOTOS}장까지</span></h3>
            <p className="crp-note">{!photos ? '사진을 불러오는 중입니다.' : site?.bad || cut ? '사진 목록을 모두 받지 못했습니다. 창을 다시 열어 주세요.' : !photos.length ? '이 주에 찍은 현장 사진이 없습니다.' : '누르면 넣고 뺍니다. 금액이나 얼굴, 차량 번호가 찍힌 사진은 빼 주세요.'}</p>
            {!!photos?.length && (
              <ul className="crp-photos">
                {photos.map((f, i) => (
                  <li key={f.id}>
                    <button type="button" aria-pressed={picked.includes(f.id)} aria-label={`${dayText(f.day)} 사진 ${i + 1}`} onClick={() => toggle(f.id)}>
                      {thumbs[f.id] ? <img src={thumbs[f.id]} alt="" loading="lazy" referrerPolicy="no-referrer" style={turns[f.id] ? { transform: `rotate(${turns[f.id]}deg)` } : undefined} /> : <span className="crp-ph">사진</span>}
                      <span className="crp-day">{picked.includes(f.id) && <Check size={13} aria-hidden />}{dayText(f.day)}{f.held && ` · ${f.held}`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </Modal>, document.body)
}
