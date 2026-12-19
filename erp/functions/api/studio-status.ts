// Self-test with generated drawings only. No client input, database or credentials.
import { seed, takeoff, examples } from '../../src/trial/catalog'
import { mergePlans, vector, readDrawing } from '../../src/trial/vector'
export function onRequestGet(){
  const base=seed(),a=seed(),b=seed()
  a.items[0].x+=12
  b.items[1].y+=23
  const g=readDrawing(vector(mergePlans(base,a,b)))
  const rows=g.items.flatMap(takeoff)
  const ok=g.items[0].x===a.items[0].x && g.items[1].y===b.items[1].y && rows.every(r=>r.amount>0) && rows.length===13
  return Response.json({app:'arterior-studio',test:'synthetic',ok,models:examples.length,lines:rows.length,amount:rows.reduce((s,r)=>s+r.amount,0)},{status:ok?200:503,headers:{'Cache-Control':'no-store'}})
}
