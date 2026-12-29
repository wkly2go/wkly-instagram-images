import {chromium} from 'playwright-core';
import {origin,classify,revision} from './scope.mjs';
import {recordFailures} from './evidence.mjs';
import {halt} from './pacing.mjs';
export const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let browser,contexts={};
function measure(revision){
  const d=document,q=s=>d.querySelector(s),list=s=>[...d.querySelectorAll(s)];
  const visible=el=>el&&el.offsetHeight>1&&el.offsetWidth>1&&el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
  const first=el=>el.getBoundingClientRect();
  let tiny=0,footerTiny=0,clip=0,long=0,overlap=0;
  const text=d.body.innerText.trim();
  for(const el of list('a[href],button,select,input:not([type=hidden]),summary,textarea,[role=button]')){
    if(!visible(el)||el.closest('.k-nmap,#w8-nmap,#w8-dmap,[aria-hidden=true],.owl-item:not(.active),.k-qrow'))continue;
    const r=first(el);
    if(r.left<0||r.right>innerWidth+1)continue;
    if(Math.min(r.width,r.height)<24&&el.matches('button,select,input,summary')){if(el.closest('#wk-nreg,#doz_footer_wrap,.wkln-sw-f'))footerTiny++;else tiny++}
    if(el.clientWidth&&el.scrollWidth>el.clientWidth+4&&getComputedStyle(el).overflowX==='hidden'&&getComputedStyle(el).textOverflow!=='ellipsis'&&el.innerText?.trim())clip++;
    if(r.top>=0&&r.bottom<=innerHeight){
      const target=d.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      if(target?.closest('#wk-mbar,#doz_header_wrap')&&!target.contains(el)&&!el.contains(target))overlap++;
    }
  }
  for(const el of list('.board_txt_area td,.wx-guide,.wkcq .c1,.wkln-sec,.w8-fs')){
    if(visible(el)&&el.offsetHeight>innerHeight*.72&&el.innerText.length>130&&!el.querySelector('img,iframe,video'))long++;
  }
  const broken=list('img').filter(el=>el.currentSrc&&el.complete&&!el.naturalWidth&&visible(el)&&el.offsetWidth>20).length;
  return {compact:list("button.w3-open").length,text:text.length,overflow:Math.max(0,d.documentElement.scrollWidth-innerWidth),height:d.documentElement.scrollHeight,
    loader:['wk-boot','wk-hold'].some(c=>d.documentElement.classList.contains(c)),gated:/비밀번호를 입력|비밀글입니다|권한이 없습니다|페이지를 찾을 수 없|존재하지 않는 게시물|접근이 제한/.test(text.slice(0,450)),
    article:!!q('.board_view .board_txt_area,.board_txt_area,.wk-post,#wk8v,.p13')?.innerText?.trim(),
    translation:!!q('#wkln')?.innerText?.trim(),breakage:broken,tiny,footerTiny,clip,long,overlap,
    patch:[['style','css'],['script','js']].every(([tag,kind])=>{
      const tags=list('#'+revision+'-'+kind);
      return tags.length===1&&tags[0].localName===tag&&!!tags[0].textContent.trim();
    }),
    selects:list('.wkcq .wk-cq-pick').length,toggles:list('button.wk-dec-more').length};
}

async function interactions(p,row,metrics) {
  const q=s=>p.locator(s);
  const path=new URL(row.url).pathname;
  if(row.route==='main'&&path==='/inquiry'){
    await p.waitForSelector('.wkcq .c1 fieldset');
    if(row.pc){
      const fields=q('.wkcq .c1 fieldset');
      metrics.buttons=await q('.wkcq .c1 .op button:visible').count();
      if(metrics.selects||metrics.buttons<17||!await q('.wkcq .c2 .go').isVisible())throw Error('desktop fields');
      const panel=q('.wkcq .c2'),initial=await panel.innerText();
      const chosen=[];
      for(let i=0;i<3;i++){
        const option=fields.nth(i).locator('.op button[aria-pressed=false]:visible').first();
        const label=(await option.innerText()).trim();
        await option.click();
        await p.waitForFunction(({i,label})=>document.querySelectorAll('.wkcq .c1 fieldset')[i]?.querySelector('.op button[aria-pressed=true]')?.innerText.trim()===label,{i,label});
        chosen.push(label);
      }
      await p.waitForFunction(values=>values.every(v=>document.querySelector('.wkcq .c2')?.innerText.includes(v)),chosen);
      metrics.updated=initial!==await panel.innerText();
      metrics.contactVisible=await q('.wkcq .c2 .go').isVisible();
      if(!metrics.updated||!metrics.contactVisible||await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('desktop result not visible');
    }else if(metrics.patch){
      if(metrics.selects!==3)throw Error('dropdown count');
      const s=q('.wkcq select.wk-cq-pick').first(),old=await s.inputValue();
      await s.selectOption(old==='0'?'1':'0');
      const label=await s.locator('option:checked').textContent();
      if((await q('.wkcq fieldset').first().locator('button[aria-pressed=true]').textContent()).trim()!==label)throw Error('selection');
      await s.selectOption(old);
      // The results panel has its own .go button for contacting the team.
      const bar=await q('#wk-mbar').boundingBox(),btn=await q('.wkcq .c1 button.go').boundingBox();
      if(!btn||bar&&btn.y+btn.height>bar.y+1)throw Error('result hidden');
    }
  }
  if(row.route==='main'&&path==='/space'&&!row.pc){
    await p.waitForFunction(()=>document.querySelectorAll('.wk-selects select').length===4);
    const s=q('.wk-selects select[data-key=d]'),old=await s.inputValue();
    await s.selectOption('h');
    await p.waitForFunction(()=>document.querySelector('#w8-res')?.innerText.includes('홍대'));
    await s.selectOption(old);
  }
  if(row.route==='main'&&path==='/'&&!row.pc){
    await p.waitForSelector('#wkv2');
    if(!(await q('#wk-mbar').count()))throw Error('no footer navigation');
  }
  if(!row.pc && metrics.compact){
    const btn=q('button.w3-open:visible').first();
    if(await btn.isVisible()){
      for(const open of [true,false]){
        await btn.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
        await btn.tap({timeout:4000});
        if(!await btn.evaluate((el,open)=>el.getAttribute('aria-expanded')===String(open) &&
           el.getAttribute('aria-controls').split(' ').every(id=>{const e=document.getElementById(id);return e && !!e.offsetHeight===open}),open))throw Error('mobile disclosure');
      }
    }
  }
  if(metrics.toggles&&row.route==='post'){
    const button=q('button.wk-dec-more').first();
    await button.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
    await button.tap();
    if(!(await button.evaluate(e=>e.getAttribute('aria-expanded')==='true'&&e.getAttribute('aria-controls').split(' ').every(id=>{const n=document.getElementById(id);return n&&!n.hidden&&n.offsetHeight>0}))))throw Error('content hidden');
    await button.evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));
    await button.tap();if(await button.getAttribute('aria-expanded')!=='false')throw Error('collapse');
  }
}
async function inspect(row,pass){
  const start=Date.now(),key=(row.pc?'pc':'mobile')+pass;
  contexts[key]??=await browser.newContext({
    isMobile:!row.pc,hasTouch:!row.pc,locale:'ko-KR',timezoneId:'Asia/Seoul',acceptDownloads:false,
    viewport:row.pc?{width:1366,height:900}:{width:360,height:780},deviceScaleFactor:row.pc?1:2,
    userAgent:row.pc?undefined:'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+browser.version().split('.')[0]+'.0.0.0 Mobile Safari/537.36'
  });
  const p=await contexts[key].newPage();
  const result={at:new Date().toISOString(),script:0,missing:0,failedChecks:0};
  p.setDefaultTimeout(6500);
  const c=await p.context().newCDPSession(p);await c.send('Network.enable');
  await c.send('Network.setBlockedURLs',{urls:['*google-analytics.com/*','*googletagmanager.com/*','*analytics.google.com/*','*connect.facebook.net/*','*clarity.ms/*']});
  const traffic=result.traffic={firstParty:0,documents:0,staticAssets:0,failed:0,cached:0,denied:0};
  c.on('Network.responseReceived',({response,type})=>{
    if(!response.url.startsWith(origin+'/'))return;
    if(response.fromDiskCache||response.fromPrefetchCache||response.fromServiceWorker){traffic.cached++;return}
    traffic.firstParty++;
    if(type==='Document')traffic.documents++;
    if(['Script','Stylesheet','Font','Image'].includes(type))traffic.staticAssets++;
    if(response.status>=400)traffic.failed++;
    if([403,429].includes(response.status))traffic.denied++;
  });
  recordFailures(p,result);
  p.on('dialog',async d=>{result.dialog=true;await d.dismiss().catch(()=>{})});
  try{
    const response=await p.goto(row.url,{waitUntil:'domcontentloaded',timeout:30000});
    result.status=response?.status()||0;
    const h=response?.headers()||{};
    const sig=result.document={edge:/cloudfront/i.test([h.server,h['x-cache'],h.via].join(' ')),cache:['Hit','Miss','Error','RefreshHit'].find(k=>(h['x-cache']||'').startsWith(k+' '))||'unknown',
      html:(h['content-type']||'').includes('text/html'),retryAfter:!!h['retry-after'],elapsedMs:Date.now()-start};
    if(result.status===403||result.status===429){
      const msg=await p.locator('body').innerText({timeout:3000}).catch(()=>''),heading=await p.title().catch(()=>'');
      const text=(heading+' '+msg).slice(0,4096);
      sig.reason=/too many requests|rate.limit|요청.{0,8}(많|초과)|일시적으로 제한/i.test(text)?'rate-limit':
        /request blocked|cloudfront|request could not be satisfied/i.test(text)?'edge-rejection':
        /비정상적인 접근|비정상적인 요청|자동화된 요청/i.test(text)?'request-rejection':
        /권한이 없|로그인 후|sign in required/i.test(text)?'authentication':
        /access denied|forbidden|접근이 제한/i.test(text)?'denied':'unspecified';
      sig.pageRendered=await p.locator('#wk-mobile-recovery-v1').count()>0;
    }
    if(result.status!==200||new URL(p.url()).origin!==origin||halt(result)){result.exception=true;return result}
    await p.waitForFunction(()=>document.body?.innerText.length>80&&!document.documentElement.matches('.wk-boot,.wk-hold'),null,{timeout:10000}).catch(()=>{});
    if(row.route==='translation')await p.waitForFunction(()=>document.getElementById('wkln')?.innerText.trim().length>55,null,{timeout:11000}).catch(()=>{});
    await wait(row.route==='main'?1950:1150);
    if(halt(result))return result;
    await p.evaluate(async()=>{
      const limit=Math.min(document.documentElement.scrollHeight,24000),steps=Math.min(34,Math.ceil(limit/innerHeight));
      for(let i=1;i<=steps;i++){scrollTo({top:limit*i/steps,behavior:'instant'});await new Promise(r=>setTimeout(r,52))}
      scrollTo({top:0,behavior:'instant'});
    });
    await wait(640);
    const close=p.locator('.wk-rpm-dim.on .wk-rpm-x').first();
    if(await close.isVisible()){await close.click({timeout:3000});await wait(330)}
    const counter=()=>p.evaluate(()=>{
      const tags=document.querySelectorAll('script#wk-mobile-recovery-v1');
      const log=tags[0]?.dataset||{};
      return {guard:tags.length===1&&document.querySelectorAll('style#wk-mobile-recovery-css').length===1,
        imageRestored:Number(log.imageRestored||0),translationRestored:Number(log.translationRestored||0),reflow:Number(log.reflow||0),
        applied:document.querySelectorAll('[data-wk-reflow]').length}
    });
    if(await p.locator('img').evaluateAll(es=>es.some(e=>e.currentSrc&&e.complete&&!e.naturalWidth&&e.offsetWidth>20)))await wait(2200);
    Object.assign(result,await p.evaluate(measure,revision),await counter());
    if(!halt(result))try{await interactions(p,row,result)}catch{result.failedChecks++}
    if(result.dialog)result.gated=true;
    if(new URL(p.url()).origin!==origin)result.exception=true;
  }catch{result.exception=true}
  finally{result.elapsed=Date.now()-start;await p.close().catch(()=>{})}
  return result
}


export async function chrome(row,pass=0){
 if(pass!==0&&pass!==1)throw Error('Only two isolated passes');
 browser??=await chromium.launch({channel:'chrome',headless:true});
 const v=await inspect(row,pass);
 const {errors}=classify(row,v);
 if(v.limit)errors.push('rate-limit');
 if(v.status===200&&!v.exception&&!halt(v)&&!v.guard)errors.push('guard-missing');
 if(row.pc&&v.applied)errors.push('desktop-change');
 if(v.clip&&row.flags.includes('clipping'))errors.push('clipping');
 return {pass:!errors.length,session:pass+1,buttons:v.buttons,updated:v.updated,contactVisible:v.contactVisible,overflow:v.overflow,broken:v.breakage,scriptErrors:v.script,traffic:v.traffic,document:v.document,status:v.status,at:v.at,errors,guard:!!v.guard,imageRestored:v.imageRestored||0,translationRestored:v.translationRestored||0,reflow:v.reflow||0,
  exceptions:v.exceptions,resources:v.resources,deniedResource:v.deniedResource};
}
export async function close(){await browser?.close();contexts={};browser=null}
