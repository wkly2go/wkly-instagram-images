// 홈 검색은 이 시안과 같은 시점의 공개 게시물과 편집부가 정리한 자료를 사용한다.
const HomeSearch=(()=>{
 const asOf='2026-12-20';
 const prompts=['이번 주 성수 팝업','20평 성수 대관','뷰티 체험형 팝업','포토스팟 아이디어'];
 const kinds={schedule:'팝업 일정',space:'대관 공간',items:'팝업 아이템',interview:'기획 인터뷰',trend:'마케팅 트렌드',project:'프로젝트'};
 const normal=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
 let index, query='', group='', limit=3, matches=[], detail='';
 function buildIndex(){
   const posts=new Map(WK_ARCHIVE.map(x=>[x.id,x]));
   const entries=[];
   function add(x,d){
     const k=x?.k||type(d), title=d?.title||x.title;
     if(!kinds[k])return;
     const location=[d?.area,d?.place,d?.address,x?.tag,x?.title].join(' ');
     const text=[location,title,d?.brand,d?.cat,d?.desc,x?.detail,kinds[k]].join(' ');
     const size=d?.size||Number(x?.title.match(/(\d+(?:\.\d+)?)\s*평/)?.[1]);
     const when=x?.when||'';
     const meta=k==='space'&&d?.size?[d.area,d.floor,d.size+'평'].join(' · '):
       d?.period?[d.period,d.place].join(' · '):d?.brand||d?.cat||when.replace(/\d{4}-/g,'').replaceAll('-','.').replace('~',' – ')||x?.tag||'';
     entries.push({k,title,size,when,meta,href:d?.id||'post/'+x.id,post:x?.id||new URL(d.url).searchParams.get('idx'),archived:!!x,image:d?(d.photos[cover(d)]||d.photos[0]):x.im,
       text:normal(text),location:normal(location),headline:normal([title,x?.title].join(' ')),featured:!!d});
   }
   for(const d of DATA){
     const id=new URL(d.url).searchParams.get('idx');
     add(posts.get(id),d);posts.delete(id)
   }
   for(const x of posts.values())add(x,null);
   return entries;
 }
 function dateRange(q){
   const offset=n=>new Date(Date.parse(asOf)+86400000*n).toISOString().slice(0,10);
   const day=(new Date(asOf).getUTCDay()+6)%7;
   if(/오늘|지금|현재|진행중/.test(q))return [asOf,asOf];
   if(q.includes('내일'))return [offset(1),offset(1)];
   if(q.includes('다음주')&&!q.includes('다음주말'))return [offset(7-day),offset(13-day)];
   if(q.includes('다음주말'))return [offset(12-day),offset(13-day)];
   if(q.includes('주말'))return [offset(5-day),offset(6-day)];
   if(q.includes('이번주'))return [offset(-day),offset(6-day)];
   const date=q.match(/(\d{1,2})월(\d{1,2})일/);
   if(date){const dt=(+date[1]===1?'2027':'2026')+'-'+num(+date[1])+'-'+num(+date[2]);return [dt,dt]}
 }
 function search(raw){
   const q=normal(raw),range=dateRange(q), size=Number(raw.match(/(\d+(?:\.\d+)?)\s*평/)?.[1]);
   const kind=/대관|공간|평수/.test(q)||size?'space':/인터뷰/.test(q)?'interview':/트렌드/.test(q)?'trend':
     /프로젝트|시공/.test(q)?'project':/아이템|포토스팟|포토존|굿즈|집기/.test(q)?'items':range||/일정|마감|스케줄/.test(q)?'schedule':'';
   const areas=q.match(/성수|잠실|홍대|여의도|강남|연남|명동|강동|용산|광교|광화문|부산|한남|신사|합정|강북|을지로|압구정|연희|서촌|이태원|수원|제주|대구|인천/g)||[];
   const terms=raw.toLowerCase().replace(/\d+\s*월\s*\d+\s*일|\d+(?:\.\d+)?\s*평(?:대)?|(?:이번|다음)\s*주(?:말)?/g,' ')
     .replace(/추천해\s*줘|알려\s*줘|찾아\s*줘|보여\s*줘|열린다면|연다면|어디서|어디에|어디야|가볼\s*만한|진행\s*중|갈\s*만한|할\s*수\s*있는|[.,?!]/g,' ')
     .split(/\s+/).map(normal).map(w=>w.replace(/(에서|으로|에는|하고|까지|부터|이랑|열리는|가볼만한|근처|주변|정도|규모|열어|열릴|중인|할만한|하는|를|을|에|의|는|로)$/,''))
     .filter(w=>w&&!areas.includes(w)&&!['팝업','팝업스토어','지금','현재','일정','스케줄','대관','공간','아이템','집기','트렌드','인터뷰','프로젝트','추천','오늘','주말','내일','찾기','아이디어','사례','추천해줘','마감','찾아','줘','오픈','좀','평수','곳','곳이','가능한','가능','있어','있나요','있을까','괜찮은','좋은','할','알려주세요','추천해주세요','구해요','어떤','있냐','없을까'].includes(w));
   const synonyms={포토스팟:['포토스팟','포토존','포토부스','포토월','촬영존','사진부스'],포토존:['포토존','포토스팟','포토부스','포토월'],체험형:['체험','참여','테스트','실험','샘플링'],뷰티:['뷰티','화장품','메이크업','스킨케어','코스메틱','립스틱']};
   const rows=[];
   const region=areas.join(' · ');
   const short=s=>s.slice(5).replace('-','.');
   detail=range?(range[0]===range[1]?short(range[0]):short(range[0])+'–'+short(range[1]))+'에 운영하는 '+region+' 팝업 일정입니다.':
      size?region+'에서 '+size+'평에 가까운 순서로 정리했어요.':kind?kinds[kind]+'에서 찾은 콘텐츠입니다.':'관련도가 높은 순서로 정리했어요.';
   if(size&&!region)detail=size+'평에 가까운 순서로 정리했어요.';
   if(!q||(!kind&&!areas.length&&!terms.length&&!q.includes('팝업')))return [];
   index??=buildIndex();
   for(const item of index){
     if(kind&&item.k!==kind)continue;
     if(kind==='items'&&!terms.length&&!areas.length&&!item.archived)continue;
     if(areas.length&&!areas.some(s=>item.location.includes(s)))continue;
     const dist=Math.abs(size-item.size);
     if(size&&(!item.size||dist>size*.30))continue;
     if(range){
       const [start,end=start]=item.when.split('~');
       if(!start||end<range[0]||start>range[1]||(q.includes('마감')&&end!==range[1]))continue;
     }
     const words=terms.map(t=>(synonyms[t]||[t]).find(s=>item.text.includes(s)||item.post===s));
     if(words.includes(undefined))continue;
     let score=words.reduce((a,t)=>a+(item.headline.includes(t)?5:1),0);
     if(item.featured)score+=6;
     if(item.k==='schedule'&&/팝업/.test(q)&&!terms.length)score+=15;
     if(item.headline.includes(q))score+=12;
     if(range&&item.when.slice(-10)>=asOf)score+=12;
     rows.push({item,score,dist});
   }
   rows.sort((a,b)=>(size?a.dist-b.dist:0)||b.score-a.score);
   if(size&&rows.length){
     const best=rows[0].item;
     detail=best.title+'의 '+(best.size===size?'면적은 ':'대표 면적은 ')+best.size+'평이에요.'+(rows.length>1?' 비슷한 면적의 공간도 함께 비교해 보세요.':'');
   }
   return rows.map(r=>r.item);
 }
 function input(){
   return `<form class="ask" data-form="search" role="search" aria-labelledby="aiTitle"><b aria-hidden="true">${icon('search',18)}</b><input type="search" id="homeQuery" name="q" aria-label="팝업스토어 AI 검색" aria-controls="homeResults" placeholder="성수에서 20평 팝업을 연다면?" autocomplete="off" enterkeyhint="search" maxlength="120" value="${esc(query)}"><button type="submit">검색하기 ${icon('arr',16)}</button></form>
   <div class="promptRow"><small>추천 질문</small><div class="hints">${prompts.map((p,i)=>btn('hint:'+p,sticker(['schedule','space','project','items'][i])+p,'','aria-controls="homeResults" aria-pressed="'+(query===p)+'"')).join('')}</div></div>`;
 }
 function card(r){
   return go(r.href,`<img src="${esc(r.image)}" referrerpolicy="no-referrer" alt="" loading="lazy"><span><small>${kinds[r.k]}</small><strong>${esc(r.title)}</strong><span>${esc(r.meta)}</span></span>${icon('rise',17)}`,'hit '+r.k);
 }
 function content(){
   if(!query)return '';
   const kindsFound=Object.keys(kinds).filter(k=>matches.some(x=>x.k===k));
   const subset=group?matches.filter(x=>x.k===group):matches;
   const count=subset.length.toLocaleString('ko-KR');
   const filters=kindsFound.length>1?`<div class="hitFilters" role="group" aria-label="결과 종류">${['',...kindsFound].map(k=>btn('homeKind:'+k,kinds[k]||'전체','','aria-pressed="'+(group===k)+'"')).join('')}</div>`:'';
   return `<div class="hitTop"><div><b>검색 결과</b><h2 id="hitHeading">${esc(query)}</h2><span role="status" aria-live="polite">${count}건</span></div>
   <div>${btn('search','다시 검색','editQuery')}${btn('collapseSearch','닫기 '+icon('close',15),'aiClose')}</div></div>
   ${matches.length?`<p>${esc(detail)}</p>${filters}<div class="hitList">${subset.slice(0,limit).map(card).join('')}</div>
   ${subset.length>limit?btn('homeMore','결과 더 보기　'+limit+' / '+count+' '+icon('down',15),'hitMore'):''}`:
   `<p class="noHit">일치하는 콘텐츠가 없어요. 지역명이나 브랜드명으로 다시 검색해 보세요.</p>`}`;
 }
 function section(){
   return `<section class="homeResults" id="homeResults" aria-label="홈 검색 결과" tabindex="-1" ${query?'':'hidden'}>${content()}</section>`;
 }
 function focusInput(){
   const f=document.getElementById('homeQuery');
   if(!f)return;
   f.focus({preventScroll:true});f.select();
   const top=document.getElementById('homeAI');
   if(top.getBoundingClientRect().top<85||f.getBoundingClientRect().bottom>innerHeight*.7)top.scrollIntoView({block:'start'});
 }
 function restore(s={}){
   query=String(s.query||'').trim().slice(0,120);matches=query?search(query):[];
   group=s.group&&matches.some(i=>i.k===s.group)?s.group:'';
   limit=Math.max(3,Math.min(s.limit||3,matches.length));
 }
 function render(mode){
   const target=document.getElementById('homeResults'), f=document.getElementById('homeQuery');
   if(!target||!f)return;
   const prev=target.querySelectorAll('.hit').length;
   f.value=query;
   for(const b of document.querySelectorAll('.hints [data-act^="hint:"]'))b.setAttribute('aria-pressed',String(b.dataset.act==='hint:'+query));
   target.hidden=!query;
   target.innerHTML=content();
   if(!query){focusInput();return}
   if(mode==='more'){
     const first=target.querySelectorAll('.hit')[prev];
     first?.focus({preventScroll:true});first?.scrollIntoView({block:'nearest'});
   }else if(mode==='filter'){
     target.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
   }else{
     target.focus({preventScroll:true});
     const form=f.form,top=form.getBoundingClientRect().top;
     if(top<84||target.getBoundingClientRect().top>innerHeight*.56)form.scrollIntoView({block:'start'});
   }
 }
 function run(q){
   if(!q.trim()){clear();return}
   restore({query:q});render();
 }
 function clear(){restore();render()}
 function filter(k){group=k;limit=3;render('filter')}
 function more(){limit+=6;render('more')}
 document.addEventListener('input',e=>{if(e.target.id==='homeQuery'&&!e.target.value&&query)clear()});
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!e.isComposing&&query&&e.target.closest?.('#homeResults,#homeQuery,.leadA .hints')){
     e.preventDefault();clear()
   }
 });
 document.addEventListener('error',e=>{
   const image=e.target;
   if(image.tagName!=='IMG'||!image.closest('.hit')||image.dataset.fallback)return;
   image.dataset.fallback='1';image.src='icons/'+image.closest('.hit').classList[1]+'.svg'
 },true);
 return {input,section,focusInput,run,clear,filter,more,restore,state:()=>({query,group,limit})};
})();
