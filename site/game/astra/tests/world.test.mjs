import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD_ROOMS, START_ROOM, getRoom, createExploration, enterRoomState, doorStatus, unlockBoss } from '../js/world.js';
import { ENEMY_TYPES } from '../js/enemy-data.js';
import { landOnPlatforms, lerp, saveFooting, resumePosition } from '../js/math.js';
import {encounterProfile,relicValue,hazardPhase,applyUpdraft} from '../js/encounters.js';
import {DISTRICTS} from '../js/castle-world.js';

test('continuing a redesigned room keeps the old floor; a saved lift follows its reset position',()=>{
  const hall=getRoom('clock-hall'), old={x:400,y:hall.ground-130};
  const restored=resumePosition(hall,old);
  assert.equal(restored.y,old.y);assert.ok(restored.grounded);
  assert.ok(hall.platforms.some(p=>p.y===restored.y&&restored.x>=p.x&&restored.x<=p.x+p.w));
  assert.deepEqual(resumePosition(hall,{...old,footing:null}),{...old,grounded:false});
  const moving=hall.platforms.map(p=>({...p}));const lift=moving.find(p=>p.guide==='lift');lift.y+=71;
  const player={x:lift.x+37,y:lift.y,grounded:true};const footing=saveFooting({...hall,platforms:moving},player);
  assert.deepEqual(resumePosition(hall,{...player,footing}),{x:player.x,y:lift.y-71,grounded:true});
});

function reachableRooms(exploration) {
  const reached = new Set([START_ROOM]), queue = [START_ROOM];
  while (queue.length) for (const door of getRoom(queue.shift()).doors) {
    if (doorStatus(door, exploration).open && !reached.has(door.to)) { reached.add(door.to); queue.push(door.to); }
  }
  return reached;
}

function surfaceFor(room, point) {
  if (point.y === room.ground && point.x >= 32 && point.x <= room.width - 40) return 'ground';
  return room.platforms.find(surface => point.y === surface.y && point.x >= surface.x + 10 && point.x <= surface.x + surface.w - 10);
}

function gap(a, b) { return Math.max(0, a.x - b.x - b.w, b.x - a.x - a.w); }

// Exercise the actual one-way-platform collision helper with the game's gravity,
// both base jumps, and a conservative 280 px/s character. Wind and dash are absent.
function jumpPossible(from, to, ground) {
  const direction = to.x + to.w / 2 >= from.x + from.w / 2 ? 1 : -1;
  const x = direction > 0 ? Math.min(from.x + from.w - 20, to.x + 45) : Math.max(from.x + 20, to.x + to.w - 45);
  const target = Math.max(to.x + 40, Math.min(to.x + to.w - 40, x));
  const body = { x, y: from.y, vx: 0, vy: -700, grounded: false };
  let secondJump = false;
  const dt = 1 / 120;
  for (let frame = 0; frame < 240; frame++) {
    if (!secondJump && body.vy >= 0) { body.vy = -620; secondJump = true; }
    const dx = target - body.x;
    body.vx = lerp(body.vx, Math.abs(dx) > 10 ? Math.sign(dx) * 280 : 0, 1 - Math.exp(-dt * 10));
    body.x += body.vx * dt;
    const oldY = body.y;
    body.vy += 1800 * dt;
    body.y += body.vy * dt;
    landOnPlatforms(body, oldY, [to], ground, dt);
    if (body.grounded) return body.y === to.y;
  }
  return false;
}

test('the world contains four distinct regions, three bosses, and unique map coordinates', () => {
  assert.equal(WORLD_ROOMS.length, 60);
  assert.deepEqual([...new Set(WORLD_ROOMS.map(r => r.biome))].sort(), ['astral', 'forest', 'ruins', 'water']);
  assert.deepEqual(WORLD_ROOMS.filter(r => r.boss).map(r => r.boss), ['warden', 'colossus', 'eclipse']);
  assert.equal(new Set(WORLD_ROOMS.map(r => r.id)).size, WORLD_ROOMS.length);
  assert.equal(new Set(WORLD_ROOMS.map(r => `${r.map.x},${r.map.y}`)).size, WORLD_ROOMS.length);
  assert.ok(WORLD_ROOMS.filter(r => r.height > 1200).length >= 5);
});

test('all 172 doors return to their exact paired arrival door with symmetric requirements', () => {
  const allIds = new Set();
  for (const room of WORLD_ROOMS) for (const door of room.doors) {
    assert.ok(!allIds.has(door.id)); allIds.add(door.id);
    const destination = getRoom(door.to);
    assert.ok(destination);
    const reverse = destination.doors.find(d => d.id === door.arrival);
    assert.ok(reverse, `${door.id} needs a real arrival`);
    assert.equal(reverse.to, room.id);
    assert.equal(reverse.arrival, door.id);
    assert.equal(reverse.requires, door.requires);
    assert.equal(reverse.shortcut, door.shortcut);
    assert.deepEqual(reverse.seal,door.seal);
  }
  assert.equal(allIds.size, 172);
});

test('every platform and elevated interaction is reachable using the unchanged base physics', () => {
  for (const room of WORLD_ROOMS) {
    const staticPlatforms = room.platforms.filter(platform => !platform.moving);
    const ground = { x: 32, y: room.ground, w: room.width - 72 };
    const reached = new Set([ground]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const target of staticPlatforms) if (!reached.has(target)) {
        for (const source of reached) {
          const rise = source.y - target.y;
          if (Math.abs(rise) <= 150 && gap(source, target) <= 150 && jumpPossible(source, target, room.ground)) {
            reached.add(target); changed = true; break;
          }
        }
      }
    }
    assert.equal(reached.size - 1, staticPlatforms.length, `${room.id}: the static route must work without waiting for a moving platform`);
    for (const point of [...room.doors, room.rest, room.treasure, room.switch,room.seal].filter(Boolean)) {
      const support = surfaceFor(room, point);
      assert.ok(support, `${room.id}: interaction at ${point.x},${point.y} floats away from a real surface`);
      assert.ok(support === 'ground' || reached.has(support));
    }
  }
});

test('all placed enemies use a supported archetype and stand on a real surface', () => {
  for (const room of WORLD_ROOMS) for (const enemy of room.spawns) {
    assert.ok(ENEMY_TYPES[enemy.kind], `${room.id}: unknown enemy kind ${enemy.kind}`);
    assert.ok(surfaceFor(room, enemy), `${room.id}: unsupported spawn at ${enemy.x},${enemy.y}`);
  }
});

test('the six seals extend the main journey without bypassing either ability boss', () => {
  const exploration = createExploration();
  const initial = reachableRooms(exploration);
  assert.equal(initial.size, 11);
  assert.ok(initial.has('rose-sanctum'));
  assert.ok(!initial.has('root-sanctum'));
  exploration.flags.roseSeal=true;
  assert.ok(reachableRooms(exploration).has('root-sanctum'));
  assert.ok(!initial.has('ivory-atrium'));
  unlockBoss(exploration, 'warden');
  assert.ok(reachableRooms(exploration).has('script-sanctum'));
  assert.ok(!reachableRooms(exploration).has('undercroft'));
  exploration.flags.scriptSeal=true;
  assert.ok(reachableRooms(exploration).has('tide-sanctum'));
  assert.ok(!reachableRooms(exploration).has('titan-cradle'));
  exploration.flags.clockSeal=true;
  const middle=reachableRooms(exploration);
  assert.ok(middle.has('titan-cradle'));
  assert.ok(middle.has('glass-library'));
  assert.ok(!middle.has('lunar-bridge'));
  assert.ok(!middle.has('hollow-vault'));
  unlockBoss(exploration, 'colossus');
  assert.ok(!reachableRooms(exploration).has('lunar-bridge'));
  exploration.flags.tideSeal=true;
  assert.ok(reachableRooms(exploration).has('moon-sanctum'));
  assert.ok(!reachableRooms(exploration).has('crown-sanctum'));
  exploration.flags.moonSeal=true;
  assert.ok(reachableRooms(exploration).has('crown-sanctum'));
  assert.ok(!reachableRooms(exploration).has('eclipse-throne'));
  exploration.flags.crownSeal=true;
  assert.equal(reachableRooms(exploration).size, WORLD_ROOMS.length);
});

test('every locked shortcut has a reachable switch on the far side and opening it survives a revisit', () => {
  const exploration = createExploration();
  unlockBoss(exploration, 'warden'); unlockBoss(exploration, 'colossus');
  for(const d of DISTRICTS)exploration.flags[d.seal]=true;
  const reached = reachableRooms(exploration);
  const switches = WORLD_ROOMS.filter(room => room.switch);
  assert.equal(switches.length, 13);
  for (const room of switches) {
    assert.ok(reached.has(room.id));
    const linkedDoors = WORLD_ROOMS.flatMap(r => r.doors).filter(d => d.shortcut === room.switch.flag);
    assert.equal(linkedDoors.length, 2);
    assert.ok(linkedDoors.every(d => !doorStatus(d, exploration).open));
    exploration.flags[room.switch.flag] = true;
    enterRoomState(exploration, room.id);
    assert.ok(linkedDoors.every(d => doorStatus(d, exploration).open));
  }
});

test('room progress preserves defeated enemies, rewards, and pickups without sharing arrays between rooms', () => {
  const exploration = createExploration();
  const first = enterRoomState(exploration, START_ROOM);
  first.cleared = true; first.rewardClaimed = true; first.relics.push(2); first.defeated.push('enemy-1');
  const second = enterRoomState(exploration, 'moss-gallery');
  assert.equal(second.cleared, false); assert.deepEqual(second.relics, []);
  assert.strictEqual(enterRoomState(exploration, START_ROOM), first);
  assert.deepEqual(first.defeated, ['enemy-1']);
  assert.equal(exploration.visited.filter(id => id === START_ROOM).length, 1);
  const serialized = JSON.parse(JSON.stringify(exploration));
  assert.deepEqual(enterRoomState(serialized, START_ROOM), first);
  assert.throws(() => enterRoomState(exploration, '__proto__'), RangeError);
});

test('boss unlocks are idempotent and invalid boss names cannot create ability flags', () => {
  const exploration = createExploration();
  assert.equal(unlockBoss(exploration, 'warden').newlyUnlocked, true);
  assert.equal(unlockBoss(exploration, 'warden').newlyUnlocked, false);
  assert.equal(exploration.flags.wind, true);
  assert.equal(unlockBoss(exploration, 'colossus').ability, 'break');
  assert.equal(unlockBoss(exploration, 'eclipse').ability, 'victory');
  assert.equal(unlockBoss(exploration, 'unknown'), null);
  assert.equal(unlockBoss(exploration, 'constructor'), null);
  assert.equal(unlockBoss(exploration, '__proto__'), null);
  assert.equal(exploration.flags.unknown, undefined);
  assert.equal(exploration.flags.undefined, undefined);
  assert.equal(doorStatus(null, exploration).open, false);
});

test('optional danger rooms offer treasure while ten rest points anchor the world', () => {
  assert.equal(WORLD_ROOMS.filter(room => room.rest).length, 10);
  const optional = WORLD_ROOMS.filter(room => room.risk);
  assert.equal(optional.length, 13);
  assert.ok(optional.every(room => room.danger && room.treasure && !room.boss));
});

test('optional ferries stay inside their room and have a static boarding ledge', () => {
  const ferries = WORLD_ROOMS.flatMap(room => room.platforms.filter(p => p.moving).map(platform => ({ room, platform })));
  assert.equal(ferries.length, 16);
  assert.equal(new Set(ferries.map(({ room }) => room.biome)).size, 4);
  for (const { room, platform } of ferries) {
    const rx = Math.abs(platform.rangeX || 0), ry = Math.abs(platform.rangeY || 0);
    assert.ok(platform.x - rx >= 32 && platform.x + platform.w + rx <= room.width - 40);
    assert.ok(platform.y - ry >= 180 && platform.y + ry < room.ground);
    assert.ok(platform.speed > 0 && platform.speed <= 1);
    const staticPlatforms = room.platforms.filter(p => !p.moving);
    const boardingPoint = staticPlatforms.find(source => Math.abs(source.y - platform.y) <= 150 && gap(source, platform) <= 150 && jumpPossible(source, platform, room.ground));
    assert.ok(boardingPoint, `${room.id}: optional ferry needs a safe boarding point`);
    assert.ok(![...room.doors, room.rest, room.treasure, room.switch].filter(Boolean).some(point => surfaceFor({ ...room, platforms: [platform] }, point) === platform));
  }
});

test('all themes contain small readable hazards away from doors, lamps, and reward altars', () => {
  for (const biome of ['forest', 'ruins', 'water', 'astral']) {
    const hazards = WORLD_ROOMS.filter(room => room.biome === biome).flatMap(room => room.hazards.map(hazard => ({ room, hazard })));
    assert.equal(hazards.length, ['ruins','astral'].includes(biome)?9:6);
    assert.equal(new Set(hazards.map(({ hazard }) => hazard.type)).size, 2);
    for (const { room, hazard } of hazards) {
      assert.ok(['thorns', 'geyser'].includes(hazard.type));
      assert.equal(hazard.y, room.ground);
      assert.ok(hazard.w >= 70 && hazard.w <= 110);
      assert.ok(hazard.x > 150 && hazard.x + hazard.w < room.width - 150);
      assert.ok(!room.boss, 'boss arenas already own their telegraphed area attacks');
      const interactions = [...room.doors, room.rest, room.treasure, room.switch, { x: room.width / 2, y: room.ground }].filter(Boolean);
      for (const point of interactions) if (Math.abs(point.y - hazard.y) < 150) assert.ok(point.x < hazard.x - 110 || point.x > hazard.x + hazard.w + 110, `${room.id}: hazards must leave interaction areas safe`);
    }
  }
});

test('room routes vary pacing and landmarks while increased platform count cannot inflate free recovery',()=>{
  assert.equal(new Set(WORLD_ROOMS.map(r=>r.pace)).size,7);
  assert.equal(new Set(WORLD_ROOMS.filter(r=>r.landmark).map(r=>r.landmark)).size,8);
  for(const room of WORLD_ROOMS){
    assert.ok(room.route&&encounterProfile(room).notice>=650);
    const count=room.platforms.filter(p=>!p.moving&&!p.walkway).length,value=relicValue(room);
    assert.ok(value.heal*count<=18&&value.energy*count<=40,room.id);
    assert.ok(value.heal>0&&value.energy>0,room.id);
  }
});

test('updrafts provide an optional ascent without lifting grounded, dashing or plunging players',()=>{
  const rooms=WORLD_ROOMS.filter(r=>r.updrafts?.length);assert.equal(rooms.length,6);
  for(const room of rooms)for(const wind of room.updrafts){
    assert.ok(wind.top>0&&wind.bottom<=room.ground&&wind.x+wind.w<room.width);
    const player={x:wind.x+wind.w/2,y:wind.bottom-5,vy:-100,grounded:false};
    for(let i=0;i<60;i++){player.vy+=1800/60;applyUpdraft(player,room,1/60);player.y+=player.vy/60;}
    assert.ok(player.y<wind.bottom-200&&player.vy>=-430);
    for(const state of [{grounded:true},{plunging:true},{dashTime:.2},{x:wind.x-1}]){
      const p={x:wind.x+20,y:wind.bottom-10,vy:100,grounded:false,...state};
      assert.equal(applyUpdraft(p,room,.1),false);assert.equal(p.vy,100);
    }
  }
});

test('geyser warning leads damage by 0.9 seconds under each authored period and offset',()=>{
  for(const hazard of WORLD_ROOMS.flatMap(r=>r.hazards).filter(h=>h.type==='geyser')){
    const end=hazard.period||4,onset=end-(hazard.duration||1.1)-(hazard.phase||0);
    assert.equal(hazardPhase(hazard,onset-.95).warning,false);
    assert.deepEqual([hazardPhase(hazard,onset-.85).warning,hazardPhase(hazard,onset-.85).active],[true,false]);
    assert.equal(hazardPhase(hazard,onset+.01).active,true);
    assert.equal(hazardPhase(hazard,end-(hazard.phase||0)+.01).active,false);
  }
});
