// Deterministic automated-player comparisons, using actual economy and spawns.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { playWithBudget } from '../site/game/etowaria-defense/tests/budget-driver.mjs';
import { ENDLESS, LEVELS } from '../site/game/etowaria-defense/data/campaign.js';
import { STANDARD_DECK } from '../site/game/etowaria-defense/app/loadout-state.js';

const catalogue=JSON.parse(fs.readFileSync(new URL('../site/game/etowaria-defense/data/units.json',import.meta.url)));
const byId=new Map(catalogue.units.map(unit=>[unit.id,unit]));
const choose=(classId,elementId,rarity)=>catalogue.units.find(unit=>unit.adapted&&unit.classId===classId&&unit.elementId===elementId&&(!rarity||unit.rarity===rarity)).id;
const decks={
    authored:STANDARD_DECK,
    basic:['F01',choose(1,0,3),choose(1,1,3),choose(3,1),choose(0,2),choose(1,2),choose(2,0),'F10'],
    control:['F01',choose(1,0),choose(1,2),choose(3,0),choose(4,0),choose(4,2),choose(2,2),'F10'],
    support:['F01',choose(1,0),choose(1,2),choose(3,1),choose(0,0),choose(2,1),choose(2,0),'F10']
};
function policyFor(name,deck,seed) {
    if(name==='authored')return {seed};
    const mageVariant=variant=>deck.filter(id=>byId.get(id)?.classId===1&&byId.get(id)?.elementId%3===variant);
    return {seed,initial:deck[1],attackers:[...mageVariant(2),...mageVariant(1),...deck]};
}
const rows=[];
for(const [name,deck] of Object.entries(decks)) {
    for(const id of ['1-3','2-2','3-1','endless']) {
        const level=id==='endless'?ENDLESS:LEVELS.find(level=>level.id===id);
        // Match the legacy bot's opening and area-damage preference by role,
        // so catalogue ordering and hard-coded old IDs do not decide the audit.
        const {battle}=playWithBudget(level,deck,policyFor(name,deck));
        const row={name,deck,level:id,phase:battle.phase,time:+battle.time.toFixed(2),wave:battle.wave,kills:battle.stats.kills,
            gates:battle.stats.gatesUsed,lost:battle.stats.defeatedUnits,spent:battle.stats.spent,generated:battle.stats.generated};
        rows.push(row);console.log(JSON.stringify(row));
        assert.ok(Number.isFinite(battle.resource)&&battle.resource>=0);
        if(id==='1-3') assert.equal(battle.phase,'won',`${name} must clear introductory multi-lane play`);
        if(id==='endless') assert.ok(battle.wave>=5,`${name} must support reaching the first boss`);
        if(id==='endless'&&name==='basic') assert.ok(battle.wave>=20,'balanced new-card party must remain viable beyond early waves');
    }
}
// Additional schedules expose tuning that only survives the default seed.
for(const seed of [1127,6700417]) for(const name of ['authored','basic']) {
    const deck=decks[name];
    const {battle}=playWithBudget(ENDLESS,deck,policyFor(name,deck,seed));
    const row={name,seed,deck,level:'endless',phase:battle.phase,time:+battle.time.toFixed(2),wave:battle.wave,kills:battle.stats.kills,
        gates:battle.stats.gatesUsed,lost:battle.stats.defeatedUnits,spent:battle.stats.spent,generated:battle.stats.generated};
    rows.push(row);console.log(JSON.stringify(row));
    assert.ok(battle.wave>=15,`${name} must remain viable beyond early waves with seed ${seed}`);
}
fs.mkdirSync('.codex-tmp/defense-rebuild',{recursive:true});
fs.writeFileSync('.codex-tmp/defense-rebuild/roster-balance.json',JSON.stringify(rows,null,2)+'\n');
