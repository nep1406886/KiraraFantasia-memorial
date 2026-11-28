import test from 'node:test';
import assert from 'node:assert/strict';
import {Game} from '../js/game.js';
import {CHARACTERS} from '../js/data.js';
import {resolveAttack,stepFields,gainShield} from '../js/class-combat.js';

globalThis.localStorage={getItem(){return null;},setItem(){},removeItem(){}};
function arena(cls,offset=180,dir=1){
  const held=new Set(),g=new Game({has:k=>held.has(k),tap:()=>false,up:()=>false,clear(){held.clear();},end(){}},{unlock(){},setVolume(){},pause(){},music(){},play(){}});
  g.ui={hideOverlay(){},toast(){}};g.start({...CHARACTERS[0],classId:cls});g.random=()=>.99;
  g.currentRoom={...g.currentRoom,width:3000,height:1000,ground:800,platforms:[],hazards:[]};g.enemies=[];g.projectiles=[];
  Object.assign(g.player,{x:1200,y:800,facing:dir,hp:30,invuln:0});
  const target=g.spawnEnemy('sprout',1200+dir*offset,800);target.hp=target.maxHp=100000;target.radius=38;
  return {g,held,target};
}
function step(g,dt=1/60){
  g.clock+=dt;g.playerStep(dt);
  for(const a of g.pendingAttacks){a.time-=dt;if(a.time<=0&&!a.done){a.done=true;resolveAttack(g,a);}}
  g.pendingAttacks=g.pendingAttacks.filter(a=>!a.done);stepFields(g,dt);g.projectileStep(dt);
  for(const e of g.enemies)e.exposed=Math.max(0,(e.exposed||0)-dt);
  g.effects=[];g.particles=[];g.floaters=[];
}
function settle(g,seconds=4){for(let i=0;i<seconds*60;i++)step(g);}
function oneSkill(cls,full,mods={},offset=180){
  const {g,target}=arena(cls,offset);g.mods={...mods};g.player.charge=full?1:0;g.castSpell();settle(g);
  return {g,damage:target.maxHp-target.hp};
}

test('all jobs gain meaningful single-target damage from a full charge',()=>{
  for(let cls=0;cls<5;cls++){
    const quick=oneSkill(cls,false),full=oneSkill(cls,true);
    assert.ok(quick.damage>=25,`job ${cls}: a quick skill must connect`);
    assert.ok(full.damage>=quick.damage*2.2,`job ${cls}: ${quick.damage} quick vs ${full.damage} charged`);
    assert.ok(full.damage<190,`job ${cls}: baseline skill must leave bosses room to respond`);
    assert.ok(full.g.player.energy>=5.8&&full.g.player.energy<=6.1,`job ${cls}: shared full-cast energy budget`);
  }
});
test('stationary 12-second rotations reward weaving without erasing defensive roles',()=>{
  const results=[];
  for(let cls=0;cls<5;cls++){
    const {g,held}=arena(cls);
    for(let frame=0;frame<720;frame++){
      held.clear();g.player.x=1200;g.player.vx=0;
      if(g.player.skillCd>0)held.add('attack');else if(g.player.charge<1)held.add('spell');
      step(g);
    }
    const dps=g.stats.damage/12;results.push(dps);
    assert.ok(dps>=55&&dps<=100,`job ${cls}: ${dps.toFixed(1)} DPS outside baseline role budget`);
    assert.ok(g.player.hp<=60,`job ${cls}: sustain must not refill health in one rotation`);
    assert.ok(g.player.shield<=35,`job ${cls}: ordinary skills cannot exceed their shield cap`);
  }
  assert.ok(results[0]>results[2]&&results[1]>results[3],'offensive roles trade sustain for damage');
});
test('flasks hit close and distant targets in either direction, including upper targets',()=>{
  for(const dir of [-1,1])for(const distance of [90,180,480])for(const height of [0,180]){
    const {g,target}=arena(4,distance,dir);target.y-=height;g.player.charge=1;g.castSpell();settle(g,2);
    assert.ok(target.hp<target.maxHp,`miss at direction ${dir}, distance ${distance}, height ${height}`);
  }
});
test('extra projectiles widen coverage with a bounded damage gain and unchanged energy',()=>{
  for(let cls=0;cls<5;cls++){
    const normal=oneSkill(cls,true),expanded=oneSkill(cls,true,{spellCount:2});
    const ratio=expanded.damage/normal.damage;
    assert.ok(ratio>=1.25&&ratio<=1.55,`job ${cls}: expansion ratio ${ratio}`);
    assert.ok(Math.abs(normal.g.player.energy-expanded.g.player.energy)<.05,`job ${cls}: volley must divide energy`);
  }
});
test('cleric and alchemist fields trigger lifesteal and chain without repeated light-hit interruption',()=>{
  for(const cls of [2,4]){
    const {g,target}=arena(cls);g.mods={leech:.02,chain:.35,echo:.4};g.player.charge=1;g.castSpell();
    for(let i=0;i<45;i++)step(g);
    g.pendingAttacks=[];g.projectiles=[];g.player.hp=30;g.player.energy=0;
    const nearby=g.spawnEnemy('sprout',target.x+40,target.y);nearby.hp=nearby.maxHp=10000;
    for(const e of g.enemies){e.state='idle';e.stun=0;e.poise=0;}
    const hp=target.hp;stepFields(g,.61);
    assert.ok(target.hp<hp);assert.ok(nearby.hp<nearby.maxHp);assert.ok(g.player.hp>30);assert.ok(g.player.energy>0);
    assert.equal(target.stun,0,'periodic damage cannot keep cancelling telegraphs');
  }
});
test('empty prayer casts cannot heal and recasts consume rather than stack gardens',()=>{
  const {g}=arena(2);g.enemies=[];
  for(let i=0;i<8;i++){g.player.skillCd=0;g.player.charge=1;g.castSpell();step(g);assert.equal(g.combatFields.length,i%2===0?1:0);}
  settle(g);assert.equal(g.player.hp,30);assert.equal(g.player.energy,0);
});
test('periodic fields do not spend the next deliberate counterattack',()=>{
  const {g,target}=arena(2);g.player.counterTime=3;
  g.combatFields=[{type:'sanctuary',x:target.x,y:target.y-40,r:100,life:1,tick:0,interval:.6,damage:12,method:'star',procScale:.2}];
  stepFields(g,.01);assert.equal(g.player.counterTime,3);
  g.damageEnemy(target,20,'blade');assert.equal(g.player.counterTime,0);
});
test('granting a lower-cap shield never consumes an existing stronger shield',()=>{
  const {g}=arena(2);g.player.shield=60;gainShield(g.player,4,20);assert.equal(g.player.shield,60);
  g.player.character.elementTrait={id:'earth'};g.damageEnemy(g.enemies[0],10,'star');assert.equal(g.player.shield,60);
  g.player.chain=1;g.player.chainTimer=1;g.slash();resolveAttack(g,g.pendingAttacks[0]);assert.equal(g.player.shield,60);
});
test('warrior sword momentum requires a hit and divides one amplified skill across its cuts',()=>{
  const {g,target}=arena(0);g.player.chain=1;g.player.chainTimer=1;g.slash();resolveAttack(g,g.pendingAttacks[0]);
  assert.equal(g.player.job.edge,1);g.pendingAttacks=[];g.player.charge=1;g.castSpell();
  assert.ok(Math.abs(g.projectiles[0].damage+g.pendingAttacks[0].damage-116)<1e-8);assert.equal(g.player.job.edge,0);
  g.player.skillCd=0;g.player.charge=1;g.castSpell();assert.equal(g.projectiles.at(-1).damage,100);
  g.player.attackCd=0;g.player.chain=1;target.x=2900;g.slash();resolveAttack(g,g.pendingAttacks.at(-1));assert.equal(g.player.job.edge,0);
});
test('knight precision window, rear vulnerability, counter consumption and on-hit shield are distinct',()=>{
  for(const dir of [-1,1]){
    const {g}=arena(3,180,dir),p=g.player;p.charging=true;p.guardAge=.1;
    g.hurt(20,p.x+dir*100);assert.equal(p.hp,28);assert.equal(p.guardCounter,3);
    p.skillCd=0;p.charge=1;g.castSpell();assert.equal(p.guardCounter,0);assert.equal(p.shield,0);
    assert.ok(Math.abs(g.pendingAttacks[0].damage-118.8*1.16)<1e-8);assert.equal(p.job.resolve,0);resolveAttack(g,g.pendingAttacks[0]);assert.equal(p.shield,8);
    p.shield=0;p.hp=30;p.charging=true;p.guardAge=.1;p.guardReady=true;p.invuln=0;
    g.hurt(20,p.x-dir*100);assert.equal(p.hp,10);assert.equal(p.charging,false);assert.equal(p.guardCounter,0);
  }
});
test('alchemical reaction rewards an already exposed enemy, not another bottle from the same cast',()=>{
  const plain=oneSkill(4,false);
  const {g,target}=arena(4);target.exposed=3;g.castSpell();settle(g);
  assert.ok(target.maxHp-target.hp>plain.damage*1.2);
});
test('all ultimates use ultimate bonuses only, cancel held skills, and cannot recharge themselves',()=>{
  for(let cls=0;cls<5;cls++){
    const hit=mods=>{
      const {g,target}=arena(cls);g.mods=mods;g.player.character.elementTrait={id:'water'};
      Object.assign(g.player,{charging:true,charge:.8,energy:100,skillCd:5});g.ultimate();
      assert.equal(g.player.charging,false);assert.equal(g.player.charge,0);assert.equal(g.player.skillCd,5);
      settle(g,5);assert.equal(g.player.energy,mods.ultPower?20:0);return target.maxHp-target.hp;
    };
    const base=hit({}),skill=hit({spellDamage:.28}),ult=hit({ultPower:.35});
    assert.equal(skill,base,`job ${cls}: skill-only blessings must not buff Q`);
    assert.ok(ult/base>1.3&&ult/base<1.4,`job ${cls}: apply ultimate multiplier once`);
  }
});
test('airborne projectile bonuses remain tied to release even after landing',()=>{
  const {g,target}=arena(1,480);g.mods.airDamage=.3;g.player.grounded=false;g.slash();g.player.grounded=true;settle(g,1);
  assert.equal(target.maxHp-target.hp,23);
});
test('a held spell waits for attack recovery and the ready cue matches the full meter',()=>{
  const {g,held}=arena(1);g.player.attackCd=.2;held.add('spell');held.add('attack');
  for(let i=0;i<10;i++)step(g);assert.equal(g.player.charging,false);assert.equal(g.projectiles.length,0);
  for(let i=0;i<60;i++)step(g);assert.equal(g.player.charge,1);
  held.clear();step(g);assert.equal(g.player.skillCd,2.8);assert.ok(g.pendingAttacks.some(a=>a.fx?.type==='starCollapse'));assert.ok(g.combatFields.some(f=>f.type==='gravity'));
});
