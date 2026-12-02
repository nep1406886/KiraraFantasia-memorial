import {buildChamber} from './room-craft.js';
// Original slot geometry is the reference for migrating older castle saves.
// All coordinates describe feet on one-way surfaces; no decorative wall collides.
export const DISTRICTS = [
  {id:'rose',name:'蔷薇外城',seal:'roseSeal',sealName:'蔷薇纹章',biome:'forest',map:[-5,-2],background:'scene_village.webp',enemies:['wolf','shell','bomber','fairy'],names:['蔷薇迎风道','花冠双层庭','缠枝望楼','花窗空中廊','香草旧宝库','蔷薇守誓庭']},
  {id:'script',name:'回声书城',seal:'scriptSeal',sealName:'回声纹章',biome:'ruins',map:[0,-6],background:'scene_library.webp',enemies:['guard','mage','rabbit','healer'],names:['书城前廊','千页阅览厅','回声书塔','悬页藏书廊','禁书回廊','誓言抄写室']},
  {id:'clock',name:'巨钟机城',seal:'clockSeal',sealName:'时钟纹章',biome:'ruins',map:[5,-5],background:'scene_forge.webp',enemies:['hammer','lancer','sniper','fairy'],names:['发条参道','双摆机巧厅','天钟升降井','齿轮连桥','失落工匠库','巨钟心室']},
  {id:'tide',name:'地底潮城',seal:'tideSeal',sealName:'潮汐纹章',biome:'water',map:[0,5],background:'scene_sea.webp',enemies:['shell','burrow','bomber','healer'],names:['虹贝水廊','潮镜列柱厅','深潮逆流井','蓝珊瑚长渠','沉眠许愿库','潮汐封印庭']},
  {id:'moon',name:'月光城垣',seal:'moonSeal',sealName:'月白纹章',biome:'astral',map:[8,2],background:'scene_field.webp',enemies:['wolf','rabbit','sniper','fairy'],names:['月白巡城道','银翼连廊','云端观月塔','彗星屋顶路','星灯瞭望库','月影誓约台']},
  {id:'crown',name:'星冕圣堂',seal:'crownSeal',sealName:'星冕纹章',biome:'astral',map:[11,-3],background:'scene_study.webp',enemies:['sentinel','hammer','mage','healer'],names:['星冕朝圣道','花玻璃礼拜厅','七星祈愿塔','圣歌飞廊','天穹遗物库','星冕祈愿殿']},
];
const platform=(r,x,y,w=320)=>{const p={x,y,w};r.platforms.push(p);return p;};
const at=(p,offset=.5)=>[p.x+p.w*offset,p.y];
function flight(r,x,y,count,dx=260){let last;for(let i=0;i<count;i++)last=platform(r,x+i*dx,y-(i+1)*130);return last;}
// Each floor plan specifies the stair foot and horizontal stride, and the
// position of the cut in the floor above. Rest points and door slots stay fixed.
const passages = {
  rose:   [[.10,245,.43],[.80,-235,.50],[.19,245,.55],[.85,-250,.46]],
  script: [[.17,175,.56],[.48,-175,.44],[.23,175,.50],[.52,175,.54]],
  clock:  [[.22,255,.52],[.73,-255,.48],[.22,255,.52],[.73,-255,.48]],
  tide:   [[.08,270,.46],[.40,270,.56],[.83,-230,.49],[.52,-245,.43]],
  moon:   [[.68,-305,.43],[.19,305,.55],[.77,-305,.51],[.12,305,.47]],
  crown:  [[.12,230,.46],[.79,-230,.54],[.38,190,.49],[.64,-190,.51]],
};
const towerLanes = {
  rose:[260,580,900,1220,1540,1220,900,580],
  script:[440,610,785,960,750,545,325,170],
  clock:[510,785,1060,1335,1510,1260,1010,760],
  tide:[180,395,640,880,1110,900,675,410],
  moon:[300,645,990,1335,1680,1360,1010,660],
  crown:[480,690,900,1110,1340,1080,840,600],
};
function floors(r,count){
  for(let level=0;level<count;level++){
    const y=r.ground-level*520;
    const [foot,stride,opening]=passages[r.district][level];
    flight(r,Math.round(r.width*foot),y,4,stride);
    // Both long galleries retain the same patrol slots and loot indices.
    const gapLimit=r.layout==='vault' && level===count-1 ? r.width*.55-190 : r.width-1610;
    const gapX=Math.max(1480,Math.min(gapLimit,Math.round(r.width*opening)));
    platform(r,260,y-520,gapX-260);platform(r,gapX+140,y-520,r.width-gapX-400);
  }
}
function geometry(r,kind){
  const g=r.ground;
  if(kind==='entry'){
    flight(r,360,g,5);platform(r,1640,g-650,1360);platform(r,3120,g-650,1500);
    flight(r,5100,g,4,-260);
    const high=flight(r,2240,g-650,4);platform(r,high.x,high.y,950);
    r.ports={in:[90,g],hall:[4450,g-650],gallery:[high.x+700,high.y],shortcut:[700,g]};
    r.rest={x:320,y:g,name:r.districtName+'之灯'};
  }else if(kind==='hall'){
    floors(r,4);r.ports={in:[90,g],out:[r.width-480,g-2080]};
  }else if(kind==='tower'){
    for(let i=0;i<27;i++){
      const phase=i%8;
      platform(r,towerLanes[r.district][phase],g-(i+1)*130,phase===4?440:320);
    }
    r.ports={in:[90,g],out:at(r.platforms[26]),side:at(r.platforms[12],.75)};
    r.platforms.push({x:780,y:g-260,w:190,moving:true,rangeX:0,rangeY:130,speed:.6,phase:0});
  }else if(kind==='gallery'){
    flight(r,320,g,7);platform(r,2100,g-910,1100);platform(r,3300,g-1040,1100);platform(r,4500,g-910,1200);
    flight(r,3500,g-1040,3);platform(r,4300,g-1430,1050);
    r.ports={in:[90,g],out:[5480,g-910]};
  }else if(kind==='vault'){
    floors(r,3);r.ports={in:[90,g],out:[r.width-480,g-1560],cross:[450,g-1560]};
    r.treasure={x:r.width*.55,y:g-1560,name:r.districtName+'的遗珍',kind:'boon',score:900};
  }else{
    flight(r,340,g,9);platform(r,2420,g-1170,940);
    r.ports={in:[90,g],shortcut:[3260,g-1170]};
    r.seal={x:2800,y:g-1170,flag:r.sealFlag,name:r.sealName,guardians:[]};
    r.switch={x:3040,y:g-1170,flag:r.district+'Return',name:r.districtName+'归途绞盘'};
  }
}
const kinds=['entry','hall','tower','gallery','vault','sanctum'];
const sizes=[[5600,1820],[4200,2800],[2200,4080],[6100,2200],[3400,2420],[3600,1700]];
const offsets=[[0,1],[1,1],[2,1],[0,0],[1,0],[2,0]];
export const CASTLE_ROOMS=[];
for(const d of DISTRICTS)for(let i=0;i<kinds.length;i++){
  const kind=kinds[i],[width,height]=sizes[i];
  const r={id:d.id+'-'+kind,name:d.names[i],district:d.id,districtName:d.name,sealFlag:d.seal,sealName:d.sealName,biome:d.biome,background:d.background,
    subtitle:d.name+' · '+['灯边岔路','交错楼层','折返登塔','桥上与桥下','遗珍与归途','守誓祭台'][i],
    width,height,ground:height-110,map:{x:d.map[0]+offsets[i][0],y:d.map[1]+offsets[i][1]},
    architecture:d.id,layout:kind,pace:['patrol','assault','climb','patrol','trial','assault'][i],reward:kind==='hall',
    platforms:[],doors:[],spawns:[],hazards:[],risk:kind==='vault',danger:kind==='vault'};
  r.route=r.subtitle;geometry(r,kind);
  const put=(enemy,x,y)=>r.spawns.push({kind:enemy,x,y});
  // Patrol groups are separated by sight range, with ranged/support pairs above.
  for(let x=950,pack=0;x<width-400;x+=1050,pack++){
    put(d.enemies[pack%2],x,r.ground);put(d.enemies[2],x+190,r.ground);
  }
  const ledges=r.platforms.filter(p=>!p.moving);
  ledges.forEach((p,n)=>{
    if(n%3===1||p.w>900){put(d.enemies[2+(n%2)],p.x+p.w*.5,p.y);if(p.w>1200)put(d.enemies[n%2],p.x+p.w*.75,p.y);}
  });
  if(r.seal){
    for(const [enemy,x] of [[d.enemies[0],2550],[d.enemies[1],2700],[d.enemies[2],2920],[d.enemies[3],3180]]){
      r.seal.guardians.push(String(r.spawns.length));put(enemy,x,r.seal.y);
    }
  }
  r.legacySpawnCount=r.spawns.length;
  if(kind==='hall'||kind==='tower'){
    // Optional shortcuts are added after patrol assignment. Each has a static
    // stair route and an anchored boarding place even if the player ignores it.
    if(d.id==='clock') {
      const bottom=kind==='hall'?r.ground-130:r.ground-390;
      const rise=kind==='hall'?520:650;
      r.platforms.push({x:kind==='hall'?1460:1140,y:bottom-rise/2,w:215,moving:true,rangeX:0,rangeY:rise/2,speed:.66,phase:0,guide:'lift'});
    }
    if(d.id==='tide'||d.id==='moon') {
      const x=kind==='hall'?(d.id==='tide'?1480:2080):(d.id==='tide'?780:1230);
      r.updrafts=[{x,w:180,bottom:r.ground,top:r.ground-(kind==='hall'?660:1040),current:d.id==='tide'?'water':'wind'}];
    }
  }
  if(['entry','gallery','hall'].includes(kind))r.hazards.push({x:width-1400,y:r.ground,w:90,type:i%2?'geyser':'thorns',period:5.6,phase:.4,duration:1});
  CASTLE_ROOMS.push(buildChamber(r));
}

// Outer gates are deliberately on existing surfaces. Old spawn/platform indices
// are untouched so room snapshots from earlier versions retain their identities.
export function connectCastle(connect,getRoom){
  for(const d of DISTRICTS){
    const r=kind=>getRoom(d.id+'-'+kind);
    const link=(a,ap,b,bp,options={})=>connect(r(a).id,r(a).ports[ap],r(b).id,r(b).ports[bp],options);
    link('entry','hall','hall','in');link('hall','out','tower','in');link('tower','out','sanctum','in');
    link('entry','gallery','gallery','in');link('gallery','out','vault','in');link('vault','out','tower','side');
    link('sanctum','shortcut','entry','shortcut',{shortcut:d.id+'Return'});
  }
  const external=(old,point,d,kind,port,options={})=>connect(old,point,d+'-'+kind,getRoom(d+'-'+kind).ports[port],options);
  external('moss-gallery',[2060,410],'rose','entry','in');
  external('petal-conservatory',[1150,910],'rose','vault','cross',{seal:'roseSeal'});
  external('ivory-atrium',[1650,480],'script','entry','in');
  external('glass-library',[910,840],'script','vault','cross',{seal:'scriptSeal',requires:'wind'});
  external('mechanism-hall',[1240,780],'clock','entry','in');
  external('forge-steps',[1070,1130],'clock','vault','cross',{seal:['clockSeal','scriptSeal']});
  external('undercroft',[1550,590],'tide','entry','in');
  external('hollow-vault',[960,950],'tide','vault','cross',{seal:'tideSeal',requires:'break'});
  external('star-observatory',[1100,620],'moon','entry','in');
  external('comet-walk',[1160,1020],'moon','vault','cross',{seal:'moonSeal'});
  external('mirror-archive',[1650,880],'crown','entry','in',{seal:'moonSeal'});
  external('star-observatory',[1460,1010],'crown','vault','cross',{seal:'crownSeal'});
  const gate=(a,b,seal)=>{for(const door of getRoom(a).doors)if(door.to===b){door.seal=seal;getRoom(b).doors.find(d=>d.id===door.arrival).seal=seal;}};
  gate('moss-gallery','root-sanctum','roseSeal');
  gate('ivory-atrium','undercroft','scriptSeal');gate('mechanism-hall','forge-steps','scriptSeal');
  gate('forge-steps','titan-cradle','clockSeal');gate('titan-cradle','lunar-bridge','tideSeal');
  gate('star-observatory','eclipse-throne',['moonSeal','crownSeal']);
}
