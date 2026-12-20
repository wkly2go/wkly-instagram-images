/* Stable inventory adapter. Archive ID and planning dimensions have distinct roles. */
function createWklyInventory(archive,models){
 const profiles={
  'VMD':['shelf',1250,480,1580,1,'상품 진열대'],
  '포토스팟':['photo',2100,560,1940,2,'포토월'],
  '이벤트존':['event',1600,780,1950,3,'체험 부스'],
  '사인물':['sign',640,350,1300,5,'안내 사인'],
  '외부파사드':['photo',2600,350,2000,4,'파사드 패널'],
  '굿즈&기프트':['desk',1100,660,840,0,'굿즈 진열대'],
  '인포데스크':['info',1550,650,1010,1,'안내 카운터'],
  '옥외광고':['sign',1600,380,1920,5,'광고 패널']
 }
 const variants=[
  [/행거|의류 랙|행어/,['rail',1320,990,1680,4,'행거']],
  [/원형 좌대|원형 진열|원형 테이블|원형 단상/,['island',800,800,920,2,'원형 좌대']],
  [/아치형|아치 진열/,['arch',1350,500,1980,3,'아치 진열장']],
  [/키오스크|무인기/,['sign',650,550,1700,4,'키오스크']],
  [/테이블|시향대|체험대/,['desk',1450,700,900,0,'테이블']],
  [/선반|책장/,['shelf',1300,460,1700,1,'진열 선반']]
 ]
 const tags=Object.keys(profiles),map=new Map(),byPost=new Map(),types=new Map(models.map(m=>[m.k,m]));
 const rows=archive.filter(x=>x.k==='items').map(x=>{
  const post=Number(x.id),key='p'+x.id,tag=x.tag,brand=x.title,src=x.im;
  if(!profiles[tag]||byPost.has(post)||!Number.isSafeInteger(post)||post<=0)throw Error('아이템 분류 또는 번호 확인 필요')
  const [k,w,d,h,mat,label]=(['VMD','이벤트존','굿즈&기프트','사인물'].includes(tag)&&variants.find(([re])=>re.test(x.detail+' '+brand))?.[1])||profiles[tag];
  const m=models.find(t=>t.post===post)||{...types.get(k),w,d,h,mat,post,name:label,desc:x.detail||label}
  const entry={key,tag,brand,post,src,m,url:x.url,terms:[x.id,tag,brand,x.detail,label].join(' ').normalize('NFC').toLowerCase()};
  map.set(key,entry);byPost.set(post,entry);return entry
 })
 const stats=tags.map(tag=>({tag,count:rows.filter(x=>x.tag===tag).length}))
 return {rows,stats,byPost,map,find(tag,q){
   const words=q.normalize('NFC').toLowerCase().trim().split(/\s+/).filter(Boolean)
   return rows.filter(x=>(!tag||x.tag===tag)&&words.every(w=>x.terms.includes(w)))
 }}
}
