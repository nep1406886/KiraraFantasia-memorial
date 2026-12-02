// Widths are in world pixels. A screen is 1440 wide. Rise stays in jump-sized
// increments while the number of landings depends on the purpose of the room.
const plans = {
  rose:   {entry:2440, hall:2920, gallery:3200, vault:1740, sanctum:2020, floors:2, stairs:10, stride:225, split:.38},
  script: {entry:2180, hall:2760, gallery:2460, vault:1620, sanctum:1760, floors:2, stairs:12, stride:172, split:.46},
  clock:  {entry:2580, hall:3060, gallery:2840, vault:1900, sanctum:2240, floors:2, stairs:14, stride:215, split:.33},
  tide:   {entry:2300, hall:2580, gallery:3540, vault:1860, sanctum:1960, floors:2, stairs:9, stride:195, split:.44},
  moon:   {entry:2680, hall:3220, gallery:3700, vault:1940, sanctum:2140, floors:2, stairs:13, stride:245, split:.36},
  crown:  {entry:2340, hall:2820, gallery:2640, vault:1680, sanctum:1860, floors:3, stairs:11, stride:200, split:.40},
};

const clamp = (v,lo,hi) => Math.max(lo,Math.min(hi,v));
const anchor = (p,u=.5) => [Math.round(p.x+p.w*u),p.y];
const oldPlans = new Map();

export function buildChamber(old) {
  const plan=plans[old.district], kind=old.layout;
  const width=kind==='tower' ? Math.max(1440,110+Math.max(...old.platforms.slice(0,8).map(p=>p.x+p.w))) : plan[kind];
  const levels={entry:4,hall:plan.floors*4,tower:plan.stairs,gallery:4,vault:3,sanctum:2}[kind];
  const height=Math.max(810,levels*130+410), ground=height-110;
  const room={...old,width,height,ground,platforms:[],spawns:[],ports:{in:[90,ground]},hazards:[]};
  const indices=[], newByOld=new Map();
  function ledge(index,x,level,w) {
    const p={x:Math.round(x),y:ground-level*130,w:Math.round(w)};
    newByOld.set(index,p);indices.push(index);room.platforms.push(p);return p;
  }
  if(kind==='entry') {
    // Both destinations grow from the same low porch. The side door looks
    // back onto the lamp while the hall road continues under it to the right.
    const fork=Math.round(width*plan.split);
    ledge(0,fork-410,1,300);
    const bridge=ledge(5,fork-80,2,width-fork-180);
    ledge(11,fork+70,3,245);
    const loft=ledge(15,fork-255,4,360);
    room.ports.hall=anchor(bridge,.88);room.ports.gallery=anchor(loft,.30);
    room.ports.shortcut=[570,ground];room.rest={...old.rest,x:295,y:ground};
  } else if(kind==='hall') {
    for(let n=0;n<plan.floors;n++) {
      const reverse=(n%2===1)!==(old.district==='moon');
      const start=reverse?width-590:Math.round(width*.15);
      for(let i=0;i<3;i++)ledge(n*6+i,start+(reverse?-1:1)*plan.stride*i,n*4+i+1,315);
      const gap=Math.round(width*(n%2?.56:plan.split));
      ledge(n*6+4,145,(n+1)*4,gap-145);
      const balcony=ledge(n*6+5,gap+115,(n+1)*4,width-gap-245);
      room.ports.out=anchor(balcony,.87);
    }
  } else if(kind==='tower') {
    for(let i=0;i<levels;i++){
      const p=old.platforms[i],step=ledge(i,p.x,i+1,p.w);
      if(i===Math.floor(levels/2)-1)room.ports.side=anchor(step,.75);
      if(i===levels-1)room.ports.out=anchor(step);
    }
  } else if(kind==='gallery') {
    // A low road runs under a broken span. Either ladder reaches its crest.
    const pier=Math.round(width*plan.split),end=width-250;
    ledge(0,190,1,290);ledge(1,495,2,285);
    ledge(2,765,3,Math.max(245,pier-760));
    ledge(7,pier-75,4,Math.round((end-pier)*.49));
    const far=pier+Math.round((end-pier)*.49)+42;
    const sunken=['tide','rose'].includes(old.district);
    const pierEnd=ledge(9,far,sunken?3:4,end-far);
    ledge(10,width-650,3,290);ledge(11,width-520,2,265);ledge(12,width-365,1,265);
    room.ports.out=anchor(pierEnd,.78);
  } else if(kind==='vault') {
    // From the pocket under the relic shelf, climb the far wall and come
    // back along the lip. The return door and prize share a landing.
    const near=['script','moon','crown'].includes(old.district);
    ledge(0,width*(near?.18:.51),1,340);ledge(1,width*(near?.28:.64),2,335);
    const shelf=ledge(5,width*(near?.31:.27),3,width*.6);
    room.treasure={...old.treasure,x:anchor(shelf,near?.70:.30)[0],y:shelf.y};
    room.ports.cross=anchor(shelf,near?.95:.05);room.ports.out=anchor(shelf,near?.16:.84);
  } else {
    // A broad dais leaves space to dodge between the four seal guardians.
    ledge(0,250,1,320);
    const dais=ledge(9,565,2,width-715);
    room.seal={...old.seal,x:anchor(dais,.49)[0],y:dais.y,guardians:[]};
    room.switch={...old.switch,x:anchor(dais,.76)[0],y:dais.y};room.ports.shortcut=anchor(dais,.94);
  }
  for(const [i,p] of old.platforms.entries())if(p.moving){
    const moving={...p,x:Math.min(p.x,width-p.w-90),y:ground-(old.ground-p.y)};
    newByOld.set(i,moving);room.platforms.push(moving);
  }
  if(old.updrafts)room.updrafts=old.updrafts.map(w=>({...w,x:Math.min(w.x,width-w.w-200),top:ground-(old.ground-w.top),bottom:ground}));
  if(old.hazards.length)room.hazards=old.hazards.map(h=>({...h,x:Math.round(width*.72),y:ground}));

  const spawnIndices=[],groundPatrols=old.spawns.filter(s=>s.y===old.ground);
  for(const [i,s] of old.spawns.entries()){
    const guardian=old.seal?.guardians.indexOf(String(i))??-1;
    let point;
    if(guardian>=0){
      point=anchor(room.platforms[1],[.20,.37,.58,.78][guardian]);
      room.seal.guardians.push(String(room.spawns.length));
    }else if(s.y===old.ground){
      // Keep the entrance calm and reserve room for an actual fight ahead.
      if(i%2===1 && ['entry','vault','sanctum','gallery'].includes(kind))continue;
      const u=groundPatrols.length===1?.5:i/(groundPatrols.length-1);
      point=[Math.round(680+u*(width-920)),ground];
    }else{
      const index=old.platforms.findIndex(p=>!p.moving&&p.y===s.y&&s.x>=p.x&&s.x<=p.x+p.w);
      const p=newByOld.get(index);
      if(!p || kind==='sanctum')continue;
      const oldP=old.platforms[index];point=anchor(p,(s.x-oldP.x)/oldP.w);
      if(room.spawns.some(t=>t.y===point[1]&&Math.abs(t.x-point[0])<185))continue;
    }
    spawnIndices.push(i);room.spawns.push({...s,x:point[0],y:point[1]});
  }
  room.legacySpawnCount=room.spawns.length;
  oldPlans.set(room.id,{old,room,indices,newByOld,spawnIndices});
  return room;
}

// All new state uses the normal dense indices. Translate v1 records once,
// retaining surviving enemies' health, claimed objects and paired door ids.
export function migrateChambers(saved) {
  const progress=saved.exploration;
  if(progress.chamberEdition===2)return;
  for(const [id,state] of Object.entries(progress.rooms)){
    const layout=oldPlans.get(id);if(!layout)continue;
    const {old,room,indices,newByOld,spawnIndices}=layout;
    const newKey=k=>spawnIndices.indexOf(Number(k));
    state.defeated=(state.defeated||[]).map(newKey).filter(i=>i>=0).map(String);
    if(state.enemies)state.enemies=state.enemies.flatMap(e=>{
      const i=newKey(e.spawnKey);if(i<0)return [];
      const before=old.spawns[Number(e.spawnKey)],after=room.spawns[i];
      // Flyers keep their hover height when their perch moves.
      const dy=after.y-before.y;
      return [{...e,spawnKey:String(i),x:after.x,y:after.y+(Number.isFinite(e.baseY)?clamp(e.y-before.y,-230,0):0),baseY:Number.isFinite(e.baseY)?clamp(e.baseY+dy,after.y-230,after.y):undefined}];
    });
    state.spawnCount=room.spawns.length;
    if(state.relics)state.relics=indices.map(i=>Boolean(state.relics[i]));
    // Transfer fog by sampling old cells at the center of each new cell.
    if(Array.isArray(state.survey)){
      const seen=new Set(state.survey),mapped=new Set();
      for(let x=0;x<room.width;x+=480)for(let y=0;y<room.height;y+=270){
        const ox=Math.min(x+240,room.width-1)*old.width/room.width;
        const oy=Math.min(y+135,room.height-1)*old.height/room.height;
        if(seen.has(`${Math.floor(ox/480)},${Math.floor(oy/270)}`))mapped.add(`${x/480},${y/270}`);
      }
      // A previously discovered door stays on the map after its landing moves.
      const cell=([x,y])=>`${Math.floor(x/480)},${Math.floor((y-2)/270)}`;
      for(const [key,port] of Object.entries(old.ports))if(seen.has(cell(port)))mapped.add(cell(room.ports[key]));
      state.survey=[...mapped];
    }
    if(id===saved.roomId){
      const player=saved.player,from=player.footing?.index??old.platforms.findIndex(p=>p.y===player.y&&player.x>=p.x-12&&player.x<=p.x+p.w+12);
      const to=newByOld.get(from);
      const u=clamp(player.x/old.width,0,1),v=clamp((old.ground-player.y)/old.ground,0,1);
      const surface=to || (player.y<old.ground-8 && room.platforms.filter(p=>!p.moving).reduce((best,p)=>{
        const score=q=>Math.abs((room.ground-q.y)/room.ground-v)*2+Math.abs((q.x+q.w/2)/room.width-u);
        return !best||score(p)<score(best)?p:best;
      },null));
      player.x=surface?anchor(surface,to?clamp((player.x-old.platforms[from].x)/old.platforms[from].w,.05,.95):.5)[0]:u*room.width;
      player.y=surface?surface.y:room.ground;player.footing=null;
    }
  }
  progress.chamberEdition=2;
}
