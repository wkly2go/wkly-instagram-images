import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nanoMode, prepareNano, addNanoReview, partnerProblem, partnerPrompt, partners, runNano, withContribution, type BrowserModels } from '../src/lib/freePartners.ts'
import { separateBalance, creditApproved, grantComparison, compare, dollars } from '../src/lib/grantCheck.ts'

test('잔액은 최초 지급액과 구매분을 섞지 않고 센트 단위로 비교한다', () => {
  assert.equal(separateBalance(0.1, 0.2, 0.3), true)
  assert.equal(separateBalance(23.01, 0, 23.01), true)
  for (const [f,p,t] of [[13,2,13],[11,2,14],[-1,2,1],[null,0,0],[1,null,1],[3.001,0,3.001],[NaN,0,0],[Infinity,0,Infinity]]) {
    assert.equal(separateBalance(f,p,t),false)
  }
})
test('브라우저에서 무료 웹 주소에는 글을 넣지 않으며 민감한 질문과 답은 이어 주지 않는다', () => {
  for (const v of Object.values(partners)) {
    const u = new URL(v.web)
    assert.equal(u.protocol, 'https:'); assert.equal(u.search + u.hash, ''); assert.equal(u.pathname,'/')
  }
  assert.match(partnerPrompt('xai','행사 안내문 작성'),/대안 두 가지/)
  for (const bad of ['급 여를 올려 주세요','계약서 검토','abc @ example.com','010 1234 1234','x'.repeat(4501)]) {
    assert.ok(partnerProblem(bad)); assert.throws(()=>partnerPrompt('google', bad))
    assert.equal(withContribution('내용','xai',bad,6000),null)
  }
  assert.equal(withContribution('내용','xai','보충 의견',4),null)
  assert.match(withContribution('내용','xai','보충 의견',80)!, /Grok 참고 의견/)
})
test('Gemini Nano 기기 실행은 준비된 모델만 열고 사용 후 닫는다', async () => {
  const events: string[]=[]
  const browser: BrowserModels = {LanguageModel:{
    availability: async ()=>'available',
    create: async spec=>({ prompt: async text=>{ events.push(spec.expectedInputs[0].languages[0]);assert.ok(text.includes('공개 강연'));return '대안입니다' },destroy(){events.push('닫음')} }),
  }}
  assert.equal(await nanoMode(browser),'ko')
  assert.equal(await runNano(browser,'공개 강연',new AbortController().signal),'대안입니다')
  assert.deepEqual(events,['ko','닫음'])
  assert.equal(await nanoMode({}),'unavailable')
  browser.LanguageModel!.availability=async ()=>'downloadable'
  await assert.rejects(runNano(browser,'공개 강연',new AbortController().signal))
  assert.deepEqual(events,['ko','닫음'])
})
test('한국어 미지원 시 준비된 기기 번역만 사용한다. 오류 시 세션을 닫고 재요청이 없다', async () => {
  const done: string[] = []
  const browser:BrowserModels={LanguageModel:{
    availability: async o=>o.expectedInputs[0].languages[0]==='ko'?'unavailable':'available',
    create:async()=>({prompt:async q=>{assert.match(q,/English draft/);return 'English answer'}, destroy(){done.push('nano')}}),
  },Translator:{
    availability:async ()=>'available',
    create:async o=>({translate:async text=>text==='공개 강연'?'English draft':'기기 결과',destroy(){done.push(o.sourceLanguage)}}),
  }}
  assert.equal(await runNano(browser,'공개 강연',new AbortController().signal),'기기 결과')
  assert.deepEqual(done,['ko','nano','en'])
  browser.LanguageModel!.create=async()=>({prompt:async()=>{throw new Error('중단')},destroy(){done.push('stop')}})
  await assert.rejects(runNano(browser,'공개 강연',new AbortController().signal),/중단/)
  assert.deepEqual(done,['ko','nano','en','ko','stop'])
})
test('기기 모델을 준비할 때 원문을 쓰지 않고, 준비된 뒤 Grok · Meta 의견을 기기에서 보완한다', async()=>{
  let state: 'downloadable' | 'available'='downloadable'
  const prompts:string[]=[], events:string[]=[]
  const browser:BrowserModels={LanguageModel:{
    availability:async()=>state,
    create:async spec=>{
      spec.monitor?.({addEventListener:(_,on)=>on({loaded:.5})})
      state='available'
      return {prompt:async q=>{prompts.push(q);return '동선별 안내판을 점검하세요.'},destroy:()=>{}}
    },
  }}
  const ctrl=new AbortController()
  await prepareNano(browser, ctrl.signal, t=>events.push(t))
  assert.equal(prompts.length,0); assert.match(events[0],/50%/)
  for (const p of ['meta','xai'] as const) {
    const result=await addNanoReview(browser,'행사 안내',p,'현장 안내를 분리합니다.',3000,ctrl.signal)
    assert.match(result,/Gemini Nano 보완/); assert.match(prompts.at(-1)!,/현장 안내를 분리합니다/)
  }
  await assert.rejects(addNanoReview(browser,'행사 안내','xai','급 여를 알려 주세요',3000,ctrl.signal))
  assert.equal(prompts.length,2)
})

test('GPT만 이미 구매한 잔액을 별도 동의 후 사용할 수 있다', () => {
  for (const raw of ['-3.00', '−5.05', '(2.00)']) assert.equal(dollars(raw),'')
  const proof = { autoOff:true, noBilling:true, existing:true, newGrant:false }
  assert.equal(creditApproved('chatgpt', 12.02, 0.19, 12.21, proof), true)
  assert.equal(creditApproved('chatgpt', 0, 12, 12, proof), true)
  assert.equal(creditApproved('claude', 12.02, 0.19, 12.21, proof), false)
  assert.equal(creditApproved('claude', 12.02, 0, 12.02, {...proof,existing:false}), true)
  for (const key of ['autoOff','noBilling','existing']) {
    assert.equal(creditApproved('chatgpt', 12, 4, 16, {...proof, [key]:false}), false)
  }
  assert.equal(creditApproved('chatgpt', 12, 4, 15, proof), false)
  assert.equal(creditApproved('chatgpt', 12, null, 12, proof), false)
})
test('GPT의 구매분을 새 무료 지급분으로 간주하지 않는다', () => {
  const prev={balance:12.21,prepaid:0.19,used:0.02,at:null,until:null,by:null,open:0}
  assert.equal(grantComparison(prev)?.balance,12.02)
  assert.equal(compare(12.03,grantComparison(prev)).more,true)
  assert.equal(compare(12,grantComparison(prev)).more,false)
  assert.equal(prev.balance,12.21)
})
