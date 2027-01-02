// 화이트보드: 자동 저장(2~9초) 전에 닫으면 보드가 빈 보드로 저장되던 것 (2026-12-19)
// 닫히는 순간 Excalidraw 가 먼저 사라져 편집기에 물으면 빈 그림이 돌아옴 → 마지막 onChange 그림으로 저장해야 함.
// 화면 동작은 체험 보드(VITE_BOARD_HARNESS)로 확인했고, 여기서는 고친 자리가 그대로 있는지만 지킴.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const core = readFileSync(new URL('../src/components/BoardEditorCore.tsx', import.meta.url), 'utf8')

test('closing saves the last onChange scene, never asks the (already emptied) editor', () => {
  assert.match(core, /snap\.current = \{ elements: elements as readonly BoardElement\[\]/)
  assert.match(core, /closed\.current = true[\s\S]{0,200}if \(snap\.current\) void saveRef\.current\(snap\.current\)/)
  assert.doesNotMatch(core, /timer\.current = null; void save\(\) \}\n\s*\}\n\s*\}, \[save\]\)/, 'old unmount save that read the editor')
})

test('an empty element list is never saved', () => {
  assert.match(core, /if \(!elements\.length\) \{ if \(!s\) setState\('저장됨'\); return \}/)
})

test('edits made during a save and failed saves are saved again', () => {
  assert.match(core, /if \(saving\.current\) \{ if \(again\.current == null\) again\.current = 800; return \}/)
  assert.match(core, /again\.current = Math\.min\(120_000, 15_000 \* 2 \*\* \(fails\.current - 1\)\)/)
  assert.match(core, /else if \(!timer\.current\) timer\.current = window\.setTimeout\(\(\) => \{ timer\.current = null; void saveRef\.current\(\) \}, wait\)/)
  assert.match(core, /timer\.current \|\| saving\.current \|\| unsaved\(\)/, 'leave warning also covers unsaved changes')
})

test('merges and saves do not lose work done while photos move', () => {
  assert.match(core, /const newFiles = await loadFiles\(remote\.files[\s\S]{0,260}const local = x\.getSceneElementsIncludingDeleted\(\)/, 'read the local scene after the photo download')
  assert.match(core, /const ver = version\.current[\s\S]{0,2800}api\.saveBoard\(board\.id, sceneWithGone\(part, fileRefs\.current, goneKeeper\([^()]*\) as never\), ver\)/, 'save with the version read together with the scene')
})

test('each board gets its own editor instance', () => {
  assert.match(readFileSync(new URL('../src/pages/Board.tsx', import.meta.url), 'utf8'), /<BoardEditor key=\{query\.get\('id'\) \?\? ''\}/)
  assert.match(readFileSync(new URL('../src/components/GuestBoardsView.tsx', import.meta.url), 'utf8'), /<BoardEditorCore key=\{board\.id\}/)
})

test('server refuses to replace a board that has content with an empty scene', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261219180000_board_save_empty_guard.sql', import.meta.url), 'utf8')
  assert.match(sql, /jsonb_array_length\(p_scene->'elements'\) = 0/)
  assert.match(sql, /raise exception '빈 그림으로 덮어쓰지 않았습니다/)
  assert.match(sql, /security invoker set search_path = ''/)
})

test('웹 임베드는 영상 · 피그마 주소만 (편집기에 허용 주소를 넘김) · 외부인 저장에도 빈 그림 검사', () => {
  assert.match(core, /validateEmbeddable=\{EMBED_OK\}/)
  const fn = readFileSync(new URL('../supabase/functions/collab-board/index.ts', import.meta.url), 'utf8')
  assert.match(fn, /if \(wouldWipe\(cur\.scene, scene\)\) throw new Fail\(400/)
})
