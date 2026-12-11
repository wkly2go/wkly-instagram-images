import test from 'node:test'
import assert from 'node:assert/strict'
import { arrangeSlides, cloneSlide, documentToSlides, imageSlide, layoutSlide, moveAfter, outlineToSlides, placeSlides, removeSlide, shiftOrder, slidesToContent, splitBody, textWidth, wrapText, type SEl } from '../src/lib/slideMaker.ts'
import { fileTitle, plainText, sheetText, slideFileKind, docxXmlText } from '../src/lib/slideFiles.ts'
import { figmaToSkeleton } from '../src/lib/figmaToBoard.ts'

const box = { x: 0, y: 0, w: 1920, h: 1080 }

test('회의록 틀: 프레임 + 제목 · 일시 · 안건 · 결정 · 할 일 글 상자가 모두 프레임 안', () => {
  const els = layoutSlide({ layout: 'meeting', fields: { title: '하이브 2차 협의', who: '박기호', agenda: '포토월 위치\n예산', todos: '도면 수정 — 김동은 · 12/13' } }, box, '슬라이드 1', 'f1')
  const frame = els.find(e => e.kind === 'frame')!
  assert.equal(frame.name, '슬라이드 1')
  const texts = els.filter(e => e.kind === 'text').map(e => e.text!)
  assert.ok(texts.some(t => t.includes('회의록 · 하이브 2차 협의')))
  assert.ok(texts.some(t => t.includes('참석  박기호')))
  assert.ok(texts.some(t => t.includes('· 포토월 위치')), '글머리가 저절로 붙음')
  assert.ok(texts.includes('결정 사항'))
  for (const e of els.filter(e => e.kind !== 'frame')) {
    assert.equal(e.frame, 'f1')
    assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.w <= 1920 + 1 && e.y + e.h <= 1080 + 1, `${e.kind} ${e.text ?? ''} 가 슬라이드 안`)
  }
})

test('빈 칸은 바로 고칠 글 상자(제목을 입력하세요)로', () => {
  const els = layoutSlide({ layout: 'titleBody', fields: {} }, box, 's', 'f')
  const texts = els.filter(e => e.kind === 'text').map(e => e.text)
  assert.ok(texts.includes('제목을 입력하세요'))
  assert.ok(texts.includes('· 내용을 입력하세요'))
  assert.equal(layoutSlide({ layout: 'blank', fields: {} }, box, 's', 'f').length, 1)
})

test('줄 바꿈: 폭을 넘지 않고 글머리 이어지는 줄은 들여씀', () => {
  const lines = wrapText('· ' + '가나다라마바사 '.repeat(20), 600, 34)
  assert.ok(lines.length > 1)
  for (const l of lines) assert.ok(textWidth(l, 34) <= 600 + 34, l)
  assert.ok(lines[1].startsWith('   '))
  assert.deepEqual(wrapText('a\n\nb', 500, 20), ['a', '', 'b'])
})

test('개요: # 줄마다 한 장 · 첫 줄 제목 · 긴 본문은 (계속)', () => {
  const specs = outlineToSlides('# 지난 회의\n도면 수정 완료\n견적 대기\n# 오늘 안건\n' + Array.from({ length: 40 }, (_, i) => `안건 ${i + 1}`).join('\n'))
  assert.equal(specs[0].fields.title, '지난 회의')
  assert.equal(specs[0].fields.body, '· 도면 수정 완료\n· 견적 대기')
  assert.ok(specs.length >= 3)
  assert.equal(specs[2].fields.title, '오늘 안건 (계속)')
  const blank = outlineToSlides('첫 장\n내용\n\n\n둘째 장')
  assert.equal(blank.length, 2)
  assert.equal(blank[1].layout, 'title')
  assert.deepEqual(outlineToSlides('   '), [])
})

test('문서 → 첫 장 파일 이름 + 본문 장', () => {
  const s = documentToSlides('회의 메모', '첫째 문단\n둘째 문단')
  assert.equal(s[0].layout, 'title'); assert.equal(s[0].fields.title, '회의 메모')
  assert.equal(s[1].fields.body, '첫째 문단\n둘째 문단')
  assert.ok(splitBody('t', 'x\n'.repeat(60)).length >= 4)
})

test('여러 장 자리: 마지막 페이지 옆 · 한 줄 5장 · 이름 번호 이어짐', () => {
  const existing = [{ id: 'a', type: 'frame', x: 0, y: 0, width: 1920, height: 1080 }]
  const p = placeSlides(existing, 5, 'slide')
  assert.equal(p[0].x, 1920 + 120); assert.equal(p[0].name, '슬라이드 2')
  assert.equal(p[4].x, 0); assert.equal(p[4].y, 1080 + 120, '여섯째 장은 다음 줄')
  const c = slidesToContent([{ layout: 'title', fields: { title: 'A' } }, { layout: 'blank', fields: {} }], existing, 'slide', 't')
  assert.equal(c.frames.length, 2)
  const out = figmaToSkeleton(c, { x: 1920 + 120, y: 0 }, 'z')
  const fr = out.skeleton.filter(e => e.type === 'frame')
  assert.equal(fr[0].x, 1920 + 120, '좌표 그대로 놓임')
  assert.ok((fr[0].children as string[]).length >= 2)
})

test('사진 슬라이드: 비율 그대로 가운데 · 프레임 안', () => {
  const f = imageSlide({ w: 4000, h: 1000, mime: 'image/jpeg', data: 'AA' }, 'a.jpg', { x: 0, y: 0, width: 1920, height: 1080, name: 's' }, 'p')
  const img = f.els.find(e => e.kind === 'raster')!
  assert.ok(Math.abs(img.w / img.h - 4) < 0.02)
  assert.ok(img.x >= 0 && img.x + img.w <= 1920)
  assert.equal(f.image[0], img.id)
})

const el = (id: string, x: number, y: number, more: Partial<SEl> = {}): SEl => ({ id, x, y, width: 100, height: 50, version: 1, versionNonce: 1, ...more })
test('복제: 프레임 · 안의 것 · 서로 가리키는 id 를 새로', () => {
  let n = 0
  const els = [
    el('r', 10, 10, { type: 'rectangle', frameId: 'F', boundElements: [{ id: 't', type: 'text' }], groupIds: ['g'] }),
    el('t', 12, 12, { type: 'text', frameId: 'F', containerId: 'r', groupIds: ['g'] }),
    el('o', 5000, 0, { type: 'rectangle' }),
    el('F', 0, 0, { type: 'frame', width: 1920, height: 1080, name: '회의' }),
  ]
  const c = cloneSlide(els, 'F', 2040, 0, () => `n${++n}`, '회의 복사')
  assert.equal(c.length, 3)
  const [r2, t2, f2] = c
  assert.equal(f2.type, 'frame'); assert.equal(f2.name, '회의 복사'); assert.equal(f2.x, 2040)
  assert.equal(r2.frameId, f2.id); assert.equal(t2.containerId, r2.id)
  assert.deepEqual(r2.boundElements, [{ id: t2.id, type: 'text' }])
  assert.equal(r2.groupIds![0], t2.groupIds![0]); assert.notEqual(r2.groupIds![0], 'g')
  assert.ok(!c.some(e => e.id === 'o'))
})

test('순서 바꾸기 · 지우기', () => {
  const els = [el('a1', 10, 10, { frameId: 'A' }), el('A', 0, 0, { type: 'frame', width: 1000, height: 500 }), el('B', 1120, 0, { type: 'frame', width: 1000, height: 500 })]
  const next = arrangeSlides(els, ['B', 'A'])
  const A = next.find(e => e.id === 'A')!, B = next.find(e => e.id === 'B')!, a1 = next.find(e => e.id === 'a1')!
  assert.equal(B.x, 0); assert.equal(A.x, 1120); assert.equal(a1.x, 1130, '안의 것도 함께')
  assert.equal(arrangeSlides(els, ['A', 'B']), els, '그대로면 같은 배열')
  assert.deepEqual(shiftOrder(['a', 'b', 'c'], 'c', -1), ['a', 'c', 'b'])
  assert.deepEqual(moveAfter(['a', 'b', 'c', 'n'], 'n', 'a'), ['a', 'n', 'b', 'c'])
  const del = removeSlide(els, 'A')
  assert.ok(del.find(e => e.id === 'A')!.isDeleted && del.find(e => e.id === 'a1')!.isDeleted)
  assert.ok(!del.find(e => e.id === 'B')!.isDeleted)
})

test('파일 종류 · 글 꺼내기', () => {
  assert.equal(slideFileKind('회의.PDF'), 'pdf')
  assert.equal(slideFileKind('a.pptx'), 'pptx')
  assert.equal(slideFileKind('사진.HEIC'), 'image')
  assert.equal(slideFileKind('견적.hwpx'), 'hwp')
  assert.equal(slideFileKind('표.xlsx'), 'sheet')
  assert.equal(slideFileKind('메모.md'), 'text')
  assert.equal(slideFileKind('영상.mp4', 'video/mp4'), 'other')
  assert.equal(slideFileKind('옛.ppt'), 'other')
  assert.equal(fileTitle('회의록 1209.docx'), '회의록 1209')
  assert.equal(plainText('<p>가</p><script>x</script><p>나&amp;</p>', 'a.html').trim(), '가\n나&')
  assert.equal(sheetText([{ name: 'S1', rows: [['품목', null, '수량'], [], ['목재', '', 3]] }]), '품목 | 수량\n목재 | 3')
  assert.equal(docxXmlText('<w:p><w:r><w:t>가 &amp; 나</w:t></w:r></w:p><w:p><w:t>다</w:t></w:p>'), '가 & 나\n다')
})
