// 승인한 팝업 스케줄 · 팝업 아이템을 홈페이지에 옮기는 칸 (배포 단계) — 검수에 보낸 그때의 글만 씀. 게시는 사람이
import { useState } from 'react'
import { Copy, Download, FileUp } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useAction, useApp } from '../../lib/app'
import { copyText } from '../../lib/board'
import { homeHtml, itemText, queueRows, readPosted } from '../../lib/studio/popup'
import type { PopupPart, PopupRow } from '../../lib/studio/popupApi'
import { Button } from '../ui'
import './Popup.css'

export function PopupPost({ row, part, open, onDone }: { row: PopupRow; part: PopupPart; /** 승인된 때. 배포한 뒤에는 주소만 */ open: boolean; onDone: (firstUrl: string) => Promise<void> }) {
  const { api, toast } = useApp()
  const { run, busy } = useAction()
  const doc = part === 'home' ? row.home_doc : row.item_doc
  const [urls, setUrls] = useState<Record<string, string>>(() => Object.fromEntries((row.item_doc?.items ?? []).map(i => [i.id, row.links[i.id] ?? ''])))
  if (!doc) return null
  const copy = (label: string, v: string) => void copyText(v).then(ok => toast(ok ? `${label} 복사했습니다.` : '복사하지 못했습니다. 다시 눌러 주세요.'))
  if (part === 'home') {
    const body = async () => {
      const html = homeHtml(doc)
      try {
        const text = new DOMParser().parseFromString(html.replace(/<\/(p|h\d|tr|div)>|<br>/g, '$&\n'), 'text/html').body.textContent ?? ''
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })])
        toast('본문을 복사했습니다. 글쓰기 칸에 붙여 넣어 주세요.')
      } catch { toast('이 브라우저에서는 서식을 함께 복사하지 못합니다. PC 크롬에서 다시 눌러 주세요.') }
    }
    return <ol className="iva-steps">
      <li><span>홈페이지 팝업 스케줄에서 글쓰기를 열고 분류를 &apos;{doc.region === '페스티벌' ? doc.region : `${doc.region}팝업`}&apos;으로 고릅니다.</span></li>
      <li><span>제목과 본문을 붙여 넣습니다. 모양이 달라지면 글쓰기의 코드 보기에 코드를 넣습니다.</span><span className="iva-btns"><Button kind="outline" size="sm" onClick={() => copy('제목을', doc.title.trim())}><Copy size={13} /> 제목 복사</Button><Button kind="outline" size="sm" onClick={() => void body()}><Copy size={13} /> 본문 복사</Button><Button kind="outline" size="sm" onClick={() => copy('코드를', homeHtml(doc))}><Copy size={13} /> 코드 복사</Button></span></li>
      <li><span>사진을 &apos;[대표 사진 넣기]&apos; 자리에 넣고 그 글자는 지웁니다.</span></li>
      <li><span>올린 뒤 주소를 적습니다.</span></li>
    </ol>
  }
  const rows = queueRows(doc, doc.items), full = rows.every(r => urls[r.n]?.trim())
  const save = (done: boolean) => run(async () => { await api.postPopup(row.id, urls); if (done) await onDone(urls[rows[0].n].trim()) }, done ? undefined : '주소를 저장했습니다.')
  const take = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 1)], { type: 'application/json' })); a.download = '글목록.json'; a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const bring = async (f: File) => { try { const got = readPosted(await f.text(), doc.items); setUrls(u => ({ ...u, ...got })); toast(`주소 ${Object.keys(got).length}개를 채웠습니다. 저장해 주세요.`) } catch (e) { toast(friendlyError(e)) } }
  return <div className="pop-post">
    {open && <p className="rv-sub">홈페이지 팝업 아이템 게시판에 사진 한 장마다 글 하나로 올리고, 올린 주소를 적어 주세요.</p>}
    <div className="iva-btns">{open && <Button kind="outline" size="sm" onClick={take}><Download size={13} /> 글 목록 받기</Button>}
      <label className="btn btn-outline btn-sm st-pick"><FileUp size={13} /> 게시 결과로 주소 채우기<input type="file" accept=".json,application/json" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void bring(f) }} /></label></div>
    <ul>{rows.map((r, i) => <li key={r.n}>
      <div><b>{i + 1}. {r.t2}</b><span className="rv-sub">{r.cat}</span></div>
      {open && <span className="iva-btns"><Button kind="outline" size="sm" onClick={() => copy('제목을', r.sub)}><Copy size={13} /> 제목</Button><Button kind="outline" size="sm" onClick={() => copy('글을', itemText(r))}><Copy size={13} /> 글</Button></span>}
      <input className="input" type="url" inputMode="url" value={urls[r.n] ?? ''} placeholder="https://www.thewklyn.com/…" aria-label={`${r.t2} 주소`} onChange={e => { const v = e.target.value; setUrls(u => ({ ...u, [r.n]: v })) }} />
    </li>)}</ul>
    <div className="iva-btns">
      <Button kind="outline" disabled={busy} onClick={() => void save(false)}>주소 저장</Button>
      {open && <Button kind="primary" disabled={busy || !full} onClick={() => void save(true)}>배포완료로 표시</Button>}
    </div>
    {open && !full && <p className="rv-sub">주소를 모두 적으면 배포완료로 표시할 수 있습니다.</p>}
  </div>
}
