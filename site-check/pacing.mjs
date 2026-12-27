// Independent first and second pass contexts can each reuse their own static files.
// Never follow up a denial, including a denial on a same-site dependency.
export const halt=v=>v.status===403||v.status===429||v.traffic?.denied>0||v.errors.includes('rate-limit');
export function delayAfter(v){
 if(halt(v))return Infinity;
 return (!v.pass||!v.traffic||v.traffic.firstParty>25)?60000:20000;
}
