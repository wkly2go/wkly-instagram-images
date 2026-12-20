// Internal review build. The planner modules are compiled separately from the host site.
let activeTopic=0,sceneId=0,extraVenue='',place='a1',parts=[];
const {visitorBridge,quoteInput,studio,layout,briefLab,miniDrawing,chosenInfo,labAction,stopDrawing,mountDrawing}=(()=>{
const E=WKDesign, floors=E.floors,models=E.models;
const data={floors,library:models,features:{limit:36},examples:Object.fromEntries(floors.map(f=>[f.id,E.sample(f)]))};
const floor=k=>floors.find(f=>f.id===k),here=()=>floor(place),model=k=>models.find(m=>m.k===k);
const brands=['아무아쥬','제로이드 × 누렁이','제로이드 × 누렁이','아무아쥬','빵빵이','빵빵이','제로이드 × 누렁이','플라워노즈','제로이드 × 누렁이'];
const baseImg='https://cdn.imweb.me/',drawingURL=f=>baseImg+'upload/S2026012182920f2481b27/'+f.image+'.jpg';
const byPost=d=>+new URL(d.url).searchParams.get('idx');
const library=models.map((m,n)=>({key:m.k,m,brand:brands[n],post:m.post,url:E.caseUrl(m),src:baseImg+'thumbnail/20261025/'+m.img+'.jpg'}));
const references=DATA.filter(d=>itemToPiece[d.id]).map(d=>({key:d.id,m:model(itemToPiece[d.id]),brand:d.title,post:byPost(d),url:d.url,ref:d}));
const catalog=createWklyInventory(WK_ARCHIVE,models)
const all=[...library,...references]
const pick=k=>catalog.map.get(k)||all.find(a=>a.key===k)
const match=i=>catalog.byPost.get(i.postId)||all.find(a=>a.post===i.postId&&a.m.k===i.k)||pick(i.k)
const imageHTML=x=>x.ref?photo(x.ref):`<img alt="${esc(x.brand+' '+x.m.name)}" referrerpolicy="no-referrer" draggable="false" loading="lazy" src="${esc(x.src)}">`
const number=n=>n.toLocaleString('ko-KR')
const linked=i=>catalog.byPost.get(i.postId)
let tag='',sheet=0,photos=true,limit=24,waiting='',favorites=new Set()
try{favorites=new Set(JSON.parse(localStorage.getItem('wkly-catalog-stars')||'[]').filter(k=>catalog.map.has(k)))}catch{}
const postURL=i=>'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx='+(i.postId||model(i.k).post);
const empty=()=>Object.fromEntries(floors.map(f=>[f.id,[]]));
let blocks=empty(),selected='',show=location.hash==='#layout/3d'?'3d':location.hash==='#layout/both'?'both':'2d',reading=0,tabKey='catalog',query='',overlay=true,zoom=1,dx=0,dy=0,drag=null,renderer=null,full=false;
let undo=[],redo=[],staging='',badImage=false,panMode=false,cache=null;
const recKey='wkly-floor-lab-20261220-1',id=()=>crypto.randomUUID(),$=s=>document.querySelector(s);
const current=()=>parts.find(i=>i.id===selected),chosenInfo=()=>parts.map(o=>esc(linked(o)?.m.name||model(o.k).name)+(linked(o)?' #'+o.postId:'')).join(' · ');
const starter=t=>E.arrangement(data,floor(fiction[t].floor),fiction[t].steps.map(a=>a[0])).map(i=>({...i,id:id(),postId:model(i.k).post}));
const useBlock=(k,index=0)=>{place=k;parts=blocks[k];selected=parts[index]?.id||''};
useBlock('a1')
function followLayoutLink(){
 const mode=location.hash.split('/')[1]
 if(location.hash.startsWith('#layout/item/')){
   const source=catalog.byPost.get(Number(location.hash.split('/')[2]))
   if(source){waiting=source.key;tag=source.tag;tabKey='catalog';query='';sheet=Math.max(0,Math.floor(catalog.find(tag,'').indexOf(source)/limit))}
   return
 }
 if(!location.hash.startsWith('#layout/')||!['a1','a2','d1','3d','both'].includes(mode))return
 const specific=['a1','a2','d1'].includes(mode),key=specific?mode:place
 show=specific?'2d':mode
 if(specific||!Object.values(blocks).some(a=>a.length)){
   activeTopic=sceneId=locationsLab[key].story
   if(!blocks[key].length)blocks[key]=starter(activeTopic)
   useBlock(key,1);resetView()
 }
}
if(location.hash==='#layout'){blocks.a1=starter(0);useBlock('a1',1)}
else followLayoutLink()
window.addEventListener('hashchange',followLayoutLink)
// Send only public item information and dimensions to the local estimator.
function quoteInput(){
 const active=here()
 return {venue:String(active.post),current:place,floors:floors.filter(f=>f.post===active.post).map(f=>({
  id:f.id,label:locationsLab[f.id].label,area:parseFloat(locationsLab[f.id].size),
  rows:blocks[f.id].map(i=>{
   const x=linked(i),base=model(i.k)
   return {post:i.postId||base.post,k:i.k,name:x?.m.name||base.name,title:x?.brand||base.name,
    w:i.w,d:i.d,h:i.h,mat:i.mat,finish:E.materials[i.mat].name}
  })
 }))}
}
function project(){
 const t=fiction[parts.length?activeTopic:sceneId]
 return {revision:1,title:(plan.brand||here().venue+' '+t.name+' 팝업').slice(0,46),floor:place,intent:(plan.goal||t.goal).slice(0,500),flow:(plan.flow||t.steps.map(s=>s[1]).join(' → ')).slice(0,500),blocks}
}
const take=()=>structuredClone({blocks,place,selected,plan,sceneId,activeTopic,extraVenue,saved});
function apply(s){if(s.priceBook)WKQuote.restore(s.priceBook);({blocks,place,selected,plan,sceneId,activeTopic,extraVenue,saved}=structuredClone(s));parts=blocks[place];persist();resetView()}
function record(withPrices=false){const state=take();if(withPrices)state.priceBook=WKQuote.snapshot();undo.push(state);if(undo.length>55)undo.shift();redo=[]}
function save(){
 try{localStorage.setItem(recKey,JSON.stringify({file:E.pack(project(),data),estimate:WKQuote.snapshot(),plan,extraVenue,saved,sceneId,activeTopic}));toast('이 브라우저에 배치와 견적을 저장했습니다.')}catch{toast('기기에 저장할 수 없습니다. 배치 파일 저장을 이용하세요.')}
}
function loadFile(raw,meta,toQuote=false){
 const p=E.unpack(raw,data);record(true);WKQuote.restore(meta?.estimate);blocks=p.blocks;useBlock(p.floor);activeTopic=meta?.activeTopic??locationsLab[p.floor].story;sceneId=meta?.sceneId??activeTopic
 plan=meta?.plan||{brand:p.title,goal:p.intent,flow:p.flow};extraVenue=meta?.extraVenue||'';saved=meta?.saved?.filter(k=>byId[k])||[...new Set(Object.values(p.blocks).flat().map(i=>references.find(a=>a.post===i.postId)?.ref.id).filter(Boolean))];persist();resetView();if(toQuote)redraw();else openEdit();toast('층별 배치를 불러왔습니다. 이전 상태로 되돌릴 수 있습니다.')
}
function showError(e){toast(e.message||'작업을 완료할 수 없습니다.')}
function stopDrawing(){if(renderer){renderer.dispose();renderer=null}drag=null;cache=null}
function resetView(){zoom=1;dx=dy=0;panMode=false;staging='';badImage=false;full=false}
function openEdit(){if(route!=='layout')location.hash='layout';else redraw()}
function redraw(){const y=scrollY;draw();window.scrollTo(0,y)}
function switchTo(k,seed=true){
 if(k===place&&parts.length)return openEdit();
 record();useBlock(k);resetView()
 if(!parts.length&&seed){activeTopic=locationsLab[k].story;blocks[k]=starter(activeTopic);useBlock(k,1)}
 openEdit()
}
function put(i){
 const err=E.check(here(),i,parts);
 if(err){errorState(err+' · 변경 전 위치를 유지합니다.');return false}
 if(!E.permittedItem(i,models)){errorState('규격과 수치를 확인하세요.');return false}
 record();let index=parts.findIndex(o=>o.id===i.id);if(index===-1)parts.push(i);else parts[index]=i;selected=i.id;staging='';return true
}
function add(k,pt=null,clone=null){
 const x=pick(k),m=x?.m;if(!m)return false
 if(parts.length>=36){errorState('한 층에 최대 36개까지 놓을 수 있습니다.');return false}
 const f=here(),seed=!x.tag&&data.examples[f.id].find(i=>i.k===m.k)
 let i=clone?{...clone,id:id(),x:clone.x+clone.w+100}:{...(seed||E.item(m,'',Math.round(f.width*f.scale/2),Math.round(f.height*f.scale/2))),id:id(),postId:x.post}
 if(pt){i.x=pt[0];i.y=pt[1];i.angle=0}
 else if(E.check(f,i,parts))i=E.findSpot(f,i,parts)
 if(!i){errorState('빈자리가 부족합니다. 기존 집기를 조정해 주세요.');return false}
 if(!put(i))return false
 if(x.ref&&!saved.includes(x.ref.id)){saved.push(x.ref.id);persist()}
 return true
}
function adopt(){
 const t=fiction[sceneId],k=t.floor,f=floor(k),arr=blocks[k].slice();
 const missing=t.steps.map(s=>s[0]).filter(k=>!arr.some(i=>i.k===k))
 if(missing.length+arr.length>36)return toast('배치할 공간이 부족합니다.')
 for(const i of starter(sceneId).filter(i=>missing.includes(i.k))){
   const next=E.check(f,i,arr)?E.findSpot(f,i,arr):i
   if(!next)return toast('세 집기를 모두 놓을 수 없어 기존 배치를 유지했습니다.')
   arr.push(next)
 }
 record();blocks[k]=arr;activeTopic=sceneId;useBlock(k,arr.length>1?1:0);resetView();openEdit()
}
function fromDetail(key){
 const d=byId[key];if(!d)return
 if(type(d)==='items'&&pick(key)){if(add(catalog.byPost.get(byPost(d))?.key||key)){resetView();show='2d';openEdit();toast('선택한 아이템을 배치했습니다. 규격은 기획용 제안값입니다.')}return}
 if(!saved.includes(key)){saved.push(key);persist()}
 if(type(d)==='space'){extraVenue=plan.place=d.title;toast('희망 공간으로 기록했습니다. 도면이 등록된 세 층에서 배치를 검토하세요.');location.hash='studio';return}
 sceneId=/굿즈|판매|매장|진열/.test(d.title+d.desc)?1:/촬영|사진|포토/.test(d.title+d.desc)?2:0;reading=0;location.hash='studio/'+fiction[sceneId].key
}
const pts=p=>p.map(v=>v.join(',')).join(' ');
function frame(f,preview=false){
 const w=f.width*f.scale,h=f.height*f.scale;
 if(!preview&&overlay&&!badImage)return {x:0,y:0,w,h};
 const a=f.outline.map(p=>p[0]),b=f.outline.map(p=>p[1]),x=Math.min(...a)-650,y=Math.min(...b)-650
 return {x,y,w:Math.max(...a)+650-x,h:Math.max(...b)+650-y}
}
function viewBox(f,preview){
 const {x,y,w,h}=frame(f,preview),z=preview?1:zoom;
 return [x+(w-w/z)/2+(preview?0:dx),y+(h-h/z)/2+(preview?0:dy),w/z,h/z].join(' ')
}
function furniture(f,rows,focus='',preview=false){
 return rows.map((i,n)=>{
 const source=linked(i),on=i.id===focus,err=E.check(f,i,rows),r=i.k==='rail'||i.k==='island',u=f.scale*(preview?1.18:1),color=err?'#e33e34':on?'#171717':'#32312f';
 return `<g data-no="${n}" data-obj="${i.id}" transform="translate(${i.x} ${i.y})"><title>${n+1} · ${esc(source?.brand||model(i.k).name)} · ${E.size(i)} mm</title>
 <g transform="rotate(${i.angle})"><rect x="${-i.w/2}" y="${-i.d/2}" width="${i.w}" height="${i.d}" rx="${r?i.w/2:45}" ry="${r?i.d/2:45}" fill="${err?'#ff968c':E.materials[i.mat].color}" stroke="${color}" stroke-width="${on?58:36}"/>
 ${r?'':`<path d="M${-i.w*.405} ${i.d*.32}h${i.w*.81}" stroke="${color}" stroke-width="27"/>`}
 ${on?`<rect x="${-i.w/2-105}" y="${-i.d/2-105}" width="${i.w+210}" height="${i.d+210}" fill="none" stroke="${err?'red':'#111'}" stroke-dasharray="88 52" stroke-width="25"/>`:''}</g>
 ${photos&&source&&!preview?`<g class="photo-pin" transform="translate(${15*u} ${-(on?59:46)*u})"><rect fill="white" width="${(on?65:50)*u}" height="${(on?65:50)*u}" stroke="${on?'#3426ed':'#101013'}" stroke-width="${u*2.5}" rx="${u*3}"/><image referrerpolicy="no-referrer" href="${esc(source.src)}" x="${2*u}" y="${2*u}" width="${(on?61:46)*u}" height="${(on?61:46)*u}" preserveAspectRatio="xMidYMid slice"/></g>`:''}
 <circle r="${17*u}" fill="${on?'#2CECBD':color}" stroke="${on?'black':'white'}" stroke-width="${2*u}"/><text y="${6.6*u}" text-anchor="middle" fill="${on?'black':'white'}" font-weight="900" font-size="${18*u}">${n+1}</text></g>`}).join('')
}
function svg(f,rows,focus='',tag='main'){
 const preview=tag!=='main',key='d'+tag+f.id,A=f.width*f.scale,B=f.height*f.scale,original=!preview&&overlay&&!badImage
 return `<svg xmlns="http://www.w3.org/2000/svg" class="actualFloor" role="${preview?'img':'application'}" aria-label="${f.venue} ${f.name} 도면" viewBox="${viewBox(f,preview)}" data-diagram="${tag}">
 <defs><pattern id="${key}lines" width="1000" height="1000" patternUnits="userSpaceOnUse"><path d="M0 1000V0H1000" stroke="#c8c8bf" stroke-width="24" fill="none"/></pattern><pattern id="${key}hatch" width="152" height="152" patternUnits="userSpaceOnUse" patternTransform="rotate(36)"><path d="M0 0V152" stroke="#ef994c" stroke-width="52"/></pattern></defs>
 ${original?`<image width="${A}" height="${B}" x="0" y="0" href="${drawingURL(f)}" preserveAspectRatio="none"/>`:`<polygon points="${pts(f.outline)}" stroke="#111" fill="#fff" stroke-width="118" stroke-linejoin="round"/><polygon points="${pts(f.outline)}" fill="url(#${key}lines)"/>`}
 ${f.blocks.map(b=>`<g><polygon points="${pts(b.poly)}" fill="${b.type==='column'?'#423b34':'url(#'+key+'hatch)'}" stroke="#b96528" stroke-width="19" opacity="${original?.5:.88}"/>${!original&&b.type!=='column'?`<text text-anchor="middle" x="${b.poly.reduce((s,p)=>s+p[0],0)/b.poly.length}" y="${b.poly.reduce((s,p)=>s+p[1],0)/b.poly.length+70}" font-size="225" font-weight="800">${b.type==='access'?'출입':b.label}</text>`:''}</g>`).join('')}
 <g data-pieces="1">${furniture(f,rows,focus,preview)}</g></svg>`
}
function miniDrawing(k){const t=locationsLab[k].story;return svg(floor(k),starter(t),'','mini')}
function studio(){
 const t=fiction[sceneId],f=floor(t.floor),s=starter(sceneId)
 return `<section class="labHead"><div>${sticker('studio')}<h1>팝업 기획실 <small class="devTag">시험판</small></h1></div>${barLab(0)}</section>
 <section class="issue"><div class="topics"><div>${fiction.map((v,i)=>btn('topic:'+i,v.name,i===sceneId?'active':'',`aria-pressed="${i===sceneId}"`)).join('')}</div>${go('layout','아이템 2,953건 배치하기 ↗','kitCount')}</div>
 <div class="issueBody"><div class="questionLab"><div class="eyelab">WKLY　/　SPACE STUDY　0${sceneId+1}</div><h2>${t.title}</h2><p>${t.intro}</p><div class="stops">${t.steps.map(([k,n,c],i)=>btn('reason:'+i,`<b>${num(i+1)}</b><span><strong>${n}</strong> · ${model(k).name}${i===reading?'<small>'+c+'</small>':''}</span>`,i===reading?'lit':'')).join('')}</div>
 <div class="actions">${btn('adopt','이 배치로 시작하기 '+icon('arr'),'btn dark')+btn('take:'+t.steps[reading][0],'+ 이 집기만 담기','btn')}</div></div>
 <div class="model"><div class="sourceLine"><b>${locationsLab[t.floor].label}　·　${f.area}</b><a href="${E.venueUrl(f)}" target="_blank" rel="noreferrer">공간 원문 ↗</a></div>${svg(f,s,s[reading].id,'story')}<div class="modelBase"><span>번호를 눌러 배치 이유를 확인하세요.</span><span>1 m 격자</span></div></div></div></section>
 <div class="catalogGate"><div><strong>팝업 아이템 ${number(catalog.rows.length)}건</strong><p>분류를 누르면 도면 옆에 해당 사진이 열립니다. 사진과 도면에서 위치와 크기를 비교해 보세요.</p></div><div>${catalog.stats.map(({tag,count},n)=>tool('browse:'+n,esc(tag)+' <b>'+count+'</b>')).join('')}</div></div><div class="keep"><div><b>내 배치　·　${locationsLab[place].label}　${parts.length}개</b><p>${chosenInfo()||'기사에서 고른 집기를 실제 도면에 놓아 보세요.'}</p></div>${link('layout','도면에서 편집','dark')}</div>
 <section>${sectionHead('공간과 층 고르기','space')}<div class="places">${floors.map(v=>`<div>${miniDrawing(v.id)}<div><strong>${locationsLab[v.id].label}</strong><p>${v.area} · ${fiction[locationsLab[v.id].story].name}</p></div>${btn('where:'+v.id,'이 층에 배치 '+arrow,'btn')}</div>`).join('')}</div></section>
 <section>${sectionHead('아이템에서 시작하기','items')}${grid(chosen().filter(d=>type(d)==='items').length?chosen().filter(d=>type(d)==='items').slice(0,4):keys('i0 i1 i16 i99'))}</section>`
}

function itemList(){
 const isLibrary=tabKey==='catalog'
 const items=isLibrary?catalog.find(tag,query):tabKey==='mine'?[...new Map([...Array.from(favorites,k=>pick(k)),...references.filter(a=>saved.includes(a.key))].map(x=>[x.post,x])).values()].filter(x=>(x.brand+x.m.name+x.m.desc).toLowerCase().includes(query.toLowerCase())):library.filter(x=>(x.brand+x.m.name+x.m.desc).includes(query))
 const n=Math.max(1,Math.ceil(items.length/limit));sheet=Math.max(0,Math.min(sheet,n-1))
 const block=items.slice(sheet*limit,(sheet+1)*limit)
 const head=`<div class="pager"><span>${number(items.length)}건</span><button data-tool="prevSet" aria-label="이전 아이템" ${sheet===0?'disabled':''}>‹</button><label><select aria-label="아이템 페이지" id="pagePick">${Array.from({length:n},(_,j)=>`<option value="${j}" ${sheet===j?'selected':''}>${j+1} / ${n}</option>`).join('')}</select></label><button data-tool="nextSet" aria-label="다음 아이템" ${sheet+1>=n?'disabled':''}>›</button></div>`
 return head+`<div class="locase">${block.map(x=>`<div class="catalogCard" data-post="${x.post}">
  <button class="pickItem" type="button" draggable="true" data-tool="add:${x.key}" data-ref="${x.key}" aria-label="${esc(x.brand+' 빈자리에 배치')}" title="${esc(x.brand+' · '+x.m.name+' · '+E.size(x.m)+' mm')}">
  <span class="photoItem">${imageHTML(x)}<i>＋</i></span><b>${esc(x.tag||x.m.name)}</b><span class="postTitle">${esc(x.brand)}</span></button>
  <div class="pickActions"><button data-tool="stage:${x.key}" aria-pressed="${staging===x.key}">${staging===x.key?'배치 취소':'위치 지정'}</button>${x.tag?`<button aria-label="관심 아이템" aria-pressed="${favorites.has(x.key)}" data-tool="star:${x.key}">${favorites.has(x.key)?'★':'☆'}</button>`:''}</div>
 </div>`).join('')||`<p class="none">${tabKey==='mine'&&!query?'관심 있는 사진의 ☆을 눌러 모아보세요.':'이 분류에 검색 결과가 없습니다.'}</p>`}</div>`
}
function refreshList(keep=false){
 const list=$('.scrollCases');if(!list)return
 const pos=keep?list.scrollTop:0
 list.innerHTML=itemList();list.scrollTop=pos
}
function catalogBar(){
 return `<div class="secD">팝업 아이템 <small>${number(catalog.rows.length)}건</small></div>
 <div class="catBar">${['catalog','core','mine'].map((v,n)=>tool('cat:'+v,['전체 사례','기본 집기','관심 ☆'][n],tabKey===v)).join('')}</div>
 <select id="tagPick" aria-label="팝업 아이템 분류" ${tabKey==='catalog'?'':'hidden'}><option value="">전체 분류 · ${number(catalog.rows.length)}</option>${catalog.stats.map(o=>`<option value="${esc(o.tag)}" ${tag===o.tag?'selected':''}>${esc(o.tag)} · ${o.count}</option>`).join('')}</select>
 <input id="needle" placeholder="브랜드 · 아이템 · 번호 검색" aria-label="아이템 검색" type="search" value="${esc(query)}">
 <div class="scrollCases">${itemList()}</div><div class="shelfHint">사진을 끌거나 눌러서 배치하세요.</div>`
}
const tool=(a,t,on=false,attr='')=>`<button type="button" data-tool="${a}" class="${on?'isOn':''}" ${attr}>${t}</button>`
function properties(){
 const i=current();
 if(!i)return `<div class="propsTitle">집기 편집</div><div class="none"><b>집기를 선택하세요.</b><p>도면의 번호를 누르면 규격과 배치 위치를 조정할 수 있습니다.</p></div>`
 const a=match(i)
 return `<div class="propsTitle"><span><b>${num(parts.indexOf(i)+1)}</b> ${esc(a.tag||a.m.name)}</span><a target="_blank" rel="noreferrer" href="${postURL(i)}">사례 원문 ↗</a></div>
 <div class="spec">
 <a class="refHero" href="${postURL(i)}" target="_blank" rel="noreferrer">${imageHTML(a)}<span>${esc(a.brand)}</span></a>
 ${a.tag?`<div class="sourceInfo"><b>${esc(a.m.name)} · 기획용</b><a href="${postURL(i)}" target="_blank" rel="noreferrer">#${i.postId} ↗</a></div>`:''}
 <div class="fieldHead">규격과 방향 <small>mm · °</small></div>
 <div class="sizes">${['w','d','h','angle','x','y'].map((k,n)=>`<label>${['폭','깊이','높이','회전각','X 좌표','Y 좌표'][n]}<input type="number" data-spec="${k}" step="1" min="${n<3?100:0}" max="${n===3?359:n<3?6000:26000}" value="${Math.round(i[k])}"></label>`).join('')}</div>
 <div class="fieldHead">마감 <small>${E.materials[i.mat].name}</small></div><div class="palette">${E.materials.map((m,j)=>tool('mat:'+j,i.mat===j?'✓':'',i.mat===j,`aria-label="${m.name}" title="${m.name}" style="background:${m.color}"`)).join('')}</div>
 <div class="lineTools">${tool('rotate','↻ 90°')+tool('clone','복제')+tool('remove','삭제')}</div>
 <div class="lineTools">${tool('point',staging==='move'?'위치 지정 취소':'도면에 위치 찍기',staging==='move')}</div>
 <div class="fieldHint">사진은 선택한 사례이며 크기와 형태는 기획용입니다. 제작 전 실측하세요.</div></div>`
}
function positionFragment(){return E.positionHash(project(),data,fiction[activeTopic].key)}

function layout(){
 const f=here()
 return `<section class="labHead"><div>${sticker('studio')}<h1>팝업 기획실 <small class="devTag">시험판</small></h1></div>${barLab(1)}</section>
 <section class="draft" aria-label="실제 공간 배치">
 <div class="devInfo"><b>도면 배치</b><span>사진을 누르면 빈자리에 놓입니다. ‘위치 지정’으로 도면에 직접 놓을 수 있습니다. 규격은 기획용 추정치입니다.</span></div>
 <div class="commands">
 <div class="switchFloor"><select id="floorPick" aria-label="배치할 층">${floors.map(a=>`<option value="${a.id}" ${place===a.id?'selected':''}>${locationsLab[a.id].label}　·　${a.area}</option>`).join('')}</select><a href="${E.venueUrl(f)}" target="_blank" rel="noreferrer">공간 원문 ↗</a></div>
 <div class="modes">${['2d','both','3d'].map((k,i)=>tool('mode:'+k,['2D 도면','나란히','3D 공간'][i],show===k)).join('')}</div>
 <div class="draftActions">${tool('undo','↶',false,'title="실행 취소" aria-label="실행 취소"')+tool('redo','↷',false,'title="다시 실행" aria-label="다시 실행"')+tool('save','저장')+go('plan','기획서 보기 ↗','ctaPlan')}</div></div>
 <div id="estimateStrip">${WKQuote.strip()}</div>
 <div class="deskGrid">
 <aside class="shelf">${catalogBar()}</aside>
 <div class="canvasMain">
 <div class="capDrawing"><div id="drawCaption"></div><div class="zoomTools">${show!=='3d'?tool('base',overlay?'원본 도면':'1 m 격자',overlay)+tool('photos','사진',photos)+tool('pan','이동',panMode):tool('wall','높은 벽',full)}${tool('minus','−',false,'aria-label="축소"')+tool('plus','＋',false,'aria-label="확대"')+tool('fit','맞춤')}</div></div>
 <div class="drawingViewport v${show}">
 ${show!=='3d'?`<div id="drawingFrame"></div>`:''}
 ${show!=='2d'?`<div class="threeArea"><canvas id="angleView" aria-label="3D 공간 배치"></canvas><div class="threeTag">3D　·　빈 바닥을 끌어 회전</div></div>`:''}
 </div>
 <div id="drawStatus" role="status"></div>
 <div class="tokens"></div>
 </div>
 <aside class="props">${properties()}</aside>
 </div>
 <div class="utility"><div>${tool('transfer','다른 층으로 복사')+tool('example','기사 배치 추가')+tool('clear','이 층 비우기')}</div><div>${tool('restore','저장본 열기')+tool('import','배치 파일 열기')+tool('export','배치 파일 저장 ↓')}<input hidden id="jsonLoad" type="file" accept="application/json,.json"></div></div></section>
 <div class="drawingNotes"><div><h2>도면을 읽는 법</h2><p><i></i> 사선은 출입구·계단 등 집기를 놓을 수 없는 영역입니다. 기준선 ${E.numbers(f.ref)} mm, 적용 높이 상한 ${E.numbers(f.maxH)} mm입니다. ${f.notes} 도면과 구조물의 좌표에는 오차가 있어 시공 전 실측이 필요합니다.</p>${extraVenue?`<p>검토 중인 별도 공간　${esc(extraVenue)}</p>`:''}</div>
 <div><h2>공간 사진에서 확인하기</h2><p>상단의 ‘현재 층 3D로 열기’를 누르면 지금 배치한 아이템을 새 탭에서 확인할 수 있습니다. 여러 층은 배치 파일을 저장한 후 사진 기획실에서 불러오세요. 견적은 이 탭에 남습니다.</p></div></div>`
}
function message(msg='',bad=false){
 const el=$('#drawStatus');if(!el)return
 el.className=bad?'bad':staging?'pending':'';
 el.textContent=msg||(staging?(pick(staging)?.tag||'선택한 아이템')+' · 도면에서 놓을 위치를 누르세요. Esc로 취소할 수 있습니다.':panMode?'도면을 끌어 화면을 이동하세요.':show==='3d'?'집기는 끌어서 이동하고, 빈 바닥을 끌어 시점을 바꿔 보세요.':'배치 가능　·　집기를 끌어 옮기세요. 주황 사선은 배치 제한 구역입니다.')
}
function errorState(t){message(t,true);toast(t)}
function caption(){
 const f=here()
 $('#drawCaption').textContent=show==='3d'?'3D · '+f.name:badImage?'원본 연결 실패 · 1 m 격자':(overlay?'도면':'격자')+'　/　'+E.numbers(f.ref)+' mm'
}
function updateSheet(){
 const el=$('#drawingFrame');if(!el)return
 el.innerHTML=svg(here(),parts,selected);
 const im=el.querySelector('image')
 if(im)im.addEventListener('error',()=>{badImage=true;caption();updateSheet();message('원본을 불러오지 못해 같은 좌표의 평면도를 표시합니다.',true)},{once:true})
 cache=el.querySelector('svg')
}
function paint(rows=parts,active=selected){
 if(cache)cache.querySelector('[data-pieces]').innerHTML=furniture(here(),rows,active)
 if(renderer)renderer.update(rows,active)
}
function sync(){
 if(!$('.draft'))return
 paint();caption();message()
 const strip=$('#estimateStrip');if(strip)strip.innerHTML=WKQuote.strip()
 for(const b of document.querySelectorAll('[data-tool^="stage:"]')){const on=b.dataset.tool==='stage:'+staging;b.textContent=on?'배치 취소':'위치 지정';b.setAttribute('aria-pressed',String(on))}
 $('.props').innerHTML=properties()
 $('.tokens').innerHTML=`<b>배치　${parts.length} / 36</b>${parts.map((i,j)=>tool('select:'+i.id,num(j+1)+' '+(linked(i)?linked(i).tag+' #'+i.postId:model(i.k).name),i.id===selected)).join('')||'<small>아이템을 추가하세요.</small>'}`
 for(const [k,set] of [['undo',undo],['redo',redo]])$('[data-tool="'+k+'"]').disabled=!set.length
 const hash=positionFragment();

 WKEntry.position(hash);
 const old=$('nav .labNav sup');if(old)old.remove();if(parts.length)$('nav .labNav')?.insertAdjacentHTML('beforeend',`<sup>${parts.length}</sup>`)
}
function toMM(e){
 const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(cache.getScreenCTM().inverse())
 return [Math.round(p.x),Math.round(p.y)]
}
function moving(key,x,y){
 const base=parts.find(i=>i.id===key);if(!base)return;
 const i={...base,x:Math.round(x),y:Math.round(y)},why=E.check(here(),i,parts)
 drag={...drag,key,draft:i,why}
 paint(parts.map(j=>i.id===j.id?i:j),key)
 message(why||model(i.k).name+'　 X '+i.x+'　 Y '+i.y+' mm',!!why)
}
function finish(cancel=false){
 const d=drag;drag=null
 if(!d||d.pan)return
 if(!cancel&&d.draft&&!d.why)put(d.draft)
 sync();if(d.why)message(d.why+' · 원래 위치로 되돌렸습니다.',true)
}
function precise(x,y){
 const pt=[Math.round(x),Math.round(y)],i=current()
 if(staging==='move'&&i){if(put({...i,x:pt[0],y:pt[1]}))sync()}
 else if(staging&&add(staging,pt))sync()
}
function mountDrawing(){
 if(waiting){
  const key=waiting;waiting=''
  const present=parts.find(i=>i.postId===pick(key).post)
  if(present)selected=present.id
  else if(!add(key))staging=key
  const tile=$('[data-ref="'+key+'"]')
  if(tile)$('.scrollCases').scrollTop=tile.getBoundingClientRect().top-$('.scrollCases').getBoundingClientRect().top-42
 }
 caption();updateSheet()
 const el=$('#drawingFrame')
 if(el){
 el.onpointerdown=e=>{
   if(e.button!==0||!e.isPrimary)return
   const [x,y]=toMM(e),key=e.target.closest('[data-obj]')?.dataset.obj
   if(staging){precise(x,y);return}
   if(!key||panMode){if(zoom===1&&!panMode)return;drag={pan:true,px:e.clientX,py:e.clientY,dx,dy}}
   else{selected=key;const i=current();drag={key,ox:x-i.x,oy:y-i.y};sync()}
   el.setPointerCapture(e.pointerId);e.preventDefault()
 }
 el.onpointermove=e=>{
   if(!drag||!el.hasPointerCapture(e.pointerId))return
   if(drag.pan){let ratio=cache.getScreenCTM().a;dx=drag.dx-(e.clientX-drag.px)/ratio;dy=drag.dy-(e.clientY-drag.py)/ratio;fitBox();return}
   const [x,y]=toMM(e);moving(drag.key,x-drag.ox,y-drag.oy)
 }
 el.onpointerup=()=>finish();el.onpointercancel=()=>finish(true);el.onlostpointercapture=()=>finish(true)
 el.ondragover=e=>{if(e.dataTransfer.types.includes('application/x-wkly'))e.preventDefault()}
 el.ondrop=e=>{e.preventDefault();const k=e.dataTransfer.getData('application/x-wkly');if(pick(k)&&add(k,toMM(e)))sync()}
 el.onwheel=e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();scale(e.deltaY<0?1.15:1/1.15)}
 }
 if($('#angleView')){
   try{
     renderer=E.mount($('#angleView'),here(),()=>({picture:i=>linked(i)?.src,choose:key=>{if(key)selected=key;sync()},move:moving,done:()=>finish(),place:staging?precise:undefined}))
     if(full)renderer.walls(true)
   }catch(e){$('.threeArea').innerHTML='<div class="none">3D를 표시할 수 없습니다. 그래픽 가속을 확인하거나 2D에서 계속 편집하세요.</div>'}
 }
 sync()
}
function fitBox(){
 if(!cache)return;const b=frame(here());dx=Math.min(b.w*.47,Math.max(-b.w*.47,dx));dy=Math.min(b.h*.47,Math.max(-b.h*.47,dy));cache.setAttribute('viewBox',viewBox(here()))
}
function scale(n){zoom=Math.min(5,Math.max(1,zoom*n));if(zoom===1)dx=dy=0;fitBox();renderer?.zoom(n)}


function mutate(changes){
 const i=current();if(!i)return
 if(put({...i,...changes}))sync()
}
function changeTab(k){
 tabKey=k;query='';sheet=0;staging='';$('#needle').value='';$('#tagPick').hidden=k!=='catalog';if(k==='catalog'){tag='';$('#tagPick').value=''}
 for(const el of document.querySelectorAll('.catBar button'))el.classList.toggle('isOn',el.dataset.tool==='cat:'+k)
 refreshList();message()
}
function displace(k){
 const dest=floor(k)
 try{
 const rows=E.transfer(data,dest,parts);record();blocks[k]=rows;useBlock(k);resetView();modal.close();redraw();toast('규격과 마감을 유지해 새 도면의 빈자리에 배치했습니다.')
 }catch(e){modal.close();showError(e)}
}
function run(a,v){
 let i=current()
 switch(a){
 case 'browse':tag=catalog.stats[Number(v)].tag;tabKey='catalog';query='';sheet=0;openEdit();break
 case 'cat':changeTab(v);break
 case 'star':if(favorites.has(v))favorites.delete(v);else favorites.add(v);try{localStorage.setItem('wkly-catalog-stars',JSON.stringify([...favorites]))}catch{}refreshList(true);break
 case 'prevSet':case 'nextSet':sheet+=a==='prevSet'?-1:1;refreshList();break
 case 'photos':photos=!photos;$('[data-tool="photos"]').classList.toggle('isOn',photos);paint();break
 case 'stage':staging=staging===v?'':v;panMode=false;sync();if(staging&&innerWidth<=925)$('.drawingViewport').scrollIntoView({block:'center'});break
 case 'mode':show=v;staging='';redraw();break
 case 'base':overlay=!overlay;badImage=false;zoom=1;dx=dy=0;updateSheet();caption();$('[data-tool="base"]').classList.toggle('isOn',overlay);$('[data-tool="base"]').textContent=overlay?'원본 도면':'1 m 격자';break
 case 'example':sceneId=locationsLab[place].story;adopt();break
 case 'add':if(add(v)){sync();if(innerWidth<=925)$('.drawingViewport').scrollIntoView({block:'center'})}break
 case 'select':selected=v;staging='';sync();break
 case 'point':staging=staging?'':'move';panMode=false;$('[data-tool="pan"]')?.classList.remove('isOn');sync();if(staging)$('#drawCaption').scrollIntoView({block:'center'});break
 case 'pan':panMode=!panMode;staging='';$('[data-tool="pan"]').classList.toggle('isOn',panMode);sync();break
 case 'minus':scale(.8);break
 case 'plus':scale(1.25);break
 case 'fit':zoom=1;dx=dy=0;fitBox();renderer?.home();break
 case 'wall':full=!full;renderer?.walls(full);$('[data-tool="wall"]').classList.toggle('isOn',full);break
 case 'rotate':mutate({angle:(i.angle+90)%360});break
 case 'mat':mutate({mat:+v});break
 case 'remove':if(i){record();parts.splice(parts.indexOf(i),1);selected=parts[0]?.id||'';staging='';sync()}break
 case 'clone':if(i&&add(match(i).key,null,i))sync();break
 case 'clear':if(!parts.length)return;showModal(`<h2>${locationsLab[place].label}을 비울까요?</h2><p>다른 층의 배치와 저장본은 유지됩니다.</p><div class="actions">${tool('erase','현재 층 비우기',true)+btn('close','취소','btn')}</div>`);break
 case 'erase':modal.close();record();parts.splice(0);selected='';staging='';sync();break
 case 'undo':case 'redo':{
 const old=a==='undo'?undo:redo,dest=a==='undo'?redo:undo
 if(!old.length)return;const last=old.pop(),now=take();if(last.priceBook)now.priceBook=WKQuote.snapshot();dest.push(now);apply(last);redraw();break}
 case 'save':save();break
 case 'restore':try{const meta=JSON.parse(localStorage.getItem(recKey));if(!meta)return toast('이 브라우저에 저장된 배치가 없습니다.');loadFile(meta.file,meta)}catch(e){showError(e)}break
 case 'transfer':if(!parts.length)return toast('복사할 집기를 선택하세요.')
 showModal(`<h2>같은 집기로 다른 층 검토하기</h2><p>집기의 크기와 마감을 유지해 빈자리에 다시 배치합니다. 선택한 층의 기존 배치는 교체됩니다. 실행 취소로 복구할 수 있습니다.</p><div class="copyFloors">${floors.filter(f=>place!==f.id).map(f=>tool('copy:'+f.id,locationsLab[f.id].label+' · 기존 '+blocks[f.id].length+'개 → 교체')).join('')}</div>`);break
 case 'copy':displace(v);break
 case 'import':$('#jsonLoad').click();break
 case 'export':try{E.downloadPlan(project(),data)}catch(e){showError(e)}break
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-tool]');if(b){let [a,v]=b.dataset.tool.split(':');run(a,v);return}
 const piece=e.target.closest('[data-diagram="story"] [data-no]');if(piece)labAction('reason',piece.dataset.no)
})
document.addEventListener('dragstart',e=>{const box=e.target.closest('[data-ref]');if(!box)return;e.dataTransfer.setData('application/x-wkly',box.dataset.ref);e.dataTransfer.effectAllowed='copy'})
document.addEventListener('input',e=>{if(e.target.id==='needle'){query=e.target.value.trim();sheet=0;refreshList()}})
document.addEventListener('change',async e=>{
 const el=e.target;
 if(el.id==='tagPick'){tag=el.value;query='';$('#needle').value='';sheet=0;staging='';refreshList();message();return}
 if(el.id==='pagePick'){sheet=Number(el.value);refreshList();return}
 if(el.id==='floorPick'){switchTo(el.value,false);return}
 if(el.id==='jsonLoad'){
   const file=el.files[0];el.value='';if(!file)return
   try{if(file.size>160000)throw Error('파일이 너무 큽니다.');loadFile(await file.text())}catch(e){showError(e)}
 }
 if(el.dataset.spec&&current()){
 const k=el.dataset.spec,v=Number(el.value),old=current()[k]
 if(el.value===''||!Number.isInteger(v)||!el.validity.valid){el.value=old;return errorState('표시된 허용 범위 안에서 정수를 입력하세요.')}
 if(v!==old&&!put({...current(),[k]:v})){el.value=old;return}
 if(v!==old)sync()
 }
})
document.addEventListener('keydown',e=>{
 if(e.target.matches('input[data-spec]')&&e.key==='Enter'){e.target.blur();return}
 if(route!=='layout'||modal.open||e.target.closest('input,select,textarea')||drag)return
 const k=e.key.toLowerCase()
 if((e.ctrlKey||e.metaKey)&&k==='z'){e.preventDefault();run(e.shiftKey?'redo':'undo');return}
 if(k==='escape'){panMode=false;staging='';sync();return}
 const i=current();if(!i||e.ctrlKey||e.metaKey||e.altKey)return
 if(k==='r')run('rotate')
 if(k==='delete'||k==='backspace'){e.preventDefault();run('remove')}
 const d={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k]
 if(d){e.preventDefault();let n=e.shiftKey?100:10;mutate({x:i.x+n*d[0],y:i.y+n*d[1]})}
})
document.addEventListener('error',e=>{
 const im=e.target
 if(im.tagName==='IMG'&&im.closest('.draft')&&!im.dataset.fixed){
  im.dataset.fixed=1;im.alt='참고 사진 연결 불가';im.style.display='none';im.parentElement.insertAdjacentHTML('afterbegin',sticker('items','offlineIcon'));
 }
},true)
function labAction(a,v){
 switch(a){
 case 'where':switchTo(v);break
 case 'topic':sceneId=+v;reading=0;history.replaceState(null,'','#studio/'+fiction[sceneId].key);redraw();break
 case 'reason':reading=+v;redraw();break
 case 'take':{
   if(!Object.values(blocks).some(a=>a.length)){activeTopic=sceneId;useBlock(fiction[sceneId].floor)}
   if(add(v)){redraw();toast(locationsLab[place].label+'에 '+model(v).name+'을 담았습니다.')}break}
 case 'adopt':adopt();break
 case 'useCase':fromDetail(v);break
 case 'saveLab':save();break
 case 'openEstimate':{
   try{
     const meta=JSON.parse(localStorage.getItem(recKey));
     if(!meta)return toast('저장한 배치와 견적이 없습니다.');
     loadFile(meta.file,meta,true)
   }catch(e){showError(e)}
   break
 }
 case 'examplePrice':{
   if(!parts.length){record();activeTopic=sceneId=locationsLab[place].story;blocks[place]=starter(activeTopic);useBlock(place);resetView()}
   WKQuote.demo(true);redraw();break
 }
 case 'printLab':window.print();break
 default:return false
 }
 return true
}
function briefLab(){
 const f=here(),t=fiction[parts.length?activeTopic:sceneId],allFloors=[f,...floors.filter(s=>s.id!==place&&s.post===f.post&&blocks[s.id].length)]
 const section=fl=>`<div class="linkedPage"><div class="planDraw">${svg(fl,blocks[fl.id],'','paper')}<b>${locationsLab[fl.id].label}　·　1 m 격자　·　기준선 ${E.numbers(fl.ref)} mm</b></div>
 <h3>배치 아이템　${blocks[fl.id].length}개</h3><div class="linkedItems">${blocks[fl.id].map((i,j)=>`<a target="_blank" rel="noreferrer" href="${postURL(i)}">${linked(i)?`<img src="${esc(linked(i).src)}" alt="" referrerpolicy="no-referrer">`:''}<b>${num(j+1)}　${esc(linked(i)?.tag||model(i.k).name)} · #${i.postId||model(i.k).post} ↗${linked(i)?'<small>'+esc(linked(i).brand)+'</small>':''}</b><span>${E.size(i)} mm　·　${i.angle}°　·　${E.materials[i.mat].name}</span></a>`).join('')||'이 층에 배치한 집기가 없습니다.'}</div></div>`
 return `<div class="sheetHead"><em>WKLY　/　POP-UP PLAN</em><span>시험판 · 기획 검토용</span></div><h2>${esc(plan.brand||'우리 브랜드')} 팝업 기획서</h2>
 <p class="aim">${esc(plan.goal||t.goal)}</p><div class="briefFacts">${[['희망 공간',plan.place||extraVenue||locationsLab[place].label],['오픈',plan.date],['면적',plan.size||f.area],['기간',WKQuote.durationText()],['업종',plan.field],['고객',plan.who],['서비스',plan.services?.join(' · ')],['방문 동선',plan.flow||t.steps.map(s=>s[1]).join(' → ')]].map(([n,v])=>`<div><b>${n}</b>${esc(v||'미정')}</div>`).join('')}</div>
 ${allFloors.map(section).join('')}
 ${WKQuote.summary(false)}<h3>상담 전 확인</h3><p>${esc(plan.memo||'현장 실측과 반입 시간, 운영 동선을 확인해 주세요.')}</p>
 <small>현재 장소에서 배치한 층을 표시합니다. 기획용 집기 규격과 도면 기준 좌표이며 시공과 대관은 별도 확인이 필요합니다. 항목을 누르면 참고 사례가 열립니다.</small>`
}
return {visitorBridge:{catalog,svg},quoteInput,studio,layout,briefLab,miniDrawing,chosenInfo,labAction,stopDrawing,mountDrawing}
})()
