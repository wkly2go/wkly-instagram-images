// '사진 찍기' 단추 (2026-11-29 연속 촬영): 누르면 화면 안 카메라가 열려 여러 장을 찍고 한 번에 넘김.
// 카메라를 못 켜는 기기에서는 그 화면의 '기본 카메라로 찍기'가 예전처럼 휴대폰 카메라(한 장)를 엶.
import { lazy, Suspense, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

const MultiCamera = lazy(() => import('./MultiCamera'))

export function ShootButton({ className, disabled, children, onFiles, title, doneLabel }: { className?: string; disabled?: boolean; children: ReactNode; onFiles: (files: File[]) => void; title?: string; doneLabel?: string }) {
  const [open, setOpen] = useState(false)
  const native = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className={className} disabled={disabled} title={title ?? '여러 장을 이어서 찍고 한 번에 저장'} onClick={() => setOpen(true)}>{children}</button>
      <input ref={native} type="file" accept="image/*" capture="environment" hidden onChange={e => {
        const list = Array.from(e.target.files ?? [])
        e.target.value = ''
        if (list.length) { setOpen(false); onFiles(list) }
      }} />
      {open && createPortal(
        <Suspense fallback={null}>
          <MultiCamera doneLabel={doneLabel} onCancel={() => setOpen(false)} onNative={() => native.current?.click()} onDone={files => { setOpen(false); onFiles(files) }} />
        </Suspense>, document.body)}
    </>
  )
}
