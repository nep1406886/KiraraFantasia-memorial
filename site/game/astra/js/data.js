// Run content is deliberately plain data; combat owns all trigger semantics.
const portrait = name => `../../imgs/original-characters/${name}_StandPic_0.png`;

export const CHARACTERS = [
  { id: 'kirara', name: '琪拉拉', title: '向着星光的旅人', desc: '均衡的生命与力量，适合学习星纹连奏。', color: '#e7b85d', portrait: portrait('Kirara'), hp: 100, damage: 1, speed: 330, classId: 0, elementId: 5, className: '战士', elementName: '阳' },
  { id: 'kanna', name: '神无', title: '穿林而过的疾风', desc: '移动更轻快，以灵巧走位寻找出手时机。', color: '#8ac6b1', portrait: portrait('Kanna'), hp: 90, damage: .95, speed: 370, classId: 4, elementId: 3, className: '炼金术士', elementName: '风' },
  { id: 'raine', name: '莱茵', title: '将黎明握在手中', desc: '更高的生命与攻击，以沉稳的步伐突破敌阵。', color: '#df8b74', portrait: portrait('Raine'), hp: 125, damage: 1.16, speed: 300, classId: 3, elementId: 0, className: '骑士', elementName: '火' },
];

export const TIER_LABELS = {
  common: '星芒',
  rare: '辉星',
  epic: '恒星',
};

export function canEquip(character, weapon) {
  if (!weapon || weapon.classId !== character.classId) return false;
  if (!(weapon.charaId > 0)) return true;
  return [character.cardId,character.baseCardId,character.evolvedCardId].some(id=>id && Number(id)===Number(weapon.charaId));
}

export const BOONS = [
  { id: 'first-light', name: '初光之种', desc: '所有攻击造成的伤害提高 18%。', tag: '全攻击 · 力量', color: '#dfb465', icon: '✦', tier: 'common', stat: 'damage', value: .18 },
  { id: 'clear-sky', name: '晴空的瞳孔', desc: '所有攻击的暴击概率增加 12%。', tag: '全攻击 · 暴击', color: '#e6bf79', icon: '◇', tier: 'common', stat: 'crit', value: .12 },
  { id: 'sun-fragment', name: '落日的碎片', desc: '暴击伤害额外增加 45 个百分点。', tag: '全攻击 · 暴击', color: '#e59f6c', icon: '☀', tier: 'rare', stat: 'critDamage', value: .45 },
  { id: 'wind-ribbon', name: '风的缎带', desc: '普攻与技能的出手频率提高 15%。', tag: '全招式 · 节奏', color: '#92c6b1', icon: '≋', tier: 'common', stat: 'haste', value: .15 },
  { id: 'tea-leaf', name: '温热的茶叶', desc: '每击败一个敌人，回复 3 点生命。', tag: '续航 · 击败', color: '#98ba88', icon: '❧', tier: 'common', stat: 'healOnKill', value: 3 },
  { id: 'heartwood', name: '年轮的拥抱', desc: '最大生命增加 25，同时回复 25 点生命。', tag: '生存 · 生命', color: '#b9ab7b', icon: '♡', tier: 'common', stat: 'maxHp', value: 25 },
  { id: 'night-spark', name: '夜航灯火', desc: '攻击获得的终结技能量增加 30%。', tag: '全攻击 · 能量', color: '#c4b4d7', icon: '✧', tier: 'common', stat: 'energyGain', value: .3 },
  { id: 'linked-stars', name: '牵星的丝线', desc: '命中时向附近另一名敌人溅射本次伤害的 35%。溅射不会再次触发祝福。', tag: '全攻击 · 连锁', color: '#8ac9d4', icon: '⌁', tier: 'rare', stat: 'chain', value: .35 },
  { id: 'ember-petal', name: '余烬花瓣', desc: '所有攻击附加可叠加的灼烧，持续 3 秒并随角色攻击力成长。', tag: '全攻击 · 灼烧', color: '#e28f73', icon: '✺', tier: 'rare', stat: 'burn', value: 4 },
  { id: 'frost-letter', name: '初霜来信', desc: '所有攻击施加 2 秒冰霜，普通敌人移动减速 35%，可与灼烧连携。', tag: '全攻击 · 冰霜', color: '#8ec4d8', icon: '❄', tier: 'rare', stat: 'frost', value: .35 },
  { id: 'far-echo', name: '遥远的回音', desc: '每第 5 次命中额外造成本次伤害的 40%。回音不会再次触发祝福。', tag: '全攻击 · 回响', color: '#c2a6d4', icon: '◎', tier: 'rare', stat: 'echo', value: .4 },
  { id: 'small-moon', name: '口袋里的月亮', desc: '获得一颗环绕星，触碰敌人造成星辉伤害并可触发连携。', tag: '环绕 · 近身', color: '#e1c985', icon: '☾', tier: 'epic', stat: 'orbit', value: 14 },
  { id: 'glass-garden', name: '玻璃花房', desc: '进入每个关卡时获得 12 点护盾。', tag: '生存 · 护盾', color: '#8ec5b0', icon: '⬡', tier: 'common', stat: 'shield', value: 12 },
  { id: 'comet-step', name: '彗星的脚步', desc: '闪身穿过敌人时额外造成 20 点基础伤害。', tag: '闪身 · 攻击', color: '#89c4be', icon: '➶', tier: 'rare', stat: 'dashDamage', value: 20 },
  { id: 'star-trio', name: '三重星芒', desc: '职业技能总伤害提高 40%。剑气与药剂额外 2 枚并分摊威力；星阵、圣歌和盾击增强总威力，回能保持不变。', tag: '技能 · 扩展', color: '#d9b574', icon: '✣', tier: 'epic', stat: 'spellCount', value: 2 },
  { id: 'feather-vow', name: '羽毛的约定', desc: '在空中发动的攻击伤害提高 30%。', tag: '空中 · 全攻击', color: '#9dc4a2', icon: '↟', tier: 'rare', stat: 'airDamage', value: .3 },
  { id: 'last-page', name: '故事的最后一页', desc: '对生命低于 30% 的敌人，所有攻击伤害提高 35%。', tag: '全攻击 · 终结', color: '#d9a47a', icon: '◈', tier: 'rare', stat: 'execute', value: .35 },
  { id: 'gentle-rain', name: '温柔的雨', desc: '攻击命中时，回复本次伤害 2% 的生命。', tag: '全攻击 · 汲取', color: '#7db8a6', icon: '☂', tier: 'epic', stat: 'leech', value: .02 },
  { id: 'constellation', name: '属于你的星座', desc: '凑齐三种星纹触发的共鸣爆发伤害提高 50%。', tag: '星纹 · 共鸣', color: '#d8b76c', icon: '✶', tier: 'epic', stat: 'resonance', value: .5 },
  { id: 'hourglass', name: '倒转的沙漏', desc: '技能蓄力速度提高 30%，满蓄力伤害额外提高 9%。', tag: '技能 · 蓄力', color: '#c6ad98', icon: '⋈', tier: 'common', stat: 'chargeSpeed', value: .3 },
  { id: 'unwritten-dawn', name: '尚未写下的黎明', desc: '完美闪避时释放星环，对附近敌人造成 50 点伤害并开启反击。', tag: '闪身 · 反击', color: '#9ab9c9', icon: '☼', tier: 'epic', stat: 'dodgeNova', value: 50 },
  { id: 'crescent-dance', name: '新月旋舞', desc: '所有职业的 J 普攻伤害提高 24%，攻击半径扩大 12%。', tag: '普攻 · 范围', color: '#e4a97c', icon: '☽', tier: 'common', stat: 'meleeDamage', value: .24 },
  { id: 'prism-focus', name: '棱镜焦点', desc: '职业技能伤害提高 28%，满蓄力穿透弹额外贯穿 1 个目标。', tag: '技能 · 穿透', color: '#7cc7d6', icon: '❖', tier: 'rare', stat: 'spellDamage', value: .28 },
  { id: 'gale-thrust', name: '破风突刺', desc: '闪身穿敌与闪身后衔接的突进斩，伤害提高 40%。', tag: '闪身 · 穿刺', color: '#84c9b2', icon: '➤', tier: 'common', stat: 'dashStrike', value: .4 },
  { id: 'meteor-lance', name: '星陨枪岚', desc: '下劈与挑空伤害提高 45%，下劈落地追加星纹震荡。', tag: '下劈 · 挑空', color: '#d99878', icon: '⬇', tier: 'rare', stat: 'plungeDamage', value: .45 },
  { id: 'shatter-bell', name: '碎星古钟', desc: '对首领造成的破防积累提高 45%，击破星核时回复 15 点能量。', tag: '破防 · 首领', color: '#d2b46e', icon: '❖', tier: 'rare', stat: 'staggerGain', value: .45 },
  { id: 'stellar-encore', name: '星幕返场', desc: '终结技伤害提高 35%，释放后返还 20 点星之共鸣能量。', tag: '终结技 · 爆发', color: '#c79ee0', icon: '★', tier: 'epic', stat: 'ultPower', value: .35 },
  { id: 'aegis-bloom', name: '星盾绽放', desc: '立即获得 10 点护盾，触发三重连奏时释放星光护波并补盾。', tag: '护盾 · 反震', color: '#8ac7b4', icon: '⬟', tier: 'rare', stat: 'shieldPulse', value: 18 },
  {id:'sword-encore',classId:0,name:'樱刃返歌',desc:'收刀追斩窗口延长至 1.55 秒；消耗 3 层剑势时追加一道斩击，将同样的总威力分摊为更多连击。',tag:'战士 · 连段',color:'#db9d8c',icon:'✿',tier:'rare',stat:'swordEncore',value:1},
  {id:'star-lens',classId:1,name:'未落的星',desc:'星阵爆炸半径增加 25；引爆后在脚下保留一处新星阵，可围绕自己的阵地继续布阵。',tag:'魔法使 · 布阵',color:'#a5addc',icon:'✧',tier:'rare',stat:'starLens',value:1},
  {id:'choir-step',classId:2,name:'花间舞步',desc:'花庭内每次 J 命中使闪身冷却缩短 0.18 秒；进出花庭接续圣铃，积累圣歌后收束。',tag:'僧侣 · 游走',color:'#91bfa8',icon:'❀',tier:'rare',stat:'choirStep',value:1},
  {id:'bastion-oath',classId:3,name:'不退之誓',desc:'冲锋对首领的破防倍率额外增加 40 个百分点；决意越高，破防越强。',tag:'骑士 · 破防',color:'#8dbec5',icon:'⬡',tier:'rare',stat:'bastionOath',value:1},
  {id:'chain-reaction',classId:4,name:'连成实验',desc:'单次催化最多引爆 6 名已附着药剂的敌人。先播撒不同药剂，再用混合反应串起敌群。',tag:'炼金术士 · 连锁',color:'#c3a5d1',icon:'⚗',tier:'rare',stat:'chainReaction',value:1},
];

export const SYNERGIES = [
  { id: 'thermal-shatter', name: '霜火崩裂', pair: ['ember-petal', 'frost-letter'], icon: '❖', color: '#e89d76', desc: '同时承受灼烧与冰霜的敌人，受到的所有攻击额外追加 25% 碎裂爆发。' },
  { id: 'comet-volley', name: '彗星齐射', pair: ['comet-step', 'star-trio'], icon: '☄', color: '#8cd6cf', desc: '每次闪身自动向前齐射 2 枚轻度追尾星弹，无缝衔接星纹。' },
  { id: 'tempest-chain', name: '千星雷链', pair: ['constellation', 'linked-stars'], icon: '⚡', color: '#a8d5f0', desc: '触发三重连奏时向全场所有敌人连锁电弧打击。' },
  { id: 'starfall-meteor', name: '穹顶流星', pair: ['feather-vow', 'meteor-lance'], icon: '✦', color: '#e6b877', desc: '空中下劈落地释放超大流星震荡，并立刻赋予风纹。' },
  { id: 'dawn-counter', name: '破晓反斩', pair: ['unwritten-dawn', 'sun-fragment'], icon: '☼', color: '#f0cf80', desc: '完美闪避后的下一次攻击必定暴击并造成双倍首领破防。' },
  { id: 'crimson-tide', name: '绯月潮汐', pair: ['gentle-rain', 'small-moon'], icon: '☾', color: '#e49da8', desc: '环绕星扩大轨径并加速旋转，每次命中额外回复生命与能量。' },
  { id: 'gale-echo', name: '极速回响', pair: ['wind-ribbon', 'far-echo'], icon: '◎', color: '#c9a9e0', desc: '遥远的回音提前至每第 4 击触发，且附带击退风压。' },
  { id: 'finale-aria', name: '终焉咏叹', pair: ['night-spark', 'stellar-encore'], icon: '★', color: '#d8b6f2', desc: '释放终结技时召唤 3 道落星光柱轰击敌阵并刷新闪身与技能冷却。' },
];

export function activeSynergies(boons) {
  const owned = new Set((boons || []).map(b => b.id || b));
  return SYNERGIES.filter(syn => syn.pair.every(id => owned.has(id)));
}

export function synergyHintFor(boonId, boons) {
  const owned = new Set((boons || []).map(b => b.id || b));
  for (const syn of SYNERGIES) {
    if (!syn.pair.includes(boonId)) continue;
    const partnerId = syn.pair.find(id => id !== boonId);
    if (owned.has(partnerId) && !owned.has(boonId)) {
      const partner = BOONS.find(b => b.id === partnerId);
      return { synergy: syn, partner };
    }
  }
  return null;
}
