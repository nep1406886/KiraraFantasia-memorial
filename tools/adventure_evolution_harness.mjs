import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeEvolution, defenseEvolutionCost } from '../site/core/evolution.js';
import { Battle } from '../site/game/etowaria-defense/sim/battle.js';
import { LEVELS, ENDLESS, UNIT_RULES } from '../site/game/etowaria-defense/data/campaign.js';
import { CampaignSave, validateProgress } from '../site/game/etowaria-defense/app/campaign-save.js';
const read = path => JSON.parse(readFileSync(new URL('../site/' + path, import.meta.url), 'utf8'));
const catalogue = read('game/etowaria-defense/data/units.json');
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('PASS ' + name); }
function storage() { const memory = new Map(); return { memory, getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, String(value)), removeItem: key => memory.delete(key),
    get length() { return memory.size; }, key: index => [...memory.keys()][index] ?? null }; }
const clone = value => JSON.parse(JSON.stringify(value));
function battleReady(level = LEVELS[0]) {
    const b = new Battle(level, { deck: ['U01'], seed: 55, runId: 'growth-check' });
    b.resource = 999; assert.ok(b.deploy('U01', 0, 1).ok); b.phase = 'running'; b.time = 20; return b;
}
test('原作进化配方与双卡面绑定一致', () => {
    const recipes = new Map(read('asset/rl/_raw/CharacterEvolutionList.json').map(row => [row.m_SrcCharaID, row.m_DestCharaID]));
    for (const unit of catalogue.units) {
        assert.equal(unit.forms.evolved.cardId, recipes.get(unit.forms.base.cardId));
        assert.notEqual(unit.forms.base.card, unit.forms.evolved.card);
    }
});
test('旧永久记录继续读取，非法字段被过滤', () => {
    const old = { experience: { U01: 3, unknown: 99 }, evolved: ['U01', 'U01', 'unknown'], pearls: [3, -1, 99999] };
    const normalized = normalizeEvolution(old, ['U01']);
    assert.deepEqual(normalized, { experience: { U01: 3 }, evolved: ['U01'], pearls: [3, 0, 9999, 0, 0, 0] });
    assert.deepEqual(validateProgress({ version: 1, completed: [], evolution: old }).evolution, normalized);
});
test('巡守进化要求驻场与应援，设施不可进化', () => {
    const b = battleReady(); b.time = 19.9; assert.equal(b.evolve('U01').ok, false);
    b.time = 20; b.resource = defenseEvolutionCost(UNIT_RULES.U01.cost) - 1;
    assert.equal(b.evolve('U01').ok, false); b.resource++; assert.ok(b.evolutionQuote('U01').ok);
    assert.equal(b.evolve('F01').ok, false);
});
test('巡守暂停、撤离、战斗结束均不可扣费', () => {
    for (const block of [b => b.pauses.add('manual'), b => b.units.clear(), b => b.phase = 'won']) {
        const b = battleReady(); block(b); const resource = b.resource;
        assert.equal(b.evolve('U01').ok, false); assert.equal(b.resource, resource); assert.equal(b.evolved.size, 0);
    }
});
test('同卡进化保留装备、生命比例和技能计时，只扣费一次', () => {
    const b = battleReady(), first = [...b.units.values()][0]; b.readyAt.clear(); assert.ok(b.deploy('U01', 1, 1).ok);
    const gear = Object.values(UNIT_RULES).find(row => row.kind === 'gear' && row.gear.maxHp);
    b.applyGear(first, gear); first.hp = Math.floor(first.maxHp * .6); first.nextAction = 27; first.attacks = 3; first.shield = 12;
    const hp = first.hp, maxHp = first.maxHp, resource = b.resource, spent = b.stats.spent;
    assert.ok(b.evolve('U01').ok);
    assert.equal(first.maxHp, maxHp + Math.round(UNIT_RULES.U01.hp * 1.15) - UNIT_RULES.U01.hp);
    assert.equal(first.hp, Math.floor(hp / maxHp * first.maxHp));
    assert.equal(first.nextAction, 27); assert.equal(first.attacks, 3); assert.equal(first.shield, 12); assert.equal(first.gear, gear.id);
    const cost = defenseEvolutionCost(UNIT_RULES.U01.cost);
    assert.equal(b.resource, resource - cost); assert.equal(b.stats.spent, spent + cost);
    assert.equal(b.evolve('U01').ok, false); assert.equal(b.resource, resource - cost);
    b.readyAt.clear(); assert.ok(b.deploy('U01', 2, 1).ok); assert.ok([...b.units.values()].every(unit => unit.evolved));
});
test('新巡守清空进化，布阵与无尽续档保持能力且拒绝坏数据', () => {
    const b = battleReady(); b.evolve('U01'); b.phase = 'setup';
    const snapshot = b.serializeSetup(), restored = new Battle(LEVELS[0], { deck: ['U01'] });
    assert.ok(Battle.applySetup(restored, snapshot)); assert.ok(restored.evolved.has('U01'));
    assert.equal([...restored.units.values()][0].maxHp, [...b.units.values()][0].maxHp);
    delete snapshot.evolved; const legacy = new Battle(LEVELS[0]); assert.ok(Battle.applySetup(legacy, snapshot));
    assert.equal([...legacy.units.values()][0].maxHp, UNIT_RULES.U01.hp); assert.equal(battleReady().evolved.size, 0);
    const endless = battleReady(ENDLESS); endless.evolve('U01'); const snap = endless.serializeEndless();
    const resumed = new Battle(ENDLESS); assert.ok(Battle.applyEndless(resumed, snap)); assert.ok(resumed.evolved.has('U01'));
    for (const mutate of [s => s.evolved = 'U01', s => s.units[0].evolved = false, s => s.units[0].evolved = 'yes']) {
        const bad = clone(snap); mutate(bad); const target = new Battle(ENDLESS), before = target.serializeEndless();
        assert.equal(Battle.applyEndless(target, bad), false); assert.deepEqual(target.serializeEndless(), before);
    }
});
test('巡守与无尽奖励不再增加永久进化材料', () => {
    const campaign = new CampaignSave(storage()), b = battleReady();
    const old = { experience: { U01: 3 }, evolved: ['U01'], pearls: [3, 0, 0, 0, 0, 0] };
    campaign.progress.evolution = clone(old); b.phase = 'won'; campaign.finish('won', b); assert.deepEqual(campaign.progress.evolution, old);
    const endless = battleReady(ENDLESS); while (endless.plannedWave < 5) endless.planWave();
    endless.wave = 5; endless.settledWaves.add(5); endless.waveBounds.get(5).remaining = 0;
    assert.ok(campaign.settleEndlessReward({ runId: endless.runId, wave: 5, drops: [], bonusDrops: [], checkpoint: endless.serializeEndless() }).applied);
    assert.deepEqual(campaign.progress.evolution, old);
});
console.log(JSON.stringify({ passed }));
