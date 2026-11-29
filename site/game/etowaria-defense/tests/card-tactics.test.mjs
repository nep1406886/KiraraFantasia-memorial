import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../sim/battle.js';
import { UNIT_RULES, LEVELS, ENDLESS, TICK } from '../data/campaign.js';
import { ROLE_KITS } from '../data/roster-balance.js';
import { cardSummary, cardEffects, tacticalAdvice } from '../data/card-rules.js';
import { TACTICAL_PRESETS } from '../app/loadout-state.js';
import { playWithBudget } from './budget-driver.mjs';

const catalogue = JSON.parse(fs.readFileSync(new URL('../data/units.json', import.meta.url)));
const choose = (cls, element) => catalogue.units.find(u => u.adapted && u.classId === cls && u.elementId === element).id;
const fixture = deck => new Battle({ ...LEVELS[0], rows: 3, cols: 9, startResource: 5000,
    spawns: [{ at: 1000, row: 0, type: 'E01', wave: 1 }] }, { deck });
const advance = (b, seconds) => { for (let i = 0; i < seconds / TICK; i++) { b.step(TICK); b.drainEvents(); } };

test('all 685 cards have exact art for every form and descriptions with finite numbers', () => {
    let forms = 0;
    for (const unit of catalogue.units) {
        const r = UNIT_RULES[unit.id];
        assert.ok(r.help.includes(String(r.cost)) && r.help.includes(String(r.deployCooldown)));
        assert.ok(!/undefined|NaN|Infinity/.test(r.help + cardSummary(r)));
        assert.ok(cardEffects(r).length && tacticalAdvice(r).synergy && tacticalAdvice(r).tradeoff);
        for (const f of Object.values(unit.forms).filter(Boolean)) {
            assert.equal(f.card, `asset/img/rl/card/${f.cardId}.webp`);
            assert.ok(fs.statSync(new URL(`../../../${f.card}`, import.meta.url)).size > 1000);
            forms++;
        }
    }
    assert.equal(forms, 1281);
    for (const kits of ROLE_KITS) assert.equal(new Set(kits.map(r => r.role)).size, 6);
    assert.ok(!UNIT_RULES.U39.help.includes('易伤'));
    assert.ok(UNIT_RULES.U39.help.includes('连发2次') && UNIT_RULES.U39.help.includes('2.5倍'));
});

test('multi-lane attacks hit an occupied adjacent lane once when the own lane is empty', () => {
    const id = choose(1, 5), b = fixture([id]); b.deploy(id, 1, 2); b.start();
    const enemy = b.spawn({ type: 'E01', row: 0, x: 4, wave: 1, hpScale: 1000 });
    const hp = enemy.hp; advance(b, 1.2);
    assert.equal(hp - enemy.hp, UNIT_RULES[id].damage);
});

test('lob critical and power skills resolve their multiplier on impact', () => {
    for (const id of ['U119', 'U157']) {
        const b = fixture([id]); b.deploy(id, 1, 2); b.start();
        const unit = [...b.units.values()][0], r = UNIT_RULES[id]; unit.attacks = r.special.every - 1;
        const enemy = b.spawn({ type: 'E01', row: 1, x: 4, wave: 1, hpScale: 1000 }); const hp = enemy.hp;
        advance(b, 1.2); assert.equal(hp - enemy.hp, Math.round(r.damage * r.special.multiplier));
    }
});

test('lob waves create a native projectile and pass through multiple enemies', () => {
    const b = fixture(['U40']); b.deploy('U40', 1, 2); b.start();
    const unit = [...b.units.values()][0]; unit.attacks = UNIT_RULES.U40.special.every - 1;
    const enemies = [4, 5].map(x => b.spawn({ type: 'E01', row: 1, x, wave: 1, hpScale: 1000 }));
    const hp = enemies.map(e => e.hp); advance(b, 1.2);
    assert.deepEqual(enemies.map((e, i) => hp[i] - e.hp), [45, 45]);
});

test('evolved lob damage is retained after the caster leaves the field', () => {
    const id = choose(4, 0), b = fixture([id]); b.evolved.add(id); b.deploy(id, 1, 2); b.start();
    const unit = [...b.units.values()][0], expected = b.unitRule(unit).damage;
    const enemy = b.spawn({ type: 'E01', row: 1, x: 4, wave: 1, hpScale: 1000 }); const hp = enemy.hp;
    advance(b, .5); assert.equal(b.lobs.size, 1); b.recall(1, 2); advance(b, .7);
    assert.equal(hp - enemy.hp, expected);
});

test('area healing trades single-target throughput for simultaneous support', () => {
    const single = UNIT_RULES.U15, area = UNIT_RULES.U37;
    assert.ok(area.healing / area.period < single.healing / single.period / 2);
    assert.ok(area.healing / area.period * 3 > single.healing / single.period);
});

test('odd burn damage is not rounded up on each half-second tick', () => {
    const b = fixture([]); b.start();
    const e = b.spawn({ type: 'E01', row: 1, x: 5, wave: 1, hpScale: 1000 });
    b.hitEnemy(e, 1, 'burner', { onHit: { burn: 7, burnDuration: 3 } }); const hp = e.hp;
    advance(b, 2); assert.equal(hp - e.hp, 14);
});

test('in-flight evolved lob payloads survive exact endless resume', () => {
    const id = choose(4, 0), b = new Battle(ENDLESS, { deck: [id], seed: 1127 });
    b.evolved.add(id); b.deploy(id, 1, 2); b.start();
    const e = b.spawn({ type: 'E01', row: 1, x: 4, wave: 1, summoned: true, hpScale: 1000 });
    advance(b, .5); assert.equal(b.lobs.size, 1);
    const stored = JSON.parse(JSON.stringify(b.serializeEndless()));
    const restored = new Battle(ENDLESS, { deck: [id] }); assert.ok(Battle.applyEndless(restored, stored));
    assert.deepEqual([...restored.lobs.values()], [...b.lobs.values()]);
    restored.start();
    advance(b, 1); advance(restored, 1);
    assert.equal(restored.enemies.get(e.id).hp, b.enemies.get(e.id).hp);
});

test('beacon positioning raises nearby output but never stacks identical auras', () => {
    const beacon = choose(2, 5);
    const output = count => {
        const b = fixture(['U01', beacon]); b.deploy('U01', 1, 2);
        for (let i = 0; i < count; i++) { b.readyAt.delete(beacon); b.deploy(beacon, i ? 2 : 0, 2); }
        b.start(); const e = b.spawn({ type: 'E01', row: 1, x: 5, wave: 1, hpScale: 10000 }); const hp = e.hp;
        for (let i = 0; i < 1800; i++) { e.x = 5; b.step(TICK); b.drainEvents(); }
        return hp - e.hp;
    };
    const plain = output(0), supported = output(1);
    assert.ok(supported > plain * 1.15); assert.equal(output(2), supported);
});

test('vulnerability and weakened attacks create measurable team benefits', () => {
    const b = fixture(['U01', 'U12']); b.deploy('U01', 1, 1); b.deploy('U12', 1, 4); b.start();
    const enemy = b.spawn({ type: 'E01', row: 1, x: 4.55, wave: 1, hpScale: 1000 });
    const hp = enemy.hp; b.hitEnemy(enemy, 10, 'catalyst', { onHit: { vulnerable: .3, vulnerableDuration: 4 } });
    b.hitEnemy(enemy, 100, 'attacker'); assert.equal(hp - enemy.hp, 140);
    const wall = [...b.units.values()].find(u => u.type === 'U12'); const start = wall.hp;
    b.hitEnemy(enemy, 1, 'debuff', { onHit: { weaken: .4, weakenDuration: 4 } });
    b.resolveAction({ kind: 'enemyHit', source: enemy.id, target: wall.id });
    assert.ok(start - wall.hp < 20);
});

test('each suggested tactical party clears the opening multi-lane level on real income', () => {
    for (const [name, deck] of TACTICAL_PRESETS) {
        const { battle } = playWithBudget(LEVELS.find(level => level.id === '1-3'), deck,
            { initial: 'U01', attackers: [...deck.filter(id => id !== 'U01'), 'U01'] });
        assert.equal(battle.phase, 'won', name);
        assert.ok(battle.stats.gatesUsed <= 1, `${name} leaves too many lanes uncovered`);
    }
});
