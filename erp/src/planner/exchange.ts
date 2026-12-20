import {readProject} from './brief.ts'
import {byKind} from './archive.ts'
import type {Floor,Item,Project} from './geometry.ts'
import type {Studio} from './service.ts'

// Homepage v1 uses these three original raster frames, in millimetres.
// Recompute calibration against the current catalogue before accepting a transfer.
const shared=['a1','a2','d1']
const stamp=(f:Floor)=>[f.post,f.ref,Math.round(f.scale*1e6)].join('.')
export function calibration(data:Studio){
 return shared.map(id=>{
   const f=data.floors.find(v=>v.id===id)!
   return [id,f.post,f.width,f.height,f.ref,Math.round(f.scale*1e6)]
 })
}
function convert(raw:Item&{postId?:number},data:Studio){
 if(!raw||!data.library.some(m=>m.k===raw.k&&!m.k.startsWith('case-')))throw Error('지원하지 않는 기본 집기입니다.')
 const {id,k,x,y,w,d,h,angle,mat,postId}=raw
 const row={id,k,x,y,w,d,h,angle,mat}
 if(postId===undefined||postId===0)return row
 const match=byKind.get(`case-${postId}`)
 if(!Number.isSafeInteger(postId)||postId<=0||postId>=1e10||!match||match.post!==postId)throw Error('연결할 수 없는 아이템 번호입니다. 홈페이지에서 사례를 다시 선택해 주세요.')
 return {...row,k:match.k}
}
function validate(data:Studio,source:Project){
 if(!shared.includes(source.floor)||!source.blocks||Object.keys(source.blocks).length!==shared.length)throw Error('연결할 공간과 층을 확인하세요.')
 const blocks:Project['blocks']={}
 for(const id of shared){
   const rows=source.blocks[id]
   if(!Array.isArray(rows)||rows.length>data.features.limit)throw Error('층별 배치 목록과 수량을 확인하세요.')
   blocks[id]=rows.map(i=>convert(i,data))
 }
 // Whitelist fields. Never load external custom models, URLs or draft IDs.
 const {title,intent,flow,floor}=source
 const p=readProject(JSON.stringify({revision:1,layout:'wkly-real-1',title,intent,flow,floor,blocks}),data)
 if(!p)throw Error('집기의 위치·크기·겹침 또는 기획 내용을 확인하세요.')
 return p
}
export function readWebsiteFile(raw:string,data:Studio){
 if(raw.length>160000)throw Error('배치 파일이 너무 큽니다.')
 let src
 try{src=JSON.parse(raw)}catch{throw Error('배치 파일을 읽을 수 없습니다.')}
 if(src?.format!=='thewkly-placement/1'||src.revision!==1||JSON.stringify(src.frame)!==JSON.stringify(calibration(data)))throw Error('홈페이지 배치 파일의 도면과 축척이 일치하지 않습니다.')
 return validate(data,src)
}
export function linkedPlan(hash:string,data:Studio){
 if(!hash.startsWith('#pick?')||hash.length>4800)throw Error('배치 주소가 올바르지 않습니다.')
 const q=new URLSearchParams(hash.slice(6))
 const f=data.floors.find(v=>v.id===q.get('floor')&&shared.includes(v.id))
 if(!f||q.get('frame')!==stamp(f)||['floor','frame','items','pos'].some(k=>q.getAll(k).length!==1))throw Error('홈페이지와 도면 버전이 다릅니다. 새 배치 파일을 사용하세요.')
 const rows=(q.get('pos')||'').split('~').map((record,j)=>{
   const parts=record.split('.')
   if(parts.length!==9||!parts.slice(1).every(v=>/^\d{1,10}$/.test(v)))throw Error('좌표를 읽을 수 없습니다.')
   const [x,y,w,d,h,angle,mat,postId]=parts.slice(1).map(Number)
   return {id:'web-'+j,k:parts[0] as Item['k'],x,y,w,d,h,angle,mat,postId}
 })
 if(rows.map(i=>i.k).join(',')!==q.get('items'))throw Error('아이템 목록이 다릅니다.')
 return validate(data,{revision:1,title:f.venue+' '+f.name+' 팝업',intent:'',flow:f.flow,floor:f.id,blocks:{a1:[],a2:[],d1:[],[f.id]:rows}})
}
export function websitePick(hash:string,data:Studio){
 const q=new URLSearchParams(hash.split('?')[1])
 const floor=data.floors.find(f=>(!q.has('floor')||f.id===q.get('floor'))&&(!q.has('space')||String(f.post)===q.get('space')))
 const id=q.get('post')??'175380112'
 const model=/^[1-9]\d{0,9}$/.test(id)?byKind.get(`case-${Number(id)}`):undefined
 if(!floor)throw Error('이 공간과 일치하는 도면을 찾지 못했습니다.')
 if(!model||String(model.post)!==id)throw Error('이 아이템은 아직 기획실에 등록되지 않았습니다.')
 return {floor,model}
}
