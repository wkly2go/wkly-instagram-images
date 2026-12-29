import fs from 'node:fs';
import {origin} from './scope.mjs';
import {targets,resultFor} from './decision.mjs';
import {chrome,close,wait} from './engine.mjs';
import {checkQueue} from './pacing.mjs';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8')),part=process.env.PART==='smoke'?'smoke':Number(process.env.PART),smoke=part==='smoke';
const cases=[
 {url:origin+'/POPUP-ITEMS/?bmode=view&idx=175380190',pc:false,route:'post',flags:[]},
 {url:origin+'/interview?ln=zh-tw&post=177179971',pc:false,route:'translation',flags:[]},
 {url:origin+'/inquiry',pc:true,route:'main',flags:[]}
];
const started=Date.now(),meta=smoke?{todo:cases,missing:0,legacy:0,review:0}:targets(read('plan.json'),read('input.json'),part);
const {todo,missing,legacy,review}=meta;
const rows=[];
let stopReason='interrupted';
fs.mkdirSync('result',{recursive:true});
function checkpoint(){
 const count=s=>rows.filter(r=>r.outcome===s).length;
 const checked=rows.filter(r=>r.views.length===2).length;
 const out={part,planned:todo.length,checked,notChecked:todo.length-checked,partial:rows.length-checked,stopReason,missing,legacy,review,
  restored:count('confirmedRecovery'),normal:count('notReproduced'),unresolved:count('unresolved')};
 fs.writeFileSync('result/results.json',JSON.stringify(rows));
 fs.writeFileSync('result/summary.json',JSON.stringify(out));
 return out
}
try{
 checkpoint();
 stopReason=await checkQueue(todo,chrome,(row,i)=>{
  const outcome=row.views.length===2?resultFor(row,row.views):'pending';
  rows[i]={...row,outcome};
  console.log(JSON.stringify({path:new URL(row.url).pathname,pc:row.pc,...row.views.at(-1)}));
  checkpoint();
 },{deadline:started+53*60*1000,sleep:wait});
}finally{
 await close();
 const s=checkpoint(),unverified=s.missing+s.notChecked;
 const label='b'+part+'-retested'+s.checked+'-restored'+s.restored+'-clear'+s.normal+'-open'+s.unresolved+'-pending'+unverified+'-legacy'+legacy;
 const report=['## THE WKLY · '+part,'', 'Chrome × 2 · '+label,'',
 'restored requires a matching recovery signal and two successful checks. clear means no error reproduced. open includes inconsistent checks. pending includes missing source results. legacy is the known Imweb unavailable-product notice.','',
 'Visual review candidates in source batch: '+review+'. Clipping candidates included in rechecks.',
 'Queue: '+stopReason+'. Single-pass rows included in pending: '+s.partial+'.'];
 for(const row of rows.filter(x=>x.pc&&x.url===origin+'/inquiry'))for(const v of row.views){
   report.push('- PC inquiry · Chrome '+v.session+' · HTTP '+v.status+' · option buttons '+(v.buttons??'unavailable')+' · result updated '+!!v.updated+' · inquiry CTA visible '+!!v.contactVisible+' · overflow '+(v.overflow??'unknown')+' · pass '+v.pass);
 }
 for(const row of rows.filter(x=>x.outcome!=='notReproduced').slice(0,40))report.push('- '+row.outcome+' '+(row.pc?'PC ':'mobile ')+row.url+' '+row.views.map(v=>v.errors.join(',')||'ok').join(' / '));
 console.log(label);
 if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,'label='+label+'\n');
 if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,report.join('\n')+'\n');
 if(unverified||s.unresolved||stopReason!=='complete')process.exitCode=1
}
