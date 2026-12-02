import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

globalThis.window = { location: { protocol: 'http:' } };
const { buildCatalog, compatibleWeapons } = await import('../js/catalog.js');
const site = new URL('../../../', import.meta.url);
const context = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('asset/gacha/cards.js', site), 'utf8'), context);
const source = context.window.kirafanGachaData;
const weaponData = JSON.parse(fs.readFileSync(new URL('asset/rl/weapons-rl.json', site), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(new URL('asset/models/manifest.json', site), 'utf8'));
const catalog = buildCatalog(source, weaponData, manifest);

test('departure cards pair original forms and localize both Utsutsu editions', () => {
  assert.equal(catalog.cards.length,source.cards.length);
  for (const base of catalog.cards) {
    assert.equal(base.evolved,false);
    if (!base.evolvedCardId) continue;
    const evolved=catalog.evolutions.get(base.cardId);
    assert.equal(evolved.cardId,base.evolvedCardId);
    assert.equal(evolved.hp,base.hp+20);
  }
  for (const form of catalog.characters.filter(c=>[32172000,32172010].includes(c.baseCardId))) {
    assert.equal(form.characterName,'乌兹兹');
    assert.ok(form.name.startsWith('乌兹兹'));
    assert.ok(form.search.includes('住良木 现'));
  }
});

test('Every authored card form keeps its identity and has a local portrait/model', () => {
  const expected = source.cards.length + source.cards.filter(card => card.evolvedId && card.evolvedResourceId).length;
  assert.equal(catalog.characters.length, expected);
  assert.equal(new Set(catalog.characters.map(card => card.id)).size, expected);
  for (const character of catalog.characters) {
    const card = source.cards.find(row => row.id === character.baseCardId);
    assert.equal(character.resourceId, character.evolved ? card.evolvedResourceId : card.resourceId);
    assert.equal(character.headId, (character.evolved ? card.evolvedHeadId : card.headId) || 0);
    assert.ok(fs.existsSync(fileURLToPath(character.portrait)), `missing portrait: ${character.cardId}`);
    const id=character.evolved ? card.evolvedId : card.id;
    assert.equal(character.cardId,id);
    assert.equal(character.rarity,card.rarity);
    assert.equal(character.cardArt,new URL(`asset/img/rl/card/${id}.webp`,site).href);
    assert.ok(fs.existsSync(fileURLToPath(character.cardArt)), `missing card art: ${id}`);
    assert.ok(manifest.models[character.modelKey]);
    const entry = manifest.models[character.modelKey];
    assert.ok(fs.existsSync(new URL(entry.file.split('?')[0], site)), `missing model: ${character.modelKey}`);
    assert.ok(manifest.classActions[`${character.classId}:${character.headId}`] || manifest.classActions[`${character.classId}:0`]);
    assert.ok(Number.isFinite(character.hp) && Number.isFinite(character.damage) && Number.isFinite(character.speed));
  }
});

test('Every player, enemy, weapon and shared action manifest points to a real local file', () => {
  for (const table of [manifest.models, manifest.classActions, manifest.skillActions]) {
    for (const [key, entry] of Object.entries(table || {})) {
      if (entry.file) assert.ok(fs.existsSync(new URL(entry.file.split('?')[0], site)), `missing asset: ${key}`);
    }
  }
});

test('All weapon stages are indexed and equip rules never leak another card’s relic', () => {
  assert.equal(catalog.weapons.length, weaponData.catalog.length);
  for (const character of catalog.characters) {
    const choices = compatibleWeapons(character, catalog.weapons);
    assert.ok(choices.length > 0, `no weapons for ${character.id}`);
    assert.equal(new Set(choices.map(weapon => weapon.identity)).size, choices.length);
    for (const weapon of choices) {
      assert.equal(weapon.classId, character.classId);
      assert.ok(!(weapon.charaId > 0) || [character.cardId, character.baseCardId, character.evolvedCardId].includes(weapon.charaId));
      assert.ok(weapon.profile.damage >= 1 && weapon.profile.reach >= 1);
      assert.ok(fs.existsSync(fileURLToPath(weapon.icon)), `missing weapon icon: ${weapon.id}`);
    }
  }
});

test('Progression duplicates select the highest available stage deterministically', () => {
  const character = { classId: 0, cardId: 12, baseCardId: 10, evolvedCardId: 12 };
  const base = { classId: 0, charaId: -1, identity: 'common', rarity: 3, evolution: 0, level: 10, id: '1' };
  const high = { ...base, id: '2', evolution: 1, level: 20 };
  const own = { ...base, id: '3', identity: 'own', charaId: 12, dedicated: true };
  const wrong = { ...base, id: '4', identity: 'other', charaId: 99, dedicated: true };
  assert.deepEqual(compatibleWeapons(character, [base, wrong, high, own]).map(row => row.id), ['3', '2']);
});
