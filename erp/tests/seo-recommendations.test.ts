import test from 'node:test'
import assert from 'node:assert/strict'
import { seoRecommendations } from '../src/lib/seoRecommendations.ts'
import type { SeoCheck } from '../src/lib/types'
const row=(patch:Partial<SeoCheck>={}):SeoCheck=>({kind:'SEO',item:'색인 페이지',checked_on:'2026-11-12',updated_at:'2026-11-12T00:00:00Z',score:20,status:'미흡',value:null,target:null,note:null,source:'https://example.com/evidence',...patch})
test('latest healthy measurement supersedes older failure',()=>assert.equal(seoRecommendations([row(),row({checked_on:'2026-11-13',status:'양호'})],'2026-11-13').length,0))
test('stale, future or missing evidence asks for measurement instead of claiming a defect',()=>{for(const patch of [{checked_on:'2026-10-01'},{checked_on:'2026-11-15'},{source:null},{source:'javascript:alert(1)'}])assert.equal(seoRecommendations([row(patch)],'2026-11-13')[0].priority,2)})
test('sourced recent defects lead and indexing advice preserves private-page restrictions',()=>{const result=seoRecommendations([row({item:'GEO 언급',kind:'GEO',source:null}),row()],'2026-11-13');assert.equal(result[0].priority,0);assert.match(result[0].action,/개인정보/);assert.equal(result[1].priority,2)})
test('서버가 규칙으로 잰 줄은 적힌 개선안을 바로 보이고, 못 잰 줄은 AI에게 맡기라고 하지 않는다',()=>{
 const server={source:'자동 점검 (서버)',checked_on:'2026-11-13'}
 const [a]=seoRecommendations([row({...server,kind:'AEO',item:'Q01 예시 질문',note:'개선: 일정 쪽 제목 바꾸기'})],'2026-11-13')
 assert.equal(a.priority,0);assert.equal(a.action,'일정 쪽 제목 바꾸기')
 assert.equal(seoRecommendations([row({...server,status:'미측정'})],'2026-11-13').length,0)
 assert.equal(seoRecommendations([row({...server,checked_on:'2026-10-01'})],'2026-11-13')[0].priority,2)
})
