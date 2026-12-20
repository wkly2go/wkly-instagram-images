export type Listed={post:number;img:string;brand:string;group:string}
export type Processed=Listed&{aspect:number;box:number[];encoded:string}
export const photoPath=(s:unknown):s is string=>typeof s==='string'&&/^(?:thumbnail\/\d{8}|upload\/S\w+)\/[\w-]{6,80}\.(?:jpg|png|jpeg|webp)$/i.test(s)&&!s.includes('10c90c8269554')
export const listed=(c:Listed)=>!!c&&Number.isSafeInteger(c.post)&&c.post>=1000&&c.post<=999999999999&&photoPath(c.img)&&typeof c.brand==='string'&&!!c.brand&&c.brand.length<=96&&typeof c.group==='string'&&!!c.group&&c.group.length<=32
export function processed(c:Processed){
 if(!listed(c)||!Number.isFinite(c.aspect)||c.aspect<=0||c.aspect>=50||typeof c.encoded!=='string'||c.encoded.length>8000||!/^[A-Za-z0-9+/]+=*$/.test(c.encoded))return false
 const b=c.box
 return Array.isArray(b)&&(!b.length||b.length===4&&b.every(v=>Number.isInteger(v)&&v>=0&&v<=128)&&b[2]-b[0]>=8&&b[3]-b[1]>=8)
}
function clean(s:string){
 return s.replace(/<[^>]*>/g,' ').replace(/&(?:amp|#38);/gi,'&').replace(/&quot;/gi,'"').replace(/&#(?:0*39|x27);/gi,"'").replace(/&nbsp;/gi,' ').replace(/\s+/g,' ').trim()
}
export function scanBoard(raw:string,page:number){
 const nav=raw.match(/<ul class="pagination">[\s\S]+?<\/ul>/)?.[0]||''
 const active=Number(nav.match(/<li class="active"><a [^>]*>(\d+)/)?.[1])
 if(active!==page)throw Error('page')
 const more=Array.from(nav.matchAll(/[?&]page=(\d+)/g),m=>Number(m[1])).some(n=>n>page)
 const posts=new Map<number,Listed&{pin:boolean}>()
 for(const part of raw.split('bmode=view&idx=').slice(1)){
   const head=part.slice(0,3200).split('</a>')[0],post=Number(/^\d{4,12}(?!\d)/.exec(head)?.[0])
   const title=head.split('title title-block')[1]?.split('<!--')[0]||''
   if(!post||!title)continue
   const label=/<span[^>]*>\s*<em[^>]*>([^<]+)<\/em>\s*<\/span>/i.exec(title)
   if(!label)throw Error('layout')
   const img=/https:\/\/cdn\.imweb\.me\/(thumbnail\/\d+\/[\w.-]+)/.exec(head)?.[1]||''
   const pin=title.includes('notice-block')&&!/notice-block" style="display:\s*none/.test(title)
   const brand=clean(title.slice(label.index+label[0].length).split('<span')[0]).slice(0,96)
   posts.set(post,{post,img,brand,group:clean(label[1]).slice(0,32),pin})
 }
 if(!posts.size||posts.size>60)throw Error('listing')
 return {cards:[...posts.values()],more}
}
export async function newest(known:Set<number>,read:(s:string)=>Promise<string>){
 const found=new Map<number,Listed>(),images=new Set<string>()
 let details=0,scanned=0,incomplete=false
 for(let n=1;n<=8;n++){
   const {cards,more}=scanBoard(await read('page='+n),n)
   scanned=n
   const normal=cards.filter(c=>!c.pin)
   for(const c of cards){
     if(known.has(c.post)||found.has(c.post))continue
     let img=c.img
     if(!photoPath(img)||images.has(img)){
       if(++details>6){incomplete=true;continue}
       try{
         const article=(await read('bmode=view&idx='+c.post)).split("class='board_txt_area fr-view'>")[1]?.split('<table')[0]||''
         img=/<img[^>]*?src="https:\/\/cdn\.imweb\.me\/((?:upload|thumbnail)\/[\w-]+\/[\w.-]+)"/.exec(article)?.[1]||''
       }catch{incomplete=true;continue}
     }
     const row={post:c.post,img,brand:c.brand,group:c.group}
     if(!listed(row)){incomplete=true;continue}
     found.set(c.post,row);images.add(img)
   }
   if(!more||normal.length>=3&&normal.slice(-3).every(c=>known.has(c.post)))break
   if(n===8)incomplete=true
 }
 return {items:[...found.values()],scanned,incomplete}
}
