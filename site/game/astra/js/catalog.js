import { assetUrl, loadManifest } from '../../../core/loader.js';
import { CLASS_KITS } from './class-combat.js';

export const CLASS_NAMES = ['战士', '魔法使', '僧侣', '骑士', '炼金术士'];
export const ELEMENT_NAMES = ['火', '水', '土', '风', '月', '阳'];
const ELEMENT_COLORS = ['#ec927f', '#85cbd9', '#d1b58b', '#9fceb2', '#baa6db', '#edcc86'];
const CLASS_ICON_FILES = ['ClassIconFighter.png', 'ClassIconMagician.png', 'ClassIconPriest.png', 'ClassIconKnight.png', 'ClassIconAlchemist.png'];
const ELEMENT_ICON_FILES = ['ElementIconFire.png', 'ElementIconWater.png', 'ElementIconEarth.png', 'ElementIconWind.png', 'ElementIconMoon.png', 'ElementIconSun.png'];

export const CLASS_ICONS = CLASS_ICON_FILES.map(f => `../../imgs/gacha/ui/${f}`);
export const ELEMENT_ICONS = ELEMENT_ICON_FILES.map(f => `../../imgs/gacha/ui/${f}`);

export const ELEMENT_TRAITS = [
  { id: 'fire', name: '炎焰', short: '星弹与共鸣附带余烬灼烧' },
  { id: 'water', name: '澄潮', short: '星弹与共鸣附加冰霜并额外回能' },
  { id: 'earth', name: '磐岩', short: '星弹与共鸣破防提升 25% 并凝结微盾' },
  { id: 'wind', name: '疾风', short: '星纹连奏后缩短闪身冷却并提升轻盈移速' },
  { id: 'moon', name: '银月', short: '星弹与连奏暴击率额外提高 8%' },
  { id: 'sun', name: '晨阳', short: '触发三重连奏时回复 5 点生命并扩大星环' },
];

// Only the full illustrations actually shipped in asset/img/rl/card are exposed.
const CARD_ART_IDS = new Set([10000000,10002000,10002001,10002020,10002021,10012000,10012001,10022000,10022001,10032000,10032001,10052000,10052001,11002000,11002001,11010000,11012000,11012001,11022000,11022001,11032000,11032001,11042010,11042011,12000000,12002000,12002001,12012000,12012001,12012010,12012011,12022000,12022001,12032000,12032001,12042000,12042001,13000000,13002000,13002001,13012000,13012001,13022000,13022001,13032000,13032001,14000000,14002000,14002001,14010000,14012000,14012001,14012010,14012011,14012030,14012031,14022000,14022001,14032000,14032001,14032010,14032011,14032020,14032021,14042000,14042001,14052000,14052001,15000000,15002000,15002001,15012000,15012001,15012010,15012011,15022000,15022001,15032000,15032001,15042000,15042001,16000000,16002000,16002001,16012000,16012001,16022000,16022001,17000000,17002000,17002001,17002030,17002031,17012020,17012021,17022020,17022021,17032010,17032011,17041000,17041001,17052000,17052001,17061010,17061011,17062000,17062001,17072000,17072001,18000000,18002000,18002001,18002010,18002011,18012000,18012001,18022000,18022001,19000000,19002000,19002001,19012000,19012001,20000000,20002000,20002001,20012000,20012001,20022000,20022001,21000000,21002000,21002001,21011010,21011011,21012010,21012011,21022020,21022021,21032000,21032001,21042000,21042001,22000000,22002000,22002001,22002010,22002011,22012000,22012001,22021000,22021001,22031000,22031001,22042000,22042001,22062000,22062001,23001000,23002000,23002001,23011000,23012000,23012001,23022000,23022001,23032000,23032001,23042000,23042001,23052000,23052001,24001000,24002000,24002001,24012000,24012001,24022000,24022001,24032000,24032001,24042000,24042001,25002000,25002001,25012000,25012001,25021000,26000000,26002000,26002001,26012000,26012001,26022000,26022001,27001000,27002000,27002001,27011000,27011001,27032000,27032001,27042000,27042001,28001000,28002000,28002001,28012000,28012001,28022000,28022001,29001000,29002000,29002001,29012000,29012001,29022000,29022001,30001000,30002000,30002001,30002010,30002011,30002020,30002021,30002030,30002031,30012000,30012001,30012010,30012011,30012020,30012021,30022000,30022001,30022010,30022011,30032000,30032001,30032010,30032011,30042000,30042001,30042010,30042011,30052000,30052001,30062000,30062001,30072000,30072001,30082000,30082001,31001000,31002000,31002001,31012000,31012001,31022000,31022001,32002000,32002001,32002020,32002021,32012000,32012001,32012010,32012011,32022000,32022001,32032000,32032001,32042000,32042001,32152000,32152001,32162000,32162001,32172000,32172001,33002000,33002001,33011000,33012000,33012001,34001000,34002000,34002001,35001000,35002000,35002001,35012010,35012011,35022000,35022001,35031000,35031001,35042000,35042001,36001000,36002000,36002001,36011000,36011001,37002000,37002001,37012000,37012001,37022000,37022001,38001000,38002000,38002001,38012000,38012001,38022000,38022001,38032000,38032001,39001000,39002000,39002001,39022000,39022001,39032000,39032001,40002000,40002001,40012000,40012001,40022000,40022001,40032000,40032001,41001000,41002000,41002001,41011000,41011001,41022000,41022001,42001000,42002000,42002001,42012000,42012001,43001000,43002000,43002001,43012000,43012001,43042000,43042001,44002000,44002001,44012000,44012001,45002000,45002001,45012000,45012001,45021000,45021001,46002000,46002001,46011000,46011001,46021000,46021001,47002000,47002001,47012000,47012001]);

const CLASS_PROFILES = [
  { hp:108, damage:1.08, speed:335 },{ hp:90, damage:1.12, speed:325 },
  { hp:116, damage:.96, speed:340 },{ hp:135, damage:1.02, speed:305 },{ hp:100, damage:1, speed:365 },
].map((profile,i)=>({...profile,desc:CLASS_KITS[i].desc,perk:CLASS_KITS[i].primary+' · '+CLASS_KITS[i].skill}));

const WEAPON_BASE = [
  { damage: 1.07, reach: 1.10, haste: 0, charge: 0, crit: 0, energy: 0, style: 'blade' },
  { damage: 1.05, reach: 1.00, haste: 0, charge: .10, crit: 0, energy: 0, style: 'wand' },
  { damage: 1.02, reach: 1.05, haste: .05, charge: .04, crit: 0, energy: 0, style: 'orb' },
  { damage: 1.08, reach: 1.14, haste: 0, charge: 0, crit: 0, energy: 0, style: 'shield' },
  { damage: 1.03, reach: 1.00, haste: .08, charge: .05, crit: 0, energy: 0, style: 'flask' },
];

// Deterministic per-weapon tuning so every weapon feels distinct and upgrades feel earned.
const WEAPON_ARCHETYPES = [
  { label: '锐锋', damage: .04, reach: .04 },
  { label: '迅影', haste: .08, energy: .08 },
  { label: '星瞳', crit: .07, damage: .02 },
  { label: '灵韵', charge: .10, energy: .10 },
  { label: '广域', reach: .08, crit: .04 },
];

function buildWeaponProfile(row) {
  const base = WEAPON_BASE[row.class] || WEAPON_BASE[0];
  const dedicated = row.charaId > 0;
  const rare = Math.max(1, Number(row.rare) || 3);
  const evo = Math.max(0, Number(row.evolution) || 0);
  const arch = WEAPON_ARCHETYPES[Math.abs(Number(row.id) || 0) % WEAPON_ARCHETYPES.length];
  const tierBonus = Math.max(0, rare - 3) * .025 + Math.min(4, evo) * .012 + (dedicated ? .035 : 0);
  const profile = {
    damage: Number((base.damage + (arch.damage || 0) + tierBonus).toFixed(3)),
    reach: Number((base.reach + (arch.reach || 0) + (dedicated ? .03 : 0)).toFixed(3)),
    haste: Number((base.haste + (arch.haste || 0) + (dedicated ? .03 : 0)).toFixed(3)),
    charge: Number((base.charge + (arch.charge || 0) + (dedicated ? .04 : 0)).toFixed(3)),
    crit: Number(((arch.crit || 0) + (dedicated ? .04 : 0)).toFixed(3)),
    energy: Number(((arch.energy || 0) + (dedicated ? .08 : 0)).toFixed(3)),
    style: base.style,
    archetype: dedicated ? '星耀专武' : arch.label,
  };
  const parts = [];
  if (profile.damage > 1) parts.push(`全攻击 +${Math.round((profile.damage - 1) * 100)}%`);
  if (profile.reach > 1) parts.push(`普攻范围 +${Math.round((profile.reach - 1) * 100)}%`);
  if (profile.haste > 0) parts.push(`攻速 +${Math.round(profile.haste * 100)}%`);
  if (profile.charge > 0) parts.push(`蓄力 +${Math.round(profile.charge * 100)}%`);
  if (profile.crit > 0) parts.push(`暴击 +${Math.round(profile.crit * 100)}%`);
  if (profile.energy > 0) parts.push(`回能 +${Math.round(profile.energy * 100)}%`);
  return { profile, description: parts.join(' · ') };
}

let catalogPromise;

function characterForm(card, evolved) {
  const cardId = evolved ? card.evolvedId : card.id;
  const classId = Number(card.class) || 0;
  const elementId = Number(card.element) || 0;
  const profile = CLASS_PROFILES[classId] || CLASS_PROFILES[0];
  return {
    ...profile,
    id: `card_${cardId}_${evolved ? 'evolved' : 'base'}`,
    cardId, baseCardId: card.id, evolvedCardId: card.evolvedId || null,
    resourceId: evolved ? card.evolvedResourceId : card.resourceId,
    headId: (evolved ? card.evolvedHeadId : card.headId) || 0,
    classId, className: CLASS_NAMES[classId], classIcon: CLASS_ICONS[classId] || CLASS_ICONS[0],
    elementId, elementName: ELEMENT_NAMES[elementId], elementIcon: ELEMENT_ICONS[elementId] || ELEMENT_ICONS[5],
    elementTrait: ELEMENT_TRAITS[elementId] || ELEMENT_TRAITS[5],
    name: (card.nameZh || card.name) + (evolved ? ' · 进化' : ''),
    characterName: card.characterZh || card.character || card.nameZh || card.name,
    title: card.titleZh || card.title, titleId: card.titleId,
    rarity: card.rarity, evolved, year: card.year,
    portrait: assetUrl(`asset/img/rl/icon/${cardId}.webp`),
    cardArt: CARD_ART_IDS.has(cardId) ? assetUrl(`asset/img/rl/card/${cardId}.webp`) : null,
    color: ELEMENT_COLORS[elementId] || ELEMENT_COLORS[5],
    weaponDefault: 'default', dedicatedWeapon: card.dedicatedWeapon || null,
    modelKey: `model/player/model_pl_${evolved ? card.evolvedResourceId : card.resourceId}.muast`,
    search: [card.nameZh, card.name, card.nameEn, card.characterZh, card.character, card.titleZh, card.title, card.id, cardId].filter(Boolean).join(' ').toLowerCase(),
  };
}

/** Build a small searchable index; model scenes and images remain demand-loaded. */
export function buildCatalog(data, weaponData, manifest) {
  const models = manifest.models || {};
  const characters = [];
  for (const card of data.cards || []) {
    const base = characterForm(card, false);
    if (models[base.modelKey]) characters.push(base);
    if (card.evolvedId && card.evolvedResourceId) {
      const evolved = characterForm(card, true);
      if (models[evolved.modelKey]) characters.push(evolved);
    }
  }
  const weapons = (weaponData.catalog || []).filter(row =>
    [row.resourceIdL, row.resourceIdR].filter(id => id > 0)
      .every(id => models[`model/weapon/wpn_${id}.muast`])
  ).map(row => {
    const { profile, description } = buildWeaponProfile(row);
    const identity = `${row.class}:${row.charaId > 0 ? row.charaId : 'generic'}:${row.resourceIdL || -1}:${row.resourceIdR || -1}`;
    return {
      id: String(row.id), name: row.nameZh || row.name,
      classId: row.class, className: CLASS_NAMES[row.class], charaId: row.charaId,
      resourceIds: { resourceIdL: row.resourceIdL, resourceIdR: row.resourceIdR },
      resourceIdL: row.resourceIdL, resourceIdR: row.resourceIdR,
      rarity: row.rare, level: row.maxLv || 1, evolution: row.evolution || 0,
      identity, icon: assetUrl(`asset/img/rl/weapon/${row.iconId}.webp`),
      skill: row.skillId > 0 ? row.skillId : null,
      dedicated: row.charaId > 0, profile, description,
    };
  });
  return {
    characters, weapons,
    stats: {
      cards: (data.cards || []).length,
      forms: characters.length,
      characters: data.meta?.characterCount || new Set(characters.map(c => c.characterName)).size,
      titles: data.meta?.titleCount || new Set(characters.map(c => c.titleId)).size,
      playerModels: new Set(characters.map(c => c.resourceId)).size,
      weapons: new Set(weapons.map(w => w.identity)).size,
      weaponStages: weapons.length,
      weaponModels: Object.keys(models).filter(k => k.startsWith('model/weapon/')).length,
      enemyModels: Object.keys(models).filter(k => k.startsWith('model/enemy/')).length,
    },
  };
}

/** Identity-safe equip rules: same-class common weapons and this card's own relics. */
export function compatibleWeapons(character, weapons) {
  const ownCards = new Set([character.cardId, character.baseCardId, character.evolvedCardId].filter(Boolean).map(Number));
  const selected = new Map();
  for (const weapon of weapons || []) {
    if (weapon.classId !== character.classId || (weapon.charaId > 0 && !ownCards.has(Number(weapon.charaId)))) continue;
    const previous = selected.get(weapon.identity);
    if (!previous || weapon.evolution > previous.evolution || (weapon.evolution === previous.evolution && weapon.level > previous.level)) {
      selected.set(weapon.identity, weapon);
    }
  }
  return [...selected.values()].sort((a, b) => Number(!!b.dedicated) - Number(!!a.dedicated) || b.rarity - a.rarity || Number(a.id) - Number(b.id));
}

export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = Promise.all([
      window.kirafanGachaData ? Promise.resolve() : import(assetUrl('asset/gacha/cards.js')),
      fetch(assetUrl('asset/rl/weapons-rl.json')).then(r => { if (!r.ok) throw new Error(`武器目录读取失败 (${r.status})`); return r.json(); }),
      loadManifest(),
    ]).then(([, weapons, manifest]) => buildCatalog(window.kirafanGachaData, weapons, manifest))
      .catch(error => { catalogPromise = null; throw error; });
  }
  return catalogPromise;
}

// These names deliberately describe their actual model identities, never a mismatched portrait.
export const fallbackCharacters = [
  { id: 'fallback_320002', name: '初始旅人', title: '离线备用角色', resourceId: 320002, classId: 2, className: '僧侣', classIcon: CLASS_ICONS[2], elementId: 5, elementName: '阳', elementIcon: ELEMENT_ICONS[5], headId: 0, color: '#edcc86', hp: 116, damage: .96, speed: 340, ...CLASS_PROFILES[2] },
  { id: 'fallback_320501', name: '守护旅人', title: '离线备用角色', resourceId: 320501, classId: 3, className: '骑士', classIcon: CLASS_ICONS[3], elementId: 3, elementName: '风', elementIcon: ELEMENT_ICONS[3], headId: 0, color: '#9fceb2', hp: 135, damage: 1.02, speed: 305, ...CLASS_PROFILES[3] },
  { id: 'fallback_320601', name: '逐光旅人', title: '离线备用角色', resourceId: 320601, classId: 0, className: '战士', classIcon: CLASS_ICONS[0], elementId: 0, elementName: '火', elementIcon: ELEMENT_ICONS[0], headId: 0, color: '#ec927f', hp: 108, damage: 1.08, speed: 335, ...CLASS_PROFILES[0] },
];
