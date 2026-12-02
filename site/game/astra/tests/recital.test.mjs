import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../js/game.js';
import {PARTS,ACTS,perform,enterAct,chooseArrangement} from '../js/recital.js';
import {resolveAttack} from '../js/class-combat.js';
import {stepLyre} from '../js/recital-boss.js';

function setup(part='ribbon',job=0){
  const memory=new Map([['astra.run.v1','journey'],['astra.checkpoint.v1','checkpoint']]);
  globalThis.localStorage={getItem:key=>memory.get(key)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
  const noop=()=>{},input={clear:noop,end:noop,has:()=>false,tap:()=>false,up:()=>false};
  const g=new Game(input,{setVolume:noop,unlock:noop,pause:noop,music:noop,play:noop});
  g.ui={hideOverlay:noop,toast:noop,intermission:noop,recitalEnd:noop,pause:noop,title:noop};
  g.start({id:'test',classId:job,hp:110,damage:1,speed:330},false,null,part);
  g.random=()=>.9;return {g,memory};
}
function frames(g,count){for(let n=0;n<count;n++)g.update(1/60);}
function clearAct(g){for(let wave=0;wave<2;wave++){g.enemies=[];frames(g,65);}assert.equal(g.mode,'intermission');}

test('收招前轻点的方向招式只执行一次，超出缓冲窗口或切房则清除',()=>{
  const {g}=setup();let held=new Set(['up']),tap=true;
  g.input.has=k=>held.has(k);g.input.tap=k=>k==='attack'&&tap;
  g.player.attackCd=.065;g.playerStep(1/60);tap=false;held.clear();
  for(let i=0;i<8;i++)g.playerStep(1/60);
  assert.equal(g.pendingAttacks.filter(a=>a.launch).length,1);assert.equal(g.player.bufferedPrimary,null);
  g.pendingAttacks=[];g.player.attackCd=.25;tap=true;g.playerStep(1/60);tap=false;
  for(let i=0;i<18;i++)g.playerStep(1/60);assert.equal(g.pendingAttacks.length,0);
  tap=true;g.player.attackCd=.1;g.playerStep(1/60);enterAct(g);assert.equal(g.player.bufferedPrimary,null);
});

test('幕间选牌只生效一次，双星连携与补给延续到终幕',()=>{
  const {g}=setup();assert.equal(g.currentRoom.id,ACTS[0].id);assert.equal(g.enemies.length,2);
  clearAct(g);assert.equal(chooseArrangement(g,'bogus'),false);g.player.hp=33;
  assert.equal(chooseArrangement(g,'echo'),true);assert.equal(chooseArrangement(g,'echo'),false);
  assert.equal(g.player.hp,64);assert.equal(g.player.energy,20);assert.equal(g.recital.notes,3);
  assert.equal(g.currentRoom.platforms.filter(p=>p.moving).length,1);
  clearAct(g);chooseArrangement(g,'frost-letter');assert.ok(g.synergy('thermal-shatter'));
  assert.equal(g.enemies.length,1);assert.equal(g.enemies[0].modelId,3100);
});
test('每种乐句只在各自的判定位置命中，继承通用祝福，不能给自己回音符',()=>{
  for(const part of Object.keys(PARTS)){
    const {g}=setup(part);g.enemies=[];const p=g.player;p.x=500;p.hp=60;
    const e=g.spawnEnemy('sprout',part==='bell'?420:670,690);e.hp=e.maxHp=1000;
    const far=g.spawnEnemy('sprout',1450,690);g.mods.leech=.1;
    assert.ok(perform(g));assert.equal(perform(g),false);
    assert.equal(g.pendingAttacks.length,part==='rain'?3:1);
    for(const a of g.pendingAttacks)resolveAttack(g,a);
    assert.ok(e.hp<1000);assert.equal(far.hp,far.maxHp);assert.equal(g.recital.notes,0);
    assert.ok(p.hp>60);assert.equal(p.shield,part==='bell'?8:0);
  }
});
test('五职的普通命中、技能、闪身、下劈、终结和共鸣共享蓄音节流',()=>{
  for(let job=0;job<5;job++){
    const {g}=setup('bell',job),e=g.enemies[0];e.hp=e.maxHp=10000;g.recital.notes=0;
    for(const method of ['blade','star','flow','plunge','ultimate','resonance']){
      g.stats.time+=1;g.recital.notes=0;
      g.damageEnemy(e,10,method,1,method==='resonance');g.damageEnemy(e,10,method,1);
      assert.equal(g.recital.notes,1,method);
      g.stats.time+=1;g.damageEnemy(e,10,method,1,true,true);g.damageEnemy(e,1,'burn',0,true);
      assert.equal(g.recital.notes,1);
    }
    g.recital.arrangement='relay';g.stats.time+=1;g.damageEnemy(e,10,'blade');assert.equal(g.recital.notes,3);
  }
});
test('长音可以被实际命中的落星打断，空挥和破绽内的后续落星不会重复领奖',()=>{
  const {g}=setup('rain');g.recital.act=2;enterAct(g);const e=g.enemies[0];
  e.pattern=2;e.cd=0;stepLyre(g,e,.01);assert.equal(e.moveId,'cadenza');assert.ok(g.threats[0].delay>2);
  perform(g);frames(g,22);assert.equal(g.recital.breaks,0);assert.equal(e.broken,0);
  g.player.x=e.x-290;g.recital.notes=3;perform(g);frames(g,50);
  assert.equal(g.recital.breaks,1);assert.ok(e.broken>0);assert.ok(g.threats.every(t=>t.life<=0));
});
test('休止区可在预警期间步行到达，半血扫弦有独立回击预告',()=>{
  const {g}=setup();g.recital.act=2;enterAct(g);const e=g.enemies[0];
  for(const x of [32,720,1460]){
    g.threats=[];g.player.x=x;Object.assign(e,{pattern:1,cd:0,state:'idle'});stepLyre(g,e,.01);
    const [a,b]=g.threats;const lo=a.x+a.w/2,hi=b.x-b.w/2;
    assert.ok(hi-lo>=175);assert.ok(Math.abs((lo+hi)/2-x)<g.player.character.speed*a.delay);
  }
  g.threats=[];Object.assign(e,{pattern:0,cd:0,state:'idle',hp:e.maxHp*.4});stepLyre(g,e,.01);
  assert.equal(e.phase,2);assert.equal(g.threats.length,2);assert.ok(g.threats[1].delay-g.threats[0].delay>.9);
});
test('三份原谱均能从第一幕用正常战斗输入打到谢幕',async()=>{
  for(const part of Object.keys(PARTS)){
    const {g}=setup(part);await g.start('kirara',false,null,part);g.random=()=>.72;
    let held=new Set(),old=new Set(),victory=false;
    g.ui.recitalEnd=won=>{victory=won;};
    g.input.has=k=>held.has(k);g.input.tap=k=>held.has(k)&&!old.has(k);
    g.input.up=k=>!held.has(k)&&old.has(k);g.input.clear=()=>{held.clear();old.clear();};
    for(let tick=0;tick<60*180&&g.mode!=='over';tick++){
      if(g.mode==='intermission'){chooseArrangement(g,g.recital.act===0?'veil':'small-moon');continue;}
      old=held;held=new Set();const p=g.player;
      const distance=e=>Math.hypot(e.x-p.x,e.y-p.y);
      const e=g.enemies.filter(e=>e.hp>0).sort((a,b)=>distance(a)-distance(b))[0];
      if(e){
        const dx=e.x-p.x,dy=e.y-p.y;
        if(Math.abs(dx)>60||Math.sign(dx)!==p.facing)held.add(dx>0?'right':'left');
        if(dy< -85&&Math.abs(dx)<300&&tick%35===0)held.add('jump');
        if(dy>75&&p.grounded&&tick%15===0)held.add('drop');
        if(Math.abs(dx)<340)held.add('attack');
        if(Math.abs(dx)>180&&tick%110<65)held.add('spell');
        if(g.recital.notes===3&&Math.abs(dx)<(part==='rain'?720:170)&&(!e.boss||(e.moveId==='cadenza'&&e.state==='windup')))held.add('perform');
        if(p.energy>=100&&Math.abs(dx)<250)held.add('ultimate');
        if(e.boss&&p.grounded&&g.threats.some(t=>t.life>0&&t.delay>0&&t.delay<.22&&t.w>1000))held.add('jump');
      }
      g.update(1/60);
    }
    assert.ok(victory,part);assert.ok(g.recital.casts>0);assert.ok(g.recital.breaks>0,part+' should reach the opening long note');
    assert.equal(g.stats.kills,12);
  }
});

test('剧场暂停、胜负、重演和退出均保留探索存档与检查点',async()=>{
  for(const victory of [true,false]){
    const {g,memory}=setup('bell');g.pause();const t=g.stats.time;frames(g,20);assert.equal(g.stats.time,t);
    g.resume();g.toggleMap();assert.equal(g.mode,'playing');g.saveRun(true);g.finish(victory);
    assert.equal(g.best.wins,0);assert.ok(Number.isFinite(g.best.recital));await g.restart();assert.equal(g.recital.part,'bell');
    g.toTitle();assert.equal(g.recital,null);assert.equal(memory.get('astra.run.v1'),'journey');assert.equal(memory.get('astra.checkpoint.v1'),'checkpoint');
  }
});
