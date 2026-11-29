// Rebuild the tower-defense catalogue from the same shipped identities as Astra.
// Existing U01…U167 identities and authored skills stay stable for saved runs.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = path => JSON.parse(fs.readFileSync(new URL(path, root), 'utf8'));
const write = (path, data) => fs.writeFileSync(new URL(path, root), JSON.stringify(data, null, 2) + '\n');
const context = vm.createContext({ window: {} });
for (const path of ['site/asset/gacha/cards.js', 'site/asset/battle/skills.js']) {
    vm.runInContext(fs.readFileSync(new URL(path, root), 'utf8'), context, { filename: path });
}
const data = 'site/game/etowaria-defense/data/';
const catalogue = read(data + 'units.json');
const legacy = catalogue.units.filter(unit => /^U\d{2,3}$/.test(unit.id));
const legacyByCard = new Map(legacy.map(unit => [unit.forms.base.cardId, unit]));
const legacySkills = new Map(legacy.flatMap(unit => unit.skills.map(skill => [skill.id, skill])));
const full = context.window.kirafanGachaData;
const skills = context.window.kirafanSkillData.skills;
const convertedSkills = read('site/asset/rl/skills-rl.json').player;
const playback = read('site/asset/battle/skill-playback.json').cards;
const manifest = read('site/asset/models/manifest.json');
const scenes = read('site/asset/uniqueskill/scene-index.json');
const classes = ['战士', '魔法使', '僧侣', '骑士', '炼金术士'];
const profiles = read('site/asset/rl/cards-rl.json').cards;
const profileByCard = new Map(profiles.filter(card => card.profileZh).map(card => [card.id, card.profileZh]));
const profileByCharacter = new Map(profiles.filter(card => card.profileZh).map(card => [card.characterZh, card.profileZh]));
const elements = ['火', '水', '土', '风', '月', '阳'];
const exists = path => fs.existsSync(new URL('site/' + path, root));
const form = (cardId, resourceId, headId) => ({ cardId, resourceId, headId: headId || 0,
    card: exists(`asset/img/rl/card/${cardId}.webp`) ? `asset/img/rl/card/${cardId}.webp` : null,
    icon: `asset/img/rl/icon/${cardId}.webp` });
const additions = [];
for (const card of full.cards) {
    assert.ok(manifest.models[`model/player/model_pl_${card.resourceId}.muast`], `Missing model ${card.id}`);
    if (legacyByCard.has(card.id)) continue;
    const binding = playback[card.evolvedId || card.id];
    assert.ok(binding, `Missing playback ${card.id}`);
    const forms = { base: form(card.id, card.resourceId, card.headId),
        evolved: card.evolvedId ? form(card.evolvedId, card.evolvedResourceId, card.evolvedHeadId) : null };
    for (const entry of Object.values(forms).filter(Boolean)) assert.ok(exists(entry.icon), `Missing portrait ${entry.cardId}`);
    const appearance = forms.evolved || forms.base;
    const unit = {
        id: `U${card.id}`, cardId: appearance.cardId, resourceId: appearance.resourceId,
        name: card.nameZh || card.name, shortName: card.characterZh || card.character,
        characterName: card.characterZh || card.character, originalName: card.name,
        work: card.titleZh || card.title, classId: card.class, className: classes[card.class],
        elementId: card.element, elementName: elements[card.element], headId: appearance.headId,
        displayScale: card.displayScale || 1, icon: appearance.icon, card: appearance.card,
        voice: null, ultimateScene: scenes.scenes?.[String(appearance.resourceId)] || null,
        skills: [binding.ultimate, ...binding.skills].map(item => {
            if (legacySkills.has(item.id)) return legacySkills.get(item.id);
            const source = skills[item.id];
            if (!source) return { id: item.id, name: item === binding.ultimate ? '专属动作' : '职业动作',
                detail: '本地资料未收录招式说明；使用已核验的原职业动作，塔防效果以战术定位为准。',
                graphics: '', effects: [], sourceAvailable: false };
            return { id: item.id, name: source.name, detail: source.detail, graphics: source.sag,
                effects: (convertedSkills[item.id]?.effects || []).map(e => ({ m_Type: e.kind, m_Target: e.target, m_Args: e.args })) };
        }), rarity: card.rarity, seasonal: !!card.namedType, forms, adapted: true
    };
    additions.push(unit);
}
const units = [...legacy, ...additions];
for (const unit of legacy) {
    const card = full.cards.find(card => card.id === unit.forms.base.cardId);
    unit.characterName = card.characterZh || card.character;
}
for (const unit of units) {
    const profile = profileByCard.get(unit.forms.base.cardId) || profileByCharacter.get(unit.characterName);
    if (profile) unit.profileBrief = (profile.replace(/\s+/g, ' ').trim().match(/[^。！？]+[。！？]?/g) || []).slice(0, 2).join('').slice(0, 180);
}
catalogue.units = units;
catalogue.coverage = { characters: full.meta.characterCount, cards: full.cards.length,
    forms: units.reduce((sum, unit) => sum + 1 + Number(!!unit.forms.evolved), 0), source: 'asset/gacha/cards.js' };
assert.equal(units.length, full.cards.length);
write(data + 'units.json', catalogue);
write(data + 'models.json', { ...manifest, models: { ...manifest.models, ...read(data + 'models.json').models } });
write(data + 'playback.json', { ...playback, ...read(data + 'playback.json') });
const rows = additions.map(({ id, name, classId, elementId }) => ({ id, name, classId, elementId }));
fs.writeFileSync(new URL(data + 'roster-index.js', root), '// Generated by tools/defense_build_catalogue.mjs. Stable card identities, no model data.\nexport const ROSTER_INDEX = ' + JSON.stringify(rows) + ';\n');
console.log(`Defense: ${units.length} cards, ${catalogue.coverage.forms} forms, ${additions.length} added; ${fileURLToPath(new URL(data, root))}`);
