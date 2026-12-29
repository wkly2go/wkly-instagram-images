// Independent first and second pass contexts can each reuse their own static files.
// Never follow up a denial, including a denial on a same-site dependency.
export const halt=v=>v.status===403||v.status===429||v.limit===true||
 v.traffic?.denied>0||v.deniedResource===true||!!v.errors?.includes('rate-limit');
export const retryable=v=>!halt(v)&&(
 (!v.status&&!!v.exception)||(v.status===200&&!!v.loader)||v.status>=500
);
export function delayAfter(v){
 if(halt(v))return Infinity;
 return (!v.pass||!v.traffic||v.traffic.firstParty>25)?60000:20000;
}

// Never put two samples of the same page in one short burst. Two sessions
// use separate caches. An access denial stops this queue, including pass 2.
export async function checkQueue(todo, visit, save, {deadline, now=Date.now, sleep}) {
 const rows=[],firstAt=[];
 let nextAt=0;
 for(let pass=0;pass<2;pass++){
  for(let i=0;i<todo.length;i++){
   const earliest=pass===0?nextAt:Math.max(nextAt,firstAt[i]+90000);
   if(Math.max(earliest,now())>=deadline)return 'deadline';
   if(now()<earliest)await sleep(earliest-now());
   if(now()>=deadline)return 'deadline';
   const row=todo[i];
   if(pass===0){
    firstAt[i]=now();
    rows.push({url:row.url,pc:row.pc,flags:row.flags,sourceStatus:row.sourceStatus,views:[]});
   }
   const view=await visit(row,pass);
   rows[i].views.push(view);
   await save(rows[i],i);
   if(halt(view))return 'denied';
   nextAt=now()+delayAfter(view);
  }
 }
 return 'complete';
}
