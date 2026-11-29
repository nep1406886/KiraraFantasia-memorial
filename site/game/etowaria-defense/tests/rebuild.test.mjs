import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { LoadoutState, STANDARD_DECK, cleanDeck, filterCards, teamSummary } from '../app/loadout-state.js';
import { EXPANDED_RULES, ROLE_KITS, rosterRule } from '../data/roster-balance.js';
import { UNIT_RULES, DECK_ORDER, ENDLESS, LEVELS, TICK } from '../data/campaign.js';
import { Battle } from '../sim/battle.js';
import { CampaignSave, validateDeck } from '../app/campaign-save.js';
import { QUALITY, readDisplaySettings } from '../app/display-settings.js';

const catalogue = JSON.parse(fs.readFileSync(new URL('../data/units.json', import.meta.url)));
const shared = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('../../../asset/gacha/cards.js', import.meta.url), 'utf8'), shared);
const extras = catalogue.units.filter(unit => unit.adapted);

test('catalogue matches every shipped card and both form identities', () => {
    const byBase = new Map(catalogue.units.map(unit => [unit.forms.base.cardId, unit]));
    for (const card of shared.window.kirafanGachaData.cards) {
        const unit = byBase.get(card.id); assert.ok(unit, String(card.id));
        assert.equal(unit.classId, card.class); assert.equal(unit.elementId, card.element);
        assert.equal(unit.forms.base.resourceId, card.resourceId);
        assert.equal(unit.forms.evolved?.resourceId || null, card.evolvedResourceId);
        assert.ok(UNIT_RULES[unit.id]); assert.ok(DECK_ORDER.includes(unit.id));
    }
    assert.equal(byBase.size, 685); assert.equal(new Set(DECK_ORDER).size, 690);
});

test('full party replacement is atomic, ordered, cancellable and never duplicates', () => {
    const state = new LoadoutState(STANDARD_DECK);
    const id = extras[0].id;
    assert.equal(state.choose(id), false); assert.deepEqual(state.deck, STANDARD_DECK);
    state.cancel(); assert.equal(state.pending, null);
    state.choose(id); assert.equal(state.selectSlot(3), true);
    assert.equal(state.deck.length, 8); assert.equal(state.deck[3], id);
    assert.deepEqual(state.deck.slice(0, 3), STANDARD_DECK.slice(0, 3));
    state.selectSlot(1); state.choose(extras[1].id); assert.equal(state.deck[1], extras[1].id);
    const full = [...state.deck];
    assert.equal(state.choose(id), false); assert.deepEqual(state.deck, full, 'clicking an enrolled card must not remove it');
    state.remove(3); assert.equal(state.deck.length, 7); assert.equal(new Set(state.deck).size, 7);
    assert.equal(state.choose('G01'), false); assert.equal(state.selectSlot(99), false);
});

test('editing an enrolled card swaps positions without changing party membership', () => {
    const state = new LoadoutState(STANDARD_DECK);
    state.selectSlot(1); assert.equal(state.choose(STANDARD_DECK[5]), true);
    assert.equal(state.deck[1], STANDARD_DECK[5]); assert.equal(state.deck[5], STANDARD_DECK[1]);
    assert.deepEqual([...state.deck].sort(), [...STANDARD_DECK].sort());
    assert.equal(state.slot, null); assert.equal(state.pending, null);
    assert.equal(state.swap(1, 5), true); assert.deepEqual(state.deck, STANDARD_DECK);
    for (const index of [-1, 8, 1.5, NaN]) {
        assert.equal(state.swap(0, index), false); assert.equal(state.remove(index), false);
    }
    assert.deepEqual(state.deck, STANDARD_DECK);
    state.selectSlot(3); assert.equal(state.choose(STANDARD_DECK[3]), false);
    assert.deepEqual(state.deck, STANDARD_DECK); assert.equal(state.slot, null);
});

test('empty positions append without holes and cancelled candidates do not mutate a deck', () => {
    const state = new LoadoutState(['F01']);
    state.selectSlot(7); assert.equal(state.slot, 1);
    state.choose('U01'); assert.deepEqual(state.deck, ['F01', 'U01']);
    state.use(STANDARD_DECK); const id = extras[0].id;
    state.choose(id); state.choose(id); assert.equal(state.pending, null);
    assert.deepEqual(state.deck, STANDARD_DECK);
    state.choose(id); state.cancel(); assert.deepEqual(state.deck, STANDARD_DECK);
});

test('filters cover low rarity, multiple keywords, attributes and favorites', () => {
    const unit = extras.find(unit => unit.rarity === 3);
    assert.ok(filterCards(catalogue.units).includes(unit.id));
    const found = filterCards(catalogue.units, { query: `${unit.name} ${unit.work}`, family:unit.className, element:String(unit.elementId) });
    assert.ok(found.includes(unit.id));
    assert.deepEqual(filterCards(catalogue.units, { favorites:new Set([unit.id]) }), [unit.id]);
    assert.deepEqual(filterCards(catalogue.units, { query:'no-such-card' }), []);
    assert.deepEqual(cleanDeck(['bogus',unit.id,unit.id,'G01','F01']), [unit.id,'F01']);
    assert.equal(teamSummary(STANDARD_DECK).warnings.length, 0);
    assert.ok(teamSummary(['U01']).warnings.length);
});

test('rarity and costume do not change the new tactical budget', () => {
    for (let classId = 0; classId < 5; classId++) for (let elementId = 0; elementId < 6; elementId++) {
        const card = {id:'probe',name:'测试',classId,elementId};
        assert.deepEqual(rosterRule({...card,rarity:3}), rosterRule({...card,rarity:5}));
    }
    for (const unit of extras) {
        const rule = EXPANDED_RULES[unit.id];
        assert.ok(rule.cost >= 70 && rule.cost <= 200);
        assert.ok(rule.hp > 0 && rule.period > (rule.windup || 0) && rule.deployCooldown >= 8);
        assert.ok(!rule.onHit?.slow || rule.onHit.slow <= .35);
        assert.ok(rule.special?.type !== 'stun' || rule.special.duration <= 1.6);
        for (const value of Object.values(rule)) if (typeof value === 'number') assert.ok(Number.isFinite(value));
    }
});

function probe(type, grouped = false) {
    const level = {...LEVELS[0], rows:3, cols:9, startResource:5000, spawns:[{at:999,row:0,type:'E01',wave:1}]};
    const battle = new Battle(level, {deck:[type,'F13']});
    assert.ok(battle.deploy(type,1,3).ok); const unit = [...battle.units.values()][0];
    const rule = UNIT_RULES[type], targets=[];
    if (['healer','shielder'].includes(rule.kind)) {
        for (const row of grouped ? [0,1,2] : [1]) { battle.readyAt.delete('F13'); assert.ok(battle.deploy('F13',row,4).ok); }
    } else {
        for (let i=0;i<(grouped?3:1);i++) {
            const enemy=battle.spawn({type:'E01',row:1,x:4+i*.25,wave:1,hpScale:10000}); targets.push({enemy,hp:enemy.hp,x:enemy.x});
        }
    }
    battle.start();
    for(let tick=0;tick<1800;tick++) {
        for(const {enemy,x} of targets) { enemy.x=x;enemy.nextAttack=battle.time+5; }
        for(const ally of battle.units.values()) if(ally!==unit) { ally.hp=ally.maxHp/2;ally.shield=0; }
        battle.step(TICK); battle.drainEvents();
    }
    return (targets.reduce((sum,{enemy,hp})=>sum+hp-enemy.hp,0) || battle.stats.healed || battle.stats.shielded)/30;
}

test('all offensive and healing kits produce real combat output within declared budgets', () => {
    const bounds = [[16,39],[7,27],[4,19],[2,15],[5,18]];
    for(let classId=0;classId<5;classId++) for(let variant=0;variant<6;variant++) {
        const unit=extras.find(unit=>unit.classId===classId&&unit.elementId===variant);
        assert.ok(unit);
        if (UNIT_RULES[unit.id].kind === 'beacon') continue;
        const actual=probe(unit.id), [low,high]=bounds[classId];
        assert.ok(actual>=low&&actual<=high, `${unit.id} ${ROLE_KITS[classId][variant].role}: ${actual}`);
        if(variant===2&&classId===1) assert.ok(probe(unit.id,true)>actual*1.3, 'splash must reward a group');
        if(variant===1&&classId===2) assert.ok(probe(unit.id,true)>actual*2, 'area healing must reach adjacent lanes');
    }
});

test('new IDs survive storage, exact endless checkpoint and legacy deck validation', () => {
    const deck=['F01',...extras.slice(0,7).map(unit=>unit.id)];
    assert.deepEqual(validateDeck(deck), deck); assert.deepEqual(validateDeck(STANDARD_DECK), STANDARD_DECK);
    const entries=new Map(), storage={getItem:key=>entries.get(key),setItem:(key,value)=>entries.set(key,value)};
    const save=new CampaignSave(storage); save.deck=deck; assert.deepEqual(new CampaignSave(storage).deck,deck);
    const battle=new Battle(ENDLESS,{deck,seed:1127}); battle.resource=1000;
    assert.ok(battle.deploy(deck[1],2,2).ok); battle.start();battle.step(1);
    const checkpoint=battle.serializeEndless(); save.saveEndlessRun(checkpoint);
    const restored=new CampaignSave(storage).progress.endlessRun;
    assert.deepEqual(restored.deck,deck); assert.equal(restored.units[0].type,deck[1]);
});

test('display settings validate corrupt data and preserve projectile budget', () => {
    assert.deepEqual(readDisplaySettings({getItem:()=>'{'}),{quality:'balanced',size:'standard'});
    assert.deepEqual(readDisplaySettings({getItem:()=>'{"quality":"fake","size":"999"}'}),{quality:'balanced',size:'standard'});
    for(const profile of Object.values(QUALITY)) assert.equal(profile.fallback,24);
    assert.ok(QUALITY.low.native<QUALITY.balanced.native&&QUALITY.balanced.native<QUALITY.high.native);
});

test('restocked companions and cooldowns survive an exact endless resume', () => {
    const outgoing = extras[0].id, incoming = extras[1].id;
    const battle = new Battle(ENDLESS, { deck: ['F01', outgoing], seed: 1127 });
    battle.resource = 1000;
    assert.ok(battle.deploy(outgoing, 2, 2).ok);
    battle.start(); battle.step(1);
    battle.deck.delete(outgoing); battle.deck.add(incoming);
    // A long run may have used many distinct cards and universal equipment.
    for (const unit of extras.slice(2, 42)) battle.readyAt.set(unit.id, battle.time + 8);
    battle.readyAt.set('G01', battle.time + 12);
    const entries = new Map(), storage = { getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value) };
    const save = new CampaignSave(storage);
    assert.ok(save.saveEndlessRun(battle.serializeEndless()));
    const checkpoint = new CampaignSave(storage).progress.endlessRun;
    const resumed = new Battle(ENDLESS, { deck: checkpoint.deck, seed: checkpoint.seed });
    assert.ok(Battle.applyEndless(resumed, checkpoint));
    assert.deepEqual([...resumed.deck], ['F01', incoming]);
    assert.equal([...resumed.units.values()][0].type, outgoing);
    assert.deepEqual([...resumed.readyAt], [...battle.readyAt]);
    const invalid = structuredClone(checkpoint); invalid.units[0].type = 'G01';
    assert.equal(Battle.applyEndless(new Battle(ENDLESS), invalid), false);
    assert.equal(save.saveEndlessRun(invalid), false);
    battle.step(1); resumed.start(); resumed.step(1);
    assert.deepEqual(resumed.snapshot().units, battle.snapshot().units.map(unit => ({ ...unit, gear: unit.gear || null })));
});
