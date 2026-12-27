import fs from 'node:fs';
import {origin} from './scope.mjs';
import {targets,resultFor} from './decision.mjs';
import {chrome,close,wait} from './engine.mjs';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8')),part=process.env.PART==='smoke'?'smoke':Number(process.env.PART),smoke=part==='smoke';
const cases=[
 {url:origin+'/POPUP-ITEMS/?bmode=view&idx=175380190',pc:false,route:'post',flags:[]},
 {url:origin+'/interview?ln=zh-tw&post=177179971',pc:false,route:'translation',flags:[]},
 {url:origin+'/inquiry',pc:true,route:'main',flags:[]}
];
const started=Date.now(),meta=smoke?{todo:cases,missing:0,legacy:0,review:0}:targets(read('plan.json'),read('input.json'),part);
const {todo,missing,legacy,review}=meta;
const rows=[],hold=ms=>wait(Math.max(1000,ms));
fs.mkdirSync('result',{recursive:true});
function checkpoint(){
 const count=s=>rows.filter(r=>r.outcome===s).length;
 const out={part,planned:todo.length,checked:rows.length,notChecked:todo.length-rows.length,missing,legacy,review,
  restored:count('confirmedRecovery'),normal:count('notReproduced'),unresolved:count('unresolved')};
 fs.writeFileSync('result/results.json',JSON.stringify(rows));
 fs.writeFileSync('result/summary.json',JSON.stringify(out));
 return out
}
let paused=false;
try{
 checkpoint();
 for(const row of todo){
  if(paused||Date.now()-started>53*60*1000)break;
  const views=[];
  for(let i=0;i<2;i++){
   const t=Date.now();
   const view=await chrome(row);
   if(view.errors.includes('rate-limit')){
    await wait(180000);const retry=await chrome(row);views.push(retry);
    if(retry.errors.includes('rate-limit')){paused=true;break}
   }else views.push(view);
   await hold(10200-(Date.now()-t));
  }
  rows.push({url:row.url,pc:row.pc,flags:row.flags,views,outcome:resultFor(row,views)});
  checkpoint()
 }
}finally{
 await close();
 const s=checkpoint(),unverified=s.missing+s.notChecked;
 const label='b'+part+'-retested'+s.checked+'-restored'+s.restored+'-clear'+s.normal+'-open'+s.unresolved+'-pending'+unverified+'-legacy'+legacy;
 const report=['## THE WKLY · '+part,'', 'Chrome × 2 · '+label,'',
 'restored requires a matching recovery signal and two successful checks. clear means no error reproduced. open includes inconsistent checks. pending includes missing source results. legacy is the known Imweb unavailable-product notice.','',
 'Visual review candidates in source batch: '+review+'. Clipping candidates included in rechecks.'];
 for(const row of rows.filter(x=>x.outcome!=='notReproduced').slice(0,40))report.push('- '+row.outcome+' '+(row.pc?'PC ':'mobile ')+row.url+' '+row.views.map(v=>v.errors.join(',')||'ok').join(' / '));
 console.log(label);
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'label='+label+'\n');
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,report.join('\n')+'\n');
 if(unverified||s.unresolved||paused)process.exitCode=1
}
