import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Battle } from '../sim/battle.js';
import { UNIT_RULES, LEVELS, ENDLESS, TICK } from '../data/campaign.js';
import { evolutionChoice } from '../app/evolution-choice.js';
import { evolutionLoad } from '../render/evolution-load.js';

const catalogue = JSON.parse(fs.readFileSync(new URL('../data/units.json', import.meta.url)));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const fixture = () => new Battle({ ...LEVELS[0], rows: 3, cols: 9, startResource: 5000,
    spawns: [{ at: 1000, row: 0, type: 'E01', wave: 1 }] }, { deck: ['U01', 'U12', 'U10000000', 'G04'] });
const advance = (b, seconds) => { for (let i = 0; i < seconds / TICK; i++) { b.step(TICK); b.drainEvents(); } };

test('every card can open growth details, including all 89 cards without an evolved form', () => {
    const b = fixture(); let single = 0;
    for (const card of catalogue.units) {
        const choice = evolutionChoice(card, UNIT_RULES[card.id], b.growthRule(card.id, true), path => '/' + path);
        assert.ok(choice.before.endsWith(card.forms.base.card));
        assert.ok(!/undefined|NaN|Infinity/.test(JSON.stringify(choice)));
        for (const [label, before, after] of choice.stats) {
            assert.ok(Number.isFinite(before) && after >= before, `${card.id}: ${label}`);
        }
        if (card.forms.evolved) {
            assert.equal(choice.action, '进化'); assert.ok(choice.after.endsWith(card.forms.evolved.card));
        } else {
            single++; assert.equal(choice.action, '强化'); assert.equal(choice.after, null); assert.match(choice.appearance, /保留/);
        }
    }
    assert.equal(catalogue.units.length, 685); assert.equal(single, 89);
});

test('growth requires field time and resources, charges once, and preserves equipment and action state', () => {
    const b = fixture();
    const a = b.deploy('U12', 1, 2); b.readyAt.delete('U12'); const c = b.deploy('U12', 2, 2);
    assert.ok(b.deploy('G04', 1, 2).ok); b.start();
    assert.equal(b.evolve('U12').ok, false); advance(b, 21);
    const units = [b.units.get(a.id), b.units.get(c.id)];
    for (const [i, u] of units.entries()) { u.hp = Math.floor(u.maxHp * (.4 + .2 * i)); u.nextAction = b.time + 2 + i; u.attacks = 3 + i; }
    const before = units.map(u => ({ ...u })), spent = b.stats.spent;
    const cost = b.evolutionQuote('U12').cost, resource = b.resource;
    b.resource = cost - 1; assert.equal(b.evolve('U12').ok, false); b.resource = resource;
    b.pause('inspect', true); assert.equal(b.evolve('U12').ok, false); b.pause('inspect', false);
    b.pause('evolution-ui', true); b.pause('evolution-load', true);
    assert.ok(b.evolve('U12').ok); assert.equal(b.resource, resource - cost); assert.equal(b.stats.spent, spent + cost);
    for (const [i, u] of units.entries()) {
        assert.ok(u.evolved); assert.ok(u.maxHp > before[i].maxHp);
        assert.equal(u.hp, Math.floor(u.maxHp * before[i].hp / before[i].maxHp));
        for (const key of ['gear', 'nextAction', 'attacks', 'createdAt', 'barrierHits']) assert.equal(u[key], before[i][key]);
    }
    assert.equal(b.evolve('U12').ok, false); assert.equal(b.resource, resource - cost);
    b.pause('evolution-ui', false); b.pause('evolution-load', false); b.readyAt.delete('U12');
    const later = b.units.get(b.deploy('U12', 0, 2).id);
    assert.ok(later.evolved); assert.equal(later.maxHp, b.growthRule('U12', true).hp);
});

test('single-form strengthening uses the same growth and survives endless resume', () => {
    const b = new Battle(ENDLESS, { deck: ['U10000000'] });
    const deployed = b.deploy('U10000000', 1, 2); assert.ok(deployed.ok); b.start();
    b.time = 21; b.resource = 1000;
    assert.ok(b.evolve('U10000000').ok);
    const saved = JSON.parse(JSON.stringify(b.serializeEndless()));
    const restored = new Battle(ENDLESS, { deck: ['U10000000'] });
    assert.ok(Battle.applyEndless(restored, saved));
    assert.deepEqual([...restored.evolved], ['U10000000']);
    assert.deepEqual([...restored.units.values()], [...b.units.values()]);
});

test('model waits report progress, pass values and errors, and leave successful models owned by the view', async () => {
    const progress = [], load = evolutionLoad({ onProgress: text => progress.push(text) }); let released = 0;
    try {
        load.report('模型'); assert.equal(await load.wait(Promise.resolve(7), () => released++), 7);
        await assert.rejects(load.wait(Promise.reject(new Error('network'))), /network/);
        assert.deepEqual(progress, ['模型']); assert.equal(released, 0);
    } finally { load.finish(); }
});

test('cancel releases a hanging wait immediately and disposes its late model exactly once', async () => {
    const controller = new AbortController(), load = evolutionLoad({ signal: controller.signal }), pending = deferred();
    const model = {}, disposed = [], waiting = load.wait(pending.promise, value => disposed.push(value));
    const rejection = assert.rejects(waiting, { name: 'AbortError' });
    controller.abort(); await rejection; load.finish();
    pending.resolve(model); await Promise.resolve();
    assert.deepEqual(disposed, [model]); assert.throws(() => load.check(), { name: 'AbortError' });
});

test('timeout and an already cancelled signal also release waits without unhandled late failures', async () => {
    const load = evolutionLoad({ timeoutMs: 5 }), pending = deferred();
    await assert.rejects(load.wait(pending.promise), { name: 'TimeoutError' }); load.finish();
    pending.reject(new Error('late network failure')); await Promise.resolve();
    const controller = new AbortController(); controller.abort();
    const cancelled = evolutionLoad({ signal: controller.signal });
    await assert.rejects(cancelled.wait(Promise.resolve({})), { name: 'AbortError' }); cancelled.finish();
});
