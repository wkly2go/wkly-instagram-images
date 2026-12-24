// 고른 요소의 도구 줄 (2026-12-24): 고른 것에 맞는 것만 그림 위에. 자주 쓰는 것은 한 번에, 나머지는 펼쳐서
import { useEffect, useRef } from 'react'
import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, ArrowDownToLine, ArrowUpToLine, Check, ChevronDown, Copy, Crop, FlipHorizontal, FlipVertical, Group, ImagePlus, Lock, LockOpen, Minus, MoveDown, MoveUp, PaintRoller, Pencil, Plus, Trash2, Underline, Ungroup } from 'lucide-react'
import { FAMILY, loadFonts, tinted } from '../../../lib/studio/brush'
import { fontsOf, WEIGHTS, type Layer, type Look, type MaskKind, type Tone } from '../../../lib/studio/layers'
import type { Adjust, StudioDoc } from '../../../lib/studio/model'
import { PHOTO_ACCEPT, type Pictures } from '../../../lib/studio/pictures'
import { MASKS, PATHS } from '../../../lib/studio/shapes'
import { plainTone, toned, TONES } from '../../../lib/studio/tone'
import { board, type Acts } from './acts'
import { Colors, Mini, Num, Pop, Range, Tool } from './bits'
import { ZOOM } from './CropView'

const WEIGHT: Record<number, string> = { 300: '더 얇게', 600: '조금 굵게', 400: '얇게', 500: '보통', 700: '굵게', 800: '더 굵게', 900: '가장 굵게' }
const swatch = (c: string | null | undefined) => <i className={`dk-swatch${c ? '' : ' none'}`} style={c ? { background: c } : undefined} />
/** 이 콘텐츠에 쓴 색 */
export function usedColors(doc: StudioDoc): string[] {
  const all = (doc.free ?? []).flatMap(p => (p ?? []).flatMap(l => [l.fill, l.fill2, l.ink, l.look?.col, l.look?.hotCol, l.look?.mark, l.look?.out?.[0], l.look?.bg?.[0]]))
  return [...new Set(all.flatMap(c => (c && /^#[0-9a-f]{6}$/i.test(c) ? [c.toLowerCase()] : [])))].slice(0, 12)
}

export function TopTools({ doc, page, pics, acts, off, crop, onCrop, onAdjust, onTint, onPhoto, onStrong }: {
  doc: StudioDoc; page: number; pics: Pictures; acts: Acts; off: boolean
  crop: string | null; onCrop: (id: string | null) => void
  onAdjust: (slot: string, a: Adjust) => void; onTint: (keys: string[], c: string) => void
  /** 사진 바꾸기 */ onPhoto: (f: File) => void
  /** 글의 일부만 강조하러 가기 */ onStrong: () => void
}) {
  const { locked, grouped, set } = acts, mine = acts.mine.map(l => tinted(l, doc, page)), one = mine.length === 1 ? mine[0] : null, FONTS = fontsOf(doc)
  if (!mine.length) return <p className="dk-hint">글이나 사진을 누르면 여기에 고칠 수 있는 것이 나옵니다. 글은 두 번 눌러 바로 고칩니다.</p>
  const used = usedColors(doc), texts = mine.filter(l => l.t === 'text'), look = texts.length === mine.length ? texts[0].look! : null
  const style = (o: Partial<Look>, tag?: string) => set(l => (l.look ? { look: { ...l.look, ...o } } : {}), tag)
  // 제안서에서 색을 바꿀 수 있는 글은 장의 '글자 색'과 같은 곳에 적음
  const recolor = (c: string) => { if (texts.every(l => l.tint && l.tint[0][0] !== '~')) onTint(texts.map(l => l.tint![0]), c); else set(l => (l.look ? { tint: undefined, look: { ...l.look, col: c } } : {}), 'col') }
  const lh = look ? (look.lh ?? look.size * 1.45) / look.size : 0
  const size = (v: number) => set(l => (l.look ? { look: { ...l.look, size: v, lh: (l.look.lh ?? l.look.size * 1.45) / l.look.size * v, fit: undefined, rows: undefined } } : {}), 'size')
  const adjust = one?.slot ? doc.adjust[one.slot] ?? [1, 0.5, 0.5] as Adjust : null, shapes = mine.every(l => l.t === 'shape' && l.k !== 'fade' && l.k !== 'glass')
  if (one && crop === one.id && adjust) return (
    <div className="dk-tools" role="toolbar" aria-label="사진 자르기">
      <span className="rv-sub">사진을 끌어 보일 곳을 맞추세요.</span>
      <Range label="크기" value={adjust[0]} min={ZOOM.min} max={ZOOM.max} step={0.01} onChange={v => onAdjust(one.slot!, [v, adjust[1], adjust[2]])} />
      <Tool wide label="처음 크기로" onClick={() => onAdjust(one.slot!, [1, 0.5, 0.5])}>처음으로</Tool>
      <Tool wide on label="자르기 끝내기" onClick={() => onCrop(null)}><Check size={15} /> 다 됐어요</Tool>
    </div>
  )
  const dead = off || locked
  return (
    <div className="dk-tools" role="toolbar" aria-label="고른 요소">
      {look && <>
        <Pop wide label="글꼴" off={dead} onOpen={() => void loadFonts(FONTS.map(f => f.key))} face={<><span className="dk-font">{(FONTS.find(f => f.key === (look.font ?? 'noto')) ?? FONTS[0]).name.replace(/ \(.*/, '')}</span><ChevronDown size={14} /></>}>{shut => <ul className="dk-fonts">{FONTS.map(f => <li key={f.key}><button type="button" aria-pressed={(look.font ?? 'noto') === f.key} style={{ fontFamily: FAMILY[f.key] }} onClick={() => { const has = WEIGHTS[f.key]; style({ font: f.key, wt: has.includes(look.wt ?? 700) ? look.wt : has.at(-1), hotWt: undefined }); shut() }}>{f.name}</button></li>)}</ul>}</Pop>
        <span className="dk-size"><Tool label="글자 작게" off={dead} onClick={() => size(Math.max(8, Math.round(look.size) - 2))}><Minus size={14} /></Tool><Num label="" value={look.size} min={8} max={500} onChange={size} /><Tool label="글자 크게" off={dead} onClick={() => size(Math.min(500, Math.round(look.size) + 2))}><Plus size={14} /></Tool></span>
        {WEIGHTS[look.font ?? 'noto'].length > 1 && <Pop wide label="굵기" off={dead} face={<>{WEIGHT[look.wt ?? 700]}<ChevronDown size={14} /></>}>{shut => <ul className="dk-list">{WEIGHTS[look.font ?? 'noto'].map(w => <li key={w}><button type="button" aria-pressed={(look.wt ?? 700) === w} onClick={() => { style({ wt: w }); shut() }}>{WEIGHT[w]}</button></li>)}</ul>}</Pop>}
        <Pop label="글자색" off={dead} face={swatch(look.col ?? '#000000')}>{() => <Colors label="글자색" used={used} value={look.col ?? '#000000'} onPick={v => recolor(v ?? '#000000')} />}</Pop>
        {([['left', '왼쪽 맞춤', AlignLeft], ['center', '가운데 맞춤', AlignCenter], ['right', '오른쪽 맞춤', AlignRight]] as const).map(([k, name, Icon]) => <Tool key={k} label={name} off={dead} on={(look.align ?? 'left') === k} onClick={() => style({ align: k, justify: undefined })}><Icon size={16} /></Tool>)}
        <Pop wide label="글자 간격과 강조" off={dead} face={<>간격 · 강조<ChevronDown size={14} /></>}>{shut => <>
          <Range label={`줄 간격 ${lh.toFixed(2)}`} value={lh} min={0.8} max={2.6} step={0.02} onChange={v => set(l => (l.look ? { look: { ...l.look, lh: v * l.look.size } } : {}), 'lh')} />
          <Range label={`글자 간격 ${Math.round((look.sp ?? -0.03) * 100)}`} value={(look.sp ?? -0.03) * 100} min={-10} max={40} step={1} onChange={v => style({ sp: v / 100 }, 'sp')} />
          {one && <Tool wide label="글의 일부만 강조" onClick={() => { shut(); onStrong() }}><Pencil size={14} /> 글의 일부만 강조하기</Tool>}
          <Colors label="강조한 말의 색" used={used} value={look.hotCol} none="같게" onPick={v => style({ hotCol: v ?? undefined }, 'hot')} />
          <Colors label="강조한 말 뒤에 칠할 색" used={used} value={look.mark} none="없음" onPick={v => style({ mark: v ?? undefined }, 'mark')} />
        </>}</Pop>
        <Pop wide label="글자 효과" off={dead} face={<>효과<ChevronDown size={14} /></>}>{() => <Effects look={look} used={used} style={style} />}</Pop>
      </>}
      {one?.t === 'photo' && <>
        <label className="ce-tool wide st-pick"><ImagePlus size={15} /> {one.slot && doc.photos[one.slot] ? '바꾸기' : '사진 넣기'}<input type="file" accept={PHOTO_ACCEPT} disabled={off} aria-label="사진 고르기" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onPhoto(f) }} /></label>
        {one.slot && pics[one.slot] && <Tool wide label="자르기" off={off} onClick={() => onCrop(one.id)}><Crop size={15} /> 자르기</Tool>}
        <Pop wide label="사진 보정" off={dead || !one.slot || !pics[one.slot]} face={<>보정<ChevronDown size={14} /></>}>{() => <ToneTools tone={one.tone} pic={pics[one.slot!]} onChange={(tone, tag) => set(() => ({ tone }), tag)} />}</Pop>
        <Pop wide label="사진 틀 모양" off={dead} face={<>틀<ChevronDown size={14} /></>}>{() => <Frames layer={one} onPick={mask => set(() => ({ mask, rd: undefined }))} onRound={v => set(() => ({ rd: v || undefined, mask: undefined }), 'rd')} />}</Pop>
        <Tool wide label="이 장 바탕으로" off={dead} onClick={acts.behind}>바탕으로</Tool>
      </>}
      {shapes && one && <>
        {one.k !== 'line' && <Pop label="채우기 색" off={dead} face={swatch(one.fill)}>{() => <Colors label="채우기" used={used} value={one.fill} none={one.k === 'check' || one.k === 'tris' ? undefined : '없음'} onPick={v => { if (one.tint && v) onTint([one.tint[0]], v); else set(() => ({ fill: v, tint: undefined }), 'fill') }} />}</Pop>}
        {one.k === 'check' && <Pop label="사이 색" off={dead} face={swatch(one.fill2)}>{() => <Colors label="사이 색" used={used} value={one.fill2} none="없음" onPick={v => set(() => ({ fill2: v }), 'fill2')} />}</Pop>}
        {one.k === 'line' ? <Pop wide label="선 모양" off={dead} face={<>선<ChevronDown size={14} /></>}>{() => <>
          <Range label={`굵기 ${one.line ?? 6}`} value={one.line ?? 6} min={1} max={40} step={1} onChange={v => set(() => ({ line: v }), 'line')} />
          <Colors label="선 색" used={used} value={one.ink} onPick={v => set(() => ({ ink: v ?? '#000000' }), 'ink')} />
          <span className="ce-tools"><Tool wide on={!one.dash} label="이어진 선" onClick={() => set(() => ({ dash: undefined }))}>이어진 선</Tool><Tool wide on={!!one.dash} label="점선" onClick={() => set(() => ({ dash: true }))}>점선</Tool></span>
          <span className="ce-tools">{(['화살표 없음', '한쪽 화살표', '양쪽 화살표'] as const).map((name, i) => <Tool key={name} wide on={(one.tips ?? 0) === i} label={name} onClick={() => set(() => ({ tips: (i || undefined) as Layer['tips'] }))}>{name}</Tool>)}</span>
        </>}</Pop>
          : one.k !== 'check' && one.k !== 'tris' && <Pop wide label="테두리" off={dead} face={<>테두리<ChevronDown size={14} /></>}>{() => <>
            <Range label={`굵기 ${one.line ?? 0}`} value={one.line ?? 0} min={0} max={40} step={1} onChange={v => set(() => ({ line: v || undefined, ink: one.ink ?? '#000000' }), 'line')} />
            {!!one.line && <Colors label="색" used={used} value={one.ink} onPick={v => set(() => ({ ink: v ?? '#000000' }), 'ink')} />}
            {one.k === 'box' && <Range label="모서리 둥글게" value={typeof one.rd === 'number' ? one.rd : one.rd ? Math.max(...one.rd) : 0} min={0} max={Math.round(Math.min(one.w, one.h) / 2)} step={1} onChange={v => set(() => ({ rd: v || undefined }), 'rd')} />}
            {one.k === 'bubble' && <><Range label="꼬리 자리" value={one.tip ?? 0.5} min={0.08} max={0.92} step={0.01} onChange={v => set(() => ({ tip: v }), 'tip')} /><Tool wide label="꼬리 위아래 바꾸기" onClick={() => set(l => ({ up: !l.up }))}>꼬리 위아래 바꾸기</Tool></>}
          </>}</Pop>}
        {one.k === 'tris' && <Num label="개수" value={one.n ?? 1} min={1} max={60} onChange={v => set(() => ({ n: Math.round(v) }), 'n')} />}
      </>}
      {one?.t === 'icon' && <>
        <Pop label="아이콘 색" off={dead} face={swatch(one.fill)}>{() => <Colors label="색" used={used} value={one.fill} onPick={v => set(() => ({ fill: v ?? '#000000' }), 'fill')} />}</Pop>
        <Range label="굵기" value={one.line ?? 2} min={0.5} max={4} step={0.25} onChange={v => set(() => ({ line: v }), 'line')} />
      </>}
      {one?.t === 'art' && one.fill && <Pop label="색" off={dead} face={swatch(one.fill)}>{() => <Colors label="색" used={used} value={one.fill} onPick={v => set(() => ({ fill: v ?? '#000000' }), 'fill')} />}</Pop>}
      {(one?.t === 'photo' || one?.t === 'icon') && <><Tool label="좌우 뒤집기" off={dead} on={!!one.fx} onClick={() => set(l => ({ fx: l.fx ? undefined : true }))}><FlipHorizontal size={16} /></Tool><Tool label="위아래 뒤집기" off={dead} on={!!one.fy} onClick={() => set(l => ({ fy: l.fy ? undefined : true }))}><FlipVertical size={16} /></Tool></>}
      {mine.length > 1 && <Tool wide off={off} label={grouped ? '묶음 풀기' : '묶기'} onClick={grouped ? acts.ungroup : acts.group}>{grouped ? <Ungroup size={15} /> : <Group size={15} />} {grouped ? '묶음 풀기' : '묶기'}</Tool>}
      <i className="dk-gap" />
      <Pop wide label="자리와 순서" off={off} face={<>자리<ChevronDown size={14} /></>}>{() => <Place acts={acts} />}</Pop>
      <Pop wide label="투명도" off={off} face={<>{Math.round((mine[0].o ?? 1) * 100)}%</>}>{() => <Range label={`투명도 ${Math.round((mine[0].o ?? 1) * 100)}%`} value={mine[0].o ?? 1} min={0.05} max={1} step={0.05} onChange={v => set(() => ({ o: v < 1 ? v : undefined }), 'o')} />}</Pop>
      {one && <Tool label="모양 복사 (다른 요소를 고르고 '모양 붙이기')" off={off} onClick={acts.copyStyle}><PaintRoller size={16} /></Tool>}
      {board.style && <Tool wide label="복사한 모양 붙이기" off={dead} onClick={acts.pasteStyle}>모양 붙이기</Tool>}
      <Tool label={locked ? '잠금 풀기' : '잠그기'} off={off} on={locked} onClick={acts.lock}>{locked ? <Lock size={16} /> : <LockOpen size={16} />}</Tool>
      <Tool label="복제 (Ctrl D)" off={dead} onClick={acts.double}><Copy size={16} /></Tool>
      <Tool label="지우기 (Delete)" off={dead} onClick={acts.remove}><Trash2 size={16} /></Tool>
      {locked && <span className="rv-sub">잠겨 있습니다. 옮기거나 바꾸려면 자물쇠를 누르세요.</span>}
    </div>
  )
}

function Place({ acts }: { acts: Acts }) {
  const n = acts.mine.length, off = acts.locked
  return <>
    <span className="rv-sub">{n > 1 ? '고른 것끼리 맞추기' : '화면에 맞추기'}</span>
    <span className="ce-tools">
      <Tool label="왼쪽 끝" off={off} onClick={() => acts.align('left')}><AlignStartVertical size={16} /></Tool><Tool label="좌우 가운데" off={off} onClick={() => acts.align('center')}><AlignCenterVertical size={16} /></Tool><Tool label="오른쪽 끝" off={off} onClick={() => acts.align('right')}><AlignEndVertical size={16} /></Tool>
      <Tool label="위쪽 끝" off={off} onClick={() => acts.align('top')}><AlignStartHorizontal size={16} /></Tool><Tool label="위아래 가운데" off={off} onClick={() => acts.align('middle')}><AlignCenterHorizontal size={16} /></Tool><Tool label="아래쪽 끝" off={off} onClick={() => acts.align('bottom')}><AlignEndHorizontal size={16} /></Tool>
    </span>
    {n > 2 && <span className="ce-tools"><Tool wide label="좌우 간격 똑같이" off={off} onClick={() => acts.spread('x')}><AlignHorizontalSpaceAround size={15} /> 좌우 간격 똑같이</Tool><Tool wide label="위아래 간격 똑같이" off={off} onClick={() => acts.spread('y')}><AlignVerticalSpaceAround size={15} /> 위아래 간격 똑같이</Tool></span>}
    <span className="rv-sub">앞뒤 순서</span>
    <span className="ce-tools">
      <Tool wide label="맨 앞으로" onClick={() => acts.order('front')}><ArrowUpToLine size={15} /> 맨 앞</Tool><Tool wide label="앞으로" onClick={() => acts.order('up')}><MoveUp size={15} /> 앞으로</Tool>
      <Tool wide label="뒤로" onClick={() => acts.order('down')}><MoveDown size={15} /> 뒤로</Tool><Tool wide label="맨 뒤로" onClick={() => acts.order('back')}><ArrowDownToLine size={15} /> 맨 뒤</Tool>
    </span>
  </>
}

/** 강조한 말이 판 색에 묻히는지 */
const near = (a: string, b: string) => [1, 3, 5].every(i => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) < 48)
function Effects({ look, used, style }: { look: Look; used: string[]; style: (o: Partial<Look>, tag?: string) => void }) {
  const s = look.size, plain: Partial<Look> = { out: undefined, bg: undefined, sh: undefined, un: undefined }
  const SETS: { name: string; look: Partial<Look> }[] = [
    { name: '없음', look: {} }, { name: '노란 판', look: { bg: ['#ffff00', 0], col: '#000000' } }, { name: '검은 판', look: { bg: ['#000000', 0], col: '#ffffff' } }, { name: '흰 둥근 판', look: { bg: ['#ffffff', 999], col: '#000000' } },
    { name: '검은 테두리', look: { out: ['#000000', Math.max(3, Math.round(s * 0.12))], col: '#ffffff' } }, { name: '흰 테두리', look: { out: ['#ffffff', Math.max(3, Math.round(s * 0.12))], col: '#000000' } }, { name: '그림자', look: { sh: ['rgba(0,0,0,.45)', Math.max(6, Math.round(s * 0.18))] } }, { name: '밑줄', look: { un: true } },
  ]
  return <>
    <ul className="dk-effects">{SETS.map(f => { const base: Look = { size: 60, lh: 84, wt: look.wt, font: look.font, col: look.col, align: 'center', sp: look.sp }, own = { ...f.look, ...(f.look.out ? { out: [f.look.out[0], 8] as [string, number] } : {}) }; return <li key={f.name}><button type="button" aria-label={f.name} onClick={() => style({ ...plain, ...f.look, ...(f.look.bg && look.hotCol && near(look.hotCol, f.look.bg[0]) ? { hotCol: undefined } : {}) })}><Mini w={76} h={48} list={[{ id: 'e', t: 'text', x: 0, y: 0, w: 150, h: 84, s: '가나', look: { ...base, ...own } }]} /><span>{f.name}</span></button></li> })}</ul>
    {look.out && <><Range label={`테두리 굵기 ${look.out[1]}`} value={look.out[1]} min={1} max={60} step={1} onChange={v => style({ out: [look.out![0], v] }, 'out')} /><Colors label="테두리 색" used={used} value={look.out[0]} onPick={v => style({ out: [v ?? '#000000', look.out![1]] }, 'outc')} /></>}
    {look.bg && <><Colors label="판 색" used={used} value={look.bg[0]} onPick={v => style({ bg: [v ?? '#ffff00', look.bg![1]] }, 'bgc')} /><Range label="판 모서리 둥글게" value={Math.min(look.bg[1], s)} min={0} max={Math.round(s * 0.7)} step={1} onChange={v => style({ bg: [look.bg![0], v] }, 'bgr')} /></>}
    {look.sh && <Range label="그림자 번짐" value={look.sh[1]} min={1} max={60} step={1} onChange={v => style({ sh: [look.sh![0], v] }, 'sh')} />}
    <Tool wide label="밑줄" on={!!look.un} onClick={() => style({ un: look.un ? undefined : true })}><Underline size={15} /> 밑줄</Tool>
  </>
}

function ToneTools({ tone, pic, onChange }: { tone: Tone | undefined; pic: ImageBitmap; onChange: (t: Tone | undefined, tag?: string) => void }) {
  const t = tone ?? [0, 0, 0, 0], put = (i: number, v: number) => { const n = [...t] as Tone; n[i] = v; onChange(plainTone(n) ? undefined : n, `tone${i}`) }
  return <>
    <ul className="dk-tones">{TONES.map(f => <li key={f.name}><button type="button" aria-pressed={f.tone.join() === t.join()} onClick={() => onChange(plainTone(f.tone) ? undefined : f.tone)}><TonePic pic={pic} tone={f.tone} /><span>{f.name}</span></button></li>)}</ul>
    {(['밝기', '대비', '색 진하기', '따뜻함'] as const).map((name, i) => <Range key={name} label={`${name} ${Math.round(t[i] * 100)}`} value={t[i]} min={i === 0 || i === 1 ? -0.6 : -1} max={i === 0 || i === 1 ? 0.8 : 1} step={0.01} onChange={v => put(i, Math.abs(v) < 0.02 ? 0 : v)} />)}
    <span className="rv-sub">원본 사진은 그대로 있습니다. 언제든 '원본'으로 되돌릴 수 있습니다.</span>
  </>
}
function Frames({ layer, onPick, onRound }: { layer: Layer; onPick: (m: MaskKind | undefined) => void; onRound: (v: number) => void }) {
  const all: { k: MaskKind | undefined; name: string }[] = [{ k: undefined, name: '네모' }, { k: 'oval', name: '동그라미' }, ...PATHS.filter(p => MASKS.includes(p.key)).map(p => ({ k: p.key, name: p.name }))]
  return <>
    <ul className="dk-shapes">{all.map(({ k, name }) => <li key={name}><button type="button" title={name} aria-label={name} aria-pressed={layer.mask === k} onClick={() => onPick(k)}><Mini w={52} h={52} list={[{ id: 'f', t: 'shape', k: k ?? 'box', x: 0, y: 0, w: 100, h: k === 'pill' ? 52 : 100, fill: '#606060' }]} /></button></li>)}</ul>
    {!layer.mask && <Range label="모서리 둥글게" value={typeof layer.rd === 'number' ? layer.rd : layer.rd ? Math.max(...layer.rd) : 0} min={0} max={Math.round(Math.min(layer.w, layer.h) / 2)} step={1} onChange={onRound} />}
  </>
}
function TonePic({ pic, tone }: { pic: ImageBitmap; tone: Tone }) {
  const at = useRef<HTMLCanvasElement>(null), key = tone.join()
  useEffect(() => {
    let live = true
    const c = at.current!, side = 120, k = side / Math.min(pic.width, pic.height)
    // 작은 사본에만 보정을 걸어 빠르게
    void createImageBitmap(pic, { resizeWidth: Math.max(side, Math.round(pic.width * k)), resizeHeight: Math.max(side, Math.round(pic.height * k)) }).then(small => {
      if (live) { c.width = c.height = side; c.getContext('2d')!.drawImage(plainTone(tone) ? small : toned(small, tone), (side - small.width) / 2, (side - small.height) / 2) }
      small.close()
    }).catch(() => undefined)
    return () => { live = false }
  }, [pic, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={at} width={120} height={120} aria-hidden="true" />
}
