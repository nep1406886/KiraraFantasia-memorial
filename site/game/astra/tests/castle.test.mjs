import test from 'node:test';
import assert from 'node:assert/strict';
import {WORLD_ROOMS,getRoom,createExploration,migrateExploration,doorStatus,unlockBoss} from '../js/world.js';
import {CASTLE_ROOMS,DISTRICTS} from '../js/castle-world.js';
import {migrateChambers} from '../js/room-craft.js';
import {surveyRoom,surveyed,localMapSvg,mapExits,overviewRooms,revisitExits} from '../js/atlas.js';
import {visibleTerrain,TILE_LIMIT} from '../js/terrain-cache.js';
import {landOnPlatforms,lerp} from '../js/math.js';
import {SCENERY_ASSETS} from '../assets/scenery/manifest.js';
import {sceneryComposition,sceneryProfile,sceneryBackdrop,scenerySupports,backdropSource} from '../js/native-scenery.js';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';

function fullGeometryJump(from,to,room,surfaces,drop=false){
  const right=to.x+to.w/2>=from.x+from.w/2;
  const x=right?Math.min(from.x+from.w-20,to.x+45):Math.max(from.x+20,to.x+to.w-45);
  const target=Math.max(to.x+35,Math.min(to.x+to.w-35,x));
  const body={x,y:from.y+(drop?8:0),vx:0,vy:drop?90:-700,grounded:false};let jumped=drop;
  for(let frame=0;frame<240;frame++){
    if(!jumped&&body.vy>=0){body.vy=-620;jumped=true;}
    const dx=target-body.x;body.vx=lerp(body.vx,Math.abs(dx)>8?Math.sign(dx)*280:0,1-Math.exp(-10/120));body.x+=body.vx/120;
    const oldY=body.y;body.vy+=1800/120;body.y+=body.vy/120;
    landOnPlatforms(body,oldY,drop&&frame<29?surfaces.filter(p=>p.y>from.y+2):surfaces,room.ground,1/120);
    if(body.grounded)return body.y===to.y&&body.x>=to.x-10&&body.x<=to.x+to.w+10;
  }return false;
}

test('exit numbers stay attached to authored doors as new survey cells appear',()=>{
  const room=getRoom('rose-hall'),state={survey:[]},exploration=createExploration(),last=room.doors.at(-1);
  surveyRoom(state,room,last.x-80,last.y-80,160,160);
  const before=mapExits(room,state,exploration),number=before.find(e=>e.door.id===last.id).number;
  surveyRoom(state,room,0,0,room.width,room.height);
  const after=mapExits(room,state,exploration);
  assert.equal(after.length,room.doors.length);assert.equal(after.find(e=>e.door.id===last.id).number,number);
  assert.equal(number,room.doors.length);
});
test('local maps expose real lock reasons and never advertise an exit during an uncleared boss fight',()=>{
  const exploration=createExploration();
  for(const id of ['rose-entry','root-sanctum']){
    const room=getRoom(id),state={cleared:false};surveyRoom(state,room,0,0,room.width,room.height);
    const exits=mapExits(room,state,exploration);
    for(const exit of exits){
      if(room.boss){assert.equal(exit.open,false);assert.match(exit.reason,/首领/);}
      else assert.equal(exit.open,doorStatus(exit.door,exploration).open);
      if(!exit.open)assert.ok(exit.reason.length>0);
    }
    const svg=localMapSvg(room,state,exploration,{x:170,y:room.ground,facing:-1});
    assert.match(svg,/你在这里/);assert.match(svg,/scale\(-1 1\)/);
    assert.equal((svg.match(/class="atlas-exit /g)||[]).length,exits.length);
  }
});
test('revisit leads use surveyed doors, current abilities and the unvisited far side',()=>{
  const state = createExploration();
  const tower = getRoom('bough-spire');
  const index = tower.doors.findIndex(door => door.to === 'glass-library');
  const door = tower.doors[index];
  state.visited.push(tower.id);
  state.rooms[tower.id] = {};
  const leads = () => revisitExits(WORLD_ROOMS, state);
  surveyRoom(state.rooms[tower.id], tower, door.x, door.y - 2, 1, 1);
  assert.deepEqual(leads(), []);
  unlockBoss(state, 'warden');
  assert.deepEqual(leads().map(lead => [lead.room.id, lead.number, lead.ability]), [[tower.id,index+1,'风步']]);
  state.rooms[tower.id].survey = [];
  assert.deepEqual(leads(), []);
  surveyRoom(state.rooms[tower.id], tower, door.x, door.y - 2, 1, 1);
  state.visited.push(door.to);
  assert.deepEqual(leads(), []);
});

test('district routes keep compact adjacent entrances without revealing rooms beyond exploration',()=>{
  const exploration=createExploration();exploration.visited=['dawn-gate','rose-entry'];
  const points=overviewRooms(WORLD_ROOMS,exploration,'rose-entry','rose'),inside=points.filter(p=>!p.boundary);
  assert.ok(points.some(p=>p.room.id==='moss-gallery'&&p.boundary));
  assert.ok(!points.some(p=>p.room.id==='eclipse-throne'));
  for(const p of points.filter(p=>p.boundary))assert.ok(p.x>=Math.min(...inside.map(a=>a.x))-1&&p.x<=Math.max(...inside.map(a=>a.x))+1);
  assert.equal(new Set(points.map(p=>`${p.x},${p.y}`)).size,points.length);
  assert.deepEqual(exploration.visited,['dawn-gate','rose-entry'],'rendering cannot modify exploration');
});

test('every wing has a traversable static route with actual floor colliders enabled',()=>{
  for(const room of CASTLE_ROOMS){
    const surfaces=room.platforms.filter(p=>!p.moving),ground={x:32,y:room.ground,w:room.width-72},reached=new Set([ground]);let changed=true;
    while(changed){changed=false;for(const target of surfaces)if(!reached.has(target))for(const source of reached){
      if(Math.abs(source.y-target.y)>150||Math.max(0,source.x-target.x-target.w,target.x-source.x-source.w)>150)continue;
      if(fullGeometryJump(source,target,room,surfaces)||(target.y>source.y&&fullGeometryJump(source,target,room,surfaces,true))){reached.add(target);changed=true;break;}
    }}
    assert.equal(reached.size,surfaces.length+1,`${room.id}: ${surfaces.filter(p=>!reached.has(p)).map(p=>p.x+','+p.y).join(';')}`);
  }
});

function explore(excluded){
  const state=createExploration(),reached=new Set(['dawn-gate']);let changed=true;
  while(changed){changed=false;const flagCount=Object.keys(state.flags).length;for(const id of [...reached]){
    const r=getRoom(id);
    if(r.seal&&r.seal.flag!==excluded)state.flags[r.seal.flag]=true;
    if(r.switch&&(!r.seal||state.flags[r.seal.flag]))state.flags[r.switch.flag]=true;
    if(r.boss&&r.boss!==excluded)unlockBoss(state,r.boss);
    for(const d of r.doors)if(doorStatus(d,state).open&&!reached.has(d.to)){reached.add(d.to);changed=true;}
  }if(Object.keys(state.flags).length!==flagCount)changed=true;}return {reached,state};
}
test('each seal and ability boss is necessary even when every reachable shortcut is opened',()=>{
  assert.equal(explore().reached.size,60);
  for(const missing of [...DISTRICTS.map(d=>d.seal),'warden','colossus'])assert.ok(!explore(missing).reached.has('eclipse-throne'),missing);
});
test('six linked wings vary their length by purpose and put the prize within sight of a return',()=>{
  assert.equal(CASTLE_ROOMS.length,36);
  for(const d of DISTRICTS){const wing=CASTLE_ROOMS.filter(r=>r.district===d.id);
    assert.equal(wing.length,6);assert.equal(wing.filter(r=>r.rest).length,1);assert.equal(wing.filter(r=>r.seal).length,1);
    const gallery=wing.find(r=>r.layout==='gallery'),tower=wing.find(r=>r.layout==='tower'),vault=wing.find(r=>r.layout==='vault');
    assert.ok(gallery.width>vault.width && gallery.width<=1440*2.6);
    assert.ok(tower.height>=810*1.9 && tower.height<810*3);
    assert.ok(wing.every(r=>r.width>=1440&&r.height>=810&&r.doors.length>=2&&r.spawns.length>=4));
    assert.ok(vault.doors.some(d=>d.y===vault.treasure.y&&Math.abs(d.x-vault.treasure.x)<350));
    assert.equal(wing.filter(r=>r.reward).length,1);
    assert.equal(wing.filter(r=>r.treasure).length,1);
  }
  assert.equal(new Set(CASTLE_ROOMS.filter(r=>r.layout==='gallery').map(r=>r.width)).size,6);
});
test('all seal chambers identify four actual guardian slots independently of patrols',()=>{
  for(const r of CASTLE_ROOMS.filter(r=>r.seal)){
    assert.equal(new Set(r.seal.guardians).size,4);
    for(const key of r.seal.guardians){const spawn=r.spawns[Number(key)];assert.ok(spawn);assert.equal(spawn.y,r.seal.y);assert.ok(Math.abs(spawn.x-r.seal.x)<500);}
    assert.ok(r.spawns.length>r.seal.guardians.length);
  }
});
test('legacy migration preserves routes but cannot invent boss abilities or shortcut switches',()=>{
  const legacy={rooms:{},visited:['moss-gallery'],flags:{},checkpoint:'dawn-gate'};
  migrateExploration(legacy);assert.equal(legacy.legacyRoutes,true);
  assert.ok(doorStatus(getRoom('moss-gallery').doors.find(d=>d.to==='root-sanctum'),legacy).open);
  assert.ok(!doorStatus(getRoom('root-sanctum').doors.find(d=>d.to==='ivory-atrium'),legacy).open);
  assert.ok(!doorStatus(getRoom('rose-entry').doors.find(d=>d.to==='rose-sanctum'),legacy).open);
  assert.deepEqual(legacy.lamps,['dawn-gate']);migrateExploration(legacy);assert.deepEqual(legacy.lamps,['dawn-gate']);
  assert.equal(migrateExploration(createExploration()).legacyRoutes,undefined);
});
test('local exploration records only viewed cells, survives serialization and hides distant rewards',()=>{
  const room=getRoom('rose-vault'),state={};surveyRoom(state,room,0,room.ground-100,400,110);
  assert.ok(surveyed(state,100,room.ground));assert.ok(!surveyed(state,room.treasure.x,room.treasure.y));
  const initial=state.survey.length;surveyRoom(state,room,0,room.ground-100,400,110);assert.equal(state.survey.length,initial);
  let svg=localMapSvg(room,state,createExploration());assert.ok(!svg.includes('>宝</text>'));
  surveyRoom(state,room,room.treasure.x-300,room.treasure.y-500);
  assert.ok(surveyed(JSON.parse(JSON.stringify(state)),room.treasure.x,room.treasure.y));
  svg=localMapSvg(room,state,createExploration());assert.ok(svg.includes('>宝</text>'));
});

test('original tower saves retain the surveyed summit, collected relic, wounded patrol and mid-tower footing',()=>{
  const room=getRoom('rose-tower');
  const oldGround=3970,oldTop=oldGround-27*130;
  const state={survey:[`2,${Math.floor((oldTop-2)/270)}`],relics:[true],defeated:['0'],enemies:[{spawnKey:'1',x:1140,y:oldGround,hp:8,maxHp:19}],rewardClaimed:true};
  const saved={roomId:room.id,player:{x:650,y:oldGround-260,footing:{index:1,offset:70}},exploration:{rooms:{[room.id]:state},flags:{roseSeal:true}}};
  migrateChambers(saved);
  assert.equal(saved.player.x,650);assert.equal(saved.player.y,room.platforms[1].y);
  assert.ok(surveyed(state,...room.ports.out));assert.equal(state.relics[0],true);
  assert.equal(state.enemies.length,1);assert.equal(state.enemies[0].hp,8);assert.equal(state.enemies[0].y,room.ground);
  assert.deepEqual(state.defeated,['0']);assert.ok(state.rewardClaimed&&saved.exploration.flags.roseSeal);
  const once=structuredClone(saved);migrateChambers(saved);assert.deepEqual(saved,once);
});
test('terrain builds only visible tiles and its cache remains bounded while traversing a large room',()=>{
  const room=getRoom('rose-gallery'),entry={};let builds=0;
  const build=(x,y,w,h)=>{builds++;return {x,y,w,h};};
  const first=visibleTerrain(entry,room,0,0,1,build);assert.equal(first.length,2);assert.equal(builds,2);
  visibleTerrain(entry,room,0,0,1,build);assert.equal(builds,2);
  for(let y=0;y<=room.height-810;y+=200)for(let x=0;x<=room.width-1440;x+=300){
    const tiles=visibleTerrain(entry,room,x,y,1,build);assert.ok(entry.tiles.size<=TILE_LIMIT);
    assert.ok(tiles.every(t=>t.w<=1024&&t.h<=1024));
    for(const [px,py] of [[x,y],[x+1439,y],[x,y+809],[x+1439,y+809]])assert.ok(tiles.some(t=>px>=t.x&&px<t.x+t.w&&py>=t.y&&py<t.y+t.h));
  }
  const before=builds;visibleTerrain(entry,room,0,0,2,build);assert.equal(builds,before+2);
});

test('native scenery retains traceable original sources and a bounded decoded bitmap budget',()=>{
  let decoded=0;
  for(const [key,a] of Object.entries(SCENERY_ASSETS)){
    const source=new URL('../../../../'+a.source,import.meta.url);
    assert.ok(existsSync(new URL('../assets/scenery/'+a.file,import.meta.url)),key);
    assert.equal(createHash('sha256').update(readFileSync(source)).digest('hex'),a.sha256,key);
    decoded+=a.width*a.height*4;assert.ok(Math.max(a.width,a.height)<=1024,key);
  }
  assert.ok(decoded<24*1024*1024);assert.equal(Object.values(SCENERY_ASSETS).filter(a=>a.nativeKey).length,12);
});
test('scenery props remain on authored floors, never upscale source pixels, and bound animated originals',()=>{
  for(const room of WORLD_ROOMS){
    const items=sceneryComposition(room);assert.ok(items.filter(p=>p.floating).length<=6,room.id);
    for(const item of items){
      assert.ok(item.h<=SCENERY_ASSETS[item.key].height,item.key);
      assert.ok(Number.isFinite(item.x)&&Number.isFinite(item.y));
      assert.ok([room.ground,...room.platforms.map(p=>p.y)].some(y=>Math.abs(y-item.y)<=8),room.id+':'+item.key);
      assert.ok(!['treehouse','atelier','clocktower','teahouse','teapot','keyhouse','canopy','noticeboard','grimoire'].includes(item.key),room.id+': tabletop models must not masquerade as architecture');
      for(const target of [...room.doors,room.rest,room.seal,room.switch,room.treasure].filter(Boolean)){
        assert.ok(Math.abs(target.y-item.y)>=126||Math.abs(target.x-item.x)>=item.w/2+100,room.id+': scenery blocks an interaction');
      }
    }
  }
});

test('room purpose selects matching scenery instead of borrowing the combat biome',()=>{
  for(const id of ['forge-steps','titan-cradle','porcelain-workshop','mechanism-hall','clock-hall']){
    const profile=sceneryProfile(getRoom(id));assert.equal(profile.style,'clock',id);assert.equal(profile.background,'scene_forge.webp',id);assert.ok(profile.interior);
  }
  for(const id of ['glass-library','mirror-archive','starglass-lab','script-hall']){
    const profile=sceneryProfile(getRoom(id));assert.equal(profile.style,'script',id);assert.ok(profile.shelves&&profile.interior);
  }
  for(const id of ['tide-aqueduct','coral-reservoir'])assert.equal(sceneryBackdrop(getRoom(id)),'scene_sea.webp',id);
  assert.equal(sceneryBackdrop(getRoom('tide-hall')),'bg_adv_com_01_13.webp');
  assert.equal(sceneryBackdrop(getRoom('script-hall')),'bg_adv_btl_0035.webp');
  assert.equal(sceneryBackdrop({...getRoom('glass-library'),background:'scene_room.webp'}),'scene_room.webp');
  assert.equal(sceneryProfile(getRoom('crown-hall')).flowers,false);
  for(const room of WORLD_ROOMS){
    const profile=sceneryProfile(room);assert.ok(existsSync(new URL('../'+backdropSource(profile.background),import.meta.url)),room.id);
    assert.ok(!profile.interior||!profile.flowers,room.id);
  }
});

test('structural columns connect authored floors without floating cut-off bases',()=>{
  for(const room of WORLD_ROOMS)for(const s of scenerySupports(room)){
    assert.ok(s.bottom>s.top);
    assert.ok(room.platforms.some(p=>!p.moving&&p.y===s.top-36&&s.x>=p.x&&s.x<=p.x+p.w));
    assert.ok(s.bottom===room.ground||room.platforms.some(p=>!p.moving&&p.y===s.bottom&&p.x<=s.x-18&&p.x+p.w>=s.x+18));
    assert.ok(!room.platforms.some(p=>!p.moving&&p.y>s.top+12&&p.y<s.bottom&&p.x<=s.x-18&&p.x+p.w>=s.x+18));
  }
});
