// Run against the local build only. All app requests are intercepted.
import {fileURLToPath} from 'node:url'
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright')
import {readFileSync,existsSync} from 'node:fs'
import {strict as assert} from 'node:assert'
const root='https://planner.test/'
const dist=fileURLToPath(new URL('../dist',import.meta.url))
const b=await chromium.launch({channel:process.env.CHROME_CHANNEL||undefined,headless:true,args:process.env.NOGPU?['--disable-webgl']:['--enable-gpu','--ignore-gpu-blocklist',...(process.platform==='darwin'?['--use-angle=metal']:[])]})
const problems=[]
const fail=(...m)=>{problems.push(m);console.log('problem',...m)}
const csp=readFileSync(dist+'/_headers','utf8').split('\n').filter(x=>x.includes('Content-Security-Policy:')).map(v=>v.split('Policy: ')[1])
async function run(width){
 const ctx=await b.newContext({hasTouch:width<500,viewport:{width,height:width<800?844:950}})
 ctx.setDefaultTimeout(5500)
 await ctx.route('**/*',async r=>{
   const req=r.request(),url=req.url(),u=new URL(url),k=u.pathname
   if(!['GET','HEAD'].includes(req.method())){fail('unexpected method',k);return r.abort()}
   if(process.env.IMAGES && ['cdn.imweb.me','cdn-optimized.imweb.me'].includes(u.hostname))return r.continue()
   if(['cdn.imweb.me','cdn-optimized.imweb.me','tiles.openfreemap.org'].includes(u.hostname))return r.abort()
   if(url.startsWith(root)){
     if(k==='/api/visitor-work'){
       assert.deepEqual([...u.searchParams.keys()].sort(),['floor','units'])
       const eligible=u.searchParams.get('floor')==='a1'&&u.searchParams.get('units')==='3'
       return r.fulfill({contentType:'application/json',body:JSON.stringify(eligible?
         {asOf:new Date(Date.now()+32400000).toISOString().slice(0,10),amount:135778}:null)})
     }
     if(k==='/api/popup-feed')return r.fulfill({json:{version:1,items:[],scanned:5,incomplete:false,checked:Date.now()}})
     const file=dist+k+(k.endsWith('/')?'index.html':'')
     if(existsSync(file))return r.fulfill({path:file,headers:{'Content-Security-Policy':csp[k.startsWith('/portal/')?0:1]}})
   }
   if(['data:','blob:'].includes(u.protocol))return r.abort()
   fail('unexpected request',u.host,k.slice(0,65));return r.abort()
 })
 ctx.on('page',p=>{p.on('pageerror',e=>fail(e.message.slice(0,130)))
 p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))console.log('console',m.text().slice(0,160))})})
 ctx.on('response',r=>{if(r.status()>=400){console.log(r.status(),r.url().slice(0,135));if(r.url().startsWith(root+'portal/'))fail('asset',r.url())}})
 const page=await ctx.newPage()
 const $=x=>page.locator(x)
 const shot=async name=>{if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+width+'-'+name+'.png'})}
 const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'width '+page.url())
 const hash=async k=>page.goto(root+'portal/#'+k,{waitUntil:'domcontentloaded'})
 try{
  await page.goto(root+'portal/',{waitUntil:'domcontentloaded'})
  await $('#cloudBar a').click()
  await $('.visitor .actions').waitFor();await fits();await shot('entry')
  const click=op=>$('[data-quick="'+op+'"]').click()
  const count=async n=>assert.equal(await $('#quickViewer [data-obj]').count(),n)
  await $('.visitor a[href="#studio/experience"]').click()
  await $('#quickFloor').waitFor();await count(3);await fits();await shot('edit')
  const plan=async()=>{
    await $('.visitor a[href$="/plan"]').click()
    await $('#paper[data-ready=yes]').waitFor()
    await $('details.market summary').click()
    await fits()
    return $('#paper').innerText()
  }
  assert.match(await plan(),/135,778원/)
  await page.goBack();await $('#quickFloor').waitFor()
  await $('#quickFloor').selectOption('d1'); await count(3)
  const other=await plan()
  assert.doesNotMatch(other,/135,778원/)
  assert.match(other,/노임은 합계에서 제외/)
  await page.goBack();await $('#quickFloor').waitFor()
  await click('undo')
  assert.equal(await $('#quickFloor').inputValue(),'a1')
  if(process.env.NOGPU){
     await click('view'); await count(3);assert.match(await $('#quickStatus').innerText(),/도면을 표시/)
  }else{
  await click('view');await $('#quickViewer canvas').waitFor()
  await fits();await shot('three')
  await click('view');await count(3)
  }
  await $('.visitor [data-quick^="select:"]').first().click()
  const point=()=>$('#quickViewer [data-obj]').first().getAttribute('transform')
  const original=await point()
  await page.keyboard.press('ArrowUp')
  assert.notEqual(original,await point())
  await click('undo'); assert.equal(original,await point())
  await $('.visitor [data-quick^="select:"]').first().click()
  const tap=async (x,y)=>{
    const p=await $('#quickViewer svg').evaluate((s,[x,y])=>{let pt=new DOMPoint(x,y).matrixTransform(s.getScreenCTM());return [pt.x,pt.y]},[x,y])
    if(width<500) await page.touchscreen.tap(...p);else await page.mouse.click(...p)
  }
  await tap(4800,4200);assert.equal(original,await point())
  assert.match(await $('#quickStatus').innerText(),/놓을 수 없어요/)
  await tap(10900,6700);assert.notEqual(original,await point())
  await click('undo')
  await $('.visitor [data-quick^="select:"]').first().click()
  await click('remove');await count(2);await click('undo');await count(3)
  await click('add')
  await $('#quickQuery').fill('rrrrrzzzzzz')
  assert.match(await $('#quickResults').innerText(),/검색 결과가 없어요/)
  await $('#quickQuery').fill('포토월')
  if(process.env.IMAGES)await page.waitForFunction(()=>[...document.querySelectorAll('#quickResults img')].some(i=>i.naturalWidth>0));await fits();await shot('pick')
  await $('#quickResults button').first().click();await count(4)
  await page.reload({waitUntil:'domcontentloaded'});await count(4)
  await $('.visitor a[href$="/plan"]').click()
  await $('#paper[data-ready=yes]').waitFor();await fits();await shot('paper')
  assert.match(await $('#paper').innerText(),/아이템 4개/)
  const pdf=await page.pdf({format:'A4',printBackground:true})
  assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g)?.length,1)
  await page.goBack()
  await $('#quickFloor').waitFor();await count(4)
  await hash('studio/goods');await count(3)
  await hash('studio/photo');await count(3)
  await hash('studio/experience');await count(4)
  await hash('post/175380112')
  await $('#cloudBar a').click()
  await $('#quickFloor').waitFor(); await count(5)
  assert.match(page.url(),/#studio\/experience$/)
  await page.reload({waitUntil:'domcontentloaded'}); await count(5)
  await hash('studio/item/175380112');await count(5)
  await hash('den');await $('#cloudBar a').click()
  await $('#quickFloor').waitFor();assert.equal(await $('#quickFloor').inputValue(),'d1')
  await count(5)
  if(!process.env.NOGPU){await hash('layout/a1');await $('.draft').waitFor()}
  console.log('ok',width)
 }catch(e){await shot('error');console.log(page.url(),(await $('body').innerText()).slice(0,310));fail(e.message.slice(0,330))}finally{await ctx.close()}
}
const widths=process.argv.length>2?process.argv.slice(2).map(Number):[320,390,1440]
try{for(const w of widths)await run(w);assert.equal(problems.length,0)}finally{await b.close()}
