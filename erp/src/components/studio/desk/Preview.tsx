// 인스타그램에서 보일 모습 (2026-12-24): 넘겨 보기 · 게시글 두 줄에서 잘리는 곳 · 프로필 격자에서 잘리는 곳
import { useEffect, useState } from 'react'
import { Bookmark, ChevronLeft, ChevronRight, Heart, MessageCircle, Send, X } from 'lucide-react'
import { sizeOf } from '../../../lib/studio/layers'
import type { SeriesKey, StudioDoc } from '../../../lib/studio/model'
import type { Pictures } from '../../../lib/studio/pictures'
import { Dialog } from './Dialog'
import { PageCanvas } from '../PageCanvas'

export function Preview({ series, doc, pics, caption, start, onClose }: { series: SeriesKey; doc: StudioDoc; pics: Pictures; caption: string; start: number; onClose: () => void }) {
  const [n, setN] = useState(start), [open, setOpen] = useState(false), [grab, setGrab] = useState<number | null>(null), count = doc.pages.length, s = sizeOf(doc), story = s.key === 'story'
  const go = (by: number) => setN(v => Math.min(count - 1, Math.max(0, v + by)))
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1) }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }) // go 는 count 만 씀
  return (
    <Dialog label="인스타그램 미리 보기" onClose={onClose}>
      <div className="dk-insta">
        <section className="dk-phone">
          {!story && <header><i>W</i><b>theweekly_magazine</b></header>}
          <div className="dk-slide" style={{ aspectRatio: `${s.w} / ${s.h}` }} onPointerDown={e => setGrab(e.clientX)} onPointerUp={e => { if (grab != null && Math.abs(e.clientX - grab) > 40) go(e.clientX < grab ? 1 : -1); setGrab(null) }}>
            <PageCanvas series={series} doc={doc} pics={pics} page={n} width={780} label={`${n + 1}번째 장`} />
            {n > 0 && <button type="button" className="prev" aria-label="앞 장" onClick={() => go(-1)}><ChevronLeft size={18} /></button>}
            {n < count - 1 && <button type="button" className="next" aria-label="다음 장" onClick={() => go(1)}><ChevronRight size={18} /></button>}
            {count > 1 && <span className="dk-no">{n + 1}/{count}</span>}
          </div>
          {!story && <>
            <div className="dk-acts"><Heart size={20} /><MessageCircle size={20} /><Send size={20} /><span>{count > 1 && doc.pages.map((_, i) => <i key={i} className={i === n ? 'on' : ''} />)}</span><Bookmark size={20} /></div>
            <p className={open ? '' : 'cut'}><b>theweekly_magazine</b> {caption || '게시글이 비어 있습니다.'}</p>
            {!open && caption && <button type="button" className="dk-more" onClick={() => setOpen(true)}>더 보기</button>}
          </>}
        </section>
        {!story && <section className="dk-grid"><h3>프로필에서 보이는 모습</h3><span className="rv-sub">프로필 격자에서는 표지가 3:4 로 보입니다. 위아래나 양옆이 잘리면 글이 안 보일 수 있습니다.</span>
          <div>{Array.from({ length: 6 }, (_, i) => <span key={i}>{i === 0 && <PageCanvas series={series} doc={doc} pics={pics} page={0} width={300} label="프로필 격자의 표지" />}</span>)}</div></section>}
      </div>
      <button type="button" className="icon-btn dk-shut" aria-label="닫기" onClick={onClose}><X size={18} /></button>
    </Dialog>
  )
}
