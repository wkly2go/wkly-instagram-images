/* 더위클리 지도. 좌표는 마커를 그릴 때만 화면 위치로 투영한다. */
const WklyMap=(()=>{
 // 운영 홈의 지도용 짧은 이름. 상세 화면은 기존 게시물과 연결한다.
 const pinTitles={
 "175028665": "짱구는 못말려 체험전",
 "175239702": "뉴에라 팝업",
 "175500096": "모던하우스 매지컬 크리스마스 팝업",
 "175500158": "러브라이브! 시리즈 15주년 기념 서울 전시회",
 "175500172": "산나비 X 애니플러스 콜라보 카페",
 "175500183": "크리스마스 빌리지 부산 2026",
 "175500195": "제8회 운정호수공원 불꽃축제 불빛정원",
 "175503373": "더현대 서울 크리스마스",
 "175503419": "2026 잠실 롯데타운 크리스마스 마켓",
 "175503439": "신세계스퀘어 크리스마스 미디어아트",
 "175509624": "UGG 성수 팝업",
 "175509721": "메이드바이 X 완소클럽 팝업",
 "175510279": "닥터리쥬올 팝업",
 "175510312": "해리포터 호그와트 특별전",
 "175510313": "제이닷트리 크리스마스 팝업",
 "175660541": "메이드바이 X 주바 팝업",
 "175660543": "산리오캐릭터즈 크리스마스 팝업",
 "175660556": "슬램덩크 디 오리진 팝업",
 "175660588": "2026 마곡위시빌리지",
 "175660702": "치이카와 클리닉 팝업",
 "175660730": "온그리디언츠 팝업",
 "175660810": "토마쓰리 전시",
 "175789707": "샤넬 홀리데이 팝업",
 "175789754": "산리오캐릭터즈 물음표 상점 팝업",
 "175789892": "2026 서울라이트 광화문",
 "175789903": "2026 서울빛초롱축제",
 "175789921": "2026 청계천의 빛",
 "175789934": "제13회 해운대빛축제",
 "176068295": "루에브르 팝업",
 "176068299": "도레도레 팝업",
 "176068303": "무드인사이드 성수 팝업",
 "176068308": "T팩토리 성수 팝업",
 "176068320": "가나디 우체국 팝업",
 "176068336": "티파니앤코 팝업",
 "176887365": "2026 강남아이즈 미디어 윈터페스타",
 "176887377": "주술회전 사멸회유 팝업",
 "176905187": "광화문 마켓",
 "176905198": "서울광장 스케이트장",
 "176911361": "제4회 겨울엔 양평",
 "176950664": "주닥 셀프케어 솔루션 팝업",
 "176962911": "서울라이트 DDP 2026 겨울",
 "176963899": "아침고요수목원 오색별빛정원전",
 "177041617": "챗GPT 팝업",
 "177041622": "곰돌찡 토끼찡 마음 우체국 팝업",
 "177041631": "2026 한강페스티벌 겨울",
 "177047722": "디즈니 스타라이트 빌리지 팝업",
 "177047736": "넷플릭스 기묘한 이야기 10주년 공식 팝업",
 "177047751": "한강플플 크리스마스 캔디케인",
 "177057303": "하이브 뮤직그룹 공식 응원봉 팝업",
 "177057312": "스타쉽 2027 시즌그리팅 팝업",
 "177057319": "화이트타월 팝업",
 "177062480": "오하요 브륄레 밀크 팝업",
 "177082754": "스트레이 키즈 X 스키주 팝업",
 "177091460": "탑토이 팝업",
 "177091473": "다마고치와 겨울나기"
};
 const styleUrl='https://tiles.openfreemap.org/styles/liberty';
 const posts=new Map(WK_ARCHIVE.filter(v=>v.k==='schedule').map(v=>[v.id,v]));
 const venues=Object.fromEntries(Object.entries(WK_MAP_POINTS).map(([region,rows])=>[region,rows.map(([id,lat,lng,only])=>{
   const post=posts.get(id);
   if(!post||!Number.isFinite(lat)||!Number.isFinite(lng))return null;
   return {post,region,only,point:[lng,lat]}
 }).filter(Boolean)]));
 const select=(region,all)=>venues[region].filter(v=>all||!v.only);
 const count=(region,all)=>region?select(region,all).length:Object.keys(venues).reduce((a,k)=>a+select(k,all).length,0);
 const label=v=>v.story?.title||v.post.title.replace(/\s*\(\d{1,2}\.\d+.*$/,'');
 const route=v=>v.story?.id||'post/'+v.post.id;
 const naver=v=>'https://map.naver.com/p/search/'+encodeURIComponent(v.story?.address?.split(',')[0]||label(v));
 const note=v=>v.story?.place||v.post.tag||v.region;
 let dispose=()=>{},stylePromise;
 const zones={
   '성수':['#0F0FBD',127.033,127.066,37.531,37.552],
   '홍대':['#FF39B9',126.899,126.941,37.537,37.567],
   '여의도':['#00B140',126.904,126.951,37.512,37.541],
   '잠실':['#FF5A1F',127.072,127.125,37.499,37.524],
   '기타':['#FFE100',126.84,127.13,37.47,37.62]
 };
 const theme=region=>'--map-color:'+zones[region][0]+';--map-ink:'+(region==='성수'?'#fff':'#090909');
 let auto=!matchMedia('(prefers-reduced-motion: reduce)').matches;
 const pause=()=>{auto=false};
 function streetStyle(style){
   for(const l of style.layers){
     const p=l.paint??={},id=l.id,src=l['source-layer'];
     if(id==='background')p['background-color']='#FAFAFA';
     if(id==='water')p['fill-color']='#D6D6D6';
     if(src==='waterway'&&l.type==='line')p['line-color']='#D0D0D0';
     if(id==='building-3d')l.layout={...l.layout,visibility:'none'};
     if(id==='building'){delete l.maxzoom;p['fill-color']='#E9E9E9';p['fill-outline-color']='#E1E1E1';p['fill-opacity']=['interpolate',['linear'],['zoom'],13,0,15,1]}
     if(src==='transportation'&&l.type==='line'){
       const rail=id.includes('rail'),edge=id.includes('casing');
       p['line-color']=rail?'#797979':edge?'#D1D1D1':'#fff';
     }
     if(l.type==='symbol'&&l.layout?.['text-field']&&!id.includes('shield')){
       p['text-color']=src==='place'?'#454545':'#686868';p['text-halo-color']='#fff';p['text-halo-width']=1.5;
     }
     if(id==='poi_transit')l.minzoom=15.5;
     if(id==='highway-shield-non-us')l.maxzoom=10;
     if(id==='highway-name-major')l.minzoom=13.8;
   }
 }
 function getStyle(){
   if(!stylePromise)stylePromise=fetch(styleUrl,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout?.(12000)}).then(r=>{
     if(!r.ok)throw Error('지도 스타일을 불러오지 못했습니다.');
     return r.json()
   }).then(style=>{
     for(const layer of style.layers){
       const def=layer.layout?.['text-field'];
       if(def&&JSON.stringify(def).includes('name'))layer.layout['text-field']=['coalesce',['get','name:ko'],['get','name'],['get','name:latin'],''];
       if(layer.id.startsWith('poi_r'))layer.minzoom=Math.max(15.4,layer.minzoom||0);
     }
     streetStyle(style);
     return style
   }).catch(e=>{stylePromise=null;throw e});
   return stylePromise
 }
 function markup(area,month,big){
  const title=area==='기타'?'기타 지역':area;
  return `<div class="streets geoMap" role="region" aria-label="${title} 팝업 지도" data-state="loading">
    <div class="geoBase"></div><div class="geoStations" aria-hidden="true"></div><div class="geoPins"></div>
    <div class="geoStatus" role="status">지도를 불러오는 중입니다.</div>
    <button class="geoList" type="button" aria-label="${title} 팝업 목록 열기" title="지역별 팝업 목록" aria-expanded="false"><i></i>${area} <b>${count(area,month)}</b>곳</button>
    <div class="geoZoom"><button type="button" aria-label="지도 확대" data-zoom="in">＋</button><button type="button" aria-label="지도 축소" data-zoom="out">−</button><button type="button" aria-label="지역 전체 보기" data-zoom="all">전체</button></div>
    ${big?'':go('map/'+area+(month?'/month':''),'지도 보기 ↗','maplink')}
    ${big?'':'<button class="geoAuto" type="button"></button>'}

    <div class="geoAttribution"><a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></div>
    <div class="geoSheet" hidden></div></div>`
 }
 function destroy(){dispose();dispose=()=>{}}
 function mount(area,month){
   const el=document.querySelector('#main .geoMap');if(!el)return;
   const points=select(area,month).map(v=>({...v,story:byId[v.post.example]}));
   // 운영 홈과 같은 지도 데이터 순서로 묶음의 대표 팝업을 선택한다.
   const card=el.closest('.mapbox'),panel=card.closest('.pink');
   if(panel)panel.style.setProperty('--map-tone',zones[area][0]);
   const big=card.classList.contains('largeMap');
   const q=s=>el.querySelector(s),pins=q('.geoPins'),sheet=q('.geoSheet'),list=q('.geoList'),base=q('.geoBase'),msg=q('.geoStatus');
   let map,resizeObserver,timer,closed=false,focused=null,previous=list,focusNext=false,failed=false,ready=false;
   const motion=matchMedia('(prefers-reduced-motion: reduce)').matches?0:340;
   let rotateTimer,watch,visible=false,over=false;
   const play=q('.geoAuto');
   function control(){
     if(!play)return;
     play.setAttribute('aria-label',auto?'지역 자동 전환 일시정지':'지역 자동 전환 재생');
     play.title=play.getAttribute('aria-label');play.innerHTML=auto?'<i></i><i></i>':'▶';
   }
   function rotate(){
     clearTimeout(rotateTimer);control();
     if(play&&visible&&auto&&ready&&!over&&!document.hidden&&sheet.hidden&&!closed){
       rotateTimer=setTimeout(()=>{
         if(closed||!auto||document.hidden||over||!sheet.hidden)return;
         const all=Object.keys(zones),next=all[(all.indexOf(area)+1)%all.length];
         stepHome(next)
       },4500)
     }
   }
   function lock(){if(play){pause();rotate()}}
   if(play){
     control();
     watch=new IntersectionObserver(([entry])=>{visible=entry.intersectionRatio>.35;rotate()},{threshold:[0,.35,.6]});watch.observe(card);
     const enter=()=>{over=true;rotate()},leave=()=>{over=false;rotate()};
     card.onmouseenter=enter;card.onmouseleave=leave;
     card.onfocusin=e=>{if(e.target!==play)lock()};
     card.onpointerdown=e=>{if(e.target!==play)lock()};
     play.onclick=()=>{auto=!auto;over=false;rotate()};
     document.addEventListener('visibilitychange',rotate)
   }
   function stop(){closed=true;clearTimeout(rotateTimer);watch?.disconnect();document.removeEventListener('visibilitychange',rotate);clearTimeout(timer);resizeObserver?.disconnect();map?.remove();map=null}
   dispose=stop;
   function dismiss(focus=false){
     sheet.hidden=true;sheet.replaceChildren();list.setAttribute('aria-expanded','false');
     if(focus)(previous?.isConnected?previous:list).focus({preventScroll:true})
   }
   function choose(v){
     if(!map||!ready)return;
     focused=v.post.id;focusNext=true;dismiss();map.easeTo({center:v.point,zoom:Math.max(map.getZoom(),16.4),duration:motion});
     if(!motion)paintPins()
   }
   function openSheet(group,trigger,all=false){
     lock();
     previous=trigger;const single=group.length===1;
     const expand=!all&&!single&&ready&&map.getZoom()<18.9&&group.some(v=>v.point[0]!==group[0].point[0]||v.point[1]!==group[0].point[1]);
     if(all){const order=group.slice().sort((a,b)=>Number(!a.story)-Number(!b.story));group=order}
     const head=all?area+' 팝업 '+group.length+'곳':single?'팝업 정보':'가까운 팝업 '+group.length+'곳';
     sheet.innerHTML=`<div class="geoSheetHead"><strong>${head}</strong>${expand?'<button type="button" data-expand>이 구역 확대</button>':""}<button type="button" aria-label="지도 목록 닫기">닫기 ×</button></div>
      <div class="geoRows">${group.map((v,i)=>`<div class="geoRow"><a href="#${route(v)}"><strong>${esc(label(v))} ↗</strong><span>${esc(note(v))} · ${esc(v.story?.period||v.post.when.replace(/20\d\d-/g,'').replaceAll('-','.'))}</span>${v.story?.address?`<span>${esc(v.story.address)}</span>`:''}</a><div>${ready?`<button type="button" data-locate="${i}">위치 보기</button>`:''}<a href="${esc(naver(v))}" rel="noopener noreferrer" target="_blank">네이버 지도 ↗</a></div></div>`).join('')}</div>`;
     sheet.hidden=false;list.setAttribute('aria-expanded','true');
     const close=sheet.querySelector('.geoSheetHead button:last-child');
     close.focus({preventScroll:true});close.onclick=()=>dismiss(true);
     if(expand)sheet.querySelector('[data-expand]').onclick=()=>{
       dismiss();focused=null;
       const bounds=new maplibregl.LngLatBounds();
       for(const v of group)bounds.extend(v.point);
       map.fitBounds(bounds,{padding:{top:62,left:46,right:76,bottom:66},maxZoom:18.75,duration:motion,linear:true})
     };
     for(const button of sheet.querySelectorAll('[data-locate]'))button.onclick=()=>choose(group[+button.dataset.locate])
   }
   list.onclick=()=>sheet.hidden?openSheet(points,list,true):dismiss(true);
   el.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sheet.hidden){e.stopPropagation();dismiss(true)}});
   const [,west,east,south,north]=zones[area];
   let originalZoom=null;
   function fit(duration=0){
     if(!map||!points.length)return;
     focused=null;
     if(area==='기타'||points.some(v=>v.point[0]<west||v.point[0]>east||v.point[1]<south||v.point[1]>north)){
       const b=new maplibregl.LngLatBounds();points.forEach(v=>b.extend(v.point));
       const camera=map.cameraForBounds(b,{padding:{top:50,left:40,right:47,bottom:80},maxZoom:15});
       originalZoom=camera.zoom;map.easeTo({...camera,duration});return
     }
     const center=[(west+east)/2,(south+north)/2];
     const ideal=map.cameraForBounds([[west,south],[east,north]]).zoom;
     originalZoom=Math.floor(ideal);
     map.easeTo({center,zoom:originalZoom,duration})
   }
   // 역 이름은 현재 타일에서 가져오고 팝업 이름표와 겹치면 빈 방향을 먼저 찾는다.
   const rail=q('.geoStations');
   let stations=[],pinBoxes=[];
   function readStations(){
     if(!ready||!map||closed)return;
     const values=new Map();
     if(map.getZoom()>=11&&map.getZoom()<16){
       const features=map.querySourceFeatures('openmaptiles',{sourceLayer:'poi',filter:['==',['get','class'],'railway']});
       for(const f of features){
         const v=f.properties,s=v['name:ko']||v.name;
         if(!s||f.geometry.type!=='Point'||!['station','subway'].includes(v.subclass))continue;
         const pos=f.geometry.coordinates;
         values.set(pos.join(',')+s,{pos,name:/[가-힣]$/.test(s)&&!s.endsWith('역')?s+'역':s})
       }
     }
     stations=[...values.values()];drawStations()
   }
   function drawStations(){
     rail.replaceChildren();
     if(!map||map.getZoom()<11||map.getZoom()>=16)return;
     const boxes=pinBoxes.slice(),w=el.clientWidth,h=el.clientHeight,used=new Set();
     for(const s of stations){
       const {x,y}=map.project(s.pos);
       if(x<5||x>w-5||y<6||y>h-18||used.has(s.name))continue;
       const t=document.createElement('span');t.textContent=s.name;rail.append(t);
       const tw=t.offsetWidth,th=t.offsetHeight;
       const near=boxes.some(a=>x>a[0]-5&&x<a[2]+5&&y>a[1]-5&&y<a[3]+5),d=near?25:7;
       const trial=[[x+d,y-th/2],[x-tw-d,y-th/2],[x-tw/2,y+d],[x-tw/2,y-th-d]];
       const loc=trial.find(([l,r])=>l>4&&l+tw<w-4&&r>4&&r+th<h-23&&!boxes.some(a=>l<a[2]+4&&l+tw>a[0]-4&&r<a[3]+3&&r+th>a[1]-3));
       if(!loc){t.remove();continue}
       const [l,r]=loc;t.style.left=l+'px';t.style.top=r+'px';used.add(s.name);
       if(!near){
         const dot=document.createElement('i');dot.style.left=x+'px';dot.style.top=y+'px';rail.append(dot)
       }
       boxes.push([l,r,l+tw,r+th]);if(used.size>=8)break
     }
   }
   // 첫 화면에서는 운영 홈의 지역 범위와 좌표 순서에 맞춰 묶고, 확대하면 개별 위치를 드러낸다.
   function paintPins(){
     if(!map||!ready||closed)return;
     const w=el.clientWidth,h=el.clientHeight,groups=[],items=focused?[...points].sort((a,b)=>Number(b.post.id===focused)-Number(a.post.id===focused)):points;
     const overview=area!=='기타'&&!focused&&Math.abs(map.getZoom()-originalZoom)<.02;
     for(const v of items){
       const {x,y}=map.project(v.point);if(x<1||x>w-1||y<1||y>h-1)continue;
       const near=groups.find(g=>overview?
         Math.abs(g.vs[0].point[0]-v.point[0])<(east-west)*.08&&Math.abs(g.vs[0].point[1]-v.point[1])<(north-south)*.08:
         Math.hypot(g.x-x,g.y-y)<30);
       if(near)near.vs.push(v);else groups.push({x,y,vs:[v]})
     }
     pins.replaceChildren();
     const boxes=groups.map(g=>[g.x-12,g.y-12,g.x+13,g.y+13]);
     boxes.push([0,h-65,134,h],[w-121,h-65,w,h],[0,h-19,w,h]);
     if(play)boxes.push([w-45,0,w,45]);
     let shown=0;
     for(const g of groups){
       const v=g.vs[0],n=g.vs.length,active=focused===v.post.id;
       const b=document.createElement('button');
       b.type='button';b.className='geoPin'+(active?' isFocused':'');
       b.dataset.ids=g.vs.map(a=>a.post.id).join(',');b.dataset.count=String(n);
       b.style.left=g.x+'px';b.style.top=g.y+'px';
       b.setAttribute('aria-label',label(v)+(n>1?' 외 '+(n-1)+'곳':'')+' 정보 열기');
       b.innerHTML='<b></b>';b.onclick=()=>openSheet(g.vs,b);pins.append(b);
       const title=pinTitles[v.post.id]||v.post.title.replace(/^\[[^\]]*\]\s*/,'').replace(/\s+[-–(@].*$/,'').trim();
       const short=title.length>11?title.slice(0,10)+'…':title;
       const text=(short||label(v))+(n>1?' +'+(n-1):'');
       b.title=text;
       if(shown>=(w<350?4:5)&&!active)continue;
       const tag=document.createElement('span');tag.textContent=text;b.append(tag);
       const tw=tag.offsetWidth,th=tag.offsetHeight,dx=g.x,dy=g.y;
       const left=[dx-tw-17,dy-th/2,'left'],right=[dx+17,dy-th/2,'right'];
       const above=[dx-tw/2,dy-th-19,'up'],below=[dx-tw/2,dy+19,'down'];
       const first=dx>w*.58?[left,right]:[right,left];
       const corner=[[dx+13,dy+15,'br'],[dx-tw-13,dy+15,'bl'],[dx+13,dy-th-15,'tr'],[dx-tw-13,dy-th-15,'tl']];
       const preferred=overview&&area==='성수'?[[left,below],[left,above],[above],[right,corner[0],above],[below,right]][groups.indexOf(g)]||[]:[];
       let set=false;
       for(const [x,y,d] of [...preferred,...first,above,below,...corner]){
         if(x<6||x+tw>w-8||y<5||y+th>h-8||boxes.some(a=>x<a[2]+3&&x+tw>a[0]-3&&y<a[3]+3&&y+th>a[1]-3))continue;
         b.dataset.side=d;tag.style.left=x-dx+16+'px';tag.style.top=y-dy+16+'px';
         boxes.push([x,y,x+tw+3,y+th+3]);shown++;set=true;break
       }
       if(!set)tag.remove();
     }
     pinBoxes=boxes;drawStations();
     if(focusNext&&!map.isMoving()){q('.isFocused')?.focus({preventScroll:true});focusNext=false}
   }

   function fail(){
     if(closed||failed||ready)return;failed=true;clearTimeout(timer);
     el.dataset.state='error';msg.innerHTML='<strong>지도를 불러올 수 없습니다.</strong><span>목록에서 장소와 상세 정보를 확인하세요.</span><button type="button">다시 시도</button>';
     msg.querySelector('button').onclick=()=>{destroy();el.outerHTML=markup(area,month,!!el.closest('.largeMap'));mount(area,month)}
   }
   function show(){
     if(closed||!map||ready||!map.isStyleLoaded()||!map.queryRenderedFeatures().some(f=>f.source==='openmaptiles'))return;
     ready=true;clearTimeout(timer);el.dataset.state='ready';msg.hidden=true;paintPins();rotate()
   }
   q('[data-zoom="in"]').onclick=()=>map?.zoomIn({duration:motion});
   q('[data-zoom="out"]').onclick=()=>map?.zoomOut({duration:motion});
   q('[data-zoom="all"]').onclick=()=>{dismiss();fit(motion)};
   timer=setTimeout(fail,15500);
   async function start(){
     try{
       const style=await getStyle();if(closed||!el.isConnected)return;
       map=new maplibregl.Map({container:base,style:structuredClone(style),center:points[0].point,zoom:14,pitchWithRotate:false,dragRotate:false,touchPitch:false,attributionControl:false,localIdeographFontFamily:'P, Apple SD Gothic Neo, sans-serif',fadeDuration:0,minZoom:5,maxZoom:19,renderWorldCopies:false});
       map.touchZoomRotate.disableRotation();map.scrollZoom.disable();fit();
       map.on('dragstart',lock);map.on('move',paintPins);map.on('moveend',paintPins);map.on('zoomend',()=>{el.dataset.zoom=String(map.getZoom())});map.on('click',()=>dismiss());
       map.on('idle',show);map.on('load',show);map.on('idle',readStations);
       map.on('webglcontextlost',()=>{ready=false;failed=false;msg.hidden=false;fail()});
       resizeObserver=new ResizeObserver(()=>{if(!closed&&map){map.resize();if(!focused)fit();paintPins()}});
       resizeObserver.observe(base);
     }catch{fail()}
   }
   start()
 }
 return {markup,mount,destroy,count,theme,pause}
})();
