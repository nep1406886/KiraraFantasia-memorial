import assert from "node:assert/strict";
import { Battle } from "../sim/battle.js";
import { UNIT_RULES, ENEMY_RULES, TICK } from "../data/campaign.js";

// A scripted player: economy first, then one attacker per threatened lane,
// walls where guests arrive, support behind walls, the spell for emergencies.
export function playWithBudget(level, deck = level.recommended, policy = {}) {
    const battle = new Battle(level, { deck: ["F01", ...deck], seed: policy.seed });
    const cards = new Set(battle.deck);
    const mid = Math.floor(level.rows / 2);
    const order = [...new Set([mid, 0, level.rows - 1, 1, 3, ...Array.from({ length: level.rows }, (_, row) => row)].filter(row => row < level.rows))];
    const history = [];
    const act = (type, row, col) => {
        if (!cards.has(type)) { return false; }
        // Read the visible terrain map: if the intended spot is a path or
        // stream, use the nearest deployable ground, never skip an entire lane.
        if (UNIT_RULES[type].kind !== "burst" && battle.terrainAt(row, col)?.blocked) {
            const alternatives = Array.from({ length: level.cols }, (_, i) => i)
                .sort((a, b) => Math.abs(a - col) - Math.abs(b - col) || a - b);
            const available = alternatives.find(i => battle.canDeploy(type, row, i).ok);
            if (available === undefined) { return false; }
            col = available;
        }
        const result = battle.deploy(type, row, col);
        if (result.ok) { history.push({ time: +battle.time.toFixed(2), type, row, col, balance: battle.resource }); }
        return result.ok;
    };
    const units = () => [...battle.units.values()];
    const enemies = () => [...battle.enemies.values()];
    const has = (row, test) => units().some(unit => unit.row === row && test(unit));
    const kindOf = unit => UNIT_RULES[unit.type].kind;
    const choices = (preferred, kinds) => [...new Set([...preferred, ...cards])]
        .filter(id => cards.has(id) && kinds.includes(UNIT_RULES[id].kind));
    const attackers = choices(policy.attackers || ["U04", "U03", "U06", "U05", "U20", "U02", "U01", "U19", "U24", "U21", "U23", "U22"], ["shooter", "lobber"]);
    const walls = choices(["U12", "U13", "U14", "U11"], ["guard"]);
    const melee = choices(["U10", "U08", "U09", "U07"], ["fighter"]);
    const supports = choices(["U17", "U16", "U15", "U18"], ["healer", "shielder", "beacon"]);
    act("F01", mid, 0);
    act(policy.initial || (cards.has("U01") ? "U01" : attackers.at(-1)), mid, 1);
    act(policy.reserve ? "F11" : "F01", order[1], 0);
    battle.start();
    for (let frame = 0; frame < 900 * 60 && battle.phase === "running"; frame++) {
        battle.collectAll();
        if (frame % 15 === 0) {
            const threat = row => enemies().filter(enemy => enemy.row === row);
            const lanes = [...order].sort((a, b) => Math.min(...threat(a).map(e => e.x), 99) - Math.min(...threat(b).map(e => e.x), 99));
            // Emergency spell.
            for (const enemy of enemies().sort((a, b) => a.x - b.x)) {
                if (enemy.x < 1.6 || ENEMY_RULES[enemy.type].boss && enemy.x < 4) { if (act("F10", enemy.row, Math.max(0, Math.min(level.cols - 1, Math.round(enemy.x))))) { break; } }
            }
            const producers = units().filter(unit => kindOf(unit) === "producer").length;
            const target = level.rows >= 5 ? level.rows : Math.min(level.rows, 3);
            if (producers < target && battle.time < 110) {
                const row = order.find(lane => !battle.occupancy.has(`${lane}:0`));
                if (row !== undefined) { act(policy.reserve ? "F11" : "F01", row, 0) || act("F01", row, 0); }
            }
            const building = producers < Math.min(4, target) && battle.time < 80;
            for (const row of lanes) {
                const incoming = threat(row);
                const dangerous = incoming.length > 0 || battle.spawns.slice(battle.spawnIndex, battle.spawnIndex + 4).some(spawn => spawn.row === row);
                if (!dangerous && battle.resource < 250) { continue; }
                const heavy = incoming.some(enemy => ENEMY_RULES[enemy.type].hp >= 380 || ENEMY_RULES[enemy.type].boss || ENEMY_RULES[enemy.type].hop);
                // 裂殖亲体必须在墙前收掉：子体落在亲体倒下的位置，没有墙
                // 就等于把两只小黑怪直接放进防线中段。警告窗口内已排期的
                // 裂殖来客提前立墙（与跳客跳墙同级的机制应对）。
                const queuedSplit = battle.spawns.slice(battle.spawnIndex).some(spawn =>
                    spawn.row === row && spawn.at <= battle.time + level.warningLead + 4 && ENEMY_RULES[spawn.type].split);
                // 全路无守备（只有应援台）却有来客压进：先拿最便宜的高墙
                // 顶住，给打手争取落位时间。
                const bareLane = incoming.length > 0 && !has(row, unit => kindOf(unit) !== "producer");
                if ((incoming.length || queuedSplit) && !has(row, unit => kindOf(unit) === "guard")
                    && (heavy || incoming.length > 1 || bareLane || queuedSplit)) {
                    const hopper = incoming.some(enemy => ENEMY_RULES[enemy.type].hop);
                    const pick = hopper && cards.has("U12") ? ["U12"] : walls;
                    for (const id of pick) { if (act(id, row, 5)) { break; } }
                }
                const shooters = units().filter(unit => unit.row === row && ["shooter", "lobber"].includes(kindOf(unit)));
                if (shooters.length < 1) {
                    const cheap = building ? attackers.filter(id => UNIT_RULES[id].cost <= 150) : attackers;
                    for (const id of cheap) { if (act(id, row, 1)) { break; } }
                    continue;
                }
                if (building) { continue; }
                if (shooters.length < 2 && battle.resource >= 175) { for (const id of attackers) { if (act(id, row, 2)) { break; } } }
                if (!supports.length && shooters.length >= 2 && shooters.length < 3 && battle.resource >= 325 && battle.time > 90) { for (const id of attackers) { if (act(id, row, 3)) { break; } } }
                const guard = units().find(unit => unit.row === row && kindOf(unit) === "guard");
                if (guard && battle.resource >= 150 && !has(row, unit => ["healer", "shielder", "beacon"].includes(kindOf(unit)))) {
                    for (const id of supports) {
                        const rule = UNIT_RULES[id], col = rule.kind === "healer" && !rule.area ? 3 : 4;
                        if (act(id, row, col)) break;
                    }
                }
                if (guard && melee.length && battle.resource >= 200 && !has(row, unit => kindOf(unit) === "fighter")) {
                    for (const id of melee) { if (act(id, row, Math.min(guard.col - 1, 4))) { break; } }
                }
            }
        }
        battle.step(TICK);
        battle.drainEvents();
        assert.ok(battle.resource >= 0, "预算不得透支");
    }
    return { battle, history };
}
