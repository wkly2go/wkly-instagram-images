// 피그마 플러그인(erp/figma-plugin) → public/figma-plugin/{manifest.json,code.js,ui.html}
// 보드의 '플러그인 받기'가 이 세 파일을 묶어 줌(서버 주소 · 공개 키는 그때 넣음). 플러그인이나 함께 쓰는 규칙을 고치면 다시 만들 것 — 시험 tests/figma-plugin.test.ts 가 어긋남을 확인
import { build } from 'esbuild'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const at = p => new URL(`../${p}`, import.meta.url)
const js = async (entry, target) => (await build({ entryPoints: [at(entry).pathname], bundle: true, write: false, format: 'iife', target, minify: true, charset: 'utf8', legalComments: 'none', absWorkingDir: at('').pathname })).outputFiles[0].text
export async function makePlugin() {
  const ui = (await js('figma-plugin/ui.ts', 'es2019')).replace(/<\/script/gi, '<\\/script')
  return {
    'manifest.json': `${JSON.stringify({ name: '위클리 보드 연결', id: 'wkly-board-bridge', api: '1.0.0', main: 'code.js', ui: 'ui.html', editorType: ['figma'], documentAccess: 'dynamic-page', enablePrivatePluginApi: true, permissions: ['currentuser'], networkAccess: { allowedDomains: ['__WKLY_SB_URL__', '__WKLY_SB_WSS__'], reasoning: '회사 인트라넷의 위클리 보드와 바뀐 내용을 주고받습니다.' } }, null, 2)}\n`,
    'code.js': await js('figma-plugin/main.ts', 'es2017'),
    'ui.html': readFileSync(at('figma-plugin/ui.html'), 'utf8').replace('/*UI*/', () => ui),
  }
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  mkdirSync(at('public/figma-plugin/'), { recursive: true })
  for (const [n, t] of Object.entries(await makePlugin())) { writeFileSync(at(`public/figma-plugin/${n}`), t); console.log(n, t.length) }
}
