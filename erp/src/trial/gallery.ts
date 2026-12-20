export type Card={post:number;img:string;brand:string;group:string}
export const maxSourcePages=120
export const pageSize=36
export const categories=['인포데스크','VMD','사인물','포토스팟','이벤트존','외부파사드','옥외광고','굿즈&기프트']
export function validImage(s:string){return typeof s==='string'&&/^\d{8}\/[\w-]{6,80}\.(?:jpg|jpeg|png|webp)$/i.test(s)&&!s.includes('10c90c8269554')}
export function isCard(c:Card){
 return !!c&&Number.isSafeInteger(c.post)&&c.post>0&&validImage(c.img)&&
   typeof c.brand==='string'&&c.brand.length<=96&&typeof c.group==='string'&&c.group.length<=32
}
export function combineCases(pages:Card[][]){
 const photos=new Set<string>(),posts=new Set<number>(),cards:Card[]=[]
 for(const page of pages)for(const c of page){
   if(!isCard(c)||photos.has(c.img)||posts.has(c.post))continue
   posts.add(c.post);photos.add(c.img);cards.push(c)
 }
 return cards
}
const clean=(s:string)=>s.replace(/<[^>]*>/g,' ').replace(/&(?:amp|#38);/gi,'&').replace(/&quot;/gi,'"').replace(/&#(?:0*39|x27);/gi,"'").replace(/&nbsp;/gi,' ').replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/\s+/g,' ').trim().slice(0,96)
export function parsePhotos(markup:string){
 const cards:Card[]=[]
 for(const item of markup.split('bmode=view&idx=').slice(1)){
   const head=item.slice(0,3200).split('</a>')[0],post=Number(/^\d{4,12}(?!\d)/.exec(head)?.[0])
   const img=/https:\/\/cdn\.imweb\.me\/thumbnail\/(\d{8}\/[\w-]+\.(?:jpg|jpeg|png|webp))(?=&|["'\s)]|$)/i.exec(head)?.[1]
   if(!post||!img||!validImage(img))continue
   // Notice badges precede the category, and a New icon sometimes follows the title.
   const title=head.split('title title-block')[1]?.split('<!--')[0]?.split(/<span\s+class=["']icons/)[0]??''
   const label=title.match(/<span[^>]*>\s*<em[^>]*>([^<]+)<\/em>\s*<\/span>/i)
   const group=clean(label?.[1]??'').slice(0,32)||'팝업 아이템'
   const brand=clean(label?title.slice(title.indexOf(label[0])+label[0].length):title.split('</span>').at(-1)??'')||'더위클리'
   cards.push({post,img,brand,group})
   if(cards.length>=60)break
 }
 return combineCases([cards])
}
export function parseListing(markup:string,requested:number){
 const nav=markup.match(/<ul class="pagination">[\s\S]+?<\/ul>/i)?.[0]??''
 const active=Number(nav.match(/<li class="active"><a [^>]*>(\d+)/)?.[1]??requested)
 // The site returns the last page even for a higher page number.
 if(active!==requested)return {cards:[],more:false,pinned:false}
 const more=Array.from(nav.matchAll(/[?&]page=(\d+)/g),m=>Number(m[1])).some(n=>n>active)
 const pinned=!/class="notice-block" style="display:\s*none/.test(markup)
 return {cards:parsePhotos(markup),more,pinned}
}
const key=(s:string)=>s.normalize('NFC').toLowerCase().replace(/[\s·&+_-]/g,'')
export function searchCases(cards:Card[],query:string,group:string){
 const parts=query.trim().split(/\s+/).map(key).filter(Boolean)
 return cards.filter(c=>{
   if(group&&c.group!==group)return false
   if(!parts.length)return true
   const value=key(c.brand+' '+c.group+' '+c.post)
   return parts.every(p=>value.includes(p))
 })
}

export type Listing={cards:Card[];more:boolean;pinned:boolean}
// Pinned items can fill several pages before the newest entries appear.
// Refresh through the first ordinary page with a known item, keeping the
// existing tail in case page boundaries moved. Only a full scan replaces it.
export async function refreshCases(existing:Card[],read:(page:number)=>Promise<Listing>,full:boolean){
 const known=new Set(existing.map(c=>c.post))
 const pages:Card[][]=[]
 for(let page=1;page<=maxSourcePages;page++){
   const result=await read(page)
   if(!result||typeof result.pinned!=='boolean'||typeof result.more!=='boolean'||
      !Array.isArray(result.cards)||!result.cards.length||result.cards.length>60||!result.cards.every(isCard))throw Error('사진 목록 확인 실패')
   pages.push(result.cards)
   if(!result.more)return combineCases(pages)
   if(!full&&(page>=10||(!result.pinned&&result.cards.slice(-5).every(c=>known.has(c.post))))){
      return combineCases([...pages,existing])
   }
 }
 throw Error('사진 목록 범위 초과')
}
