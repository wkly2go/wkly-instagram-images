// 문서 편집기(엑셀 · 워드 · 파워포인트) 사이트 만들기 — 인트라넷과 다른 주소에 한 번만 올려 두고 쓴다 (2026-12-26 · docs/OFFICE_EDITOR.md)
//  - office/host.json 의 url 이 비어 있을 때, 작업 브랜치의 Cloudflare Pages 빌드에서만 dist 를 편집기로 바꿔 올린다.
//    그 배포의 고정 주소(https://<8자리>.wkly-erp.pages.dev)를 host.json 에 적으면 그 뒤로는 만들지 않는다(인트라넷 배포가 느려지지 않게).
//  - 받는 파일은 npm 의 무결성 값과 아래 TREE(모든 파일의 지문)로 확인한다. 하나라도 다르면 멈춘다.
//  손으로 만들어 보기: node scripts/office-site.mjs --out /임시/폴더
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'

const here = p => new URL(p, import.meta.url)
const V = '9.3.5-rc.1.build.1'
const NPM = {
  'eurooffice': 'sha512-MSzXEiNRnbQmdrUdLc1qLgdVW6xUAgnGwHdnteQaMQjQCnAK6FtTJAEiu5mLrnZhopCYsRUfhwXexf1gF5fXqg==',
  'eurooffice-sdkjs-common': 'sha512-wTIS4STBD58e4zxNooGkWEd9MQmFEAhztOV4mebYiZozeg+Ftr2P92soCUWoltveBlD/4FCpG1prLEEsdf/fnA==',
  'eurooffice-web-apps-1': 'sha512-J4mnvi5us9qoa5GpFai/927lS+3l+mtX8cRFEdYVbZAujyzRcnCAqrBNXX8uKOI3I8bBNxMBk3oUwFJWC1Ix0Q==',
  'eurooffice-web-apps-2': 'sha512-rq9dzTnYu8yCOLEuLvnRLkhPKgNBlR30nMb4ZveivXbeZb/2dNvS1Owk4xN2FjCBqhgonV3Apo84IWwlSeRljQ==',
}
const FONTS = 'f4ed85418ea6c40c2587dc6190a06f4f5fa51e28' // github.com/ranuts/document — 글꼴과 변환기
const TREE = 'ff73bf783c07c9219bb4a4d89025eab10b8b84e7c80aa3cc894d563c7390a6c1'
// 편집기가 쓰는 것만 (소개 페이지 · 검색용 글은 뺀다)
const KEEP = ['LICENSES', 'assets', 'document_editor_service_worker.js', 'editor.html', 'fonts', 'img', 'libs', 'manifest.json', 'plugins.json', 'ran-fonts', 'ranui-iife', 'sdkjs', 'themes.json', 'web-apps']

const arg = process.argv.indexOf('--out')
const pinned = JSON.parse(readFileSync(here('../office/host.json'), 'utf8')).url
if (arg < 0 && (pinned || process.env.CF_PAGES !== '1' || process.env.CF_PAGES_BRANCH === 'main')) process.exit(0)
const out = arg > 0 ? process.argv[arg + 1] : new URL('../dist', import.meta.url).pathname

const tmp = mkdtempSync(join(tmpdir(), 'office-'))
async function get(url, file, integrity) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url} ${r.status}`)
  const b = Buffer.from(await r.arrayBuffer())
  if (integrity && `sha512-${createHash('sha512').update(b).digest('base64')}` !== integrity) throw new Error(`무결성 값이 다릅니다: ${url}`)
  writeFileSync(file, b)
}
const site = join(tmp, 'site')
mkdirSync(site)
await Promise.all(Object.entries(NPM).map(async ([name, integrity]) => {
  const tgz = join(tmp, `${name}.tgz`), dir = join(tmp, name)
  await get(`https://registry.npmjs.org/@kreijstal/${name}/-/${name}-${V}.tgz`, tgz, integrity)
  mkdirSync(dir)
  execFileSync('tar', ['-xzf', tgz, '-C', dir, '--strip-components=1', '--no-same-owner'])
}))
for (const name of Object.keys(NPM)) for (const e of readdirSync(join(tmp, name))) if (KEEP.includes(e) || /^ran-tokens\..+\.css$/.test(e)) cpSync(join(tmp, name, e), join(site, e), { recursive: true })
{
  const tgz = join(tmp, 'fonts.tgz'), dir = join(tmp, 'ranuts')
  await get(`https://codeload.github.com/ranuts/document/tar.gz/${FONTS}`, tgz)
  mkdirSync(dir)
  execFileSync('tar', ['-xzf', tgz, '-C', dir, '--strip-components=1', '--no-same-owner', `document-${FONTS}/public/fonts`, `document-${FONTS}/public/sdkjs/common/wasm/x2t`])
  rmSync(join(site, 'fonts'), { recursive: true, force: true })
  rmSync(join(site, 'sdkjs/common/wasm/x2t'), { recursive: true, force: true })
  cpSync(join(dir, 'public'), site, { recursive: true })
}
const files = []
const walk = d => { for (const e of readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(join(d, e.name)) : files.push(join(d, e.name)) }
walk(site)
const tree = createHash('sha256').update(files.map(f => `${relative(site, f)} ${createHash('sha256').update(readFileSync(f)).digest('hex')}`).sort().join('\n')).digest('hex')
if (tree !== TREE) throw new Error(`편집기 파일이 확인해 둔 것과 다릅니다: ${tree}`)

const html = readFileSync(join(site, 'editor.html'), 'utf8')
if (!html.includes('</body>') || /googletagmanager/.test(html)) throw new Error('editor.html 의 모양이 다릅니다')
writeFileSync(join(site, 'editor.html'), html.replace('</body>', '<script src="./embed-revision.js"></script></body>'))
cpSync(here('../office/embed-revision.js'), join(site, 'embed-revision.js'))
cpSync(here('../office/_headers'), join(site, '_headers'))
cpSync(here('../office/404.html'), join(site, '404.html'))
// 이 배포에서는 인트라넷의 Pages 함수를 돌리지 않는다
writeFileSync(join(site, '_routes.json'), JSON.stringify({ version: 1, include: ['/__none'], exclude: [] }))
rmSync(out, { recursive: true, force: true })
if (existsSync(out)) throw new Error('지우지 못했습니다')
try { renameSync(site, out) } catch { cpSync(site, out, { recursive: true }) }
rmSync(tmp, { recursive: true, force: true })
console.log(`편집기 사이트: 파일 ${files.length}개 → ${out}`)
