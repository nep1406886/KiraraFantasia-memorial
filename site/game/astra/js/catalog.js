import { assetUrl, loadManifest } from '../../../core/loader.js';
import { CLASS_KITS } from './class-combat.js';
export { compatibleWeapons } from './field-finds.js';
import { EVOLUTION_HP } from './card-progression.js';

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
  const utsutsu = card.character === '住良木 うつつ';
  const name = card.nameZh || card.name;
  const displayName = utsutsu ? name.replace(/住良木\s*[现現]|(?:住良木\s*)?うつつ/g,'乌兹兹') : name;
  const characterName = utsutsu ? '乌兹兹' : card.characterZh || card.character || displayName;
  return {
    ...profile,
    hp: profile.hp + (evolved ? EVOLUTION_HP : 0),
    id: `card_${cardId}_${evolved ? 'evolved' : 'base'}`,
    cardId, baseCardId: card.id, evolvedCardId: card.evolvedId || null,
    resourceId: evolved ? card.evolvedResourceId : card.resourceId,
    headId: (evolved ? card.evolvedHeadId : card.headId) || 0,
    classId, className: CLASS_NAMES[classId], classIcon: CLASS_ICONS[classId] || CLASS_ICONS[0],
    elementId, elementName: ELEMENT_NAMES[elementId], elementIcon: ELEMENT_ICONS[elementId] || ELEMENT_ICONS[5],
    elementTrait: ELEMENT_TRAITS[elementId] || ELEMENT_TRAITS[5],
    name: displayName + (evolved ? ' · 进化' : ''),
    characterName,
    title: card.titleZh || card.title, titleId: card.titleId,
    rarity: card.rarity, evolved, year: card.year,
    portrait: assetUrl(`asset/img/rl/icon/${cardId}.webp`),
    cardArt: assetUrl(`asset/img/rl/card/${cardId}.webp`),
    color: ELEMENT_COLORS[elementId] || ELEMENT_COLORS[5],
    weaponDefault: 'default', dedicatedWeapon: card.dedicatedWeapon || null,
    modelKey: `model/player/model_pl_${evolved ? card.evolvedResourceId : card.resourceId}.muast`,
    search: [displayName, characterName, card.nameZh, card.name, card.nameEn, card.characterZh, card.character, card.titleZh, card.title, card.id, card.evolvedId].filter(Boolean).join(' ').toLowerCase(),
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
    characters, weapons, fallbackCharacters,
    cards: characters.filter(form=>!form.evolved),
    evolutions: new Map(characters.filter(form=>form.evolved).map(form=>[form.baseCardId,form])),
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
