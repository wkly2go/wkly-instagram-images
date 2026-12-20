import {onRequest} from '../functions/api/visitor-work.ts'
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
       const response=await onRequest({request:new Request(url),env:{VISITOR_WORK:process.env.VISITOR_WORK_FILE?readFileSync(process.env.VISITOR_WORK_FILE,'utf8'):undefined}})
       return r.fulfill({status:response.status,contentType:'application/json',body:await response.text()})
     }
     if(k==='/api/popup-feed')return r.fulfill({json:{version:1,items:[],scanned:5,incomplete:false,checked:Date.now()}})
     const file=dist+k+(k.endsWith('/')?'index.html':'')
     if(existsSync(file))return r.fulfill({path:file,headers:{'Content-Security-Policy':csp[k.startsWith('/portal/')?0:1]}})
   }
   if(['data:','blob:'].includes(u.protocol))return r.abort()
   fail('unexpected request',u.host,k.slice(0,65));return r.abort()
 })
 ctx.on('page',p=>{p.on('pageerror',e=>fail(e.message.slice(0,130)))
 p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/Failed to load resource/.test(m.text()))console.log('console',m.text().slice(0,350))})})
 ctx.on('response',r=>{if(r.status()>=400){console.log(r.status(),r.url().slice(0,135));if(r.url().startsWith(root+'portal/'))fail('asset',r.url())}})
 const page=await ctx.newPage()
 const dir=process.env.SHOTS||'../../'
 const topic=process.env.TOPIC||'experience'
 try{
  await page.goto(root+'portal/#studio/'+topic,{waitUntil:'domcontentloaded'})
  await page.locator('[data-quick=view]').click()
  await page.waitForSelector('canvas[data-stage]',{timeout:20000})
  const canvas=page.locator('#quickViewer canvas')
  console.log(await page.locator('#quickHint').innerText())
  await canvas.screenshot({path:dir+'/'+topic+'-preview.png'})
  const t=Date.now()
  await page.waitForFunction(()=>document.querySelector('canvas[data-stage="finished"]'),null,{timeout:300000})
  console.log('finished',(Date.now()-t)/1000)
  const data=await canvas.evaluate(el=>el.toDataURL('image/png').split(',')[1])
  const {writeFileSync}=await import('node:fs')
  writeFileSync(dir+'/'+topic+'-film.png',Buffer.from(data,'base64'))
  await page.locator('.visitor a[href$="/plan"]').click()
  await page.locator('#paper[data-ready=yes]').waitFor()
  await page.locator('.visitorFilm').waitFor()
  await page.locator('details.market summary').click()
  const download=page.waitForEvent('download')
  await page.locator('[data-quick=costs]').click()
  await (await download).saveAs(dir+'/'+topic+'-cost.csv')
  await page.pdf({format:'A4',path:dir+'/'+topic+'-proposal.pdf',printBackground:true,margin:{top:'12mm',bottom:'12mm',left:'12mm',right:'12mm'}})
  console.log((await page.locator('#paper').innerText()).slice(0,240))
 }finally{await ctx.close()}
}
try{await run(+process.env.WIDTH||1440);assert.equal(problems.length,0)}finally{await b.close()}
