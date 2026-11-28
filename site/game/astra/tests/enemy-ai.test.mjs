import test from 'node:test';
import assert from 'node:assert/strict';
import { ENEMY_TYPES, BOSS_TYPES } from '../js/enemy-data.js';
import { updateEnemy, updateBoss, mitigateEnemyHit, applyEnemyImpact } from '../js/enemy-ai.js';
import {encounterProfile} from '../js/encounters.js';
import {enemyActionFrame} from '../js/enemy-presentation.js';

function scene() {
  const g = { player: { x: 500, y: 650 }, currentRoom: { width: 1800, ground: 650, height: 810, platforms: [] }, enemies: [], threats: [], projectiles: [], clock: 1, roomTime: 1, random: () => .5, mods: {},
    effect() {}, text() {}, ui: { toast() {} }, sound: { play() {} }, impact() {}, hurt() { throw new Error('AI must defer damage to the shared threat simulation'); } };
  let id = 0;
  g.spawnEnemy = (kind, x = 800, y = 650) => {
    const e = { ...ENEMY_TYPES[kind], id: ++id, kind, x, y, vx: 0, vy: 0, maxHp: ENEMY_TYPES[kind].hp, facing: -1, cd: 0, state: 'idle', timer: 0, stun: 0, slow: 0, grounded: true };
    g.enemies.push(e);
    return e;
  };
  g.boss = kind => {
    const e = { ...BOSS_TYPES[kind], id: ++id, kind, boss: true, x: 1100, y: 650, vx: 0, vy: 0, maxHp: BOSS_TYPES[kind].hp, facing: -1, cd: 0, state: 'idle', timer: 0, stun: 0, slow: 0, grounded: true, phase: 1, stagger: 0, broken: 0 };
    g.enemies.push(e);
    return e;
  };
  return g;
}

function frame(g, e, dt = 1 / 60) {
  g.clock += dt;
  e.cd -= dt;
  e.stun = Math.max(0, e.stun - dt);
  (e.boss ? updateBoss : updateEnemy)(g, e, dt);
  for (const t of g.threats) { if (t.delay > 0) t.delay -= dt; else t.life -= dt; }
  g.threats = g.threats.filter(t => t.life > 0);
}

test('light attacks cannot repeatedly cancel an enemy commitment, heavy attacks can', () => {
  const g=scene(),e=g.spawnEnemy('lancer',650);
  updateEnemy(g,e,.01);
  assert.equal(applyEnemyImpact(g,e,20,'blade',1),true);
  g.clock+=.4;e.stun=0;e.state='idle';e.cd=0;updateEnemy(g,e,.01);
  assert.equal(e.state,'windup');assert.equal(e.committed,true);
  assert.equal(applyEnemyImpact(g,e,20,'blade',1),false);
  assert.equal(e.state,'windup');
  assert.equal(applyEnemyImpact(g,e,20,'plunge',1),true);
  assert.equal(e.state,'recover');
  assert.ok(g.threats.filter(t=>t.sourceId===e.id).every(t=>t.life===0));
});

test('armor commits through light hits while secondary and burn damage never build poise', () => {
  const g=scene(),e=g.spawnEnemy('guard',590);updateEnemy(g,e,.01);
  assert.equal(applyEnemyImpact(g,e,20,'blade',1),false);
  const poise=e.poise;
  applyEnemyImpact(g,e,100,'burn',1);applyEnemyImpact(g,e,100,'star',1,true);
  assert.equal(e.poise,poise);assert.equal(e.state,'windup');
  assert.equal(applyEnemyImpact(g,e,30,'resonance',1),true);
});

test('later boss phases threaten elevated campers with committed warning positions', () => {
  for(const kind of ['warden','colossus']) {
    const g=scene(),e=g.boss(kind);e.stageSeen=2;e.phase=2;e.hp=e.maxHp*.6;e.pattern=kind==='warden'?1:0;
    g.player.y=390;updateBoss(g,e,.01);
    const extra=g.threats.find(t=>t.label===(kind==='warden'?'花冠落种':'震落碎岩'));
    assert.ok(extra);assert.ok(extra.delay>=1.6);
    const x=extra.x;g.player.x+=500;updateBoss(g,e,.1);assert.equal(extra.x,x);
  }
});

test('sixteen combat roles use sixteen different verified model identities', () => {
  assert.equal(Object.keys(ENEMY_TYPES).length, 16);
  assert.equal(new Set(Object.values(ENEMY_TYPES).map(e => e.modelId)).size, 16);
  assert.equal(new Set(Object.values(ENEMY_TYPES).map(e => e.role)).size, 16);
});

test('a telegraphed attack keeps its original geometry and facing after the player crosses behind it', () => {
  const g = scene(), e = g.spawnEnemy('lancer', 650);
  updateEnemy(g, e, .01);
  assert.equal(e.state, 'windup');
  const geometry = g.threats.map(({ x, y, w, h }) => ({ x, y, w, h }));
  g.player.x = 1000;
  for (let i = 0; i < 30; i++) frame(g, e);
  assert.equal(e.attackDir, -1);
  assert.deepEqual(g.threats.map(({ x, y, w, h }) => ({ x, y, w, h })), geometry);
  assert.ok(g.threats.every(t => t.delay > 0), 'damage stays behind its visible warning');
});

test('at most two ordinary enemies can commit a special attack simultaneously', () => {
  const g = scene();
  g.currentRoom.pace='arrival';
  for (let i = 0; i < 8; i++) g.spawnEnemy(i % 2 ? 'lancer' : 'runner', 650 + i * 3);
  for (const e of g.enemies) {updateEnemy(g, e, .01);g.clock+=.33;}
  assert.equal(g.enemies.filter(e => ['windup', 'rush', 'active'].includes(e.state)).length, 2);
});

test('stunning one attacker cancels its pending hit without cancelling another attacker', () => {
  const g = scene(), a = g.spawnEnemy('lancer', 650), b = g.spawnEnemy('lancer', 640);
  updateEnemy(g, a, .01);g.clock+=.3; updateEnemy(g, b, .01);
  assert.ok(g.threats.some(t=>t.sourceId===b.id),'the second warning must exist before cancellation is tested');
  a.stun = .2; updateEnemy(g, a, .01);
  assert.ok(g.threats.filter(t => t.sourceId === a.id).every(t => t.life === 0));
  assert.ok(g.threats.filter(t => t.sourceId === b.id).every(t => t.life > 0));
  assert.equal(a.state, 'recover');
});

test('a rush cannot travel beyond the route committed before its windup', () => {
  const g = scene(), e = g.spawnEnemy('runner', 750);
  updateEnemy(g, e, .01);
  const a = { ...e.aiAction };
  for (let n = 0; n < 80; n++) frame(g, e);
  assert.ok(e.x >= a.originX - a.distance - .01, 'the committed rush cannot overshoot its warning');
  assert.equal(e.state, 'recover');
});

test('all three bosses announce distinct mechanics with enough time before any damage', () => {
  const firstMoves = [];
  for (const kind of Object.keys(BOSS_TYPES)) {
    const g = scene(), e = g.boss(kind);
    updateBoss(g, e, .01);
    e.state = 'idle'; e.cd = 0;
    updateBoss(g, e, .01);
    firstMoves.push(e.moveId);
    assert.ok(g.threats.length > 0, `${kind} must provide a readable warning`);
    assert.ok(g.threats.every(t => t.delay >= .9), `${kind} may not hit instantly`);
  }
  assert.equal(new Set(firstMoves).size, 3);
});

test('boss phases summon once and never leave more than two live supports', () => {
  for (const kind of ['warden', 'eclipse']) {
    const g = scene(), e = g.boss(kind);
    for (const ratio of [1, .65, .31]) {
      e.hp = e.maxHp * ratio;
      for (let n = 0; n < 20; n++) updateBoss(g, e, .016);
      assert.ok(g.enemies.filter(n => n.supportBossId === e.id && n.hp > 0).length <= 2);
    }
    assert.equal(e.phaseSummons.size, 3);
    assert.ok(e.supports.length <= 6);
    const count = e.supports.length;
    for (let n = 0; n < 100; n++) updateBoss(g, e, .016);
    assert.equal(e.supports.length, count, 'remaining in one phase cannot repeatedly spawn adds');
  }
});

test('destroyed boss supports grant stagger once even after they leave the active enemy array', () => {
  const g = scene(), e = g.boss('warden');
  updateBoss(g, e, .01);
  const support = e.supports[0].unit;
  support.hp = 0;
  g.enemies = g.enemies.filter(n => n !== support);
  updateBoss(g, e, .01);
  const stagger = e.stagger;
  updateBoss(g, e, .01);
  assert.equal(e.stagger, stagger);
  assert.equal(stagger, e.maxStagger * .5);
});

test('the colossus collision with the arena wall opens a finite damage window', () => {
  const g = scene(), e = g.boss('colossus');
  e.stageSeen = 1; e.phase = 1; e.pattern = 1; e.x = 200; g.player.x = 60;
  updateBoss(g, e, .01);
  assert.equal(e.moveId, 'armored-charge');
  for (let n = 0; n < 130 && !e.broken; n++) frame(g, e);
  assert.ok(e.broken > 2);
  assert.equal(e.x, 45);
  assert.equal(e.state, 'recover');
});

test('frontal armor rewards flanking, magic, plunge attacks, and stagger windows', () => {
  const g = scene(), e = g.spawnEnemy('guard', 650);
  assert.equal(mitigateEnemyHit(g, e, 100, 'blade', 1), 40);
  assert.equal(mitigateEnemyHit(g, e, 100, 'blade', -1), 100);
  assert.equal(mitigateEnemyHit(g, e, 100, 'star', 1), 80);
  assert.equal(mitigateEnemyHit(g, e, 100, 'plunge', 1), 100);
  e.state = 'recover';
  assert.equal(mitigateEnemyHit(g, e, 100, 'blade', 1), 100);
  assert.equal(mitigateEnemyHit(g, e, 0, 'blade', 1), 0);
});

test('healing selects a live injured ally and cannot resurrect a defeated target', () => {
  const g = scene(), e = g.spawnEnemy('healer', 800), ally = g.spawnEnemy('guard', 700);
  ally.hp = 20;
  updateEnemy(g, e, .01);
  assert.equal(e.aiAction.targetId, ally.id);
  ally.hp = 0;
  for (let n = 0; n < 70; n++) frame(g, e);
  assert.equal(ally.hp, 0);
});

test('unalerted enemies patrol their high ledge instead of chasing a player far below', () => {
  for (const kind of ['lancer', 'bomber', 'healer', 'sniper']) {
    const g = scene();
    g.currentRoom.ground = 1300;
    g.currentRoom.platforms = [{ x: 700, y: 520, w: 280 }];
    g.player = { x: 120, y: 1300 };
    const e = g.spawnEnemy(kind, 840, 520);
    for (let n = 0; n < 600; n++) frame(g, e);
    assert.equal(e.y, 520, `${kind} must preserve its floor until discovered`);
    assert.ok(e.x >= 724 && e.x <= 956);
    assert.equal(e.alerted, false);
    assert.equal(g.projectiles.length, 0);
    assert.equal(g.threats.length, 0);
  }
});

test('approaching a patrolling upper enemy activates its encounter without a room-wide trigger', () => {
  const g = scene();
  g.currentRoom.ground = 1300;
  g.currentRoom.platforms = [{ x: 700, y: 520, w: 280 }];
  g.player = { x: 120, y: 1300 };
  const e = g.spawnEnemy('lancer', 840, 520);
  frame(g, e);
  assert.equal(e.alerted, false);
  g.player = { x: 780, y: 520 };
  frame(g, e);
  assert.equal(e.alerted, true);
  assert.equal(e.state, 'windup');
  assert.ok(g.threats.some(t => t.sourceId === e.id));
});

test('ranged and support enemies stop at platform edges even when retreating from the player', () => {
  for (const kind of ['bomber', 'sniper', 'healer']) {
    const g = scene();
    g.currentRoom.ground = 1000;
    g.currentRoom.platforms = [{ x: 700, y: 520, w: 280 }];
    g.player = { x: 970, y: 520 };
    const e = g.spawnEnemy(kind, 725, 520);
    e.cd = 99;
    for (let n = 0; n < 120; n++) frame(g, e);
    assert.equal(e.y, 520, `${kind} cannot walk off the ledge while backing away`);
    assert.ok(e.x >= 722 && e.x <= 958);
  }
});

test('an alerted melee enemy may leave a platform to pursue the player below', () => {
  const g = scene();
  g.currentRoom.ground = 780;
  g.currentRoom.platforms = [{ x: 700, y: 520, w: 280 }];
  g.player = { x: 1100, y: 780 };
  const e = g.spawnEnemy('lancer', 950, 520);
  e.cd = 99;
  for (let n = 0; n < 180; n++) frame(g, e);
  assert.ok(e.x > 980);
  assert.equal(e.y, 780);
});

test('attack intent remains committed when its target briefly leaves detection range', () => {
  const g = scene(), e = g.spawnEnemy('lancer', 650);
  frame(g, e);
  const facing = e.facing, target = e.aimX;
  g.player = { x: 1700, y: 100 };
  for (let n = 0; n < 20; n++) frame(g, e);
  assert.equal(e.state, 'windup');
  assert.equal(e.facing, facing);
  assert.equal(e.aimX, target);
});

test('ordinary encounters sustain three/four commitments, hard trials five, without counting distant floors',()=>{
  for(const [biome,risk,hard,limit] of [['forest',false,false,3],['ruins',false,false,4],['water',true,false,4],['water',true,true,5]]){
    const g=scene();g.hard=hard;Object.assign(g.currentRoom,{biome,risk});
    const distant=g.spawnEnemy('lancer',1500,1200);distant.state='windup';
    for(let i=0;i<8;i++)g.spawnEnemy('lancer',630+i*4);
    for(const e of g.enemies.slice(1)){updateEnemy(g,e,.01);g.clock+=.33;}
    assert.equal(g.enemies.slice(1).filter(e=>e.state==='windup').length,limit);
  }
});
test('shell emits two low lanes, holds armor, then gives a punishable recovery',()=>{
  const g=scene(),e=g.spawnEnemy('shell',680);updateEnemy(g,e,.01);
  assert.equal(g.threats.length,2);assert.ok(g.threats.every(t=>t.h===62&&t.delay>=.9));
  assert.equal(mitigateEnemyHit(g,e,100,'blade',1),30);
  assert.equal(mitigateEnemyHit(g,e,100,'plunge',1),100);
  for(let i=0;i<77;i++)frame(g,e);
  assert.equal(e.state,'recover');assert.ok(e.timer>.6);assert.equal(mitigateEnemyHit(g,e,100,'blade',1),100);
});
test('hammer commits a smash and two expanding shockwave pairs; heavy impact cancels them',()=>{
  const g=scene(),e=g.spawnEnemy('hammer',650);updateEnemy(g,e,.01);
  assert.equal(g.threats.length,5);const geometry=g.threats.map(t=>[t.x,t.y,t.delay]);
  assert.ok(geometry[1][2]>geometry[0][2]);assert.ok(geometry[3][2]>geometry[1][2]);
  g.player.x=1100;updateEnemy(g,e,.05);assert.equal(e.aiAction.strikeX,500);
  applyEnemyImpact(g,e,20,'plunge',1);assert.ok(g.threats.every(t=>t.life===0));
});
test('fairy protection is an interruptible live link, never a permanent buff',()=>{
  const g=scene(),e=g.spawnEnemy('fairy',800),ally=g.spawnEnemy('lancer',650);updateEnemy(g,e,.01);
  assert.equal(e.aiAction.targetId,ally.id);
  assert.equal(mitigateEnemyHit(g,ally,100,'blade',1),100,'warning is not active protection');
  for(let i=0;i<50;i++)frame(g,e);
  assert.equal(e.state,'active');assert.equal(mitigateEnemyHit(g,ally,100,'blade',1),55);
  assert.equal(mitigateEnemyHit(g,ally,100,'plunge',1),100);
  applyEnemyImpact(g,e,20,'blade',1);assert.equal(mitigateEnemyHit(g,ally,100,'blade',1),100);
});
test('a fairy with no eligible ally can still attack instead of leaving an inert final enemy',()=>{
  const g=scene(),e=g.spawnEnemy('fairy',800);updateEnemy(g,e,.01);
  for(let i=0;i<52;i++)frame(g,e);
  assert.equal(g.projectiles.length,2);assert.ok(g.projectiles.every(s=>s.damage>0));
});
test('returning stars release only after the rabbit commits its aim',()=>{
  const g=scene(),e=g.spawnEnemy('rabbit',800);updateEnemy(g,e,.01);g.player.x=1300;
  for(let i=0;i<47;i++)frame(g,e);
  assert.equal(g.projectiles.length,2);assert.ok(g.projectiles.every(s=>s.vx<0&&s.returnAfter===.7&&s.life===1.5));
});
test('later boss follow-ups have separate warnings and do not remove the base safe response',()=>{
  for(const [kind,pattern,label] of [['warden',1,'回潮'],['colossus',2,'余震'],['eclipse',0,'尾光']]){
    const g=scene(),e=g.boss(kind);e.stageSeen=3;e.phase=3;e.hp=e.maxHp*.3;e.pattern=pattern;
    updateBoss(g,e,.01);const followup=g.threats.find(t=>t.label.includes(label));
    assert.ok(followup);assert.ok(followup.delay>=1.5);assert.ok(followup.h<70,'jump clears the low follow-up');
  }
});

test('commitments overlap with brief readable offsets instead of a single queue or a same-frame pileup',()=>{
  const g=scene();g.currentRoom.pace='assault';
  const a=g.spawnEnemy('lancer',630),b=g.spawnEnemy('sniper',900),c=g.spawnEnemy('rabbit',850);
  updateEnemy(g,a,.01);updateEnemy(g,b,.01);assert.equal(a.state,'windup');assert.equal(b.state,'idle');
  g.clock+=encounterProfile(g.currentRoom).beat+.001;updateEnemy(g,b,.01);
  assert.equal(b.state,'windup');assert.equal(a.state,'windup');
  g.clock+=.2;updateEnemy(g,c,.01);assert.equal(c.state,'windup');
  assert.ok(g.clock<1.5,'the three commitments begin within half a second');
});

test('every original enemy clip advances through preparation, contact and recovery under AI time',()=>{
  for(const kind of Object.keys(ENEMY_TYPES)){
    const g=scene(),e=g.spawnEnemy(kind,590);updateEnemy(g,e,.01);
    assert.equal(e.state,'windup',kind);assert.equal(enemyActionFrame(e),0,kind);
    const windup=e.timer;frame(g,e,windup*.5);const midpoint=enemyActionFrame(e);
    assert.ok(midpoint>0&&midpoint<.4,kind);
    frame(g,e,windup*.5+.001);const contact=enemyActionFrame(e);
    assert.ok(contact>=midpoint&&contact<.7,kind);
    for(let n=0;n<200&&e.state!=='recover';n++)frame(g,e,1/120);
    assert.equal(e.state,'recover',kind);assert.equal(e.anim,'attack',kind);
    assert.ok(enemyActionFrame(e)>contact,kind);
    const pose=enemyActionFrame(e);assert.equal(enemyActionFrame(e),pose,'reading the pose never advances simulation');
    e.stun=.1;assert.equal(enemyActionFrame(e),null,'damage interrupts presentation');
  }
});

test('a lone healer attacks and nearby flying enemies follow a change in elevation',()=>{
  const g=scene(),healer=g.spawnEnemy('healer',800);updateEnemy(g,healer,.01);
  for(let i=0;i<55;i++)frame(g,healer);
  assert.ok(g.projectiles.length>0&&g.projectiles.every(s=>s.damage>0));
  const flyer=g.spawnEnemy('mage',900);flyer.baseY=515;flyer.y=515;flyer.cd=10;g.player.y=350;
  for(let i=0;i<60;i++)frame(g,flyer);
  assert.ok(flyer.baseY<450,'flight closes the vertical distance instead of staying at its spawn height');
});
