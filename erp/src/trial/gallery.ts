export type Card={post:number;img:string;brand:string;group:string}
export function validImage(s:string){return /^\d{8}\/[\w-]{6,80}\.(?:jpg|jpeg|png|webp)$/i.test(s)}
export function parsePhotos(markup:string){
  const cards:Card[]=[],seen=new Set<string>()
  for(const item of markup.split('bmode=view&idx=').slice(1)){
    const head=item.slice(0,3200),post=Number(/^\d{4,12}/.exec(head)?.[0])
    const img=/https:\/\/cdn\.imweb\.me\/thumbnail\/(\d{8}\/[\w-]+\.(?:jpg|jpeg|png|webp))/i.exec(head)?.[1]
    if(!post||!img||!validImage(img)||img.includes('10c90c8269554')||seen.has(img))continue
    seen.add(img)
    const title=head.split('title title-block')[1]?.split('<!--')[0]??''
    const clean=(s:string)=>s.replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim().slice(0,72)
    const group=clean(title.split('</em>').at(-2)??'')
    cards.push({post,img,brand:clean(title.split('</span>').at(-1)??'')||'더위클리',group:group.split(' ')[0]||'팝업 아이템'})
    if(cards.length===60)break
  }
  return cards
}
