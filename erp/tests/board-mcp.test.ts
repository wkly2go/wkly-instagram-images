import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { build, change, color, findPage, nextPage, remove, view, wrap, type El } from '../supabase/functions/board-mcp/elements.ts'

const NEED = ['id', 'type', 'x', 'y', 'width', 'height', 'angle', 'strokeColor', 'backgroundColor', 'fillStyle', 'strokeWidth', 'strokeStyle', 'roughness', 'opacity', 'groupIds', 'frameId', 'roundness', 'seed', 'version', 'versionNonce', 'isDeleted', 'boundElements', 'updated', 'link', 'locked']

test('every built element carries the full stored field set', () => {
  const page = nextPage([], 'slide')
  const all = [page, ...build({ type: 'rect', x: 10, y: 10, text: '안녕' }, [page]), ...build({ type: 'text', x: 0, y: 0, text: 'a' }, []), ...build({ type: 'arrow', x: 0, y: 0, x2: 100, y2: 50 }, []), ...build({ type: 'note', x: 0, y: 0, text: '메모' }, [])]
  for (const e of all) for (const k of NEED) assert.ok(k in e, `${e.type} lacks ${k}`)
  const t = all.find(e => e.type === 'text')!
  for (const k of ['text', 'originalText', 'fontSize', 'fontFamily', 'textAlign', 'verticalAlign', 'containerId', 'autoResize', 'lineHeight']) assert.ok(k in t)
  const a = all.find(e => e.type === 'arrow')!
  assert.deepEqual(a.points, [[0, 0], [100, 50]])
  assert.equal(a.endArrowhead, 'arrow')
})

test('page coordinates are relative to the page and elements join it', () => {
  const p1 = nextPage([], 'slide'), p2 = nextPage([p1], 'slide')
  assert.equal(p2.x, 1920 + 120)
  const [r, label] = build({ type: 'rect', x: 100, y: 200, w: 400, h: 100, text: '제목', page: 2 }, [p1, p2])
  assert.equal(r.x, p2.x + 100); assert.equal(r.frameId, p2.id)
  assert.equal(label.frameId, p2.id); assert.deepEqual(label.groupIds, r.groupIds)
  assert.ok(label.y > r.y && label.y + label.height < r.y + r.height)
  assert.equal(findPage([p1, p2], p2.id)?.id, p2.id)
  assert.throws(() => build({ type: 'rect', x: 0, y: 0, page: 9 }, [p1, p2]), /page/)
  const v = view({ elements: [p1, p2, r, label], files: {} })
  assert.equal(v.pages.length, 2); assert.equal(v.elements[0].page, 2); assert.equal(v.elements[0].x, 100)
  assert.equal(view({ elements: [p1, p2, r, label], files: {} }, { page: 1 }).total, 0)
})

test('edits bump the version so open editors take them, removal is a mark', () => {
  const [t] = build({ type: 'text', x: 0, y: 0, text: '가나다', w: 300 }, [])
  const c = change([t], [{ id: t.id, text: '아주 긴 글 '.repeat(30), x: 50 }, { id: 'none', x: 1 }])
  assert.equal(c.elements[0].version, 2); assert.equal(c.elements[0].x, 50); assert.deepEqual(c.missing, ['none'])
  assert.ok(String(c.elements[0].text).includes('\n')); assert.equal(c.elements[0].width, 300)
  const p = nextPage([], 'slide'); const [r] = build({ type: 'rect', x: 0, y: 0, page: 1 }, [p])
  const out = remove([p, r], [p.id])
  assert.equal(out.elements[0].isDeleted, true); assert.equal(out.elements[1].frameId, null); assert.equal(out.elements[1].isDeleted, false)
})

test('only plain colours pass and long words wrap', () => {
  assert.equal(color('#FF3D9A', '#000'), '#ff3d9a'); assert.equal(color('url(x)', '#000'), '#000'); assert.equal(color('transparent', '#000'), 'transparent')
  assert.ok(wrap('가'.repeat(40), 20, 200).length >= 4)
  assert.deepEqual(wrap('a\nb', 20, 200), ['a', 'b'])
})

test('the server checks the key first and keeps write tools from read-only keys', () => {
  const src = readFileSync(new URL('../supabase/functions/board-mcp/index.ts', import.meta.url), 'utf8')
  assert.ok(src.indexOf('const key = await keyOf(req)') < src.indexOf('await req.json()'))
  assert.match(src, /tool\.write && !key\.can_write/)
  assert.match(src, /board_ai_save/)
  assert.doesNotMatch(src, /\.delete\(\)/)
  const sql = readFileSync(new URL('../supabase/migrations/20261129010000_board_ai_connector.sql', import.meta.url), 'utf8')
  assert.match(sql, /revoke all on function public\.board_ai_key_check\(text\)[^;]+from public, anon, authenticated/)
  assert.doesNotMatch(sql, /token text|values \([^)]*\bt\b,/)
})

test('board address or bare id both resolve to the id', async () => {
  const { boardIdOf, pages, view } = await import('../supabase/functions/board-mcp/elements.ts')
  const id = 'ccd6f519-1b38-4d4b-9acd-b5a316fa579c'
  assert.equal(boardIdOf(id), id)
  assert.equal(boardIdOf(`https://wkly-erp.pages.dev/board?id=${id.toUpperCase()}`), id)
  assert.equal(boardIdOf('https://wkly-erp.pages.dev/boards'), null)
  assert.equal(boardIdOf(42), null)
  const base = { x: 0, y: 0, width: 10, height: 10, version: 1, versionNonce: 1 }
  const els = [
    { ...base, id: 'f1', type: 'frame' },
    { ...base, id: 's1', type: 'frame', customData: { section: true } },
    { ...base, id: 'bg', type: 'rectangle', frameId: 'f1', customData: { frameBg: true } },
    { ...base, id: 'r1', type: 'rectangle', frameId: 'f1' },
  ]
  assert.deepEqual(pages(els).map(e => e.id), ['f1'])
  assert.ok(!JSON.stringify(view({ elements: els, files: {} } as never)).includes('"bg"'))
})

test('연결 범위: 고른 프로젝트의 보드만', async () => {
  const { allowedBoard } = await import('../supabase/functions/board-mcp/elements.ts')
  assert.equal(allowedBoard('p1', null), true)
  assert.equal(allowedBoard(null, null), true)
  assert.equal(allowedBoard('p1', ['p1']), true)
  assert.equal(allowedBoard('p2', ['p1']), false)
  assert.equal(allowedBoard(null, ['p1']), false)   // 공통 보드는 범위 밖
})

test('겹침 알림: 일부 겹침만 알리고, 안에 든 것 · 같은 묶음 · 다른 페이지는 넘어감', async () => {
  const { overlapsOf } = await import('../supabase/functions/board-mcp/elements.ts')
  const el = (id: string, x: number, y: number, w: number, h: number, more: Record<string, unknown> = {}) => ({ id, type: 'rectangle', x, y, width: w, height: h, version: 1, versionNonce: 1, ...more })
  const base = [el('old', 0, 0, 200, 100)]
  assert.deepEqual(overlapsOf([...base, el('n1', 100, 30, 200, 100)], ['n1']), [{ id: 'n1', over: 'old' }])
  assert.deepEqual(overlapsOf([...base, el('n2', 20, 20, 50, 30)], ['n2']), [])            // 카드 안의 글
  assert.deepEqual(overlapsOf([...base, el('n3', 400, 0, 100, 100)], ['n3']), [])           // 안 겹침
  assert.deepEqual(overlapsOf([...base, el('n4', 100, 30, 200, 100, { frameId: 'f1' })], ['n4']), [])   // 다른 페이지
  assert.deepEqual(overlapsOf([el('a', 0, 0, 200, 100, { groupIds: ['g'] }), el('b', 100, 30, 200, 100, { groupIds: ['g'] })], ['a', 'b']), [])
  assert.deepEqual(overlapsOf([...base, el('gone', 100, 30, 200, 100, { isDeleted: true })], ['gone']), [])
})

test('비서가 그린 화살표는 도형에 붙고, 옮기면 따라가고, 지우면 떨어진다', async () => {
  const { tie } = await import('../supabase/functions/board-mcp/elements.ts')
  const a = build({ type: 'rect', x: 0, y: 0, w: 100, h: 60 }, []), b = build({ type: 'rect', x: 300, y: 0, w: 100, h: 60 }, [])
  const wire = build({ type: 'arrow', x: 104, y: 30, x2: 296, y2: 30 }, []), far = build({ type: 'arrow', x: 0, y: 500, x2: 100, y2: 500 }, [])
  const all = tie([...a, ...b, ...wire, ...far], [...a, ...b, ...wire, ...far].map(e => e.id))
  const get = (els: El[], id: string) => els.find(e => e.id === id)!
  assert.deepEqual(get(all, wire[0].id).startBinding, { elementId: a[0].id, focus: 0, gap: 4 }); assert.deepEqual(get(all, b[0].id).boundElements, [{ id: wire[0].id, type: 'arrow' }])
  assert.equal(get(all, far[0].id).endBinding, null)
  const moved = get(change(all, [{ id: b[0].id, y: 200 }]).elements, wire[0].id)
  assert.deepEqual(moved.points, [[0, 0], [192, 200]]); assert.equal(moved.x, 104); assert.equal(moved.height, 200)
  const cut = get(remove(all, [a[0].id]).elements, wire[0].id)
  assert.equal(cut.startBinding, null); assert.ok(cut.endBinding)
})
