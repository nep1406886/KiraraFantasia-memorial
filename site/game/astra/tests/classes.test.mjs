import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../js/game.js';
import {CHARACTERS} from '../js/data.js';
import {resolveAttack,stepFields} from '../js/class-combat.js';
globalThis.window={location:{protocol:'http:'}};
const {nativeEffectFor}=await import('../js/native-vfx.js');
globalThis.localStorage={getItem(){return null;},setItem(){},removeItem(){}};
function setup(cls=0){
  const held=new Set(),input={has:k=>held.has(k),tap:()=>false,up:()=>false,clear(){held.clear();},end(){}};
  const g=new Game(input,{unlock(){},setVolume(){},pause(){},music(){},play(){}});
  g.ui={hideOverlay(){},toast(){},end(){},reward(){}};g.start({...CHARACTERS[0],classId:cls,id:'test-'+cls});g.random=()=>.99;
  g.currentRoom={...g.currentRoom,width:2400,ground:700,platforms:[],hazards:[]};Object.assign(g.player,{x:600,y:700,invuln:0});g.enemies=[];g.effects=[];g.projectiles=[];return {g,held};
}
function enemy(g,x,y=700){const e=g.spawnEnemy('sprout',x,y);e.hp=e.maxHp=10000;e.radius=25;return e;}
test('melee left and right attacks hit only the committed forward side and emit at impact',()=>{
  for(const cls of [0,3])for(const dir of [-1,1]){
    const {g}=setup(cls);g.player.facing=dir;const front=enemy(g,600+dir*110),back=enemy(g,600-dir*110);
    g.slash();assert.equal(g.effects.some(f=>['slash','thrust'].includes(f.type)),false);
    const a=g.pendingAttacks[0];g.player.facing=-dir;resolveAttack(g,a);
    assert.ok(front.hp<front.maxHp);assert.equal(back.hp,back.maxHp);
    const f=g.effects.find(f=>['slash','thrust'].includes(f.type));assert.equal(f.dir,dir);assert.equal(f.x,a.x);
    assert.equal(nativeEffectFor(f,g.player.character).mirror,dir>0);
  }
});
test('knight lance does not hit an enemy on a separate upper platform',()=>{
  const {g}=setup(3);const high=enemy(g,710,460),front=enemy(g,710);g.slash();resolveAttack(g,g.pendingAttacks[0]);assert.equal(high.hp,high.maxHp);assert.ok(front.hp<front.maxHp);
});
test('mage primary travels at range and remains a primary blessing and mark',()=>{
  const {g}=setup(1);const e=enemy(g,1000);g.mods.meleeDamage=.4;g.slash();assert.equal(g.pendingAttacks.length,0);assert.equal(g.projectiles.length,1);
  for(let i=0;i<50;i++)g.projectileStep(.01);
  assert.ok(e.maxHp-e.hp>=25);assert.ok(g.player.marks.blade>0);assert.equal(g.player.marks.star,0);
});
test('priest third primary grants a shield only after hitting',()=>{
  const {g}=setup(2);g.player.chain=1;g.player.chainTimer=1;g.slash();resolveAttack(g,g.pendingAttacks[0]);assert.equal(g.player.shield,0);
  enemy(g,755);resolveAttack(g,g.pendingAttacks[0]);assert.equal(g.player.shield,4);
});
test('sanctuary heals inside its actual radius, stops at expiry and is cleared on room transition',()=>{
  const {g}=setup(2);g.player.hp=50;g.player.charge=1;g.castSpell();assert.equal(g.projectiles.length,0);assert.equal(g.combatFields.length,1);
  stepFields(g,.61);assert.equal(g.player.hp,50,'empty fields cannot heal');enemy(g,740);stepFields(g,.6);assert.equal(g.player.hp,52);g.player.x=1800;stepFields(g,.6);assert.equal(g.player.hp,52);
  stepFields(g,4);assert.equal(g.combatFields.length,0);g.player.skillCd=0;g.castSpell();g.loadRoom('moss-gallery');assert.equal(g.combatFields.length,0);
});
test('knight guards only the front while charging and can release after blocking',()=>{
  const {g}=setup(3);g.player.charging=true;g.player.charge=.8;g.player.guardAge=.6;const hp=g.player.hp;g.hurt(20,750);assert.ok(Math.abs(hp-g.player.hp-7.6)<1e-8);assert.equal(g.player.charging,true);
  g.player.invuln=0;g.hurt(20,450);assert.ok(Math.abs(hp-g.player.hp-27.6)<1e-8);assert.equal(g.player.charging,false);
  g.player.charge=1;g.castSpell();assert.ok(g.pendingAttacks[0].force);assert.ok(g.player.invuln>0);
});
test('knight block effects face the incoming front on either side; rear hits never show a block',()=>{
  for(const dir of [-1,1]){
    const {g}=setup(3);Object.assign(g.player,{facing:dir,charging:true,charge:.8});
    g.hurt(20,g.player.x+dir*100);
    const shield=g.effects.find(f=>f.type==='guard'&&f.phase==='block');
    assert.equal(shield.dir,dir);assert.equal(shield.x,g.player.x+dir*48);
    assert.equal(nativeEffectFor(shield,g.player.character).mirror,dir>0);
    g.effects=[];g.player.invuln=0;g.hurt(20,g.player.x-dir*100);
    assert.equal(g.effects.some(f=>f.type==='guard'),false);
  }
});
test('holding guard owns one effect that follows movement and turns, and dash cancels it',()=>{
  const {g}=setup(3);g.player.charging=true;
  for(let i=0;i<180;i++)g.fxStep(1/60);
  const guard=g.effects.find(f=>f.type==='guard');assert.ok(guard);
  assert.equal(g.effects.filter(f=>f.type==='guard').length,1);
  Object.assign(g.player,{x:900,y:530,facing:-1,charge:1});g.fxStep(1/60);
  assert.equal(guard.x,852);assert.equal(guard.y,466);assert.equal(guard.dir,-1);assert.equal(guard.charge,1);
  g.dash();g.fxStep(1/60);assert.equal(g.effects.some(f=>f.type==='guard'),false);
});
test('released shield follows the rush without retaining the held shield, then expires',()=>{
  const {g}=setup(3);g.player.charging=true;g.player.charge=1;g.fxStep(.01);g.castSpell();
  g.player.x+=120;g.player.y-=40;g.fxStep(.1);
  assert.equal(g.effects.filter(f=>f.type==='guard').length,1);
  const rush=g.effects.find(f=>f.type==='guard');assert.equal(rush.phase,'rush');assert.equal(rush.x,g.player.x+48);assert.equal(rush.y,g.player.y-64);
  g.fxStep(.3);assert.equal(g.effects.some(f=>f.type==='guard'),false);
});
test('held shield is cleared by a room transition and other jobs do not acquire it',()=>{
  const {g}=setup(3);g.player.charging=true;g.fxStep(.01);g.loadRoom('moss-gallery');g.fxStep(.01);
  assert.equal(g.effects.some(f=>f.type==='guard'),false);
  for(const cls of [0,1,2,4]){const {g}=setup(cls);g.player.charging=true;g.fxStep(.01);assert.equal(g.effects.some(f=>f.type==='guard'),false);}
});
test('alchemist flasks detonate once on contact and primary explosions retain primary bonuses',()=>{
  const {g}=setup(4);const e=enemy(g,700);g.slash();const s=g.projectiles[0];s.x=700;s.y=660;s.vx=0;s.vy=0;s.gravity=0;
  g.projectileStep(.01);const damage=e.maxHp-e.hp;assert.ok(damage>0);assert.equal(g.projectiles.length,0);assert.ok(g.player.marks.blade>0);g.projectileStep(.01);assert.equal(e.maxHp-e.hp,damage);
});
test('alchemist charged bottles burst on platforms and create finite debuff fields',()=>{
  const {g}=setup(4);g.player.charge=1;g.castSpell();const s=g.projectiles[0];g.projectiles=[s];g.currentRoom.platforms=[{x:680,y:500,w:200}];s.x=720;s.y=498;s.vy=200;s.vx=0;
  g.projectileStep(.02);assert.equal(g.projectiles.length,0);assert.equal(g.combatFields.length,1);assert.equal(g.combatFields[0].y,495);
  const e=enemy(g,720,535);stepFields(g,.7);assert.ok(e.exposed>0);assert.ok(e.slow>0);stepFields(g,3);assert.equal(g.combatFields.length,0);
});
test('all five primaries and skills obey cooldowns and preserve attack build categories',()=>{
  for(let cls=0;cls<5;cls++){
    const {g}=setup(cls);g.slash();const n=g.projectiles.length+g.pendingAttacks.length;g.slash();assert.equal(g.projectiles.length+g.pendingAttacks.length,n);
    assert.ok([...g.projectiles,...g.pendingAttacks].every(a=>a.method==='blade'));
    g.projectiles=[];g.pendingAttacks=[];g.player.charge=1;g.castSpell();const k=g.projectiles.length+g.pendingAttacks.length+g.combatFields.length;g.castSpell();assert.equal(g.projectiles.length+g.pendingAttacks.length+g.combatFields.length,k);
    assert.ok([...g.projectiles,...g.pendingAttacks,...g.combatFields].every(a=>a.method==='star'));
  }
});
test('five ultimates express direct slash, scheduled meteors, sanctuary, lances and reactions',()=>{
  for(let cls=0;cls<5;cls++){
    const {g}=setup(cls),e=enemy(g,800);g.player.energy=100;g.ultimate();assert.ok(g.player.energy<100);
    if(cls===0)assert.ok(e.hp<e.maxHp);
    if(cls===1)assert.equal(g.pendingAttacks.filter(a=>a.fx?.type==='meteor').length,3);
    if(cls===2){assert.equal(g.combatFields[0].type,'sanctuary');assert.ok(g.player.shield>=24);}
    if(cls===3){assert.equal(g.projectiles.filter(s=>s.visual==='lance').length,3);assert.ok(g.player.shield>=30);}
    if(cls===4){assert.equal(g.combatFields.length,3);assert.equal(g.pendingAttacks.length,3);}
  }
});
test('attack facing stays committed during input reversal, then unlocks after recovery',()=>{
  const {g,held}=setup();g.slash();held.add('left');g.playerStep(.02);assert.equal(g.player.facing,1);g.player.attackTime=0;g.playerStep(.02);assert.equal(g.player.facing,-1);
});

test('all five ultimates place original art at the committed hit or field, in both directions',()=>{
  for(let cls=0;cls<5;cls++)for(const dir of [-1,1]){
    const {g}=setup(cls);g.player.facing=dir;g.player.energy=100;g.ultimate();
    assert.equal(g.effects.some(f=>f.type==='ultimate'),false,'no unrelated universal burst at the player');
    const attacks=[...g.pendingAttacks];g.player.facing=-dir;
    for(const attack of attacks){resolveAttack(g,attack);const f=g.effects.find(f=>f.ultimate&&f.x===attack.x&&f.y===attack.y);assert.ok(f);assert.equal(f.dir,dir);}
    const original=g.effects.filter(f=>f.ultimate);assert.ok(original.length>0);
    for(const f of original){
      const spec=nativeEffectFor(f,g.player.character);assert.equal(spec.centered,true);
      if(cls===0||cls===3){assert.ok((f.x-g.player.x)*dir>200);assert.equal(spec.mirror,dir>0);}
      if(cls===2){assert.equal(f.x,g.player.x);assert.equal(f.y,g.player.y-60);}
    }
  }
});
test('alchemist ultimate fields cannot tick before their corresponding burst',()=>{
  const {g}=setup(4);g.player.energy=100;g.ultimate();const e=enemy(g,1095);
  for(let i=0;i<10;i++)stepFields(g,.01);
  assert.equal(e.hp,e.maxHp);assert.ok(g.combatFields.every(f=>f.life===3));
  assert.ok(g.combatFields[2].delay>.4);
});
test('melee launch visuals tilt upward for either committed facing',()=>{
  for(const cls of [0,3])for(const dir of [-1,1]){
    const {g}=setup(cls);g.player.facing=dir;g.slash('launcher');resolveAttack(g,g.pendingAttacks[0]);
    const f=g.effects.find(f=>['slash','thrust'].includes(f.type));assert.ok(nativeEffectFor(f,g.player.character).turn*dir>0);
  }
});
