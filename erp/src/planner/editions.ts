import type {Kit,Quad,Recipe} from './fabrication.ts'
import type {Item} from './geometry.ts'

type Edition={post:number;title:string;w:number;d:number;h:number;base:string;trim:string;build:Recipe;retain:boolean}
function piece(post:number,title:string,w:number,d:number,h:number,base:string,trim:string,build:Recipe,retain=false):Edition{
 return {post,title,w,d,h,base:'#'+base,trim:'#'+trim,build,retain}
}
function shelves(k:Kit,n:number,low:number,top:number,prints:Quad[],island=false){
 const {box,ledge,displays,base,trim,dark,sides,print}=k
 box('받침',dark,96,4,90,0,2,0)
 box('하부장',base,100,low-4,100,0,(low+4)/2,0)
 box('뒷판',base,98,top-low,5,0,(top+low)/2,island?0:-47)
 for(const s of sides)box('측판',base,3,top-low,100,s*48.5,(top+low)/2,0,.7)
 box('상부 마감',base,100,3,100,0,top+1,0,.7)
 for(let j=0;j<n;j++){
   const step=(top-low)/n,y=low+j*step
   ledge(96,y,0,99)
   if(island)displays(5,y+1,step*.64,-24)
   if(prints[j]){
     box('진열 상품 열',trim,91,step*.72,25,0,y+1+step*.36,22,.5)
     print(prints[j],91,step*.72,0,y+1+step*.36,34.5)
   }else displays(6,y+1,step*.66,23)
 }
}
function sign(k:Kit,q:Quad,style:'wall'|'stand'|'pole'|'hang'|'block'|'screen',lower=0){
 const {base,trim,steel,box,feet,frame,drum,sides}=k
 const wall=style==='wall',h=100-lower
 if(style==='stand'||style==='pole'||style==='screen')feet(style==='stand')
 if(style==='hang')for(const s of sides){
   drum('천장 와이어',steel,.68,lower,2,s*34,100-lower/2,0)
   drum('상부 고정구',trim,5,2,9,s*34,99,0)
 }
 const y=style==='hang'?h/2:lower+h/2,d=wall?68:style==='block'?100:style==='hang'?96:10
 if(style==='block'){
   box('패널 몸체',base,100,h,100,0,y,0,1)
   k.print(q,99,h-1,0,y,50)
   for(const s of sides)box('하부 레일',steel,4,2,88,s*39,0,0)
 }else{
   const z=wall?14:style==='hang'?0:1
   frame(100,h,d,0,y,z,q)
   if(wall||style==='screen'){
     for(const s of sides)box('후면 설치 레일',steel,4,h*.8,wall?28:6,s*34,y,z-d/2-(wall?13:2))
     for(let j=0;j<6;j++)box('방열 홈',trim,25,1,.8,0,y-h*.3+j*h*.045,z-d/2-.1)
   }
 }
}
export const editions:Edition[]=[
 piece(175262994,'꽃 장식 진열장',1520,750,1720,'f2eee3','292827',k=>{
   const {box,print,base}=k
   shelves(k,4,18,97,[[44,112,107,126,106,151,40,134],[41,97,108,106,108,123,42,112],[44,80,108,84,108,103,43,96],[42,77,110,77,110,92,42,91]])
   box('하부 문틀',base,88,14,2,0,10,50)
   const wreath=print([119,84,166,85,163,162,119,165],74,60,50.15,61,0)
   if(wreath)wreath.rotation.y=Math.PI/2
 }),
 piece(175262977,'원형 골드 좌대',720,720,1320,'f7f4ec','d5ac53',k=>{
   const {print}=k
   print([69,96,128,98,127,119,70,118],74,19,0,47,50.3,1.66)
 },true),
 piece(175262973,'계단식 체험대',1980,840,1350,'93b54e','f7f3da',k=>{
   const {box,print,frame,cabinet,displays,sides,base,trim}=k
   cabinet(42,94)
   box('상부 진열 단',base,96,13,46,0,51,-23)
   if(!k.detail){
     displays(6,58,12,-21)
     displays(9,45,8,22)
   }else{
     for(const [n,y,z] of [[6,58,-21],[9,45,22]])for(let j=0;j<n;j++){
       const x=((j+.5)/n-.5)*82
       const h=j%3===0?13:j%3===1?9:11
       k.drum('용기',k.white,4.8,h,11.3,x,y+h/2,z)
       k.drum('용기 뚜껑',j%3===0?base:trim,4.1,1.5,9.65,x,y+h+.75,z)
       k.drum('용기 라벨',j%2?base:trim,4.83,1.7,11.36,x,y+h*.62,z)
       k.box('라벨 문자',k.dark,2.9,.38,.1,x,y+h*.63,z+5.72)
     }
   }
   frame(53,22,5,-18,82,-43,[34,25,98,17,98,35,34,44])
   for(const s of sides)box('간판 지주',trim,2,17,3,s*19-18,64,-43)
   k.cutout([162,213,160,199,169,184,179,179,178,166,193,164,206,166,207,179,224,190,236,205,237,226,226,247,227,253,213,254,207,248,189,255,169,246],31,43,4,27,78,-35)
   print([13,123,135,158,136,188,13,146],97,33,0,24,47)
 }),
 piece(175262960,'3열 제품 월',2280,630,1880,'94b556','f0efcf',k=>{
   const {box,print,frame,base,trim,white}=k
   for(let j=0;j<3;j++){
    const x=(j-1)*33,c=[base,'#84953d','#497bac'][j]
    box('진열대',c,32.7,32,95,x,16,0)
    box('설명 벽',c,32.7,55,6,x,59,-44)
    for(let n=0;n<2;n++){
     box('상품 단',trim,32,5,37,x,33+6*n,23-38*n)
     for(let k=0;k<4;k++)box('제품',white,6,7,15,x-11+k*7,39+6*n,23-38*n)
    }
    const u=[16,72,131][j]
    print([u,46,u+55,115],32,49,x,61,-41)
    print([u,153,u+55,169],31,10,x,21,47.5)
   }
   frame(94,12,6,0,93,-43,[16,18,184,42])
 }),
 piece(175262958,'원통형 의류 쇼케이스',1170,1170,2180,'a52130','918f8f',k=>{
   const {print}=k
   print([112,75,127,75,126,95,113,95],11,13,0,66.5,24.7)
   print([55,57,72,57,72,95,55,94],17,19,0,65,-16.5)
   print([72,11,95,16],18,2.8,0,96.5,50.2,.36)
 },true),
 piece(175262867,'파스텔 4단 진열장',1180,460,1780,'8296aa','c6c1ad',k=>{
   const {box,sides,base}=k
   shelves(k,4,20,98,[[55,130,128,139,127,156,55,146],[57,106,128,111,128,129,56,124],[58,81,129,83,129,101,56,100],[59,58,129,57,129,74,59,74]])
   for(const s of sides)box('하부장',base,47,15,3,s*24,11,50)
 }),
 piece(175262654,'벽걸이 뷰티 선반',2650,360,1580,'e1d7cc','6a4b52',k=>{
   const {box,print,frame,displays,ledge,base,steel}=k
   box('매립 벽체',base,100,100,9,0,50,-44)
   for(const s of [-46,-16,15,46])box('선반 레일',steel,1,67,3,s,47,-38)
   for(let j=0;j<3;j++){
    ledge(97,19+20*j,5,89)
    displays(12,20+20*j,12,8)
   }
   frame(68,12,5,0,89,-37,[43,72,124,56,124,72,43,83])
   print([26,90,189,71,188,96,27,102],94,15,0,68,17)
 }),
 piece(175262599,'세로형 브랜드 타워',490,410,1970,'dcdbd6','323233',k=>{
   sign(k,[74,48,120,49,119,156,77,159],'block')
 }),
 piece(175262574,'2단 디저트 진열대',1200,480,1040,'df9a54','fff3da',k=>{
   const {box,print,base,trim}=k
   for(let j=0;j<2;j++){
    const y=49*j
    box('스펀지',base,99,19,96,0,y+10,0,.7)
    box('크림',trim,99,24,96,0,y+31,0,1)
    print(j?[45,122,141,123,141,137,45,136]:[45,156,141,157,141,171,45,170],99,24,0,y+31,48)
    box('시트',base,99,7,96,0,y+46,0,.6)
   }
   for(let j=0;j<6;j++)k.orb('토핑',j%2?trim:'#da922e',9,7,14,-39+j*15,100,6)
 }),
 piece(177065009,'굿즈 쇼케이스',1600,540,2220,'e63625','fff4db',k=>{
   const {print,frame}=k
   shelves(k,3,25,78,[[32,121,173,150],[32,87,173,117],[32,53,172,83]])
   frame(100,20,12,0,90,-43,[1,1,190,49])
   print([23,152,177,196],99,20,0,14,50)
 }),
 piece(175262687,'3분할 체크인 데스크',3900,820,2060,'f2f1ec','e2dfd8',k=>{
   const {box,print,cabinet,white}=k
   for(const x of [-33,0,33]){
    cabinet(42,83,32.6,x)
    box('안내패',white,10,7,4,x,49,14,.5)
    print([93,108,117,114],9,6,x,49,16)
   }
   box('로고 벽','#77787a',99,58,6,0,71,-46)
   print([72,81,126,81,126,97,72,97],45,27,6,79,-43)
 }),
 piece(175262624,'일러스트 카운터',1550,700,1080,'f5b9cc','f7c6d5',k=>{
   const {frame,cabinet,sides}=k
   cabinet(78,90)
   for(const j of sides){
    frame(47,71,2,j*24,41,46,j<0?[32,116,103,115,102,180,39,180]:[106,115,173,116,167,182,105,180])
    frame(19,17,3,j*19,90,14,j<0?[123,86,144,108]:[151,86,174,108])
   }
 }),
 piece(177040010,'ㄱ자형 리셉션',2450,1260,1190,'771f38','f0d0b2',k=>{
   const {box,print,frame,cabinet,base,trim}=k
   cabinet(87,48,95)
   box('측면 카운터',base,21,87,63,-37,43.5,54,3)
   box('측면 상판',trim,23,3,65,-37,88.5,54,1)
   print([65,127,127,127,126,156,65,156],43,64,3,45,24)
   frame(14,17,3,5,99,0,[98,101,109,117])
 }),
 piece(176068531,'향수 테스트 바',2450,680,1140,'bd905f','2d241e',k=>{
   const {box,drum,print,cabinet,dark,white}=k
   cabinet(76,88)
   print([46,157,197,119,195,178,48,199],91,66,0,40,44)
   box('테스터 받침',white,90,4,48,0,81,0,1)
   for(let j=0;j<12;j++){
    const x=-40+7.3*j
    box('향수병','#dcb976',4,11,14,x,88.5,0,.7)
    drum('마개',dark,3,4,9,x,96,0)
   }
 }),
 piece(175087459,'스톤 리셉션',3200,770,1110,'ccc2ab','393637',k=>{
   const {print,frame,cabinet,sides}=k
   cabinet(89,93)
   print([3,132,197,131,198,182,2,180],98,79,0,46,46.5)
   for(const s of sides)frame(16,12,5,28*s,98,4,[31,107,53,117])
 }),
 piece(172425387,'블루 체험 카운터',2120,780,1250,'27549c','f3fafb',k=>{
   const {print,frame,cabinet,displays}=k
   cabinet(70,92)
   print([1,104,199,104,194,185,2,186],97,63,0,37,46)
   for(let j=0;j<2;j++)frame(21,21,10,-34+j*23,83,-18,j?[30,64,57,94]:[2,64,30,94])
   displays(6,73,10,18)
 }),
 piece(175047801,'로고 큐브 안내대',740,690,1070,'f8f7f1','f6f5f0',k=>{
   const {print,cabinet}=k
   cabinet(97,94)
   print([66,66,190,92,190,159,66,126],92,41,0,72,47)
 }),
 piece(175810615,'오픈 접수 창구',3900,850,2480,'a57950','f8f5ee',k=>{
   const {box,orb,print,cabinet,base,trim}=k
   cabinet(41,91,57,14)
   box('좌측 벽',base,24,96,98,-38,48,0)
   for(const s of [-12,40])box('창틀',base,9,38,96,s,58,0)
   box('간판',base,95,28,96,-2,85,0)
   print([92,78,136,82,136,96,92,94],29,19,17,85,48)
   for(let j=0;j<14;j++)orb('물결 처마',trim,7,9,95,j*6.8-46,96,1)
 }),
 piece(175380205,'라운드 상판 안내대',1730,690,1050,'eed378','f6d61b',k=>{
   const {box,print,frame,cabinet,trim}=k
   cabinet(81,77,90)
   box('곡선 상판',trim,104,5,100,0,85,0,2.4)
   print([36,108,144,119,144,188,36,162],86,70,0,43,38.5)
   frame(12,12,6,23,94,9,[124,83,141,100])
 }),
 piece(175380063,'코발트 체험 데스크',1820,790,1110,'09218a','ecefff',k=>{
   const {print,frame,cabinet}=k
   cabinet(80,92)
   print([29,117,164,117,161,196,30,198],97,74,0,43,46)
   for(const s of [-1,0,1])frame(22,12,3,s*27,90,1,[62,98,104,110])
 }),
 piece(175262946,'행사 안내 입간판',920,430,1320,'f2f2eb','50514b',k=>{
   sign(k,[64,91,134,92,133,181,65,178],'stand',8)
 }),
 piece(175262918,'웰컴 플로어 사인',690,520,910,'cfc7bc','282627',k=>{
   sign(k,[46,80,156,81,147,144,54,146],'stand',7)
 }),
 piece(175262910,'계단 벽면 사인',2180,140,880,'b72623','811b17',k=>{
   sign(k,[43,96,132,69,126,117,55,169],'wall')
 }),
 piece(175262904,'로고 라이트박스',1820,160,640,'d22920','272220',k=>{
   sign(k,[23,64,177,131],'wall')
 }),
 piece(175262642,'천장 행잉 사인',1560,170,740,'d88fa4','8d4f66',k=>{
   sign(k,[47,106,102,63,102,81,48,117],'hang',55)
 }),
 piece(175262615,'우드 타이포 사인',810,370,1180,'d4b87d','734232',k=>{
   sign(k,[39,75,149,76,146,175,41,174],'block')
 }),
 piece(177039986,'테이블 메뉴 스탠드',240,180,340,'e1ded6','fffffa',k=>{
   const {box,print,sides,base,trim,steel}=k
   box('접지판',base,98,3,100,0,1.5,0)
   const plate=box('경사 프레임',trim,99,100,5,0,50,6)
   plate.rotation.x=-.35
   const art=print([55,34,129,32,166,138,101,162],90,92,0,51,8.6)
   if(art)art.rotation.x=-.35
   for(const s of sides)box('지지대',steel,3,63,4,39*s,31,-26).rotation.x=.56
 }),
 piece(177039972,'세로 지주형 디스플레이',750,510,1480,'22252a','161b1c',k=>{
   sign(k,[46,68,153,70,149,126,44,124],'screen',62)
 }),
 piece(177039845,'단일 기둥 안내판',640,450,1580,'faf8f0','28292e',k=>{
   sign(k,[57,52,145,54,145,156,55,156],'pole',45)
 }),
 piece(177039816,'4분할 포스터 월',1120,160,1560,'852029','f8eee4',k=>{
   const {box,frame,trim}=k
   box('설치판',trim,100,100,75,0,50,-10)
   for(let j=0;j<4;j++){
    const u=45+j%2*57,v=36+Math.floor(j/2)*65
    frame(49,49,18,j%2?25:-25,j>1?25:75,38,[u,v,u+55,v+63])
   }
 }),
 piece(175263006,'플라워 심벌 월',1960,520,2350,'222324','e7e6de',k=>{
   const {box,orb,print,sides,base,trim,dark}=k
   box('포토월',base,100,100,24,0,50,-18)
   print([32,5,185,197],99,99,0,50,-6)
   for(const s of sides)box('받침',dark,13,2,100,s*38,1,0)
   for(let j=0;j<32;j++){
    const x=32*Math.sin(j*Math.PI/16),y=57+21*Math.cos(j*Math.PI/16)
    orb('꽃잎',j%3?trim:'#afcfbb',3,2.6,7,x,y,-1)
   }
 }),
 piece(175262986,'리본 포토부스',1530,1200,2190,'eae5d7','745e46',k=>{
   const {box,drum,print,frame,sides,base,dark,white}=k
   box('후면 벽',base,100,84,5,0,42,-47)
   for(const s of sides)box('측벽',base,4,84,96,48*s,42,0)
   box('바닥',dark,98,2,96,0,1,0)
   box('천장',base,100,3,95,0,83,0)
   box('조작부',base,36,67,37,-32,35,31)
   print([38,78,82,80,82,181,40,181],35,63,-32,35,49.5)
   for(let j=0;j<12;j++)drum('커튼',j%2?white:'#cdc6df',4,49,8,-9+j*4,47,37)
   frame(100,10,6,0,77,47,[41,60,157,60,157,73,41,73])
   frame(64,14,5,0,92,42,[62,20,144,39])
   box('지지대',base,6,10,4,0,85,42)
 }),
 piece(175262965,'클래식 기둥 게이트',2230,680,2350,'eeeae1','427052',k=>{
   const {box,drum,frame,sides,base,white}=k
   for(const s of sides){
    drum('기둥',base,17,79,65,s*40,46,0)
    for(let j=0;j<12;j++)drum('세로 몰딩',white,2,76,7,s*40+8*Math.sin(j*.524),46,31*Math.cos(j*.524))
    for(const y of [4,83])box('기둥 주두',base,22,6,98,s*40,y,0,1)
   }
   box('헤더',base,107,8,92,0,90,0)
   frame(59,12,10,0,98,34,[65,9,136,32])
 }),
 piece(175262912,'레드 네온 부스',2600,1700,2430,'9c1018','431012',k=>{
   const {box,print,sides,base,trim}=k
   box('등판',base,100,100,4,0,50,-48)
   print([21,36,176,146],96,91,0,53,-46)
   for(const s of sides)box('측벽',base,3,100,96,48.5*s,50,2)
   box('상부',trim,100,4,100,0,98,0)
   box('벤치','#ef5b72',30,13,30,0,6.5,-28,1)
   print([78,141,109,155],29,11,0,6.5,-13)
 }),
 piece(175262881,'커튼 촬영 부스',1560,1280,2200,'e9ebee','b6b7cb',k=>{
   const {box,drum,frame,sides,base,trim,dark}=k
   box('뒷판',dark,100,100,4,0,50,-48)
   box('덮개',base,100,4,100,0,98,0)
   for(const s of sides){
    box('측판',base,4,100,99,s*48,50,0)
    box('전면 기둥',base,22,99,6,s*39,49.5,47)
   }
   for(let j=0;j<16;j++)drum('커튼 주름',j%2?trim:'#dce1f4',3.6,65,6,-26+j*3.45,65,42)
   frame(22,14,6,-38,98,50,[41,35,73,55])
 }),
 piece(175262676,'볼록 거울 월',2560,500,2100,'9a9690','c0c1c4',k=>{
   const {box,orb,print,sides,base,steel,dark}=k
   box('미러 월',base,100,100,15,0,50,-32)
   for(const s of sides)box('베이스',dark,17,3,100,s*35,1.5,0)
   for(const [x,y,r] of [[-24,76,24],[27,81,35],[0,68,21],[-27,41,34],[4,25,23],[-20,14,20]]){
    orb('돔 거울',steel,r,r*1.15,r*3.1,x,y,-23)
   }
   print([113,102,162,115],31,11,22,49,-24.5)
 }),
 piece(175262673,'그라데이션 포토 벤치',2450,510,1140,'e64185','312432',k=>{
   const {box,print,sides,base,trim,dark}=k
   box('등판',base,100,78,12,0,61,-40)
   print([1,25,197,50,196,159,1,119],100,77,0,61,-34)
   box('좌판',trim,100,6,98,0,22,1,1)
   for(const s of sides)box('하부 다리',dark,4,21,80,s*39,10,0)
 }),
 piece(175262604,'필름 프레임',1340,510,2150,'5a98ce','202536',k=>{
   const {box,sides,white}=k
   sign(k,[60,61,141,63,141,174,60,171],'stand',5)
   for(const s of sides)for(let j=0;j<23;j++)box('필름 홀',white,3.5,1.8,1,s*47,8+4*j,7)
 }),
 piece(175262590,'삼각 통과 조형물',2790,480,1850,'262529','404047',k=>{
   const {print,outline,base}=k
   outline('통과 프레임',base,[-50,0,-35,0,0,56,35,0,50,0,0,100],98,0)
   const lettering=print([41,151,94,79,102,87,48,159],76,10,-14.4,50,49)
   if(lettering)lettering.rotation.z=1.11
 }),
 piece(175262583,'디저트 캐릭터 스탠드',1160,460,1060,'b57045','f8f0df',k=>{
   const {box,cutout,steel,trim}=k
   box('받침',trim,76,3,90,-6,1.5,0)
   box('세로 보강대',steel,3,49,4,-14,26,-7)
   cutout([26,164,42,156,59,149,75,150,89,158,95,176,103,181,133,180,156,185,178,195,197,213,202,234,192,244,183,257,175,266,155,266,144,259,125,252,114,251,103,258,90,255,80,238,69,228,65,210,62,195,53,186,29,181],70,61,6,-16,34,2)
   k.drum('원형 베이스',steel,24,2,52,31,1,18)
   k.drum('지주',steel,1.3,63,3,31,33,15)
   cutout([177,133,185,113,209,102,224,105,235,98,251,102,261,110,266,123,261,131,269,145,264,161,269,179,253,204,238,216,217,278,209,260,202,220,191,211,182,191,176,173,180,154],36,89,5,31,56,21)
 }),
 piece(175262982,'추첨 트로피',810,540,1000,'dca843','7fb348',k=>{
   const {print}=k
   const logo=print([74,108,105,108,104,116,74,115],23,5,-1,54,24,1.02)
   if(logo)logo.rotation.x=-.39
 },true),
 piece(175262968,'터치 키오스크',620,520,1660,'ebece2','e9dc8e',k=>{
   const {print}=k
   print([79,113,133,111,131,186,80,194],87,44,0,27,43.5)
   const screen=print([90,72,111,71,114,95,94,96],38,22,0,k.joint*50+50+14.1*Math.sin(k.tilt),25+14.1*Math.cos(k.tilt))
   if(screen)screen.rotation.x=-k.tilt
 },true),
 piece(175262932,'아치형 향수 바',1460,580,2340,'c7b9a9','594439',k=>{
   const {print}=k
   print([53,121,98,122,98,179,54,179],43,24,-23,18,47.4)
   print([101,122,178,122,177,182,102,181],43,24,23,18,47.4)
 },true),
 piece(175262906,'라면 조리 체험대',3120,810,2270,'c2141b','f5f4ec',k=>{
   const {box,print,cabinet,base,dark}=k
   cabinet(38,90)
   box('레시피 월',base,100,59,6,0,70,-45)
   print([39,39,149,53,148,107,41,122],90,49,0,71,-42)
   for(let j=0;j<5;j++){
    const x=18*(j-2)
    box('조리기',dark,10,14,31,x,48,4,1)
    box('조작부',dark,10,9,9,x,57,-7,1)
    print([81,97,89,105],8,7,x,57,-2.5)
   }
   print([21,166,57,156,57,170,21,180],25,7,-33,30,45)
 }),
 piece(175262882,'경품 룰렛',1010,570,2010,'ece8e1','aebacd',k=>{
   const {box,drum,print,frame,sides,base,trim,steel,white}=k
   box('테이블',base,100,3,100,0,42,0,1)
   for(const s of sides)for(const u of sides)drum('다리',white,4,41,7,s*42,21,u*42)
   box('휠 지주',trim,7,41,9,0,63,-20)
   const wheel=drum('회전판',trim,83,12,41.7,0,73,0)
   wheel.rotation.x=Math.PI/2
   print([77,46,143,43,147,103,75,100],80,40,0,73,6,0,true)
   drum('포인터',steel,5,7,5,0,95,2)
   frame(83,8,8,0,48,10,[77,105,148,115])
 }),
 piece(175262652,'메시지 참여대',1580,740,2130,'eda6be','f6d1db',k=>{
   const {frame,cabinet,displays,sides}=k
   cabinet(36,86)
   frame(97,62,4,0,69,-44,[73,38,148,32,149,128,72,116])
   for(const s of sides)frame(43,29,2,23*s,20,44,s<0?[47,129,79,134,79,183,48,175]:[83,135,118,140,118,192,83,182])
   displays(5,39,7,10)
 }),
 piece(175262650,'핑크 하우스 부스',1750,1730,2350,'efc0d3','4b4747',k=>{
   const {box,frame,sides,base,trim}=k
   for(const s of sides)box('측벽',base,4,100,98,s*48,50,0)
   box('촬영벽',base,95,98,4,0,50,-47)
   box('바닥',trim,98,2,97,0,1,0)
   box('전면 벽',base,55,86,6,-22,43,46)
   box('천장',base,100,5,100,0,97.5,0)
   frame(99,14,8,0,92,46,[43,59,124,46,124,67,43,73])
   frame(37,39,8,-22,58,48,[47,85,82,82,82,145,47,145])
   box('문짝',base,39,85,3,45,42,66,1).rotation.y=1.3
 }),
 piece(175262575,'케이크 이벤트 월',2850,650,2130,'ecdac7','995452',k=>{
   const {box,drum,orb,print,base,trim,dark}=k
   box('벽체',base,100,89,17,0,45,-38)
   print([17,79,181,78,181,164,18,166],99,72,0,48,-29.5)
   for(let j=0;j<5;j++)orb('딸기',trim,11,14,42,-38+j*19,92,-33)
   for(let j=0;j<4;j++){
    const x=10*j-16
    drum('기둥',dark,2,42,10,x,21,37)
    drum('베이스',dark,10,2,24,x,1,37)
   }
 }),
 piece(177039817,'홀리데이 안내 부스',1740,730,1710,'79312f','f9e9db',k=>{
   const {print,frame,cabinet,displays}=k
   cabinet(55,90)
   print([39,114,177,114,169,184,43,186],95,46,0,30,45)
   frame(70,42,5,0,78,-42,[62,68,149,68,149,107,61,106])
   displays(5,58,8,21)
 }),
 piece(176949075,'대형 캡슐 전시대',1370,650,1960,'68abbf','88bbd1',k=>{
   const {box,drum,print,frame,sides,base,trim,steel,white}=k
   box('공통 받침',white,100,4,97,0,2,0,1)
   for(const s of sides){
    const x=s*26
    drum('다리',white,16,8,29,x,7,0)
    for(let j=0;j<4;j++)drum('원통 단',s===1?base:trim,41,16,85,x,19+j*16.6,0)
    for(let j=0;j<4;j++)print([112,68+j*26,157,86+j*26],31,12,x,69-j*16.6,43,1.69)
    drum('사인 기둥',steel,2,13,5,x,82,0)
    frame(36,11,6,x,94,0,s<0?[51,40,76,51]:[129,30,155,42])
   }
 }),
 piece(175262998,'액세서리 선반',1750,480,1810,'d4d6d8','e0e2df',k=>{
   const {frame}=k
   shelves(k,5,18,86,[[11,147,189,161],[11,119,189,135],[11,101,189,115],[11,79,189,96],[11,59,189,74]])
   frame(100,11,12,0,94,-43,[2,11,198,21])
 }),
 piece(175262902,'레시피 카드 랙',1120,490,1550,'cc1a19','d41414',k=>{
   const {frame}=k
   shelves(k,2,13,85,[[21,142,197,115,199,153,34,192],[24,38,155,51,172,106,30,105]])
   frame(99,11,6,0,91,-44,[3,2,195,29])
 }),
 piece(175262690,'스티커 디스플레이 보드',360,190,440,'e9e5db','f8f7f2',k=>{
   sign(k,[9,19,126,44,103,154,3,122],'stand',8)
 }),
 piece(175262613,'미니 캡슐 머신',810,480,1220,'e6e1d9','b8b3ac',k=>{
   const {box,drum,print,sides,base,trim,dark}=k
   for(const s of sides)for(let j=0;j<2;j++){
    const x=s*24,y=j*49+25
    box('캡슐 기기',base,47,48,98,x,y,0,2.4)
    const u=s<0?70:102,v=j?81:128
    print([u,v,u+26,v-2,u+29,v+18,u+3,v+20],40,21,x,y+11,49)
    box('배출구',dark,21,9,8,x+6,y-15,48,1)
    const knob=drum('회전 손잡이',trim,14,13,10,x-7,y-5,50)
    knob.rotation.x=Math.PI/2
   }
 }),
 piece(175262602,'스포츠 더플백',380,160,240,'262526','131417',k=>{
   const {box,print,sides,base,trim,steel}=k
   box('가방',base,99,66,89,0,33,0,13)
   for(const s of sides){
    box('배색 파이핑',steel,2,63,91,s*34,33,0,1)
    box('포켓',trim,15,48,78,s*43,26,5,6)
    for(let j=0;j<2;j++)box('손잡이 끈',base,4,43,6,24*s,76,j?23:-23,2)
    box('핸들',base,51,7,6,0,96,23*s,2)
   }
   print([107,143,158,134,159,161,110,170],47,39,0,32,44.6)
 }),
 piece(177065079,'별 모양 포토 굿즈',370,130,340,'ebcb92','e2c489',k=>{
   const {box,print,cutout,base,white}=k
   box('타원 받침',base,98,12,100,0,6,0,5)
   print([23,157,177,159,175,179,22,173],89,9,0,6,50)
   box('사선 지지대',white,5,62,14,8,36,-3).rotation.z=-.49
   cutout([112,109,133,91,136,58,146,56,171,66,209,58,219,62,212,90,222,117,217,126,195,122,189,141,181,146,154,130,115,123],47,42,7,11,74,3)
   cutout([6,152,12,138,46,128,50,110,65,109,78,124,99,133,108,148,102,177,110,209,100,228,14,228,8,196,16,165],42,53,7,-28,37,7)
 }),
 piece(177065076,'굿즈 패키지 스탠드',450,230,530,'f4efdb','db301d',k=>{
   const {box,cutout,trim,base}=k
   box('아크릴 받침',base,92,4,92,0,2,0,2)
   for(const s of k.sides)box('끼움 고정부',trim,5,14,12,s*31,9,0)
   cutout([7,113,16,76,31,58,41,63,78,45,115,44,140,52,155,44,160,51,147,60,174,83,157,96,168,110,163,128,152,133,172,134,172,198,157,199,161,213,9,213,12,195,24,177,19,145],99,92,6,0,53,5)
 }),
 piece(177040207,'굿즈 월 선반',1370,420,1750,'c2beaa','8f674b',k=>{
   const {box,print,frame,ledge,base}=k
   box('전시 벽',base,100,100,9,0,50,-44)
   print([28,29,177,26,175,70,30,72],80,22,0,73,-39)
   ledge(90,33,4,95)
   for(let j=0;j<4;j++){
    const u=28+30*j
    frame(20,18,4,-34+j*22,43,10,[u,91+j*2,u+28,92+j*2,u+27,132+j*3,u,126+j*3])
   }
 }),
 piece(177040131,'의류 행거 월',2300,750,2000,'ae8a55','b5bac0',k=>{
   const {box,print,sides,base,steel}=k
   box('배면',base,100,100,8,0,50,-45)
   box('레일',steel,98,2,4,0,80,6,1)
   for(const s of sides)box('브래킷',steel,2,2,52,47*s,80,-17)
   for(let j=0;j<10;j++){
    const x=j*9.4-42
    box('옷걸이',steel,1,8,3,x,77,7)
    const cloth=box('의류',['#659acc','#d4e6fa','#262938','#bf3934'][j%4],8,45,53,x,51,11,2)
    cloth.rotation.z=.04*j-.2
    const u=12+16*j
    print([u,85,u+13,137],6,31,x,52,38)
   }
 }),
 piece(177039854,'캐릭터 굿즈 랙',1030,490,1360,'f1efe8','d9cec1',k=>{
   shelves(k,3,9,98,[[9,133,142,198],[14,86,187,122],[21,48,138,86]])
 }),
 piece(175262658,'채널 간판',3270,360,740,'343235','15171b',k=>{
   sign(k,[1,64,198,62,198,119,1,119],'wall')
 }),
 piece(175262621,'블랙 쇼윈도 입구',4900,1380,3410,'242830','5c6268',k=>{
   const {box,frame,sides,base,trim}=k
   for(const s of sides){
    box('기둥',base,6,100,95,s*47,50,0)
    box('세로 몰딩',trim,1.3,99,1,s*45,50,48)
   }
   frame(91,16,94,0,92,0,[37,14,146,14,146,38,37,38])
   for(let j=0;j<2;j++)frame(13,55,8,-36+j*14,29,42,j?[26,79,51,79,50,141,26,140]:[1,77,14,77,14,142,1,142])
   box('하부 문턱',trim,100,2,99,0,1,0)
 }),
 piece(175262587,'블루 루버 입구',5000,1650,3180,'191630','2621a3',k=>{
   const {box,print,sides,base,trim}=k
   for(const s of sides)box('기둥',base,14,100,100,43*s,50,0)
   box('캐노피',base,100,24,100,0,88,0)
   print([1,4,197,5,197,55,1,55],100,24,0,88,50)
   for(let j=0;j<8;j++)box('루버',trim,100,1.1,6,0,77+j*3,51)
 }),
 piece(177048173,'클래식 몰딩 포털',3440,1120,2780,'e7dfcd','f7f3ed',k=>{
   const {box,drum,print,sides,base,trim,white}=k
   for(const s of sides){
    box('측면',base,14,96,98,43*s,48,0)
    drum('원주',white,13,81,43,s*36,46,34)
    for(const y of [8,82])box('주두',base,16,9,51,s*36,y,34,.6)
    for(const y of [13,77])drum('링',trim,15,4,46,s*36,y,34)
   }
   box('상인방',base,100,13,100,0,92,0)
   print([29,68,181,68,182,75,30,76],99,9,0,93,50)
   box('처마',trim,104,3,110,0,99,0)
 }),
 piece(177040095,'입장 안내 더블 사인',960,580,1500,'7c26af','251930',k=>{
   const {box,frame,sides,dark}=k
   for(const s of sides){
    const x=s*26
    box('베이스',dark,42,2,98,x,1,0)
    box('기둥',dark,3,60,6,x,31,0)
    frame(47,56,10,x,72,1,s<0?[77,140,111,144,105,180,69,176]:[132,133,169,134,171,172,131,170])
   }
 }),
 piece(177040017,'필로티형 옥외 전광판',5980,1400,3280,'242325','494647',k=>{
   const {box,frame,sides,base,trim,steel}=k
   frame(100,64,26,0,68,28,[43,61,150,59,154,99,40,100])
   for(const s of sides){
    box('기둥',base,5,98,14,s*42,49,2)
    box('독립 기초',trim,12,5,99,s*42,2.5,0)
   }
   for(const y of [44,69,93])box('후면 보강재',steel,96,3,6,0,y,11)
 }),
 piece(177039786,'코너 현수막',3110,300,5390,'743a46','393235',k=>{
   sign(k,[68,37,132,64,146,175,66,167],'wall')
 }),
 piece(176890220,'핑크 대형 포털',5600,1120,5400,'efcad7','bfb5b5',k=>{
   const {box,print,frame,sides,base,steel}=k
   for(const s of sides)box('벽체',base,18,37,100,s*41,18,0)
   box('처마',base,100,6,99,0,35,0)
   frame(61,62,18,0,69,10,[55,1,131,1,131,93,55,92])
   print([82,94,118,102],29,4,0,35,49.5)
   for(const s of sides)box('간판 기둥',steel,2,65,5,s*25,67,-2)
 }),
 piece(176068951,'옐로 월 배너',2900,240,4930,'f1bf42','212223',k=>{
   sign(k,[61,16,135,66,136,195,59,197],'wall')
 }),
 piece(175964205,'목재 오두막 입면',4360,1890,2860,'684128','57351f',k=>{
   const {box,print,outline,sides,base,trim}=k
   for(const s of sides){
    box('측벽',base,5,63,95,s*47,32,0)
    box('정면',base,33,62,5,s*32,31,47)
    print(s<0?[40,119,68,120,68,159,40,160]:[137,119,162,119,162,158,138,158],32,59,s*32,31,49.5)
   }
   box('뒷벽',base,99,63,5,0,32,-46)
   outline('박공',base,[-49,62,0,98,49,62],94,0)
   for(const s of sides)box('경사 지붕',trim,65,4,111,s*25,80,0).rotation.z=-s*.625
   box('적색 출입문','#9c251e',32,63,4,0,31,44)
   print([86,119,123,119,122,163,86,163],31,62,0,31,46)
 }),
 piece(175262890,'레드 빌보드',4870,290,4050,'9d161a','3e2824',k=>{
   sign(k,[34,51,183,17,198,174,28,165],'wall')
 }),
 piece(175262655,'핑크 와이드 배너',5790,270,3130,'bb3572','50434e',k=>{
   sign(k,[22,38,182,39,173,127,17,126],'wall')
 }),
 piece(175380112,'이동식 샘플링 카트',1870,920,1700,'f4d815','1e1b1c',k=>{
   const {box,drum,print,sides,base,dark,white}=k
   box('본체',base,89,36,66,0,33,0,.85)
   print([30,113,174,113,170,149,30,149],86,25,0,37,33)
   box('상판 띠',base,99,1.2,83,0,50.4,0,.4)
   box('섀시',dark,83,4,61,0,15,0,1)
   for(const x of [-21,21]){
     box('수납문',base,41.7,31,1.5,x,32,-33,.6)
     box('손잡이',k.steel,7,.8,2,.3*x,43,-34,.3)
   }
   box('상판',white,100,5,84,0,53,0,1)
   box('진열함',white,74,10,53,0,60,0,1)
   box('상단 테두리',white,74.5,1,54,0,65.5,0,.4)
   for(let j=0;j<7;j++)box('테스터',j%2?base:white,7,1.2,14,(j-3)*9,66.6,2,.42)
   for(const s of sides){
    box('상부 지주',white,2,36,3,s*39,74,-18)
    const x=s*34,y=18
    drum('차축',dark,3,83,3,x,y,0).rotation.x=Math.PI/2
    for(const j of sides){
     const z=j*40
     k.rim('타이어',dark,14.9,3.1,x,y,z)
     k.rim('도장 림',base,12.9,1.6,x,y,z)
     for(let n=0;n<4;n++)box('휠 스포크',base,26,1.5,2.5,x,y,z,.6).rotation.z=n*.7854
     drum('허브',base,8,7,8,x,y,z).rotation.x=Math.PI/2
     drum('허브 볼트',k.steel,2,7.8,2,x,y,z).rotation.x=Math.PI/2
    }
   }
   box('상부 간판',base,61,14,8,0,91,-18,4)
   print([49,25,149,41],53,9.7,0,91,-14)
   box('간판 지지대',white,80,2,4,0,91,-22)
 }),
 piece(175049742,'화장품 파노라마 광고',5760,310,2940,'f6f6f6','5a5754',k=>{
   sign(k,[2,21,199,19,199,114,2,117],'wall')
 }),
 piece(175047669,'광장 LED 스크린',3660,360,2820,'441417','191715',k=>{
   sign(k,[1,31,198,30,197,197,1,198],'wall')
 }),
 piece(175047752,'세로형 미디어 타워',2150,350,5700,'5963a1','2d3547',k=>{
   sign(k,[61,9,128,17,136,192,61,200],'wall')
 }),
 piece(175047847,'외벽 대형 광고 프레임',2600,420,5000,'e1dbca','827967',k=>{
   sign(k,[75,3,154,23,165,174,75,176],'wall')
 }),
 piece(175049351,'뷰티 쇼윈도 라이트박스',2690,410,2750,'ae5a8c','e9a7ba',k=>{
   const {frame}=k
   frame(100,77,92,0,38.5,0,[65,57,179,78,179,185,54,199])
   frame(100,21,96,0,89,0,[23,1,197,61,196,81,19,32])
 }),
 piece(174978669,'출입구 상단 광고판',4600,300,2660,'e7dce9','393338',k=>{
   sign(k,[22,49,162,57,172,129,18,129],'wall')
 }),
 piece(175047753,'광장 독립형 광고월',4390,890,2010,'8cc681','343b38',k=>{
   const {box,frame,trim,steel}=k
   frame(100,96,23,0,52,33,[32,81,165,79,169,131,32,135])
   for(const s of [-42,-14,14,42]){
    box('바닥 고정판',trim,13,4,99,s,2,0)
    box('후면 수직재',steel,2,92,4,s,48,18)
    box('사선 버팀대',steel,2,89,4,s,36,-11).rotation.x=.71
   }
 }),
]
export const byPost=new Map(editions.map(e=>[e.post,e]))
export function edition(i:Item,post:number){
 return !i.form&&!i.crop&&!i.round?byPost.get(post):undefined
}
