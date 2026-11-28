import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../js/game.js';
import {CHARACTERS} from '../js/data.js';
import {resolveAttack,stepFields} from '../js/class-combat.js';
import {plantStar,classReadout} from '../js/class-state.js';

globalThis.localStorage={getItem(){return null;},setItem(){},removeItem(){}};
function arena(cls=0){
  const held=new Set(),g=new Game({has:k=>held.has(k),tap:()=>false,up:()=>false,clear(){held.clear();},end(){}},{unlock(){},pause(){},music(){},setVolume(){},play(){}});
  g.ui={hideOverlay(){},toast(){},reward(){},end(){}};g.start({...CHARACTERS[0],classId:cls});g.random=()=>.99;
  g.currentRoom={...g.currentRoom,ground:800,width:3000,height:1100,platforms:[],hazards:[]};
  Object.assign(g.player,{x:1200,y:800,hp:50,invuln:0});g.enemies=[];g.effects=[];g.pendingAttacks=[];g.projectiles=[];
  return {g,p:g.player,held};
}
function target(g,x=1380,y=800){const e=g.spawnEnemy('sprout',x,y);e.hp=e.maxHp=10000;return e;}
function pending(g){const attacks=g.pendingAttacks;g.pendingAttacks=[];for(const a of attacks)resolveAttack(g,a);}
function step(g,seconds){for(let i=0;i<seconds*60;i++){
  const dt=1/60;g.clock+=dt;g.playerStep(dt);
  for(const a of [...g.pendingAttacks]){a.time-=dt;if(a.time<=0&&!a.done){a.done=true;resolveAttack(g,a);}}
  g.pendingAttacks=g.pendingAttacks.filter(a=>!a.done);stepFields(g,dt);g.projectileStep(dt);g.fxStep(dt);
}}
function primary(g){g.player.attackCd=0;g.slash();pending(g);}

test('warrior earns one edge per committed action, never per victim or empty swing',()=>{
  const {g,p}=arena();p.chain=1;p.chainTimer=1;primary(g);assert.equal(p.job.edge,0);
  for(const x of [1300,1350,1390])target(g,x);
  p.chain=1;primary(g);assert.equal(p.job.edge,1);
  p.attackCd=0;g.slash('launcher');pending(g);assert.equal(p.job.edge,2);
  p.attackCd=0;p.dashFollow=.5;g.slash();pending(g);assert.equal(p.job.edge,3);
  step(g,7.1);assert.equal(p.job.edge,0);
});
test('quick draw opens exactly one J followup; full draw consumes edge and preserves a shared energy budget',()=>{
  const {g,p}=arena();target(g);g.castSpell();assert.equal(p.job.follow,1.2);pending(g);
  p.attackCd=0;g.slash();assert.equal(g.pendingAttacks[0].fx.type,'petalCut');assert.equal(p.job.follow,0);pending(g);
  assert.equal(p.job.edge,1);p.skillCd=0;p.charge=1;g.castSpell();
  assert.equal(p.job.edge,0);assert.equal(p.job.follow,0);
  const attacks=[...g.pendingAttacks,...g.projectiles];assert.ok(Math.abs(attacks.reduce((s,a)=>s+a.procScale,0)-2)<1e-9);
});
test('warrior commitment stays forward even when turning before every delayed cut',()=>{
  for(const dir of [-1,1]){const {g,p}=arena();p.facing=dir;p.job.edge=3;p.job.edgeLife=7;const front=target(g,1200+dir*180),rear=target(g,1200-dir*180);
    p.charge=1;g.castSpell();p.facing=-dir;pending(g);assert.ok(front.hp<front.maxHp);assert.equal(rear.hp,rear.maxHp);
  }
});
test('mage marks are spatial, capped at three nodes and three layers; charge consumes them before delayed impact',()=>{
  const {g,p}=arena(1),e=target(g);
  for(let i=0;i<5;i++){p.attackCd=0;g.slash();for(const s of g.projectiles){s.x=e.x;s.y=e.y-40;s.vx=1;}g.projectileStep(.001);g.projectiles=[];}
  assert.equal(p.job.stars.length,1);assert.equal(p.job.stars[0].power,3);
  for(let i=0;i<4;i++)plantStar(g,1550+i*140,760);assert.equal(p.job.stars.length,3);
  p.charge=1;g.castSpell();assert.equal(p.job.stars.length,0);assert.equal(g.pendingAttacks.length,3);
  assert.ok(g.pendingAttacks.every(a=>a.time>=.48));assert.equal(g.combatFields.length,3);
});
test('mage gravity moves ordinary enemies but never bosses, and marked ground can be dodged',()=>{
  const {g,p}=arena(1),e=target(g,1430),boss=g.spawnBoss('warden');boss.x=1450;boss.y=800;
  plantStar(g,1380,760);p.charge=1;g.castSpell();const bx=boss.x;stepFields(g,.1);
  assert.ok(e.x<1430);assert.equal(boss.x,bx);e.x=2000;pending(g);assert.equal(e.hp,e.maxHp);
});
test('expired star nodes cannot amplify a later spell and changing rooms clears every job resource',()=>{
  for(let cls=0;cls<5;cls++){const {g,p}=arena(cls);plantStar(g,1500,760);p.job.edge=3;p.job.edgeLife=7;p.job.chimes=3;p.job.resolve=3;p.job.reagent=2;
    step(g,8.1);assert.equal(p.job.stars.length,0);g.loadRoom('moss-gallery');
    assert.deepEqual(p.job,{edge:0,edgeLife:0,follow:0,stars:[],chimes:0,resolve:0,reagent:0});
  }
});
test('cleric recast consumes choir and garden; crossing arms hit each enemy once',()=>{
  const {g,p}=arena(2),e=target(g,1310);p.charge=1;g.castSpell();pending(g);
  for(let i=0;i<3;i++)primary(g);assert.equal(p.job.chimes,3);
  p.skillCd=0;g.castSpell();assert.equal(p.job.chimes,0);assert.equal(g.combatFields[0].life,0);
  const hp=e.hp;pending(g);assert.equal(hp-e.hp,107);assert.equal(p.skillCd,2.2);
});
test('cleric weaving accelerates finite pulses but cannot manufacture extra healing or energy',()=>{
  const {g,p}=arena(2);target(g,1310);p.charge=1;g.castSpell();pending(g);p.hp=30;p.energy=0;
  const field=g.combatFields[0];let ticks=0;
  for(let i=0;i<25;i++){primary(g);field.tick=0;const before=p.hp;stepFields(g,.02);if(p.hp>before)ticks++;}
  assert.equal(ticks,6);assert.equal(p.hp,42);assert.equal(field.ticksLeft,0);
  g.player.x=2000;const hp=p.hp;stepFields(g,.6);assert.equal(p.hp,hp);
});
test('knight perfect guard reflects only frontal projectiles, instantly readies charge and earns two resolve',()=>{
  for(const dir of [-1,1]){const {g,p}=arena(3);Object.assign(p,{facing:dir,charging:true,guardAge:.1,guardReady:true,charge:.1});
    const s={x:p.x+dir*28,y:p.y-50,vx:-dir*100,vy:0,r:10,life:3,damage:20,friendly:false};g.projectiles=[s];g.projectileStep(.01);
    assert.equal(s.friendly,true);assert.equal(s.method,'flow');assert.equal(Math.sign(s.vx),dir);assert.equal(p.job.resolve,2);assert.equal(p.charge,1);assert.equal(p.hp,48);
    p.invuln=0;p.guardReady=true;const rear={...s,friendly:false,x:p.x-dir*28,vx:dir*100};g.projectiles=[rear];g.projectileStep(.01);assert.equal(rear.life,0);assert.equal(p.charging,false);
  }
});
test('knight J counter spends precision and resolve without also releasing K',()=>{
  const {g,p,held}=arena(3);target(g,1320);Object.assign(p,{charging:true,guardCounter:3,charge:1});p.job.resolve=3;held.add('attack');held.add('spell');
  g.playerStep(.01);assert.equal(p.charging,false);assert.equal(p.guardCounter,0);assert.equal(p.job.resolve,0);assert.equal(g.pendingAttacks.length,1);
  assert.equal(g.pendingAttacks[0].method,'blade');assert.equal(g.pendingAttacks[0].damage,72);
});
test('knight ultimate bastion removes hostile projectiles without turning them into rewards',()=>{
  const {g,p}=arena(3);p.energy=100;g.ultimate();const s={x:1200,y:740,vx:0,vy:0,life:1,friendly:false,damage:20,r:15};g.projectiles.push(s);
  stepFields(g,.01);g.projectileStep(.01);assert.equal(s.life,0);assert.equal(p.energy,0);assert.equal(p.hp,50);
});
test('alchemist rotates genuine reagent attachments and catalyst consumes a mixed formula once',()=>{
  const {g,p}=arena(4),e=target(g,1380);
  for(let i=0;i<3;i++){p.attackCd=0;g.slash();const s=g.projectiles.at(-1);assert.equal(s.reagent,i);s.x=e.x;s.y=e.y-40;s.vx=0;s.vy=0;s.gravity=0;g.projectileStep(.01);}
  assert.equal(e.reagents,7);assert.equal(p.job.reagent,0);
  g.castSpell();for(const s of g.projectiles){s.x=e.x;s.y=e.y-40;s.vx=0;s.vy=0;s.gravity=0;}g.projectileStep(.01);
  assert.equal(e.reagents,0);assert.equal(g.pendingAttacks.filter(a=>a.fx?.type==='reactionBloom').length,1);
  const reaction=g.pendingAttacks[0];assert.equal(reaction.procScale,0);assert.equal(reaction.fx.reagents,7);
  const energy=p.energy;pending(g);assert.equal(p.energy,energy);
});
test('alchemical chain has a hard victim cap and shared overlaps cannot multiply single-target bursts',()=>{
  const {g}=arena(4);const enemies=Array.from({length:8},(_,i)=>target(g,1360+i*35));for(const e of enemies){e.reagents=7;e.reagentLife=7;}
  g.castSpell();for(const s of g.projectiles){s.x=1380;s.y=760;s.vx=0;s.vy=0;s.gravity=0;}g.projectileStep(.01);
  assert.equal(enemies.filter(e=>e.reagents===0).length,4);assert.equal(g.pendingAttacks.length,4);
  const before=enemies[0].hp;pending(g);assert.ok(before-enemies[0].hp<=56,'only one 48-damage reaction plus expose rounding per victim');
});
test('reagents expire, root cannot freeze a boss, and reaction fields do not reattach consumed mixtures',()=>{
  const {g,p}=arena(4),e=target(g);e.reagents=7;e.reagentLife=.1;step(g,.2);assert.equal(e.reagents,0);
  const boss=g.spawnBoss('warden');boss.x=1380;boss.y=800;boss.reagents=6;boss.reagentLife=7;g.enemies=[boss];
  p.charge=1;g.castSpell();for(const s of g.projectiles){s.x=1380;s.y=715;s.vx=0;s.vy=0;s.gravity=0;}g.projectileStep(.01);pending(g);stepFields(g,.7);
  assert.equal(boss.root,undefined);assert.equal(boss.reagents,0);
});
test('each job receives only its own signature blessing and a visible actionable readout',()=>{
  for(let cls=0;cls<5;cls++){const {g}=arena(cls);g.rollReward();assert.equal(g.rewardChoices.length,3);assert.equal(g.rewardChoices.filter(b=>b.classId===cls).length,1);
    assert.ok(g.rewardChoices.every(b=>b.classId===undefined||b.classId===cls));const status=classReadout(g);assert.ok(status.hint.length>15);assert.equal(status.max,3);
  }
});
test('signature upgrades alter their advertised mechanics without unbounded resource counts',()=>{
  const {g:p}=arena(2);target(p,1310);p.mods.choirStep=1;p.castSpell();p.player.dashCd=.8;primary(p);assert.ok(p.player.dashCd<.7);
  const {g:m}=arena(1);m.mods.starLens=1;plantStar(m,1400,760);m.castSpell();assert.equal(m.player.job.stars.length,1);assert.equal(m.player.job.stars[0].x,m.player.x);
  const {g:w}=arena();w.mods.swordEncore=1;w.player.job.edge=3;w.player.charge=1;w.castSpell();assert.equal(w.pendingAttacks.length,4);assert.ok(Math.abs(w.pendingAttacks.reduce((s,a)=>s+a.damage,0)+w.projectiles[0].damage-148)<1e-8);
});
