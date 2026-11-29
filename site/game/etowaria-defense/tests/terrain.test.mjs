import assert from "node:assert/strict";
import test from "node:test";
import { Battle } from "../sim/battle.js";
import { LEVELS, ENDLESS, UNIT_RULES, ENEMY_RULES, TICK } from "../data/campaign.js";
import { field, terrainFor, terrainPhase, FIELDS, TERRAIN_RULES } from "../data/terrain.js";
import { CampaignSave } from "../app/campaign-save.js";

const advance = (battle, seconds) => {
    for (let i = 0; i < Math.round(seconds / TICK); i++) { battle.step(TICK); }
};
const fixture = (layout, cycle = 0) => ({ ...LEVELS[0], id: "terrain-test", rows: layout.length, cols: layout[0].length,
    startResource: 5000, naturalFirst: 1000, terrain: field("测试", "", layout, cycle),
    spawns: [{ at: 900, row: 0, type: "E01", wave: 1 }] });

test("all eleven authored fields have unique in-bounds tiles and usable lanes", () => {
    const levels = LEVELS.filter(terrainFor);
    assert.equal(levels.length, 11);
    for (const level of levels) {
        const terrain = terrainFor(level);
        assert.equal(terrain.layout.length, level.rows, level.id);
        assert.ok(terrain.layout.every(line => line.length === level.cols), level.id);
        const keys = new Set();
        for (const tile of terrain.tiles) {
            assert.ok(TERRAIN_RULES[tile.type]);
            assert.ok(tile.row >= 0 && tile.row < level.rows && tile.col >= 0 && tile.col < level.cols);
            assert.ok(!keys.has(`${tile.row}:${tile.col}`)); keys.add(`${tile.row}:${tile.col}`);
        }
        for (let row = 0; row < level.rows; row++) {
            const blocked = terrain.tiles.filter(tile => tile.row === row && TERRAIN_RULES[tile.type].blocked);
            assert.ok(level.cols - blocked.length >= 5, `${level.id} lane ${row}`);
        }
    }
    assert.equal(LEVELS.length, 38);
    assert.deepEqual(LEVELS.filter(level => level.chapter === 6).map(level => [level.rows, level.cols]), [[5, 9], [6, 9], [4, 9], [5, 8], [5, 9], [5, 9]]);
});

test("tutorial and old deployment saves retain all formerly legal cells", () => {
    assert.equal(terrainFor(LEVELS[0]), null);
    assert.equal(terrainFor(ENDLESS), null);
    for (const level of LEVELS.filter(level => level.chapter < 6)) {
        assert.ok(!(terrainFor(level)?.tiles || []).some(tile => TERRAIN_RULES[tile.type].blocked));
    }
    const level = LEVELS.find(level => level.id === "4-4");
    const before = new Battle({ ...level, id: "old-field" }, { deck: ["U01"] });
    before.level = level; before.deploy("U01", 0, 2);
    const restored = new Battle(level, { deck: ["U01"] });
    assert.equal(Battle.applySetup(restored, before.serializeSetup()), true);
    assert.equal(restored.units.size, 1);
});

test("expedition pressure matches the tactics advertised by each map", () => {
    const garden = LEVELS.find(level => level.id === "6-1");
    const terrace = LEVELS.find(level => level.id === "6-5");
    const creek = LEVELS.find(level => level.id === "6-2");
    assert.ok(garden.spawns.some(spawn => ENEMY_RULES[spawn.type].healer));
    assert.ok(garden.spawns.some(spawn => ENEMY_RULES[spawn.type].split));
    assert.ok(terrace.spawns.filter(spawn => ENEMY_RULES[spawn.type].ranged).length >= 6);
    assert.equal(new Set(creek.spawns.map(spawn => spawn.row)).size, 6);
    const finale = LEVELS.at(-1);
    const boss = finale.spawns.find(spawn => ENEMY_RULES[spawn.type].boss);
    assert.equal(boss.row, 2);
    assert.ok(finale.spawns.some(spawn => spawn.at > boss.at && spawn.row === 0));
    assert.ok(finale.spawns.some(spawn => spawn.at > boss.at && spawn.row === 4));
    assert.ok(finale.recommended.some(type => UNIT_RULES[type].pierce));
});

test("blocked paths reject deployment atomically but allow targeted spells", () => {
    const battle = new Battle(fixture([".~#..."]), { deck: ["U01", "F01", "F10"] });
    const before = battle.snapshot();
    for (const type of ["U01", "F01"]) for (const col of [1, 2]) {
        assert.equal(battle.deploy(type, 0, col).ok, false);
    }
    assert.deepEqual(battle.snapshot(), before);
    const invalidSave = { version: 1, level: battle.level.id, deck: ["U01"], resource: 100,
        units: [{ type: "U01", row: 0, col: 1 }] };
    assert.equal(Battle.applySetup(battle, invalidSave), false);
    assert.deepEqual(battle.snapshot(), before);
    assert.equal(battle.deploy("F10", 0, 1).ok, true);
    assert.equal(battle.deploy("U01", 0, 3).ok, true);
});

test("spring income composes with town bonus without changing card rules", () => {
    const battle = new Battle(fixture(["s...."]), { deck: ["F01"] });
    battle.townProducer = 1.08;
    battle.deploy("F01", 0, 0); battle.start();
    advance(battle, UNIT_RULES.F01.firstIncome);
    assert.equal(battle.stats.produced, Math.round(UNIT_RULES.F01.income * 1.4 * 1.08));
    assert.equal(battle.stats.generated, battle.stats.produced);
});

test("lookout and alternating lamps accelerate attacks and support, with a haste cap", () => {
    const battle = new Battle(fixture(["hAB.."], 24), { deck: ["U01", "U15", "U16"] });
    battle.deploy("U01", 0, 0); battle.deploy("U15", 0, 1); battle.deploy("U16", 0, 2);
    const [attack, heal, shield] = [...battle.units.values()];
    assert.equal(battle.cadence(attack, 2), 1.7);
    assert.equal(battle.cadence(heal, 2), 1.4);
    assert.equal(battle.cadence(shield, 2), 2);
    battle.start(); advance(battle, 24);
    assert.equal(battle.cadence(heal, 2), 2);
    assert.equal(battle.cadence(shield, 2), 1.4);
    shield.haste = .6; shield.hasteUntil = 100;
    assert.equal(battle.cadence(shield, 2), .7);
});

test("shoals slow actual movement only inside their footprint", () => {
    const battle = new Battle(fixture(["....~....", "........."])); battle.start();
    battle.spawn({ type: "E01", row: 0, x: 4.4, wave: 1 });
    battle.spawn({ type: "E01", row: 1, x: 4.4, wave: 1 });
    advance(battle, 1);
    const [water, land] = [...battle.enemies.values()];
    assert.ok(Math.abs((4.4 - water.x) / (4.4 - land.x) - .7) < 1e-8);
    assert.equal(battle.terrainAt(0, -1), null);
    assert.equal(battle.terrainAt(0, 9), null);
});

test("garden pulses respect pause, cap health, and do not award companion healing", () => {
    const battle = new Battle(fixture(["g...."]), { deck: ["U12"] });
    battle.deploy("U12", 0, 0); const unit = [...battle.units.values()][0]; unit.hp -= 1;
    advance(battle, 10); assert.equal(unit.hp, unit.maxHp - 1);
    battle.start(); advance(battle, 2);
    battle.pause("terrain", true); advance(battle, 10); assert.equal(battle.time, 2);
    battle.pause("terrain", false); advance(battle, 1);
    assert.equal(unit.hp, unit.maxHp); assert.equal(battle.stats.healed, 0);
    assert.equal(battle.drainEvents().filter(event => event.type === "terrainHealed").length, 1);
    advance(battle, 3); assert.equal(battle.drainEvents().filter(event => event.type === "terrainHealed").length, 0);
});

test("lamp changes happen exactly at boundaries, freeze on pause and repeat", () => {
    const battle = new Battle(fixture(["AB..."], 24)); battle.start();
    advance(battle, 24 - TICK);
    assert.equal(battle.snapshot().terrain.phase, 0);
    assert.equal(battle.snapshot().terrain.remaining, 1);
    advance(battle, TICK);
    assert.equal(battle.snapshot().terrain.phase, 1);
    assert.equal(battle.snapshot().terrain.remaining, 24);
    assert.equal(battle.drainEvents().filter(event => event.type === "terrainShift").length, 1);
    battle.pause("manual", true); advance(battle, 24);
    assert.equal(terrainPhase(battle.terrain, battle.time), 1);
    battle.pause("manual", false); advance(battle, 24);
    assert.equal(battle.snapshot().terrain.phase, 0);
});

test("checkpoint round trip resumes terrain timers and effects exactly", () => {
    const level = { ...ENDLESS, terrain: FIELDS.courtyard };
    const a = new Battle(level, { deck: ["F01", "U12"], seed: 57 });
    a.deploy("F01", 0, 0); a.deploy("U12", 2, 5);
    a.start(); advance(a, 17.5); [...a.units.values()][1].hp -= 50;
    const data = a.serializeEndless(); a.drainEvents();
    const b = new Battle(level, { seed: 99 });
    assert.equal(Battle.applyEndless(b, data), true); b.start(); b.drainEvents();
    advance(a, 10); advance(b, 10);
    assert.deepEqual(b.snapshot(), a.snapshot());
    assert.deepEqual(b.drainEvents(), a.drainEvents());
});

test("sixth chapter unlock and completion reward survive save reload", () => {
    const memory = new Map(); const storage = { getItem: key => memory.get(key), setItem: (key, value) => memory.set(key, value) };
    const save = new CampaignSave(storage);
    assert.equal(save.canOpen("6-1"), false);
    save.progress.completed = LEVELS.slice(0, -1).map(level => level.id);
    assert.equal(save.canOpen("6-6"), true);
    const battle = new Battle(LEVELS.at(-1)); battle.phase = "won";
    assert.ok(save.finish("terrain-clear", battle).achievements.includes("chapter_6"));
    const reloaded = new CampaignSave(storage);
    assert.equal(reloaded.progress.completed.length, 38);
    assert.ok(reloaded.progress.achievements.includes("chapter_6"));
});
