import fs from 'node:fs';
import {origin} from './scope.mjs';
import {chrome,close,wait} from './engine.mjs';
const cases=[
 {url:origin+'/POPUP-ITEMS/?bmode=view&idx=175380190',pc:false,route:'post',flags:[]},
 {url:origin+'/interview?ln=zh-tw&post=177179971',pc:false,route:'translation',flags:[]},
 {url:origin+'/inquiry',pc:true,route:'main',flags:[]}
];

const checks=[];
fs.mkdirSync('result',{recursive:true});
try{
 for(const row of cases.flatMap(x=>[x,x])){
  const start=Date.now(),data=await chrome(row);
  checks.push({route:new URL(row.url).pathname,pc:row.pc,...data});
  console.log(JSON.stringify(checks.at(-1)));
  fs.writeFileSync('result/observations.json',JSON.stringify(checks));
  if(data.status===403||data.status===429||data.traffic?.denied)break;
  if(checks.length<6)await wait(Math.max(1000,10200-(Date.now()-start)));
 }
}finally{await close()}
if(checks.length!==6||checks.some(c=>!c.pass))process.exitCode=1;
