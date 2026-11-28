import { clamp, landOnPlatforms } from './math.js';
import {encounterProfile} from './encounters.js';

const ATTACK_STATES = new Set(['windup', 'rush', 'active']);
const GROUND = g => g.currentRoom.ground ?? 650;
const roomLimit = g => Math.max(120, g.currentRoom.width - 45);
const alive = e => e.hp > 0 && !e.dead;
const random = g => g.random ? g.random() : .5;
const bodyHeight = e => e.boss ? 145 : 70;
const RANGED_ROLES = new Set(['hover', 'caster', 'bomber', 'sniper', 'healer', 'ward', 'returner']);

function effect(g, type, x, y, radius, color, life, extra) {
  g.effect?.(type, x, y, radius, color, life, extra);
}

function threaten(g, e, shape, delay, life = .22, damage = e.damage, label = '') {
  const threat = { id: `enemy-${e.id}-${g.enemyThreatId = (g.enemyThreatId || 0) + 1}`, ...shape,
    delay, life, damage, color: e.color, sourceId: e.id, label, reflectable: false };
  (g.threats ||= []).push(threat);
  return threat;
}

function rect(x, y, w, h) { return { shape: 'rect', x, y, w, h }; }
function circle(x, y, radius) { return { shape: 'circle', x, y, radius, w: radius * 2, h: radius * 2 }; }

function cancel(e, g, recovery = .45) {
  // Only the owner's uncommitted warnings disappear. Released projectiles keep moving.
  for (const threat of g.threats || []) if (threat.sourceId === e.id && (threat.delay > 0 || threat === e.contactThreat)) threat.life = 0;
  e.contactThreat = null;
  e.aiAction = null;
  e.recoveryAction=null;
  e.submerged = false;
  e.state = 'recover';
  e.timer = recovery;
  e.vx = 0;
}

function recover(e, duration = .6) {
  if (e.contactThreat) e.contactThreat.life = 0;
  e.contactThreat = null;
  e.recoveryAction=e.aiAction;
  e.aiAction = null;
  e.recoveryDuration=duration;
  e.submerged = false;
  e.state = 'recover';
  e.timer = duration;
  e.vx = 0;
  e.anim = e.recoveryAction?'attack':'idle';
}

function permitAttack(g, e) {
  // Briefly offset commitments so warnings remain distinct while attacks overlap.
  const profile=encounterProfile(g.currentRoom),limit=Math.min(5,profile.limit+(g.hard&&!g.currentRoom.boss?1:0));
  if(g.clock<(g.nextEnemyCommitAt||0))return false;
  let busy = 0;
  for (const other of g.enemies) if (other !== e && alive(other) && !other.boss && ATTACK_STATES.has(other.state)&&Math.abs(other.x-g.player.x)<profile.notice+180&&Math.abs(other.y-g.player.y)<300) busy++;
  return busy < limit;
}

function startAction(g, e, type, windup, recovery = .65) {
  e.state = 'windup';
  e.timer = windup;
  e.anim = 'attack';
  e.animTime = 0;
  e.recoveryAction=null;
  e.nativeClip = type === 'heal' || type === 'ward' ? 'skill_1' : 'skill_0';
  e.attackDir = g.player.x >= e.x ? 1 : -1;
  e.facing = e.attackDir;
  e.aimX = g.player.x;
  e.aimY = g.player.y - 48;
  e.vx = 0;
  e.aiAction = { type, windup, recovery, originX: e.x, originY: e.y, aimX: e.aimX, aimY: e.aimY, dir: e.attackDir };
  e.committed = (e.resolveUntil || 0) > g.clock || ['guard','sentinel','shell','quake'].includes(e.role);
  return e.aiAction;
}

function projectile(g, e, x, y, angle, speed, options = {}) {
  (g.projectiles ||= []).push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    r: 11, life: 5, damage: e.damage, color: e.color, friendly: false, sourceId: e.id, ...options });
  effect(g, 'ring', x, y, 24, e.color, .22);
}

function moveBody(g, e, dt) {
  e.x = clamp(e.x + e.vx * dt, 45, roomLimit(g));
  if (e.flying) {
    e.baseY ??= e.y - 135;
    e.y = e.baseY + Math.sin(g.clock * 2.1 + e.id) * 19;
    e.vy = 0;
    e.grounded = false;
    return;
  }
  const oldY = e.y;
  e.vy = (e.vy || 0) + 1800 * dt;
  e.y += e.vy * dt;
  landOnPlatforms(e, oldY, g.currentRoom.platforms || [], GROUND(g), dt);
}

function standingPlatform(g, e) {
  if (e.flying || !e.grounded) return null;
  return (g.currentRoom.platforms || []).find(platform => Math.abs(e.y - platform.y) < 6 && e.x >= platform.x - 12 && e.x <= platform.x + platform.w + 12) || null;
}

function keepOnPlatform(g, e, desired, dt) {
  const platform = standingPlatform(g, e);
  if (!platform || !desired) return desired;
  const margin = Math.min(22, platform.w / 4), left = platform.x + margin, right = platform.x + platform.w - margin;
  const nextX = e.x + desired * e.speed * dt;
  if ((desired < 0 && nextX < left) || (desired > 0 && nextX > right)) return 0;
  return desired;
}

function patrol(g, e, dt) {
  e.patrolHome ||= { x: e.x, y: e.y };
  e.patrolDir ||= e.id % 2 ? 1 : -1;
  const platform = standingPlatform(g, e);
  const margin = 24;
  const left = Math.max(45, e.patrolHome.x - 85, platform ? platform.x + margin : 45);
  const right = Math.min(roomLimit(g), e.patrolHome.x + 85, platform ? platform.x + platform.w - margin : roomLimit(g));
  if (e.x <= left) e.patrolDir = 1;
  else if (e.x >= right) e.patrolDir = -1;
  let desired = e.x < left ? 1 : e.x > right ? -1 : e.patrolDir;
  desired = keepOnPlatform(g, e, desired, dt);
  e.vx = desired * e.speed * .3;
  e.facing = desired || e.facing;
  e.anim = e.vx ? 'run' : 'idle';
  moveBody(g, e, dt);
}

function beginOrdinary(g, e) {
  const profile=encounterProfile(g.currentRoom);
  g.nextEnemyCommitAt=g.clock+profile.beat/(g.hard?1.15:1);
  const role = e.role || ({ sprout: 'spore', runner: 'charge', moth: 'hover', mage: 'caster', guard: 'guard' }[e.kind]) || 'lancer';
  const windup = { spore: .7, charge: .58, hover: .65, guard: .8, caster: .75, bomber: .85, burrow: .95, healer: .85, lancer: .56, sniper: 1.05, pounce: .62, sentinel: .8, shell: .95, quake: 1.05, ward: .8, returner: .75 }[role];
  const a = startAction(g, e, role === 'healer' ? 'heal' : role, windup,.75*profile.recovery);
  const direction = a.dir;
  if(role==='shell'){
    for(const side of [-1,1])threaten(g,e,rect(e.x+side*160,e.y,230,62),windup,.35,e.damage,'潮壳震波 · 起跳');
    a.recovery=.9;
  }else if(role==='quake'){
    a.strikeX=clamp(a.aimX,e.x-220,e.x+220);
    threaten(g,e,rect(a.strikeX,e.y,120,160),windup,.22,e.damage,'落锤');
    for(let i=1;i<=2;i++)for(const side of [-1,1])threaten(g,e,rect(a.strikeX+side*(90+i*115),e.y,110,58),windup+i*.24,.22,e.damage*.8,'震波 · 连跳');
    a.recovery=.65;
  }else if(role==='ward'){
    a.targetId=g.enemies.filter(n=>n!==e&&alive(n)&&!n.boss&&n.role!=='ward'&&Math.abs(n.x-e.x)<520&&Math.abs(n.y-e.y)<240).sort((l,r)=>r.maxHp-l.maxHp)[0]?.id;
    if(a.targetId)effect(g,'ring',e.x,e.y-45,60,e.color,windup);
    else {a.type='hover';effect(g,'bolt',e.x,e.y-48,0,e.color,windup,{tx:a.aimX,ty:a.aimY});}
  }else if(role==='returner'){
    effect(g,'bolt',e.x,e.y-48,0,e.color,windup,{tx:a.aimX,ty:a.aimY});
  }else if (role === 'spore') {
    threaten(g, e, rect(e.x + direction * 66, e.y, 185, 106), windup, .8, e.damage, '孢子区');
  } else if (role === 'guard' || role === 'lancer' || role === 'sentinel') {
    const reach = role === 'lancer' ? 235 : role === 'sentinel' ? 185 : 155;
    threaten(g, e, rect(e.x + direction * (reach * .5), e.y, reach, 115), windup, .2, e.damage, role === 'lancer' ? '直刺' : '横扫');
    if (role === 'sentinel') threaten(g, e, rect(e.x - direction * 75, e.y, 175, 95), windup + .42, .2, e.damage * .8, '回身扫');
    a.recovery = (role === 'sentinel' ? .9 : .7)*profile.recovery;
  } else if (role === 'burrow') {
    e.submerged = true;
    a.destination = clamp(a.aimX, 80, g.currentRoom.width - 80);
    threaten(g, e, rect(a.destination, GROUND(g), 120, 170), windup, .3, e.damage, '潜地突袭');
  } else if (role === 'sniper') {
    const originY = e.y - 55;
    const endX = clamp(a.aimX + direction * 130, 40, roomLimit(g));
    a.targetX = endX;
    // Beam uses the same axis-aligned area for warning and damage; jumping clears it.
    threaten(g, e, { shape: 'beam', x: (e.x + endX) / 2, y: originY + 17, w: Math.abs(endX - e.x), h: 34 }, windup, .18, e.damage, '锁定针束');
  } else if (role === 'bomber') {
    const targetY = g.player.y;
    a.targetY = targetY;
    threaten(g, e, circle(a.aimX, targetY - 34, 75), windup + .6, .3, e.damage, '松果爆裂');
  } else if (role === 'charge' || role === 'pounce') {
    a.distance = Math.min(role === 'pounce' ? 430 : 360, Math.abs(a.aimX - e.x) + 75);
    threaten(g, e, rect(e.x + direction * a.distance * .5, e.y, a.distance + e.radius * 1.8, role === 'pounce' ? 160 : 80), windup, .18, 0, role === 'pounce' ? '跃扑路线' : '突进路线');
  } else if (role === 'healer') {
    a.targetId = g.enemies.filter(n => n !== e && alive(n) && !n.boss && n.hp < n.maxHp && Math.abs(n.x - e.x) < 550&&Math.abs(n.y-e.y)<200)
      .sort((l, r) => l.hp / l.maxHp - r.hp / r.maxHp)[0]?.id;
    if(a.targetId)effect(g, 'ring', e.x, e.y - 60, 70, '#bce4b8', windup);
    else {a.type='hover';e.nativeClip='skill_0';effect(g,'bolt',e.x,e.y-48,0,e.color,windup,{tx:a.aimX,ty:a.aimY});}
  } else {
    const targetY = a.aimY;
    effect(g, 'bolt', e.x, e.y - 48, 0, '#d4c8ea', windup, { tx: a.aimX, ty: targetY });
  }
}

function releaseOrdinary(g, e) {
  const a = e.aiAction;
  if (!a) { recover(e); return; }
  const originY = e.y - 48;
  if (a.type === 'charge' || a.type === 'pounce') {
    e.state = 'rush';
    e.timer = a.type === 'pounce' ? .62 : .5;
    e.activeDuration=e.timer;
    e.rushDir = a.dir;
    e.vx = a.dir * a.distance / e.timer;
    if (a.type === 'pounce') { e.vy = -460; e.grounded = false; }
    return;
  }
  if (a.type === 'burrow') {
    e.x = a.destination;
    e.y = GROUND(g);
    e.submerged = false;
    effect(g, 'pillar', e.x, e.y, 70, e.color, .4);
  } else if (a.type === 'heal') {
    const target = g.enemies.find(n => n.id === a.targetId && alive(n));
    if (target && Math.abs(target.x - e.x) < 600&&Math.abs(target.y-e.y)<240) {
      const restored = Math.min(target.maxHp - target.hp, target.maxHp * .2 + 10);
      target.hp += restored;
      effect(g, 'bolt', e.x, originY, 0, '#c7e9b9', .45, { tx: target.x, ty: target.y - 50 });
      effect(g, 'heal', target.x, target.y - 45, 65, '#c7e9b9', .7);
      g.text?.(`+${Math.round(restored)}`, target.x, target.y - 95, '#c7e9b9');
    }
  } else if(a.type==='ward'){
    e.state='active';e.timer=2.4;e.activeDuration=e.timer;e.wardPulse=0;
    effect(g,'heal',e.x,e.y-45,65,e.color,.4);return;
  } else if(a.type==='returner'){
    const angle=Math.atan2(a.aimY-originY,a.aimX-e.x);
    for(const offset of [-.12,.12])projectile(g,e,e.x,originY,angle+offset,440,{r:12,life:1.5,returnAfter:.7,age:0});
  } else if(a.type==='shell'||a.type==='quake'){
    effect(g,'enemyImpact',a.strikeX??e.x,e.y-30,140,e.color,.45,{element:'earth'});
  } else if (a.type === 'hover' || a.type === 'caster') {
    const angle = Math.atan2(a.aimY - originY, a.aimX - e.x);
    const angles = a.type === 'caster' ? [-.32, -.16, 0, .16, .32] : [-.12, .12];
    for (const offset of angles) projectile(g, e, e.x, originY, angle + offset, a.type === 'caster' ? 360 : 380);
  } else if (a.type === 'bomber') {
    // The projectile is visual; only the already displayed explosion area deals damage.
    const flight = .6, gravity = 700;
    projectile(g, e, e.x, originY, 0, 0, { vx: (a.aimX - e.x) / flight, vy: (a.targetY - 34 - originY) / flight - gravity * flight / 2, gravity, life: flight, damage: 0, cosmetic: true, r: 13 });
  } else {
    effect(g, a.type === 'spore' ? 'enemyImpact' : 'enemySlash', e.x + a.dir * 65, e.y - 45, a.type === 'spore' ? 95 : 110, e.color, .4, { dir: a.dir, element: 'wind', attackKind: a.type === 'lancer' ? 'slash' : 'claw' });
  }
  e.state = 'active';
  e.timer = a.type === 'sentinel'||a.type==='quake' ? .72 : .24;
  e.activeDuration=e.timer;
}

function updateContact(g, e, height = 100) {
  if (!e.contactThreat) e.contactThreat = threaten(g, e, rect(e.x, e.y, e.radius * 1.8, height), 0, .1, e.damage);
  Object.assign(e.contactThreat, { x: e.x, y: e.y, life: .1, delay: 0 });
}

export function updateEnemy(g, e, dt) {
  if (!alive(e)) { cancel(e, g); return; }
  e.poise = Math.max(0,(e.poise||0)-dt*8);
  const dxToPlayer = g.player.x - e.x, dyToPlayer = g.player.y - e.y;
  const profile=encounterProfile(g.currentRoom);
  const detected = Math.abs(dxToPlayer) <= profile.notice && Math.abs(dyToPlayer) <= 350;
  if (detected) e.alertTime = 4;
  else e.alertTime = Math.max(0, (e.alertTime || 0) - dt);
  e.alerted = detected || e.alertTime > 0;
  if (e.stun > 0) {
    if (ATTACK_STATES.has(e.state)) cancel(e, g);
    e.vx *= Math.exp(-dt * 13);
    e.anim = 'hit';
    moveBody(g, e, dt);
    return;
  }
  if (e.state === 'windup') {
    e.timer -= dt;
    e.vx = 0;
    if (e.timer <= 0) {
      releaseOrdinary(g, e);
      if (e.state === 'rush') return;
    }
  } else if (e.state === 'rush') {
    const movementTime = Math.min(dt, Math.max(0, e.timer));
    e.timer -= dt;
    moveBody(g, e, movementTime);
    updateContact(g, e, e.role === 'pounce' ? 95 : 80);
    if (e.timer <= 0 || e.x <= 45 || e.x >= roomLimit(g)) recover(e, .65*profile.recovery);
    return;
  } else if (e.state === 'active') {
    e.timer -= dt;
    if(e.aiAction?.type==='ward'){
      const target=g.enemies.find(n=>n.id===e.aiAction?.targetId&&alive(n));
      if(!target||Math.abs(target.x-e.x)>600||Math.abs(target.y-e.y)>280){recover(e,.5);}
      else {e.wardPulse=(e.wardPulse||0)-dt;if(e.wardPulse<=0){effect(g,'wardLink',e.x,e.y-40,36,e.color,.13,{tx:target.x,ty:target.y-50});e.wardPulse=.1;}}
    }
    if (e.timer <= 0) recover(e, e.aiAction?.recovery ?? .65);
  } else if (e.state === 'recover') {
    e.vx = 0;
    e.anim=e.recoveryAction?'attack':'idle';
    e.timer -= dt;
    if (e.timer <= 0) { e.state = 'idle';e.anim='idle';e.recoveryAction=null; e.committed = false; e.cd = (.1 + random(g) * .16)*profile.recovery; }
  } else {
    if (!e.alerted) { patrol(g, e, dt); return; }
    const dx = g.player.x - e.x, dy = g.player.y - e.y;
    e.facing = dx >= 0 ? 1 : -1;
    const role = e.role;
    const range = { spore: 125, charge: 380, hover: 500, guard: 120, caster: 560, bomber: 570, burrow: 600, healer: 520, lancer: 205, sniper: 700, pounce: 430, sentinel: 170, shell:245, quake:230, ward:520, returner:540 }[role] || 150;
    const ranged = RANGED_ROLES.has(role);
    let desired = Math.abs(dx) > range || !ranged && Math.abs(dy) > 100 ? e.facing : ranged && Math.abs(dx) < range * .48 ? -e.facing : 0;
    if (role === 'healer') {
      const ally = g.enemies.find(n => n !== e && alive(n) && !n.boss && Math.abs(n.y - e.y) < 150);
      if (ally && Math.abs(dx) > 230) desired = Math.abs(e.x - (ally.x - e.facing * 145)) > 65 ? Math.sign(ally.x - e.facing * 145 - e.x) : 0;
    }
    // Nearby allies maintain different lanes instead of stacking into one slash.
    if (!ranged && e.grounded && Math.abs(dx) > range * .7) {
      const ahead = g.enemies.find(n => n !== e && alive(n) && !n.flying && Math.abs(n.y-e.y)<35 && (n.x-e.x)*e.facing>0 && Math.abs(n.x-e.x)<80);
      if (ahead && !ATTACK_STATES.has(ahead.state)) desired *= .35;
    }
    if (ranged) desired = keepOnPlatform(g, e, desired, dt);
    if(e.flying){
      e.flightHomeY??=e.baseY??e.y;
      const targetY=clamp(g.player.y-90,Math.max(100,e.flightHomeY-270),Math.min(GROUND(g)-65,e.flightHomeY+220));
      e.baseY=(e.baseY??e.y)+clamp(targetY-(e.baseY??e.y),-85*dt,85*dt);
    }
    const chaseSpeed=ranged?e.speed*1.18:Math.max(95,e.speed)*profile.pursuit;
    e.vx = desired * chaseSpeed * (e.slow > 0 ? 1 - (g.mods?.frost || .35) : 1);
    e.anim = e.vx ? 'run' : 'idle';
    const canReach = e.flying || Math.abs(dy) < (role === 'sniper' ? 100 : ranged?240:role==='pounce'?160:110) || role === 'burrow' || role === 'bomber';
    if (Math.abs(dx) <= range + 35 && canReach && e.cd <= 0 && permitAttack(g, e)) beginOrdinary(g, e);
    else if (!ranged && !e.flying && e.grounded && dy < -90 && Math.abs(dx) < 450) { e.vy = -650; e.grounded = false; }
  }
  moveBody(g, e, dt);
}

const BOSS_PATTERNS = {
  warden: ['root-cascade', 'root-tide', 'seed-cannon', 'thorn-garden'],
  colossus: ['fault-line', 'armored-charge', 'falling-rubble', 'double-charge'],
  eclipse: ['starfall-sequence', 'mirror-lances', 'open-constellation', 'eclipse-procession'],
};

function summon(g, e, kind, x, tag) {
  const living = g.enemies.filter(n => n.supportBossId === e.id && alive(n));
  if (living.length >= 2) return;
  const minion = g.spawnEnemy(kind, clamp(x, 100, g.currentRoom.width - 100), e.y);
  if (!minion) return;
  minion.supportBossId = e.id;
  minion.weakpoint = tag;
  minion.hp *= .65;
  minion.maxHp = minion.hp;
  minion.cd = 1.5;
  (e.supports ||= []).push({ unit: minion, consumed: false });
  effect(g, 'ring', minion.x, minion.y - 40, 90, e.color, .65);
}

function stage(g, e, phase) {
  if ((e.stageSeen || 0) >= phase) return;
  e.stageSeen = phase;
  e.phase = phase;
  cancel(e, g, phase === 1 ? .65 : 1.25);
  e.cd = .8;
  g.sound?.playBossVoice?.(e.modelId, phase);
  e.phaseSummons ||= new Set();
  if (!e.phaseSummons.has(phase)) {
    e.phaseSummons.add(phase);
    if (e.kind === 'warden') {
      summon(g, e, 'sprout', e.x - 240, 'seed');
      if (phase > 1) summon(g, e, 'healer', e.x + 220, 'seed');
    } else if (e.kind === 'eclipse') {
      summon(g, e, 'mage', e.x - 280, 'mirror');
      if (phase > 1) summon(g, e, 'moth', e.x + 280, 'mirror');
    }
  }
  if (phase > 1) {
    effect(g, 'resonance', e.x, e.y - 100, 240, e.color, .85);
    g.sound?.play('boss');
    g.ui?.toast(phase === 2 ? '第二乐章 · 星核觉醒' : '最终乐章 · 寻找破绽', e.kind === 'colossus' ? '诱导冲撞撞墙 · 跳过地震' : e.kind === 'warden' ? '击破花种削减守望者韧性' : '击破镜像 · 星陨锁定后移动');
  }
}

function breakBoss(g, e, duration, label) {
  cancel(e, g, duration);
  e.broken = Math.max(e.broken || 0, duration);
  e.stagger = 0;
  e.staggerWardUntil = g.clock + duration + 3.2;
  e.anim = 'hit';
  g.text?.(label, e.x, e.y - e.height, '#ffe0ab', true);
  effect(g, 'break', e.x, e.y - 90, 155, '#ffe0ab', .55);
  g.sound?.play('break');
  g.impact?.(2);
}

function consumeSupports(g, e) {
  for (const support of e.supports || []) if (!support.consumed && !alive(support.unit)) {
    support.consumed = true;
    e.stagger = (e.stagger || 0) + e.maxStagger * .5;
    effect(g, 'bolt', support.unit.x, support.unit.y - 55, 0, '#f3dfae', .5, { tx: e.x, ty: e.y - 120 });
    g.text?.(support.unit.weakpoint === 'mirror' ? '镜像破碎' : '根系断裂', support.unit.x, support.unit.y - 110, '#f3dfae', true);
    if (e.stagger >= e.maxStagger) breakBoss(g, e, 3, '星核暴露');
  }
}

function beginBoss(g, e) {
  const patterns = BOSS_PATTERNS[e.kind] || BOSS_PATTERNS.warden;
  const pattern = patterns[(e.pattern || 0) % (e.phase === 1 ? 3 : 4)];
  e.pattern = (e.pattern || 0) + 1;
  e.moveId = pattern;
  const windup = pattern.includes('charge') ? .95 : e.phase === 3 ? .9 : 1.1;
  const a = startAction(g, e, pattern, windup, .8);
  const ground = GROUND(g);
  e.nativeClip = pattern === 'open-constellation' || pattern === 'thorn-garden' ? 'charge_skill' : 'skill_1';
  if (e.kind === 'warden') {
    if (pattern === 'root-cascade') {
      for (let i = -1; i <= 1; i++) threaten(g, e, rect(clamp(a.aimX + i * 180, 90, g.currentRoom.width - 90), ground, 100, 210), windup + (i + 1) * .22, .3, e.damage, '根刺');
    } else if (pattern === 'root-tide') {
      threaten(g, e, rect(e.x + a.dir * 300, ground, 620, 70), windup, .38, e.damage, '跳跃越过根潮');
    } else if (pattern === 'thorn-garden') {
      const safe = clamp(a.aimX, 250, g.currentRoom.width - 250);
      for (let x = 130; x < g.currentRoom.width - 100; x += 240) if (Math.abs(x - safe) > 190) threaten(g, e, rect(x, ground, 125, 250), windup + .3, .75, e.damage, '荆棘花园');
    } else {
      effect(g, 'ring', e.x, e.y - 170, 105, e.color, windup);
      a.recovery = 1.5;
    }
    // The canopy also threatens campers on high ledges, with its own warning.
    if (e.phase >= 2 && pattern !== 'root-cascade') {
      threaten(g, e, circle(a.aimX, a.aimY, 82), windup + .7, .3, e.damage * .8, '花冠落种');
    }
    if(e.phase===3&&pattern==='root-tide')threaten(g,e,rect(e.x-a.dir*290,ground,580,65),windup+.65,.3,e.damage,'回潮 · 再次起跳');
  } else if (e.kind === 'colossus') {
    if (pattern.includes('charge')) {
      a.rushDuration = pattern === 'double-charge' ? 1.35 : 1.1;
      a.rushSpeed = e.phase >= 2 ? 760 : 660;
      a.rushes = pattern === 'double-charge' ? 2 : 1;
      a.endX = clamp(e.x + a.dir * a.rushSpeed * a.rushDuration, 45, roomLimit(g));
      threaten(g, e, rect((e.x + a.endX) / 2, e.y, Math.abs(a.endX - e.x) + e.radius * 1.8, 140), windup, .18, 0, '诱导巨像撞墙');
    } else if (pattern === 'fault-line') {
      threaten(g, e, rect(g.currentRoom.width / 2, ground, g.currentRoom.width - 80, 63), windup, .3, e.damage, '地震 · 跳跃');
      if (e.phase >= 2) threaten(g, e, rect(a.aimX, ground, 110, Math.max(600,ground)), windup + .7, .23, e.damage, '震落碎岩');
    } else {
      for (let i = -1; i <= 1; i++) threaten(g, e, rect(clamp(a.aimX + i * 210, 80, g.currentRoom.width - 80), ground, 110, Math.max(600, ground)), windup + (i + 1) * .24, .2, e.damage, '坠岩');
      if(e.phase>=2)threaten(g,e,rect(g.currentRoom.width/2,ground,g.currentRoom.width-80,60),windup+1.05,.25,e.damage*.8,'余震 · 起跳');
      a.recovery = 1.35;
    }
  } else {
    if (pattern === 'starfall-sequence' || pattern === 'eclipse-procession') {
      // Each impact commits when its warning appears; no last-frame retargeting.
      const count = pattern === 'eclipse-procession' ? 5 : 3;
      for (let i = 0; i < count; i++) {
        const offset = i === 0 ? 0 : Math.ceil(i / 2) * 175 * (i % 2 ? -1 : 1);
        threaten(g, e, rect(clamp(a.aimX + offset, 80, g.currentRoom.width - 80), ground, 105, Math.max(600, ground)), windup + i * .4, .2, e.damage, `星陨 ${i + 1}`);
      }
      if(e.phase>=2)threaten(g,e,{shape:'beam',x:g.currentRoom.width/2,y:ground-15,w:g.currentRoom.width-100,h:38},windup+count*.4+.15,.22,e.damage*.75,'星陨尾光 · 起跳');
      a.recovery = count * .4 + .25;
    } else if (pattern === 'mirror-lances') {
      const y = a.aimY + 22;
      for (const mirror of (e.supports || []).filter(s => !s.consumed && alive(s.unit))) {
        const from = mirror.unit.x;
        threaten(g, e, { shape: 'beam', x: (from + a.aimX) / 2, y, w: Math.abs(from - a.aimX) + 90, h: 44 }, windup, .25, e.damage * .8, '镜面光矛');
      }
      threaten(g, e, { shape: 'beam', x: (e.x + a.aimX) / 2, y: e.y - 45, w: Math.abs(e.x - a.aimX) + 100, h: 45 }, windup + .25, .22, e.damage, '主镜光矛');
      a.recovery = 1.2;
    } else {
      effect(g, 'ring', e.x, e.y - 110, 150, e.color, windup);
      a.gapAngle = Math.atan2(a.aimY - (e.y - 100), a.aimX - e.x);
      a.recovery = 1.35;
    }
  }
  g.text?.({ 'root-cascade': '根刺连奏', 'root-tide': '跃过根潮', 'seed-cannon': '花种炮台', 'thorn-garden': '荆棘花园', 'fault-line': '地震 · 起跳', 'armored-charge': '重装冲撞', 'falling-rubble': '坠岩阵', 'double-charge': '折返冲撞', 'starfall-sequence': '三连星陨', 'mirror-lances': '镜面光矛', 'open-constellation': '星环 · 寻找缺口', 'eclipse-procession': '蚀星列阵' }[pattern], e.x, e.y - (e.height || 240) - 30, e.color, true);
}

function releaseBoss(g, e) {
  const a = e.aiAction;
  if (!a) { recover(e); return; }
  if (a.type.includes('charge')) {
    e.state = 'rush';
    e.timer = a.rushDuration;
    e.activeDuration=e.timer;
    e.vx = a.dir * a.rushSpeed;
    e.rushDir = a.dir;
    return;
  }
  if (a.type === 'seed-cannon') {
    const angle = Math.atan2(a.aimY - (e.y - 155), a.aimX - e.x);
    for (let i = -1; i <= 1; i++) projectile(g, e, e.x, e.y - 155, angle + i * .2, 295 + e.phase * 20, { r: 17 });
  } else if (a.type === 'open-constellation') {
    for (let i = 0; i < 14; i++) {
      const angle = i * Math.PI * 2 / 14;
      const delta = Math.atan2(Math.sin(angle - a.gapAngle), Math.cos(angle - a.gapAngle));
      if (Math.abs(delta) < .58) continue;
      projectile(g, e, e.x, e.y - 100, angle, 210 + e.phase * 25, { r: 14, life: 6 });
    }
  } else {
    effect(g, a.type === 'fault-line' || a.type === 'root-tide' ? 'enemySlash' : 'nova', e.x, e.y - 70, 190, e.color, .45, { dir: a.dir });
  }
  g.sound?.play('heavy', .75);
  e.state = 'active';
  e.timer = .35;
  e.activeDuration=e.timer;
}

export function updateBoss(g, e, dt) {
  if (!alive(e)) { cancel(e, g); return; }
  consumeSupports(g, e);
  e.broken = Math.max(0, (e.broken || 0) - dt);
  if (e.broken > 0) {
    if (e.aiAction) cancel(e, g, e.broken);
    e.anim = 'hit';
    e.vx = 0;
    return;
  }
  const phase = e.hp / e.maxHp <= .32 ? 3 : e.hp / e.maxHp <= .66 ? 2 : 1;
  stage(g, e, phase);
  if (e.state === 'windup') {
    e.timer -= dt;
    e.vx = 0;
    if (e.timer <= 0) {
      releaseBoss(g, e);
      if (e.state === 'rush') return;
    }
  } else if (e.state === 'rush') {
    const movementTime = Math.min(dt, Math.max(0, e.timer));
    e.timer -= dt;
    const beforeX = e.x;
    moveBody(g, e, movementTime);
    updateContact(g, e, 140);
    if (e.x <= 45 || e.x >= roomLimit(g) || e.x === beforeX) {
      breakBoss(g, e, 2.9, '撞墙 · 岩铠破碎');
      return;
    }
    if (e.timer <= 0) {
      if (e.aiAction.rushes > 1) {
        const a = e.aiAction;
        a.rushes--;
        a.dir *= -1;
        e.facing = a.dir;
        e.state = 'windup';
        e.timer = .7;
        a.windup = .7;
        e.animTime = 0;
        e.vx = 0;
        if (e.contactThreat) e.contactThreat.life = 0;
        e.contactThreat = null;
        const endX = clamp(e.x + a.dir * a.rushSpeed * a.rushDuration, 45, roomLimit(g));
        threaten(g, e, rect((e.x + endX) / 2, e.y, Math.abs(endX - e.x) + e.radius * 1.8, 140), .7, .18, 0, '折返预兆');
      } else recover(e, .95);
    }
    return;
  } else if (e.state === 'active') {
    e.timer -= dt;
    if (e.timer <= 0) recover(e, e.aiAction?.recovery || 1.05);
  } else if (e.state === 'recover') {
    e.timer -= dt;
    e.vx = 0;
    e.anim = e.recoveryAction?'attack':'idle';
    if (e.timer <= 0) { e.state = 'idle';e.anim='idle';e.recoveryAction=null; e.cd = e.phase === 3 ? .1 : .25; }
  } else {
    const dx = g.player.x - e.x;
    e.facing = dx >= 0 ? 1 : -1;
    e.vx = Math.abs(dx) > 510 ? e.facing * (e.speed || 45) : 0;
    e.anim = e.vx ? 'run' : 'idle';
    if (e.cd <= 0) beginBoss(g, e);
  }
  moveBody(g, e, dt);
}

export function mitigateEnemyHit(g, e, damage, method = 'blade', dir = 1) {
  if (!Number.isFinite(damage) || damage <= 0) return 0;
  if (e.submerged) return 0;
  let amount = damage;
  const ward=(g.enemies||[]).find(n=>n.role==='ward'&&alive(n)&&n.stun<=0&&n.state==='active'&&n.aiAction?.targetId===e.id&&Math.abs(n.x-e.x)<600&&Math.abs(n.y-e.y)<280);
  if(ward&&!['plunge','resonance'].includes(method)){
    amount*=.55;
    if((e.wardTextAt||0)<=g.clock){g.text?.('结界护持 · 先破妖精',e.x,e.y-(e.height||110)-18,ward.color);e.wardTextAt=g.clock+1.5;}
  }
  const frontal = dir !== 0 && dir === -e.facing;
  const exposed = e.broken > 0 || e.stun > 0 || e.state === 'recover';
  if (frontal && !exposed && method !== 'plunge' && method !== 'resonance' && method !== 'burn') {
    const armored = e.kind === 'colossus' ? .48 : e.role === 'guard' ? .4 : e.role==='shell'?.3:e.role === 'sentinel'||e.role==='quake' ? .65 : 1;
    amount *= method === 'star' ? Math.max(.8, armored) : armored;
    if (armored < 1) {
      effect(g, 'ring', e.x - dir * 35, e.y - bodyHeight(e), 38, '#e5cfaa', .18);
      if ((e.armorTextAt || 0) <= g.clock) {
        g.text?.('绕背 · 破甲', e.x, e.y - (e.height || 110) - 15, '#e5cfaa');
        e.armorTextAt = g.clock + 1.4;
      }
    }
  }
  return Math.max(1, Math.round(amount));
}

/** Light-hit interruption has a cooldown; deliberate heavy attacks spend poise.
 * DOT/echo hits cannot keep cancelling a telegraphed attack indefinitely. */
export function applyEnemyImpact(g, e, damage, method, dir = 1, secondary = false, force = false) {
  if (e.boss || e.submerged || e.hp <= 0 || secondary || method === 'burn') return false;
  const armored = ['guard','sentinel','shell','quake'].includes(e.role);
  const heavy = force || method === 'plunge' || method === 'resonance';
  const threshold = armored ? 95 : 65;
  e.poise = (e.poise || 0) + damage * (heavy ? 2.6 : .65);
  const interrupt = heavy || e.poise >= threshold || (!armored && (e.resolveUntil || 0) <= g.clock);
  if (!interrupt) return false;
  e.poise = 0;
  e.resolveUntil = g.clock + (heavy ? 1.6 : 2.2);
  e.stun = heavy ? .38 : .14;
  e.vx = dir * (heavy ? 230 : 95);
  // Cancel immediately: threatStep runs in the same frame after enemyStep.
  if (ATTACK_STATES.has(e.state)) cancel(e,g,heavy ? .4 : .22);
  if (heavy) g.text?.('破势', e.x, e.y - (e.height || 100) - 20, '#c87d97');
  return true;
}
