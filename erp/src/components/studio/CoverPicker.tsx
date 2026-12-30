// 릴스 커버 고르기 (2026-12-24 대표 '커버는 다양하게 만들어서 선택할 수 있게해')
//  - 편마다 모양과 문구가 다른 커버가 함께 오고, 하나를 고르면 그것으로 만든다. 안 고르면 첫 것
//  - 그림은 완성본과 같은 자리로 lib/studio/reelCovers.ts 가 그린다. 멘트 확인(휴대폰)과 릴스 편집 화면이 함께 씀
import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../../lib/app'
import { coverName, coversOf, photosOf } from '../../lib/studio/reelCovers'
import { drawCover, loadReelArt } from '../../lib/studio/reelDraw'
import type { CoverPhoto, CoverStyle, ReelCover, ReelPlan } from '../../lib/studio/reelEdit'
import { isSeries } from '../../lib/studio/reelSeries'
import './CoverPicker.css'

type Photo = ImageBitmap | null
export type PhotoOf = (p: CoverPhoto) => Photo
const keyOf = (p: CoverPhoto) => `${p.clip}:${p.start}`

/** 커버 사진 묶음 받기. 없거나 지난 것이면 빈 채로 (글만 고를 수 있음) */
export function useCoverPhotos(photos: ReelPlan['photos']): PhotoOf {
  const { api } = useApp()
  const [have, setHave] = useState<Map<string, ImageBitmap>>(new Map())
  const path = photos?.path, list = useRef(photos?.list ?? [])
  useEffect(() => {
    if (!path) return
    const gone = new AbortController()
    void (async () => {
      try {
        const all = await createImageBitmap(await (await fetch(await api.videoPreviewUrl(path), { signal: gone.signal })).blob()), n = list.current.length, w = all.width / n
        const each = await Promise.all(list.current.map(async (p, i) => [keyOf(p), await createImageBitmap(all, i * w, 0, w, all.height)] as const))
        if (!gone.signal.aborted) setHave(new Map(each))
      } catch { /* 사진 없이 글만 */ }
    })()
    return () => gone.abort()
  }, [api, path])
  return useCallback<PhotoOf>(p => have.get(keyOf(p)) ?? null, [have])
}

function Face({ plan, cover, photoOf }: { plan: ReelPlan; cover: ReelCover; photoOf: PhotoOf }) {
  const el = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => { let live = true; loadReelArt().then(() => { if (live) setReady(true) }).catch(() => {}); return () => { live = false } }, [])
  useEffect(() => {
    const x = el.current?.getContext('2d')
    if (!x || !ready) return
    x.setTransform(0.25, 0, 0, 0.25, 0, 0)
    drawCover(x, plan, photosOf(cover).map(photoOf), cover)
  })
  return <canvas ref={el} width={270} height={480} aria-hidden />
}

export function CoverPicker({ plan, photoOf, onPick }: { plan: ReelPlan; photoOf: PhotoOf; onPick: (style: CoverStyle | undefined) => void }) {
  return <div className="cp-list" role="radiogroup" aria-label="커버 고르기">
    {coversOf(plan).map(c => <button key={c.style ?? 'item'} type="button" role="radio" aria-checked={c.style === plan.cover.style} onClick={() => onPick(c.style)}><Face plan={plan} cover={c} photoOf={photoOf} /><span>{coverName(c.style)}</span></button>)}
  </div>
}

/** 고른 커버의 글. tag 는 이어 적는 글을 한 번의 되돌리기로 묶는 이름 */
export function CoverFields({ cover, onChange }: { cover: Pick<ReelCover, 'style' | 'name' | 'tags' | 'lines'>; onChange: (part: Partial<ReelCover>, tag: string) => void }) {
  const put = (key: 'tags' | 'lines', i: number, v: string) => { const next = [...cover[key]]; while (next.length <= i) next.push(''); next[i] = v; while (key === 'tags' && next.length && !next[next.length - 1]) next.pop(); onChange({ [key]: next }, `c${key}${i}`) }
  const line = (name: string, i: number, max: number) => <label key={name}>{name}<input className="input" maxLength={max} value={cover.lines[i] ?? ''} onChange={e => put('lines', i, e.target.value)} /></label>
  const tag = (name: string, i: number, max: number) => <label key={name}>{name}<input className="input" maxLength={max} value={cover.tags[i] ?? ''} onChange={e => put('tags', i, e.target.value)} /></label>
  const first = (name: string) => <label>{name}<input className="input" maxLength={14} value={cover.name} onChange={e => onChange({ name: e.target.value }, 'cname')} /></label>
  if (!cover.style) return <div className="cp-fields">{first('이름')}<div className="cp-row">{[0, 1, 2, 3, 4, 5].map(i => tag(`볼거리 ${i + 1}`, i, 10))}</div>{line('소개', 0, 30)}{line('기간', 1, 30)}{line('태그', 2, 30)}</div>
  if (isSeries(cover.style)) return <div className="cp-fields">{first(cover.style === 'tips' ? '얻는 것' : cover.style === 'spot' ? '자리를 부르는 말' : cover.style === 'route' ? '코스 이름' : '팝업 이름')}
    {cover.style === 'route' && [0, 1, 2, 3, 4].map(i => tag(i === 2 ? '3번째 (맛집)' : `${i + 1}번째`, i, 12))}{cover.style === 'tips' && [0, 1, 2].map(i => tag(`${i + 1}단계`, i, 16))}{cover.style === 'spot' && tag('자리 이름', 0, 16)}
    {line('상자 큰 줄', 0, 26)}{line('상자 둘째 줄', 1, 26)}{line('상자 셋째 줄', 2, 26)}</div>
  if (cover.style === 'item') return <div className="cp-fields">{first('브랜드명')}{line('슬로건', 0, 20)}</div>
  return <div className="cp-fields">{first('첫 줄')}{line('둘째 줄', 0, 14)}
    {cover.style === 'number' && <div className="cp-row two">{tag('숫자', 0, 8)}{tag('단위', 1, 5)}</div>}
    {cover.style === 'ask' && <div className="cp-row two">{tag('동그란 표시 윗줄', 0, 8)}{tag('동그란 표시 아랫줄', 1, 8)}</div>}
    {line('맨 아래 한 줄', 1, 30)}</div>
}
