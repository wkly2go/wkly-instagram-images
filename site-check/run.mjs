import fs from 'node:fs';
import {chromium} from 'playwright-core';
import {work,origin,classify,revision} from './scope.mjs';

const part=Number(process.env.PART),mode=process.env.MODE;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const save=(file,data)=>{fs.writeFileSync(file+'.tmp',JSON.stringify(data));fs.renameSync(file+'.tmp',file)};
for(const dir of ['state','result'])fs.mkdirSync(dir,{recursive:true});
const stateFile='state/progress.json',state=fs.existsSync(stateFile)?read(stateFile):{};
const rows=work(read('plan.json'),part,mode,state);
const all=rows.filter(t=>!t.skip);
const started=Date.now(),summary=process.env.GITHUB_STEP_SUMMARY;
const checks=[];
let browser,contexts={},paused=false;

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
      if(metrics.selects||await q('.wkcq .c1 .op button:visible').count()<13)throw Error('desktop fields');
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
async function inspect(row){
  const start=Date.now(),key=row.pc?'pc':'mobile';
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
  p.on('pageerror',()=>{result.script++});
  p.on('dialog',async d=>{result.dialog=true;await d.dismiss().catch(()=>{})});
  p.on('response',r=>{
    if(r.status()>=400)result.missing++;
    if(r.status()===429&&r.url().startsWith(origin+'/'))result.limit=true
  });
  try{
    const response=await p.goto(row.url,{waitUntil:'domcontentloaded',timeout:30000});
    result.status=response?.status()||0;
    if(result.status!==200||new URL(p.url()).origin!==origin){result.exception=true;return result}
    await p.waitForFunction(()=>document.body?.innerText.length>80&&!document.documentElement.matches('.wk-boot,.wk-hold'),null,{timeout:10000}).catch(()=>{});
    if(row.route==='translation')await p.waitForFunction(()=>document.getElementById('wkln')?.innerText.trim().length>55,null,{timeout:11000}).catch(()=>{});
    await wait(row.route==='main'?1950:1150);
    await p.evaluate(async()=>{
      const limit=Math.min(document.documentElement.scrollHeight,24000),steps=Math.min(34,Math.ceil(limit/innerHeight));
      for(let i=1;i<=steps;i++){scrollTo({top:limit*i/steps,behavior:'instant'});await new Promise(r=>setTimeout(r,52))}
      scrollTo({top:0,behavior:'instant'});
    });
    await wait(640);
    const close=p.locator('.wk-rpm-dim.on .wk-rpm-x').first();
    if(await close.isVisible()){await close.click({timeout:3000});await wait(330)}
    Object.assign(result,await p.evaluate(measure,revision));
    try{await interactions(p,row,result)}catch{result.failedChecks++}
    if(result.dialog)result.gated=true;
  }catch{result.exception=true}
  finally{result.elapsed=Date.now()-start;await p.close().catch(()=>{})}
  return result
}

function persist(){
  const fail=checks.filter(r=>r.errors.length),review=checks.filter(r=>r.review.length);
  const done={part,mode,total:rows.length,planned:all.length,skipped:rows.length-all.length,checked:checks.length,
    errors:fail.length,review:review.length,patch:checks.filter(r=>r.patch).length,paused};
  save('result/summary.json',done);
  save('result/metrics.json',checks);
  if(mode!=='sample')save(stateFile,state);
  console.log(JSON.stringify(done));
  return done
}
try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  for(const row of all){
    if(Date.now()-started>252*60*1000){paused=true;break}
    if(checks.length&&checks.length%42===0){
      await Promise.all(Object.values(contexts).map(ctx=>ctx.close()));contexts={};
    }
    let view;
    for(let i=0;i<3;i++){
      const begin=Date.now();view=await inspect(row);
      if(view.limit){if(i===2){paused=true;break}await wait(i===0?165000:330000);continue}
      if((view.exception||view.loader||view.status>=500)&&i<1){await wait(25000);continue}
      await wait(Math.max(800,9800-(Date.now()-begin)));break
    }
    const {errors,review}=classify(row,view);
    if(view.limit)errors.push('rate-limit');
    const record={url:row.url,pc:row.pc,...view,errors,review};checks.push(record);
    if(!row.pc)state[row.url]={updated:row.updated,revision,passed:!errors.length};
    if(checks.length%10===0)persist();
    if(paused)break;
  }
}finally{
  await browser?.close();const result=persist();
  const lines=['## THE WKLY · '+mode+' · '+(part+1)+'/24','',
    '검사 '+result.checked+' / '+result.planned+' · 이전 성공 '+result.skipped+' · 오류 후보 '+result.errors+' · 디자인 검토 '+result.review+' · 수정본 확인 '+result.patch,'',
    '현재 운영 응답만 검사합니다. 조사 대상은 페이지 주소이며 PC 비교 검사도 별도로 집계합니다.'];
  for(const row of checks.filter(r=>r.errors.length).slice(0,25))lines.push('- '+row.url+' '+row.errors.join(', '));
  if(summary)fs.appendFileSync(summary,lines.join('\n')+'\n');
  if(paused||checks.length!==all.length||result.errors)process.exitCode=1;
}
