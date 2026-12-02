import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../js/game.js';
import { BOONS, CHARACTERS, activeSynergies, synergyHintFor } from '../js/data.js';
import { damageValue, landOnPlatforms, seeded } from '../js/math.js';
import { START_ROOM, getRoom, unlockBoss } from '../js/world.js';
import {relicValue} from '../js/encounters.js';
import {resolveAttack} from '../js/class-combat.js';
import {encodeBackup,decodeBackup,installBackup,readSlots} from '../js/journey-backup.js';

const saved = new Map();
globalThis.localStorage = {
  getItem: key => saved.get(key) ?? null,
  setItem: (key, value) => saved.set(key, String(value)),
  removeItem: key => saved.delete(key),
};

function makeGame({ reset = true, start = true, empty = true } = {}) {
  if (reset) saved.clear();
  const calls = { ends: [], sounds: [], rewards: [] };
  const held = new Set(), taps = new Set();
  const input = { has: key => held.has(key), tap: key => taps.delete(key), up: () => false,
    clear() { held.clear(); taps.clear(); }, end() { taps.clear(); },
    press(key) { taps.add(key); }, hold(key) { held.add(key); } };
  const sound = {
    unlock() {}, setVolume() {}, pause() {}, music() {},
    play(name) { calls.sounds.push(name); },
  };
  const game = new Game(input, sound);
  game.ui = {
    title() {}, hideOverlay() {}, pause() {}, map() {}, loading() {}, toast() {},
    reward(choices) { calls.rewards.push(choices); },
    end(victory) { calls.ends.push({ victory, hp: game.player.hp, score: game.stats.score }); },
  };
  if (start) {
    // Without a stage the async method completes initialization before its return.
    game.start();
    assert.ok(game.player);
    game.random = seeded(80317);
    if (empty) game.enemies = [];
    game.projectiles = [];
    game.hitstop = 0;
    game.player.invuln = 0;
  }
  return { game, calls, input };
}

test('backup files round trip both slots, reject invalid nested data and preserve the local saves on write failure', () => {
  const {game}=makeGame({empty:false});
  game.loadRoom('rose-hall');game.saveRun();
  const catalog={characters:CHARACTERS,weapons:[]};
  const run=game.savedJourney(), checkpoint=game.savedJourney(true);
  const file=encodeBackup(run,checkpoint);
  const backup=decodeBackup(file,catalog);
  assert.deepEqual(backup,{run,checkpoint});
  for (const corrupt of [
    data=>data.version++, data=>data.checkpoint.seed++, data=>data.run.characterId='unknown',
    data=>data.run.exploration.rooms['rose-hall'].survey=[17], data=>data.run.roomId='unknown',
    data=>data.run.weaponId='unknown', data=>data.run.stats.time='broken',
  ]) {
    const data=JSON.parse(file);corrupt(data);
    assert.throws(()=>decodeBackup(JSON.stringify(data),catalog));
  }
  delete backup.run.savedAt;
  assert.deepEqual(decodeBackup(encodeBackup(backup.run,null),catalog),{run:backup.run,checkpoint:null});
  const previous=readSlots(localStorage);
  const full={...localStorage,setItem(key,value){if(key==='astra.checkpoint.v1')throw Error('quota');localStorage.setItem(key,value);}};
  assert.throws(()=>installBackup(full,backup,previous),/quota/);
  assert.deepEqual(readSlots(localStorage),previous);
  assert.throws(()=>installBackup(localStorage,backup,[null,null]),/已更新/);
  installBackup(localStorage,{run:backup.run,checkpoint:null},previous);
  assert.equal(game.savedJourney(true),null);
  assert.deepEqual(game.savedJourney(),backup.run);
});

test('all 27 walking routes round trip without changing screen position, velocity or carried class resources',()=>{
  const {game,input}=makeGame();
  for(const room of game.rooms)for(const door of room.doors){
    for(const key of [door.requires,door.seal,door.shortcut].flat().filter(Boolean))game.exploration.flags[key]=true;
  }
  let count=0;
  for(const room of game.rooms)for(const door of room.doors.filter(d=>d.walk?.side===1)){
    game.loadRoom(room.id);game.roomClear=true;
    const p=game.player;Object.assign(p,{x:door.walk.edge,y:door.y-26,vx:360,vy:-60,grounded:false,skillCd:1.5,invuln:.25});
    p.job.chimes=2;game.camera=p.x-620;game.cameraY=p.y-440;
    game.pendingAttacks.push({x:p.x+40,y:p.y-80,originX:p.x});
    game.projectiles.push({x:p.x+60,y:p.y-20,friendly:true},{x:p.x,y:p.y,friendly:false});
    input.hold('right');assert.ok(game.crossRoad(),door.id);
    assert.equal(game.currentRoom.id,door.to);assert.equal(p.x-game.camera,620);assert.equal(p.y-game.cameraY,440);
    assert.ok(input.has('right'));assert.deepEqual([p.vx,p.vy,p.grounded,p.skillCd,p.invuln,p.job.chimes],[360,-60,false,1.5,.25,2]);
    assert.deepEqual(game.pendingAttacks,[{x:p.x+40,y:p.y-80,originX:p.x}]);
    assert.deepEqual(game.projectiles,[{x:p.x+60,y:p.y-20,friendly:true}]);
    input.clear();input.hold('left');p.vx=-360;game.roomClear=true;assert.ok(game.crossRoad());
    assert.deepEqual([game.currentRoom.id,p.x,p.y],[room.id,door.walk.edge,door.y-26]);count++;
  }
  assert.equal(count,27);
});

test('a seal, a live boss and the wrong floor cannot be bypassed at walking boundaries',()=>{
  const {game,input}=makeGame();
  for(const [id,side] of [['moss-gallery',1],['root-sanctum',-1],['rose-entry',1]]){
    game.loadRoom(id);const gate=game.currentRoom.doors.find(d=>d.walk?.side===side);
    if(id==='root-sanctum')game.exploration.flags.roseSeal=true;
    Object.assign(game.player,{x:gate.walk.edge,y:game.currentRoom.ground,vx:side*350});
    input.hold(side>0?'right':'left');assert.equal(game.crossRoad(),false,id);
    assert.equal(game.currentRoom.id,id);
  }
});

test('dropping through a floor lands on the lower floor without consuming a jump press twice',()=>{
  const {game,input}=makeGame();game.loadRoom('script-hall');game.enemies=[];
  const top=game.currentRoom.platforms.find(p=>p.y===game.currentRoom.ground-1040&&p.w>800);
  Object.assign(game.player,{x:top.x+500,y:top.y,vy:0,vx:0,grounded:true,jumps:0});
  input.hold('down');input.press('jump');game.playerStep(1/60);
  assert.ok(game.player.y>top.y&&game.player.vy>0);assert.equal(game.player.jumpBuffer,0);
  for(let i=0;i<100&&!game.player.grounded;i++)game.playerStep(1/60);
  assert.ok(game.player.grounded&&game.player.y>top.y&&game.player.y<game.currentRoom.ground);
  game.player.y=game.currentRoom.ground;game.player.grounded=true;input.press('jump');game.playerStep(1/60);assert.ok(game.player.vy<0);
});
test('seals require their guardians but never a distant patrol, and activate only once',()=>{
  const {game}=makeGame();game.loadRoom('rose-sanctum');Object.assign(game.player,game.currentRoom.seal);
  assert.equal(game.interact(),false);assert.equal(game.sealGuardians().length,4);
  game.enemies=game.enemies.filter(e=>!game.currentRoom.seal.guardians.includes(e.spawnKey));
  assert.ok(game.enemies.length>0);assert.equal(game.roomClear,false);
  assert.equal(game.interact(),true);assert.ok(game.exploration.flags.roseSeal&&game.exploration.flags.roseReturn);
  const score=game.stats.score;assert.equal(game.interact(),false);assert.equal(game.stats.score,score);
  game.loadRoom('rose-entry');const back=game.currentRoom.doors.find(d=>d.to==='rose-sanctum');Object.assign(game.player,back);assert.equal(game.interact(),true);
});
test('castle passage rooms do not generate altar rewards on clear',()=>{
  const {game}=makeGame();game.loadRoom('rose-entry');game.enemies=[];game.clearRoom();Object.assign(game.player,game.altar());
  assert.equal(game.findInteraction(),null);game.openReward();assert.equal(game.mode,'playing');
});
test('lamp travel needs a lit safe source and destination and preserves defeated enemies',()=>{
  const {game}=makeGame();game.loadRoom('rose-entry');game.enemies=[];Object.assign(game.player,game.currentRoom.rest);
  assert.equal(game.interact(),true);assert.deepEqual(game.exploration.lamps,['rose-entry']);
  game.loadRoom('dawn-gate');game.enemies=[];Object.assign(game.player,game.currentRoom.rest);assert.equal(game.interact(),true);
  game.mode='map';assert.equal(game.travelTo('rose-entry'),true);assert.equal(game.player.x,game.currentRoom.rest.x);assert.equal(game.enemies.length,0);
  game.player.x+=500;assert.equal(game.travelTo('dawn-gate'),false);Object.assign(game.player,game.currentRoom.rest);
  const e=game.spawnEnemy('wolf',game.player.x+250,game.player.y);assert.equal(game.travelTo('dawn-gate'),false);e.hp=0;
  assert.equal(game.travelTo('script-entry'),false);assert.equal(game.travelTo('dawn-gate'),true);
});
test('castle survey, seal and lamp progress survive save and continue',async()=>{
  const {game}=makeGame();game.loadRoom('clock-entry');game.enemies=[];Object.assign(game.player,game.currentRoom.rest);game.interact();
  game.exploration.flags.clockSeal=true;game.roomState.survey.push('8,2');game.saveRun();
  const restored=makeGame({reset:false,start:false}).game;assert.equal(await restored.continueRun(),true);
  assert.ok(restored.exploration.flags.clockSeal);assert.ok(restored.exploration.lamps.includes('clock-entry'));assert.ok(restored.roomState.survey.includes('8,2'));
});
test('a pure vertical castle lift never drifts horizontally',()=>{
  const {game}=makeGame();game.loadRoom('clock-tower');const lift=game.currentRoom.platforms.find(p=>p.moving);game.roomTime=1;game.movePlatforms(1/60);
  assert.equal(lift.x,lift.baseX);assert.notEqual(lift.y,lift.baseY);
});

test('standing still and holding light attack cannot suppress a mixed encounter', () => {
  const {game,input}=makeGame();
  game.currentRoom={...game.currentRoom,width:1800,ground:650,platforms:[],hazards:[],boss:null};
  Object.assign(game.player,{x:600,y:650,invuln:0});
  game.spawnEnemy('guard',710,650);game.spawnEnemy('healer',980,650);game.spawnEnemy('sniper',1090,650);
  const before=game.player.hp;input.hold('attack');
  for(let i=0;i<720&&game.mode==='playing';i++)game.update(1/60);
  assert.ok(game.player.hp<before-15,'a frontal light-attack mash must require a defensive response');
  assert.ok(game.stats.kills<3,'the support line must not collapse into the same slash');
});

test('expanded mixed encounters require a defensive response from every class',()=>{
  for(let cls=0;cls<5;cls++){
    const {game,input}=makeGame();game.currentRoom={...game.currentRoom,pace:'assault',biome:'ruins',width:2200,ground:650,platforms:[],hazards:[],boss:null};
    game.random=()=>.5;
    Object.assign(game.player,{x:600,y:650,invuln:0,character:{...game.player.character,classId:cls}});
    for(const [kind,x] of [['shell',770],['hammer',950],['fairy',1130],['rabbit',1050],['lancer',1280],['sniper',1190]])game.spawnEnemy(kind,x,650);
    const hp=game.player.hp;input.hold('attack');
    for(let i=0;i<900&&game.mode==='playing';i++)game.update(1/60);
    assert.ok(game.player.hp<hp-45,`class ${cls} must move, jump, guard or interrupt to preserve health`);
    assert.ok(game.stats.kills<6||game.player.hp<hp*.4,`class ${cls} cannot safely clear a protected formation with stationary J`);
  }
});

test('dense rooms share a bounded relic budget and collected relics stay spent on return',()=>{
  const {game}=makeGame();game.loadRoom('starglass-lab');game.enemies=[];game.currentRoom.hazards=[];
  const p=game.player,value=relicValue(game.currentRoom),count=game.relics.length;p.hp=1;p.energy=0;
  for(const relic of game.relics){p.x=relic.x;p.y=relic.y+55;game.terrainStep();}
  assert.equal(p.hp,1+count*value.heal);assert.equal(p.energy,count*value.energy);
  assert.equal(game.stats.score,count*value.score);game.rememberRoom();game.loadRoom('starglass-lab');
  const hp=p.hp,energy=p.energy;for(const relic of game.relics){p.x=relic.x;p.y=relic.y+55;game.terrainStep();}
  assert.equal(p.hp,hp);assert.equal(p.energy,energy);assert.ok(game.relics.every(r=>r.collected));
});

test('room transitions reset commitment offsets and a geyser cannot hit a player below its floor',()=>{
  const {game}=makeGame();game.nextEnemyCommitAt=game.clock+500;game.loadRoom('tide-aqueduct');
  assert.equal(game.nextEnemyCommitAt,game.clock);
  const hazard=game.currentRoom.hazards[0],p=game.player;game.roomTime=5;
  p.x=hazard.x+hazard.w/2;p.y=hazard.y+150;p.invuln=0;const hp=p.hp;game.terrainStep();assert.equal(p.hp,hp);
  p.y=hazard.y;p.invuln=0;game.terrainStep();assert.ok(p.hp<hp);
});

test('a recently broken boss cannot be permanently stunlocked by the same burst',()=>{
  const {game}=makeGame();const boss=game.spawnBoss('warden');
  boss.hp=boss.maxHp=10000;boss.stagger=boss.maxStagger-1;
  game.damageEnemy(boss,20,'blade',1);assert.ok(boss.broken>0);
  const until=boss.staggerWardUntil;boss.broken=0;game.clock=until-2;boss.stagger=0;
  game.damageEnemy(boss,100,'blade',1,false,true);
  assert.ok(boss.stagger<20,'recovery ward reduces immediate rebreak pressure');
});

test('damage multiplies independent bonuses once, then rounds the final value', () => {
  const modifiers = { damage: .2, airDamage: .3, execute: .35, critDamage: .45 };
  assert.equal(damageValue(100, modifiers, { air: true, low: true, crit: true, broken: true }), 648);
  assert.equal(damageValue(100, modifiers), 120);
  assert.equal(damageValue(100, modifiers, { air: true }), 156);
  assert.equal(damageValue(100, modifiers, { crit: true }), 246);
});

test('a descending body lands on the first crossed platform and cancels vertical speed', () => {
  const body = { x: 150, y: 560, vy: 700, grounded: false };
  const landed = landOnPlatforms(body, 430, [{ x: 100, y: 500, w: 200 }, { x: 100, y: 540, w: 200 }], 650, 1 / 60);
  assert.equal(landed, true);
  assert.equal(body.y, 500);
  assert.equal(body.vy, 0);
  assert.equal(body.grounded, true);
});

test('platforms are one-way: ascending or already beneath a platform does not snap onto it', () => {
  const platform = [{ x: 100, y: 500, w: 200 }];
  const rising = { x: 150, y: 490, vy: -400, grounded: false };
  assert.equal(landOnPlatforms(rising, 525, platform, 650, 1 / 60), false);
  assert.equal(rising.y, 490);
  assert.equal(rising.vy, -400);
  const below = { x: 150, y: 570, vy: 180, grounded: false };
  assert.equal(landOnPlatforms(below, 550, platform, 650, 1 / 60), false);
  assert.equal(below.y, 570);
});

test('leaving the edge of a platform clears grounded instead of hovering', () => {
  const body = { x: 340, y: 505, vy: 20, grounded: true };
  assert.equal(landOnPlatforms(body, 500, [{ x: 100, y: 500, w: 200 }], 650, 1 / 60), false);
  assert.equal(body.grounded, false);
});

test('seeded generation is reproducible and remains within the half-open unit interval', () => {
  const a = seeded(104729), b = seeded(104729), c = seeded(104730);
  const sequence = Array.from({ length: 100 }, () => a());
  assert.deepEqual(sequence, Array.from({ length: 100 }, () => b()));
  assert.notDeepEqual(sequence, Array.from({ length: 100 }, () => c()));
  assert.ok(sequence.every(value => value >= 0 && value < 1));
});

test('all three distinct marks trigger one resonance and consume the marks', () => {
  const { game, calls } = makeGame();
  game.addMark('blade');
  game.addMark('blade');
  game.addMark('star');
  assert.equal(calls.sounds.filter(name => name === 'resonance').length, 0);
  game.addMark('flow');
  assert.equal(calls.sounds.filter(name => name === 'resonance').length, 1);
  assert.deepEqual(game.player.marks, { blade: 0, star: 0, flow: 0 });
  assert.equal(game.player.energy, 20);
  game.addMark('flow');
  assert.equal(calls.sounds.filter(name => name === 'resonance').length, 1);
  assert.equal(game.player.energy, 20);
});

test('an expired mark cannot complete a resonance', () => {
  const { game, calls } = makeGame();
  game.player.marks = { blade: 0, star: 1, flow: 0 };
  game.addMark('flow');
  assert.equal(calls.sounds.filter(name => name === 'resonance').length, 0);
});

test('reward selection accepts only a displayed option and cannot be claimed twice', () => {
  const { game } = makeGame();
  game.clearRoom();
  game.openReward();
  const invalid = BOONS.find(boon => !game.rewardChoices.includes(boon));
  game.chooseBoon(invalid.id);
  assert.equal(game.boons.length, 0);
  assert.deepEqual(game.mods, {});
  assert.equal(game.mode, 'reward');
  const option = game.rewardChoices[0];
  game.chooseBoon(option.id);
  assert.equal(game.boons.length, 1);
  assert.equal(game.mods[option.stat], option.value);
  assert.equal(game.mode, 'playing');
  assert.equal(game.roomState.rewardClaimed, true);
  game.chooseBoon(option.id);
  assert.equal(game.boons.length, 1);
  assert.equal(game.mods[option.stat], option.value);
});

test('danger rooms grant two separate choices and then return directly to exploration', () => {
  const { game, calls } = makeGame();
  game.loadRoom('glass-library');
  game.enemies = [];
  game.clearRoom();
  game.openReward();
  assert.equal(game.rewardLeft, 2);
  const first = game.rewardChoices[0];
  game.chooseBoon(first.id);
  assert.equal(game.mode, 'reward');
  assert.equal(game.rewardLeft, 1);
  assert.equal(calls.rewards.length, 2);
  assert.ok(game.rewardChoices.every(boon => boon.id !== first.id));
  game.chooseBoon(game.rewardChoices[0].id);
  assert.equal(game.mode, 'playing');
  assert.equal(game.boons.length, 2);
  assert.equal(game.roomState.rewardClaimed, true);
});

test('defeat is settled once and cannot subsequently become victory', () => {
  const { game, calls } = makeGame();
  game.player.hp = 1;
  game.hurt(20, game.player.x + 20);
  assert.equal(game.mode, 'over');
  assert.equal(game.player.hp, 0);
  const score = game.stats.score;
  game.finish(false);
  game.finish(true);
  assert.equal(calls.ends.length, 1);
  assert.equal(calls.ends[0].victory, false);
  assert.equal(game.stats.score, score);
  assert.equal(game.best.wins, 0);
});

test('the simulation stops the frame on defeat before projectiles and clear rewards can mutate the result', () => {
  const { game, calls } = makeGame();
  game.currentRoom = { ...game.currentRoom, platforms: [], hazards: [] };
  game.player.x = 500;
  game.player.hp = 1;
  game.mods.healOnKill = 3;
  const enemy = game.spawnEnemy('sprout', 550);
  enemy.hp = 5;
  enemy.cd = 10;
  game.threats.push({ id: 'fatal-hit', sourceId: enemy.id, shape: 'rect', x: 500, y: game.currentRoom.ground, w: 150, h: 120, delay: 0, life: 1, damage: 20, color: '#fff' });
  game.projectiles.push({ x: 550, y: game.currentRoom.ground - 40, vx: 0, vy: 0, r: 20, life: 1, damage: 200, method: 'star', friendly: true, hit: new Set(), pierce: 1 });
  game.update(1 / 60);
  assert.equal(game.mode, 'over');
  assert.equal(calls.ends.length, 1);
  assert.equal(game.player.hp, 0, 'death must not be followed by kill healing or room-clear healing');
  assert.equal(game.stats.score, calls.ends[0].score, 'score must match the already displayed defeat result');
  assert.equal(game.stats.kills, 0);
});

test('dead enemies leave the active scene after their brief impact flash', () => {
  const { game } = makeGame();
  const enemy = game.spawnEnemy('sprout', 550);
  game.damageEnemy(enemy, 1000);
  assert.equal(game.stats.kills, 1);
  game.damageEnemy(enemy, 1000);
  assert.equal(game.stats.kills, 1);
  for (let i = 0; i < 40; i++) game.update(1 / 60);
  assert.ok(!game.enemies.includes(enemy), 'a dead enemy flash must expire even though its AI no longer updates');
});

test('chain uses 35% of the resolved hit instead of rolling an independent critical', () => {
  const { game } = makeGame();
  const source = game.spawnEnemy('sprout', 500), target = game.spawnEnemy('sprout', 600);
  source.hp = source.maxHp = target.hp = target.maxHp = 1000;
  game.mods = { chain: .35 };
  let rolls = 0;
  game.random = () => rolls++ === 0 ? 0 : .99;
  game.damageEnemy(source, 100);
  const originalDamage = 1000 - source.hp;
  assert.equal(originalDamage, 160);
  assert.equal(1000 - target.hp, Math.round(originalDamage * .35));
});

test('echo uses 40% of the fifth resolved hit without independently rerolling critical', () => {
  const { game } = makeGame();
  const enemy = game.spawnEnemy('sprout', 500);
  enemy.hp = enemy.maxHp = 1000;
  game.mods = { echo: .4 };
  game.hitCount = 4;
  let rolls = 0;
  game.random = () => rolls++ === 0 ? 0 : .99;
  game.damageEnemy(enemy, 100);
  assert.equal(1000 - enemy.hp, 160 + 64);
  assert.equal(game.hitCount, 5, 'echo must not count as another primary hit');
});

test('restart resets run-specific build, marks and rewards while preserving selected character', () => {
  const { game } = makeGame();
  game.characterId = 'kanna';
  game.mods = { damage: .5, maxHp: 25 };
  game.boons = [BOONS[0]];
  game.player.marks = { blade: 4, star: 3, flow: 2 };
  game.player.hp = 1;
  game.player.energy = 100;
  game.stats.kills = 22;
  game.roomIndex = 5;
  game.restart();
  assert.equal(game.mode, 'playing');
  assert.equal(game.characterId, 'kanna');
  assert.equal(game.player.character.id, 'kanna');
  assert.equal(game.player.hp, CHARACTERS.find(c => c.id === 'kanna').hp);
  assert.equal(game.player.maxHp, CHARACTERS.find(c => c.id === 'kanna').hp);
  assert.equal(game.player.energy, 0);
  assert.deepEqual(game.player.marks, { blade: 0, star: 0, flow: 0 });
  assert.deepEqual(game.mods, {});
  assert.deepEqual(game.boons, []);
  assert.equal(game.roomIndex, 0);
  assert.equal(game.stats.kills, 0);
});

test('clearing and revisiting a room grants its healing and room blessing only once', () => {
  const { game } = makeGame();
  game.loadRoom('moss-gallery');
  game.enemies = [];
  game.player.hp = 50;
  game.clearRoom();
  assert.equal(game.roomClear, true);
  assert.equal(game.player.hp, 58);
  game.openReward();
  game.chooseBoon(game.rewardChoices[0].id);
  const boonCount = game.boons.length;
  game.rememberRoom();
  game.loadRoom(START_ROOM);
  game.loadRoom('moss-gallery');
  game.player.hp = 45;
  game.clearRoom();
  game.openReward();
  assert.equal(game.enemies.length, 0);
  assert.equal(game.player.hp, 45, 'returning must not replay the clear heal');
  assert.equal(game.boons.length, boonCount);
  assert.equal(game.mode, 'playing');
  assert.equal(game.roomState.rewardClaimed, true);
});

test('boss attacks share a fixed harmless warning shape with their eventual damage', () => {
  const { game } = makeGame();
  const boss = game.spawnBoss('warden');
  boss.stageSeen = 1;
  boss.x = 1100;
  boss.pattern = 0;
  boss.cd = 0;
  game.player.x = 800;
  game.enemyStep(boss, .01);
  assert.equal(boss.state, 'windup');
  const threat = game.threats[0];
  assert.ok(threat.delay >= .9);
  const locked = { x: threat.x, y: threat.y, w: threat.w, h: threat.h };
  const hp = game.player.hp;
  game.player.x = threat.x;
  game.threatStep(threat.delay - .01);
  assert.equal(game.player.hp, hp);
  assert.deepEqual({ x: threat.x, y: threat.y, w: threat.w, h: threat.h }, locked);
  game.threatStep(.02);
  assert.equal(game.player.hp, hp - boss.damage);
});

test('boss final phase summons its support enemies exactly once', () => {
  const { game } = makeGame();
  game.spawnBoss('eclipse');
  const boss = game.enemies[0];
  boss.hp = boss.maxHp * .3;
  game.enemyStep(boss, .01);
  assert.equal(boss.phase, 3);
  assert.equal(game.enemies.filter(enemy => !enemy.boss).length, 2);
  game.enemyStep(boss, .01);
  assert.equal(game.enemies.filter(enemy => !enemy.boss).length, 2);
});

test('revisiting an uncleared room preserves enemy health, defeated slots, and collected relics', () => {
  const { game } = makeGame();
  game.loadRoom('moss-gallery');
  const survivor = game.enemies[0], defeated = game.enemies[1];
  survivor.hp -= 17; survivor.x += 23;
  const hp = survivor.hp, x = survivor.x, key = survivor.spawnKey;
  game.damageEnemy(defeated, 10000, 'burn', 0, true, true);
  game.relics[0].collected = true;
  game.rememberRoom();
  game.loadRoom(START_ROOM);
  game.loadRoom('moss-gallery');
  const restored = game.enemies.find(e => e.spawnKey === key);
  assert.ok(restored);
  assert.equal(restored.hp, hp);
  assert.equal(restored.x, x);
  assert.ok(!game.enemies.some(e => e.spawnKey === defeated.spawnKey));
  assert.equal(game.relics[0].collected, true);
  assert.equal(game.roomClear, false);
});

test('a restored flying enemy keeps its hover altitude when its AI resumes', () => {
  const { game } = makeGame();
  game.loadRoom('moss-gallery');
  const flying = game.enemies.find(e => e.flying);
  const altitude = flying.y;
  game.rememberRoom();
  game.loadRoom(START_ROOM);
  game.loadRoom('moss-gallery');
  const restored = game.enemies.find(e => e.spawnKey === flying.spawnKey);
  game.enemyStep(restored, 1 / 60);
  assert.ok(Math.abs(restored.y - altitude) < 30, `hover altitude changed from ${altitude} to ${restored.y}`);
});

test('legacy uncleared snapshots gain only appended enemy slots once without reviving defeated enemies',()=>{
  const {game}=makeGame();game.loadRoom('moss-gallery');
  const count=game.currentRoom.legacySpawnCount;
  game.enemies=game.enemies.filter(e=>Number(e.spawnKey)<count);game.enemies[0].hp=17;
  const killed=game.enemies[1];game.damageEnemy(killed,10000,'burn',0,true,true);game.rememberRoom();delete game.roomState.spawnCount;
  game.loadRoom('moss-gallery');assert.equal(game.enemies.find(e=>e.spawnKey==='0').hp,17);
  assert.equal(game.enemies.length,game.currentRoom.spawns.length-1);assert.ok(!game.enemies.some(e=>e.spawnKey===killed.spawnKey));
  const added=game.enemies.find(e=>Number(e.spawnKey)>=count);game.damageEnemy(added,10000,'burn',0,true,true);game.rememberRoom();
  game.loadRoom('moss-gallery');assert.equal(game.enemies.length,game.currentRoom.spawns.length-2);
  assert.equal(new Set(game.enemies.map(e=>e.spawnKey)).size,game.enemies.length);
});
test('legacy cleared rooms stay clear after expansion and cannot earn a second reward',()=>{
  const {game}=makeGame();game.loadRoom('moss-gallery');Object.assign(game.roomState,{cleared:true,rewardClaimed:true,enemies:[]});delete game.roomState.spawnCount;
  game.loadRoom('moss-gallery');assert.equal(game.enemies.length,0);assert.equal(game.roomState.rewardClaimed,true);
});
test('returning enemy stars reverse once and reflection takes ownership of their trajectory',()=>{
  const {game}=makeGame();game.player.x=80;game.player.y=650;
  const shot={x:850,y:350,vx:400,vy:40,r:12,life:2,damage:12,friendly:false,returnAfter:.7,age:0};game.projectiles=[shot];
  game.projectileStep(.71);assert.equal(shot.vx,-400);assert.equal(shot.vy,-40);
  game.projectileStep(.2);assert.equal(shot.vx,-400);
  const reflected={...shot,turned:false,friendly:true,age:0,vx:400,hit:new Set(),pierce:1};game.projectiles=[reflected];game.projectileStep(.8);assert.equal(reflected.vx,400);
});

test('ability gates stay closed until the boss flag is earned and use the paired arrival door', () => {
  const { game } = makeGame();
  game.loadRoom('bough-spire');
  const door = game.currentRoom.doors.find(d => d.to === 'glass-library');
  Object.assign(game.player, { x: door.x, y: door.y });
  assert.equal(game.interact(), false);
  assert.equal(game.currentRoom.id, 'bough-spire');
  unlockBoss(game.exploration, 'warden');
  assert.equal(game.interact(), true);
  assert.equal(game.currentRoom.id, 'glass-library');
  const arrival = game.currentRoom.doors.find(d => d.id === door.arrival);
  assert.equal(game.player.x, arrival.x);
  assert.equal(game.player.y, arrival.y);
});

test('a boss room seals even its unlocked entrance until the fight is cleared', () => {
  const { game } = makeGame();
  game.exploration.flags.roseSeal=true;
  game.loadRoom('root-sanctum');
  const door = game.currentRoom.doors.find(d => d.to === 'moss-gallery');
  Object.assign(game.player, { x: door.x, y: door.y });
  assert.equal(game.interact(), false);
  assert.equal(game.currentRoom.id, 'root-sanctum');
  game.damageEnemy(game.enemies.find(e => e.boss), 100000, 'burn', 0, true, true);
  game.clearRoom();
  assert.equal(game.exploration.flags.wind, true);
  assert.equal(game.interact(), true);
  assert.equal(game.currentRoom.id, 'moss-gallery');
});

test('activating a shortcut opens both ends and survives leaving its room', () => {
  const { game } = makeGame();
  game.loadRoom('bough-spire');
  Object.assign(game.player, game.currentRoom.switch);
  assert.equal(game.interact(), true);
  assert.equal(game.exploration.flags.boughLift, true);
  game.loadRoom(START_ROOM);
  const door = game.currentRoom.doors.find(d => d.shortcut === 'boughLift');
  Object.assign(game.player, { x: door.x, y: door.y });
  assert.equal(game.interact(), true);
  assert.equal(game.currentRoom.id, 'bough-spire');
});

test('hidden treasure grants one blessing and its score once independently of the room altar', () => {
  const { game } = makeGame();
  game.loadRoom('glass-library');
  const treasure = game.currentRoom.treasure;
  Object.assign(game.player, { x: treasure.x, y: treasure.y });
  assert.equal(game.interact(), false, 'guarded treasure cannot be claimed before clear');
  game.enemies = []; game.clearRoom();
  const score = game.stats.score;
  assert.equal(game.interact(), true);
  assert.equal(game.rewardLeft, 1);
  game.chooseBoon(game.rewardChoices[0].id);
  assert.equal(game.roomState.treasureClaimed, true);
  assert.equal(game.roomState.rewardClaimed, false);
  assert.equal(game.stats.score, score + treasure.score);
  const boons = game.boons.length;
  game.rememberRoom(); game.loadRoom(START_ROOM); game.loadRoom('glass-library');
  Object.assign(game.player, { x: treasure.x, y: treasure.y });
  assert.equal(game.interact(), false);
  game.openReward('treasure');
  assert.equal(game.mode, 'playing');
  assert.equal(game.boons.length, boons);
  assert.equal(game.stats.score, score + treasure.score);
});

test('pause and map views freeze simulation while resuming preserves the current encounter', () => {
  const { game } = makeGame();
  const enemy = game.spawnEnemy('lancer', 600);
  enemy.cd = 9;
  const x = enemy.x, time = game.stats.time, hp = game.player.hp;
  game.pause(); game.update(.5);
  assert.equal(game.mode, 'paused');
  assert.equal(game.stats.time, time);
  assert.equal(enemy.x, x);
  assert.equal(game.player.hp, hp);
  game.resume(); game.toggleMap(); game.update(.5);
  assert.equal(game.mode, 'map');
  assert.equal(game.stats.time, time);
  game.resume();
  assert.equal(game.mode, 'playing');
  assert.ok(game.enemies.includes(enemy));
});

test('the third aerial jump becomes available only after obtaining wind step', () => {
  const { game, input } = makeGame();
  Object.assign(game.player, { x: 200, y: game.currentRoom.ground - 200, grounded: false, coyote: 0, jumps: 2, vy: 50 });
  input.press('jump'); game.playerStep(1 / 60);
  assert.equal(game.player.jumps, 2);
  assert.ok(game.player.vy > 0);
  game.exploration.flags.wind = true;
  input.press('jump'); game.playerStep(1 / 60);
  assert.equal(game.player.jumps, 3);
  assert.ok(game.player.vy < 0);
});

test('a dead attacker cannot leave a pending warning that damages the player later', () => {
  const { game } = makeGame();
  game.player.x = 500;
  const enemy = game.spawnEnemy('lancer', 650);
  enemy.cd = 0;
  game.enemyStep(enemy, .01);
  assert.ok(game.threats.some(t => t.sourceId === enemy.id && t.delay > 0));
  const hp = game.player.hp;
  game.damageEnemy(enemy, 10000, 'burn', 0, true, true);
  game.threatStep(2);
  assert.equal(game.player.hp, hp);
  assert.ok(!game.threats.some(t => t.sourceId === enemy.id));
});

test('rectangular and circular threats use their displayed boundaries rather than only the player center', () => {
  const { game } = makeGame();
  const source = game.spawnEnemy('lancer', 900), y = game.currentRoom.ground;
  const hp = game.player.hp;
  game.threats = [{ id: 'rectangle', sourceId: source.id, shape: 'rect', x: 600, y, w: 100, h: 100, delay: 0, life: 1, damage: 10 }];
  game.player.x = 669; game.threatStep(.01);
  assert.equal(game.player.hp, hp);
  game.player.x = 667; game.threatStep(.01);
  assert.equal(game.player.hp, hp - 10);
  game.player.invuln = 0;
  game.threats = [{ id: 'circle', sourceId: source.id, shape: 'circle', x: 600, y: y - 50, radius: 50, delay: 0, life: 1, damage: 10 }];
  game.player.x = 669; game.threatStep(.01);
  assert.equal(game.player.hp, hp - 10);
  game.player.x = 667; game.threatStep(.01);
  assert.equal(game.player.hp, hp - 20);
});

test('a visual bomb cannot hurt the player before its separately telegraphed explosion', () => {
  const { game } = makeGame();
  const hp = game.player.hp;
  game.projectiles.push({ x: game.player.x, y: game.player.y - 50, vx: 0, vy: 0, r: 25, life: 1, damage: 0, friendly: false, cosmetic: true });
  game.projectileStep(.01);
  assert.equal(game.player.hp, hp);
  assert.equal(game.player.invuln, 0);
  assert.equal(game.mode, 'playing');
});

test('saving and continuing restores exploration, builds, damaged enemies, and player position', async () => {
  const { game } = makeGame();
  game.loadRoom('moss-gallery');
  const health = BOONS.find(b => b.stat === 'maxHp'), damage = BOONS.find(b => b.stat === 'damage');
  game.boons = [health, damage]; game.mods = { maxHp: health.value, damage: damage.value };
  game.player.maxHp += health.value;
  Object.assign(game.player, { hp: 67, energy: 44, shield: 7, x: 1280, y: 540 });
  game.exploration.flags.wind = true; game.exploration.flags.boughLift = true;
  game.enemies[0].hp = 19;
  game.relics[0].collected = true;
  game.stats.score = 456;
  game.saveRun();
  const { game: restored } = makeGame({ reset: false, start: false });
  assert.equal(await restored.continueRun(), true);
  assert.equal(restored.currentRoom.id, 'moss-gallery');
  assert.equal(restored.player.hp, 67);
  assert.equal(restored.player.maxHp, restored.player.character.hp + health.value);
  assert.equal(restored.player.energy, 44);
  assert.equal(restored.player.shield, 7);
  assert.equal(restored.player.x, 1280);
  assert.equal(restored.player.y, 540);
  assert.equal(restored.exploration.flags.wind, true);
  assert.equal(restored.exploration.flags.boughLift, true);
  assert.equal(restored.stats.score, 456);
  assert.equal(restored.enemies.find(e => e.spawnKey === '0').hp, 19);
  assert.equal(restored.relics[0].collected, true);
  assert.deepEqual(restored.boons.map(b => b.id), [health.id, damage.id]);
  assert.equal(restored.mods.damage, damage.value);
});

test('checkpoint recovery restores the checkpoint rather than the later damaged room', async () => {
  const { game } = makeGame();
  game.loadRoom('moss-gallery'); game.player.hp = 12; game.saveRun();
  assert.equal(await game.resumeCheckpoint(), true);
  assert.equal(game.currentRoom.id, START_ROOM);
  assert.equal(game.player.hp, game.player.maxHp);
  assert.equal(game.exploration.checkpoint, START_ROOM);
});

test('invalid saved data returns to the title without fabricating an exploration state', async () => {
  const { game } = makeGame({ start: false });
  saved.set('astra.run.v1', '{not-json');
  assert.equal(await game.continueRun(), false);
  assert.equal(game.mode, 'title');
  assert.equal(game.player, null);
  saved.set('astra.run.v1', JSON.stringify({ version: 1, roomId: 'missing-room', exploration: { rooms: {} }, boons: [], player: { hp: 5 } }));
  assert.equal(await game.continueRun(), false);
  assert.equal(game.player, null);
});

test('returning to the title after victory cannot rebuild a completed run or count the win twice', () => {
  const { game, calls } = makeGame();
  assert.equal(game.hasRun(), true);
  const wins = game.best.wins;
  game.finish(true);
  const finalScore = game.stats.score;
  game.finish(true);
  game.toTitle();
  game.toTitle();
  game.update(1 / 60);
  assert.equal(game.mode, 'title');
  assert.equal(game.best.wins, wins + 1);
  assert.equal(game.stats.score, finalScore);
  assert.equal(calls.ends.length, 1);
  assert.equal(saved.has('astra.run.v1'), false);
  assert.equal(saved.has('astra.checkpoint.v1'), false);
  assert.equal(game.hasRun(), false);
  assert.equal(JSON.parse(saved.get('asterism.v1')).best.wins, wins + 1);
});

test('weapon damage multiplies every attack method once at the shared damage boundary', () => {
  for (const method of ['blade', 'star', 'flow', 'plunge', 'orbit', 'ultimate', 'resonance']) {
    const { game } = makeGame();
    game.weapon = { profile: { damage: 1.25 } };
    game.mods = { damage: .2 };
    game.random = () => .99;
    const enemy = game.spawnEnemy('sprout', 650);
    enemy.hp = enemy.maxHp = 1000;
    game.damageEnemy(enemy, 100, method, 1, true);
    assert.equal(1000 - enemy.hp, 150, `${method} must receive exactly one weapon multiplier`);
  }
});

test('slash and spell payloads stay unscaled so resolved hits do not multiply the weapon twice', () => {
  const { game } = makeGame();
  game.random = () => .99;
  game.slash();
  const baseSlash = game.pendingAttacks[0].damage;
  game.castSpell();
  const baseSpell = game.pendingAttacks.find(a=>a.method==='star').damage;
  game.weapon = { profile: { damage: 1.4 } };
  Object.assign(game.player, { attackCd: 0, skillCd: 0, chainTimer: 0 });
  game.pendingAttacks = []; game.projectiles = [];
  game.player.job.follow=0;
  game.slash(); game.castSpell();
  assert.equal(game.pendingAttacks[0].damage, baseSlash);
  assert.equal(game.pendingAttacks.find(a=>a.method==='star').damage, baseSpell);
  const enemy = game.spawnEnemy('sprout', 650);
  enemy.hp = enemy.maxHp = 1000;
  game.damageEnemy(enemy, game.pendingAttacks[0].damage, 'blade');
  assert.equal(1000 - enemy.hp, Math.round(baseSlash * 1.4));
  const remaining = enemy.hp;
  game.damageEnemy(enemy, game.pendingAttacks.find(a=>a.method==='star').damage, 'star');
  assert.equal(remaining - enemy.hp, Math.round(baseSpell * 1.4));
});

test('chain and echo reuse weapon-scaled damage without applying the weapon or build again', () => {
  const { game } = makeGame();
  game.weapon = { profile: { damage: 1.25 } };
  game.mods = { damage: .2, chain: .35, echo: .4 };
  game.hitCount = 4;
  game.random = () => .99;
  const source = game.spawnEnemy('sprout', 550), target = game.spawnEnemy('sprout', 650);
  source.hp = source.maxHp = target.hp = target.maxHp = 1000;
  game.damageEnemy(source, 100, 'blade');
  assert.equal(1000 - source.hp, 150 + 60);
  assert.equal(1000 - target.hp, 53);
  assert.equal(game.hitCount, 5);
});

test('weapon haste shortens both slash and charged or uncharged spell cooldowns', () => {
  const { game } = makeGame();
  game.slash();
  const slashBaseline = game.player.attackCd;
  game.castSpell();
  const spellBaseline = game.player.skillCd;
  game.player.skillCd = 0; game.player.charge = 1; game.castSpell();
  const chargedBaseline = game.player.skillCd;
  game.weapon = { profile: { haste: .2 } };
  game.mods.haste = .15;
  Object.assign(game.player, { attackCd: 0, skillCd: 0, chainTimer: 0 });
  game.slash();
  assert.ok(Math.abs(game.player.attackCd - slashBaseline / 1.35) < 1e-10);
  game.castSpell();
  assert.ok(Math.abs(game.player.skillCd - spellBaseline / 1.35) < 1e-10);
  game.player.skillCd = 0; game.player.charge = 1; game.castSpell();
  assert.ok(Math.abs(game.player.skillCd - chargedBaseline / 1.35) < 1e-10);
});

test('changing rooms clears the ultimate animation and all remaining attack timers', () => {
  const { game } = makeGame();
  game.player.energy = 100;
  game.ultimate();
  assert.equal(game.player.anim, 'skill');
  assert.ok(game.player.attackTime > 0);
  assert.ok(game.player.attackCd > 0);
  assert.ok(game.player.skillCd > 0);
  game.loadRoom('moss-gallery');
  assert.equal(game.player.anim, 'idle');
  assert.equal(game.player.animTime, 0);
  assert.equal(game.player.attackTime, 0);
  assert.equal(game.player.attackCd, 0);
  assert.equal(game.player.skillCd, 0);
  assert.equal(game.player.dashTime, 0);
  assert.equal(game.player.charging, false);
  assert.equal(game.player.plunging, false);
  assert.equal(game.pendingAttacks.length, 0);
  assert.equal(game.player.energy, 0, 'room transition cannot refund a spent ultimate');
});

test('break dash bypasses frontal armor and grants its 35 percent bonus only to flow attacks', () => {
  const { game } = makeGame();
  game.random = () => .99;
  const target = () => { const enemy = game.spawnEnemy('guard', 650); enemy.hp = enemy.maxHp = 1000; return enemy; };
  const before = target();
  game.damageEnemy(before, 100, 'flow', 1, true);
  assert.equal(1000 - before.hp, 40);
  game.exploration.flags.break = true;
  const brokenThrough = target();
  game.damageEnemy(brokenThrough, 100, 'flow', 1, true);
  assert.equal(1000 - brokenThrough.hp, 135);
  const normalSlash = target();
  game.damageEnemy(normalSlash, 100, 'blade', 1, true);
  assert.equal(1000 - normalSlash.hp, 40);
  game.weapon = { profile: { damage: 1.2 } };
  const armedDash = target();
  game.damageEnemy(armedDash, 100, 'flow', 1, true);
  assert.equal(1000 - armedDash.hp, 162);
});

test('break dash chain and echo inherit the resolved 35 percent bonus without multiplying it again', () => {
  const { game } = makeGame();
  game.random = () => .99;
  game.weapon = { profile: { damage: 1.2 } };
  game.exploration.flags.break = true;
  game.mods = { chain: .35, echo: .4 };
  game.hitCount = 4;
  const source = game.spawnEnemy('guard', 550), target = game.spawnEnemy('guard', 650);
  source.hp = source.maxHp = target.hp = target.maxHp = 1000;
  game.damageEnemy(source, 100, 'flow', 1);
  assert.equal(1000 - source.hp, 162 + 65, 'echo is 40 percent of the resolved dash, rounded once');
  assert.equal(1000 - target.hp, 57, 'chain is 35 percent of the resolved dash and retains armor bypass');
  assert.equal(game.stats.damage, 162 + 65 + 57);
  assert.equal(game.hitCount, 5, 'secondary hits cannot recursively trigger another chain or echo');
});

function build(game, ...ids) {
  for (const id of ids) {
    const boon = BOONS.find(b => b.id === id);
    assert.ok(boon, id);
    game.boons.push(boon);
    game.mods[boon.stat] = (game.mods[boon.stat] || 0) + boon.value;
  }
  game.random = () => .99;
}

function trainingTarget(game, x = 500) {
  const enemy = game.spawnEnemy('sprout', x);
  enemy.hp = enemy.maxHp = 10000;
  enemy.cd = 100;
  return enemy;
}

test('attack-specific blessings multiply only their own methods, once with weapon and global bonuses', () => {
  const { game } = makeGame();
  build(game, 'crescent-dance', 'prism-focus', 'gale-thrust');
  game.weapon = { profile: { damage: 1.25 } };
  game.mods.damage = .2;
  for (const [method, expected] of [['blade',186],['star',192],['flow',210],['plunge',150],['resonance',150]]) {
    const e = trainingTarget(game);
    game.damageEnemy(e,100,method);
    assert.equal(e.maxHp-e.hp,expected,method);
  }
});

test('new moon extends the actual slash radius and prism adds penetration only to charged shots', () => {
  const { game } = makeGame();
  game.slash(); const radius=game.pendingAttacks[0].r;
  game.pendingAttacks=[];game.player.attackCd=0;game.player.chainTimer=0;
  build(game,'crescent-dance','prism-focus');
  game.slash();assert.equal(game.pendingAttacks[0].r,radius*1.12);
  game.castSpell();assert.equal(game.projectiles.length,0);assert.ok(game.pendingAttacks.some(a=>a.method==='star'));
  game.player.skillCd=0;game.player.charge=1;game.castSpell();assert.equal(game.projectiles.at(-1).pierce,4);
});

test('meteor blessing improves launcher and its linked landing hits beyond the ordinary radius', () => {
  const { game } = makeGame();
  game.slash('launcher');const original=game.pendingAttacks[0].damage;
  game.player.attackCd=0;game.player.chainTimer=0;game.pendingAttacks=[];
  build(game,'meteor-lance','feather-vow');
  game.slash('launcher');assert.ok(Math.abs(game.pendingAttacks[0].damage-original*1.45)<1e-8);
  Object.assign(game.player,{x:500,y:game.currentRoom.ground-8,vy:400,vx:0,grounded:false,plunging:true,marks:{blade:0,star:0,flow:0}});
  game.pendingAttacks=[];const e=trainingTarget(game,740);
  game.playerStep(.03);
  assert.ok(e.hp<e.maxHp,'linked meteor reaches a target outside the normal landing radius');
  assert.deepEqual(game.player.marks,{blade:0,star:0,flow:0},'landing blade, star and flow complete one resonance');
  assert.ok(game.effects.some(f=>f.type==='resonance'&&f.r===285));
});

test('shatter bell raises boss stagger and refunds energy only when breaking the core', () => {
  const { game } = makeGame();build(game,'shatter-bell');
  const e=game.spawnBoss('warden');e.maxStagger=1000;
  game.damageEnemy(e,100,'blade',1,true);
  assert.ok(Math.abs(e.stagger-79.75)<1e-8);assert.equal(game.player.energy,0);
  e.stagger=999;game.damageEnemy(e,20,'blade',1,true);
  assert.ok(e.broken>0);assert.equal(game.player.energy,15);
});

test('aegis grants its immediate shield through reward selection and adds a resonance pulse', () => {
  const { game } = makeGame();game.random=()=>.99;game.clearRoom();game.openReward();
  game.rewardChoices=[BOONS.find(b=>b.id==='aegis-bloom')];game.chooseBoon('aegis-bloom');
  assert.equal(game.player.shield,10);
  const e=trainingTarget(game,game.player.x+80);
  game.addMark('blade');game.addMark('star');game.addMark('flow');
  assert.equal(game.player.shield,28);assert.equal(e.maxHp-e.hp,66);
});

test('stellar encore increases ultimate damage and returns energy even with no targets', () => {
  const { game } = makeGame();build(game,'stellar-encore');
  const e=trainingTarget(game,game.player.x+280);game.player.energy=100;game.ultimate();
  for(const a of game.pendingAttacks)resolveAttack(game,a);
  assert.equal(e.maxHp-e.hp,178+59*3);assert.equal(game.player.energy,20);
  game.enemies=[];game.player.energy=100;game.ultimate();assert.equal(game.player.energy,20);
});

test('thermal shatter resolves its bonus once without recursively rolling a critical or reapplying the weapon', () => {
  const { game } = makeGame();build(game,'ember-petal','frost-letter');
  game.mods.damage=.2;game.weapon={profile:{damage:1.25}};
  const e=trainingTarget(game);game.damageEnemy(e,100);
  assert.equal(e.maxHp-e.hp,150+38);assert.equal(game.hitCount,1);
  assert.ok(e.burn>0&&e.slow>0);
});

test('comet volley produces two homing shots during a dash and cannot bypass its cooldown', () => {
  const { game } = makeGame();build(game,'comet-step','star-trio');
  game.dash();game.dash();assert.equal(game.projectiles.length,2);
  assert.ok(game.projectiles.every(p=>p.friendly&&p.homing&&p.method==='star'));
});

test('tempest chain reaches distant enemies without recursively triggering splash', () => {
  const { game } = makeGame();build(game,'constellation','linked-stars');
  const near=trainingTarget(game,game.player.x+50),far=trainingTarget(game,game.player.x+1200);
  game.addMark('blade');game.addMark('star');game.addMark('flow');
  assert.equal(near.maxHp-near.hp,104);assert.equal(far.maxHp-far.hp,32);
  assert.equal(game.hitCount,0);
});

test('dawn counter survives an invulnerable target and applies one forced critical with double stagger', () => {
  const { game } = makeGame();build(game,'unwritten-dawn','sun-fragment');
  game.dash();game.hurt(20,game.player.x+10);assert.equal(game.player.counterTime,3);
  const hidden=trainingTarget(game);hidden.submerged=true;
  assert.equal(game.damageEnemy(hidden,100),false);assert.equal(game.player.counterTime,3);
  const e=game.spawnBoss('warden');e.maxStagger=1000;
  game.damageEnemy(e,100);assert.equal(e.maxHp-e.hp,205);
  assert.ok(Math.abs(e.stagger-225.5)<1e-8);assert.equal(game.player.counterTime,0);
});

test('crimson tide uses the visible expanded orbit and returns health and energy on contact', () => {
  const { game } = makeGame();build(game,'gentle-rain','small-moon');
  game.clock=0;game.player.hp=50;game.player.energy=0;
  const orb=game.orbitPose();assert.equal(orb.x-game.player.x,112);
  const e=trainingTarget(game,orb.x);e.y=orb.y+45;
  game.playerStep(.001);assert.ok(e.hp<e.maxHp);
  assert.ok(Math.abs(game.player.hp-51.28)<1e-8);assert.equal(game.player.energy,5);
});

test('gale echo fires on the fourth primary hit and supplies its knockback once', () => {
  const { game } = makeGame();build(game,'wind-ribbon','far-echo');
  const e=trainingTarget(game);game.hitCount=3;game.damageEnemy(e,100);
  assert.equal(e.maxHp-e.hp,140);assert.equal(game.hitCount,4);assert.equal(e.vx,320);
});

test('finale aria fires three additional strikes and refreshes dash and spell cooldowns', () => {
  const { game } = makeGame();build(game,'night-spark','stellar-encore');
  const e=trainingTarget(game,game.player.x+280);game.player.energy=100;game.player.dashCd=.8;
  game.ultimate();for(const a of game.pendingAttacks)resolveAttack(game,a);assert.equal(e.maxHp-e.hp,178+59*3+141);
  assert.equal(game.player.dashCd,0);assert.equal(game.player.skillCd,0);
  assert.equal(game.effects.filter(f=>f.type==='pillar').length,3);
});

test('weapon critical and energy bonuses enter the shared combat calculation', () => {
  const { game } = makeGame();game.weapon={profile:{crit:.1,energy:.2}};game.random=()=>.1;
  game.mods.energyGain=.3;const e=trainingTarget(game);game.damageEnemy(e,100);
  assert.equal(e.maxHp-e.hp,160);assert.equal(game.player.energy,3);
});

test('six character elements express distinct combat effects without changing fallback characters', () => {
  for (const id of ['fire','water','earth','wind','moon','sun']) {
    const { game } = makeGame();game.random=()=>.1;
    game.player.character={...game.player.character,elementTrait:{id}};
    if (id==='wind'||id==='sun') {
      game.player.dashCd=.7;game.player.hp=50;
      game.addMark('blade');game.addMark('star');game.addMark('flow');
      if(id==='wind'){assert.equal(game.player.dashCd,0);assert.equal(game.player.windTime,3);}
      else {assert.equal(game.player.hp,55);assert.ok(game.effects.some(f=>f.type==='resonance'&&f.r===295));}
    } else {
      const e=game.spawnBoss('warden');e.maxStagger=1000;game.damageEnemy(e,100,'star');
      if(id==='fire')assert.ok(e.burn>0);
      if(id==='water'){assert.ok(e.slow>0);assert.equal(game.player.energy,3.5);}
      if(id==='earth'){assert.equal(game.player.shield,1);assert.ok(Math.abs(e.stagger-68.75)<1e-8);}
      if(id==='moon')assert.equal(e.maxHp-e.hp,160);
    }
  }
});

test('synergy preview and restored saves agree on the unlocked pair', async () => {
  const { game } = makeGame();build(game,'ember-petal');
  assert.equal(synergyHintFor('frost-letter',game.boons).synergy.id,'thermal-shatter');
  assert.equal(activeSynergies(game.boons).length,0);build(game,'frost-letter');
  game.saveRun();await game.continueRun();
  assert.equal(activeSynergies(game.boons)[0].id,'thermal-shatter');
  assert.equal(game.mods.burn,4);assert.equal(game.mods.frost,.35);
  assert.equal(synergyHintFor('frost-letter',game.boons),null);
});
