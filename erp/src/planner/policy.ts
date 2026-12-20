export type Plan='staff'|'free'|'plus'
export const plans={
 staff:{label:'직원 시험판',limit:36,three:true,export:true},
 free:{label:'무료',limit:5,three:false,export:false},
 plus:{label:'구독',limit:36,three:true,export:true}
}
export type Session={id:string;app_metadata?:{planner_tier?:string;planner_until?:string}}
export function tier(user:Session,mode:string|undefined,staff:boolean,now=Date.now()):Plan|null{
 if(staff)return 'staff'
 if(mode!=='subscription')return null
 const m=user.app_metadata
 return m?.planner_tier==='plus'&&typeof m.planner_until==='string'&&Date.parse(m.planner_until)>now?'plus':'free'
}
// No public reuse is cleared by default. A subscription is never a licence.
export type Grant={evidence:string;expires:string;screen:boolean;commercial:boolean;adapt:boolean;document:boolean;withdrawn?:boolean}
export function allowed(g:Grant|undefined,scope:'screen'|'document'|'adapt',now=Date.now()){
 return !!(g&&g.withdrawn!==true&&g.evidence.trim()&&Date.parse(g.expires)>now&&g.commercial===true&&g[scope]===true)
}
export const grants:Record<string,Grant>={}
