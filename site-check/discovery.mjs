import {chromium} from 'playwright-core';
import fs from 'node:fs';
import {setTimeout as pause} from 'node:timers/promises';
const pages=JSON.parse(fs.readFileSync('discovery-plan.json','utf8'));
const part=Number(process.env.PART);
if(!Number.isInteger(part)||part<0||part>9)throw Error('Unknown batch');
const origin='https://www.thewklyn.com';
const rows=pages.filter((x,i)=>i%10===part);
const chrome=await chromium.launch({channel:'chrome',headless:true});
const checks=[],start=Date.now();let prev=0,limited=false;
fs.mkdirSync('discovery-result',{recursive:true});
const mobile=await chrome.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ko-KR',timezoneId:'Asia/Seoul',userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/'+chrome.version().split('.')[0]+'.0.0.0 Mobile Safari/537.36'});
const desktop=await chrome.newContext({viewport:{width:1366,height:900},locale:'ko-KR',timezoneId:'Asia/Seoul'});
function audit(){
 const all=s=>[...document.querySelectorAll(s)],txt=document.body.innerText,flags=[],q=new URL(location.href).searchParams;
 const ld=all('script[type="application/ld+json"]').flatMap(e=>{try{const s=JSON.parse(e.textContent);return [].concat(s['@graph']||s)}catch{flags.push('json');return []}});
 const canon=all('link[rel="canonical"]'),summary=document.querySelector('meta[name="description"]')?.content?.trim();
 if(!document.getElementById('wk-discovery-1228'))flags.push('revision');
 if(!document.title.trim()||txt.trim().length<70)flags.push('content');
 if(!summary||summary.length>300||/Header Code|Footer Code|공통 코드/.test(summary))flags.push('description');
 if(canon.length!==1||canon[0].href!==location.href)flags.push('canonical');
 if(/자주\s*(묻는|하는|받는|찾는)\s*질문|\bFAQs?\b|Frequently asked questions|よくある質問|常见问题|常見問題/i.test(txt))flags.push('faq-visible');
 if(ld.some(o=>JSON.stringify(o).includes('FAQPage')))flags.push('faq-data');
 if(q.has('ln')&&!document.querySelector('#wkln h1'))flags.push('translation');
 if(q.has('idx')||q.has('post')){
  if(!ld.some(o=>['Article','NewsArticle','BlogPosting','Event','EventVenue'].includes(o?.['@type'])))flags.push('article');
  if(q.has('post')&&!all('link[hreflang=ko]').some(e=>e.href.endsWith('idx='+q.get('post'))))flags.push('language-link');
 }
 if(document.documentElement.scrollWidth>innerWidth+2)flags.push('width');
 return {flags,descriptionLength:summary?.length||0,schemas:ld.length,lang:document.documentElement.lang};
}
try{
 for(const {url} of rows){
  const u=new URL(url);if(u.origin!==origin||u.username||u.password||u.hash)throw Error('Unexpected origin');
  for(const pc of (u.search?[false]:[false,true])){
   if(limited||Date.now()-start>212*60000)throw Error('Scan paused');
   await pause(Math.max(0,16000+prev-Date.now()));prev=Date.now();
   const p=await (pc?desktop:mobile).newPage();
   const r={url,pc,at:new Date().toISOString(),flags:[],status:0};
   const c=await p.context().newCDPSession(p);await c.send('Network.enable');
   await c.send('Network.setBlockedURLs',{urls:['*google-analytics.com/*','*googletagmanager.com/*','*analytics.google.com/*','*connect.facebook.net/*','*clarity.ms/*']});
   p.on('response',res=>{if(res.url().startsWith(origin+'/')&&[403,429].includes(res.status()))limited=true});
   p.on('dialog',dialog=>dialog.dismiss().catch(()=>{}));
   try{
    const res=await p.goto(url,{waitUntil:'domcontentloaded',timeout:25000});r.status=res.status();
    if(r.status!==200)r.flags.push('http');
    else{
     await p.waitForFunction(()=>document.body?.innerText.trim().length>75&&(!new URL(location.href).searchParams.has('ln')||document.querySelector('#wkln h1')),null,{timeout:8500}).catch(()=>{});
     await pause(3400);Object.assign(r,await p.evaluate(audit));if(p.url()!==url)r.flags.push('redirect');
    }
   }catch{r.flags.push('navigation')}
   finally{await p.close().catch(()=>{});if(limited)r.flags.push('access-limited');checks.push(r);fs.appendFileSync('discovery-result/results.jsonl',JSON.stringify(r)+'\n')}
   if(checks.length===1||checks.length%30===0)console.log('Checked',checks.length,'review',checks.filter(x=>x.flags.length).length);
   if(limited)throw Error('Access limit, stopping the run');
  }
 }
}finally{
 await chrome.close();
 const s='Checked '+checks.length+' screens. Review '+checks.filter(x=>x.flags.length).length+'.';
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,s+'\n');
 console.log(s);
}
