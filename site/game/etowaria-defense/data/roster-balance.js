import { ROSTER_INDEX } from './roster-index.js';

// Sidegrades: rarity, release year and evolution artwork never buy extra power.
// Each class has six tactical budgets. Existing authored cards remain
// in campaign.js; these templates cover the rest of the shared catalogue.
const families = ['战士', '魔法使', '僧侣', '骑士', '炼金术士'];
export const ROLE_KITS = [
    [
        { role: '破阵剑士', kind: 'fighter', cost: 100, deployCooldown: 10, hp: 250, damage: 34, period: 1.3, windup: .42, range: 2.2,
            special: { every: 4, type: 'expose', damage: 48, vulnerable: .2, duration: 4 }, help: '近距离持续输出，每第4击破防4秒。需要前排保护，适合集中处理厚血目标。' },
        { role: '轻装连击', kind: 'fighter', cost: 100, deployCooldown: 9, hp: 210, damage: 22, period: .9, windup: .3, range: 2.2,
            special: { every: 5, type: 'critical', multiplier: 2 }, help: '快速近战，每第5击会心。部署便宜，耐久较低，不宜单独挡线。' },
        { role: '重刃破甲', kind: 'fighter', cost: 125, deployCooldown: 12, hp: 300, damage: 40, period: 1.5, windup: .42, range: 2.2,
            pierceArmor: true, help: '攻击穿透护甲。攻速偏慢、部署较贵，专门处理装甲来客。' },
        { role: '横扫剑阵', kind: 'fighter', cost: 150, deployCooldown: 13, hp: 260, damage: 28, period: 1.6, windup: .42, range: 2.2,
            cleave: true, special: { every: 4, type: 'knockback', distance: .5 } },
        { role: '渐速剑舞', kind: 'fighter', cost: 120, deployCooldown: 11, hp: 200, damage: 25, period: 1.1, windup: .3, range: 2.2,
            tempo: { per: .03, max: .24 } },
        { role: '蓄力决斗', kind: 'fighter', cost: 145, deployCooldown: 14, hp: 300, damage: 38, period: 1.7, windup: .5, range: 2.2,
            special: { every: 3, type: 'critical', multiplier: 2.6 } }
    ],
    [
        { role: '星弹输出', kind: 'shooter', cost: 100, deployCooldown: 8, hp: 145, damage: 21, period: 1.4, windup: 19 / 30, range: 9, projectileSpeed: 16,
            special: { every: 5, type: 'wave', damage: 42 }, help: '同路远程输出，每第5次施法放出42伤害的贯穿波。费用适中，适合建立第一轮防线。' },
        { role: '凝霜牵制', kind: 'shooter', cost: 140, deployCooldown: 9, hp: 135, damage: 18, period: 1.5, windup: 19 / 30, range: 9, projectileSpeed: 14,
            onHit: { slow: .35, slowDuration: 2.8 }, special: { every: 5, type: 'wave', damage: 26 },
            help: '远程命中减速35%，持续2.8秒，每第5次施法放出26伤害贯穿波。减速取较强值，不叠加；伤害低于纯输出角色。' },
        { role: '范围魔法', kind: 'shooter', cost: 180, deployCooldown: 12, hp: 130, damage: 24, period: 2, windup: 19 / 30, range: 9, projectileSpeed: 13,
            splash: .85, splashDamage: 14, help: '命中后波及落点附近的来客。群体收益高，单体效率与启动速度较低。' },
        { role: '贯路风刃', kind: 'shooter', cost: 160, deployCooldown: 12, hp: 135, damage: 19, period: 1.8, windup: 19 / 30, range: 9, projectileSpeed: 16,
            pierce: true },
        { role: '蓄光狙击', kind: 'shooter', cost: 175, deployCooldown: 13, hp: 125, damage: 38, period: 2.4, windup: 19 / 30, range: 9, projectileSpeed: 18,
            special: { every: 3, type: 'critical', multiplier: 2.6 } },
        { role: '三路星阵', kind: 'shooter', cost: 200, deployCooldown: 15, hp: 125, damage: 17, period: 2.2, windup: 19 / 30, range: 9, projectileSpeed: 15,
            multi: { rows: 1, gap: .12 }, special: { every: 4, type: 'power', multiplier: 1.8 } }
    ],
    [
        { role: '专注治疗', kind: 'healer', cost: 120, deployCooldown: 13, hp: 180, healing: 56, period: 3, windup: .6, range: 3.6,
            help: '每3秒治疗同路3.6格内受伤最重的一位伙伴56生命，不攻击。与高耐久前排搭配。' },
        { role: '邻域治疗', kind: 'healer', cost: 145, deployCooldown: 15, hp: 165, healing: 28, period: 5, windup: .6, range: 2.5, area: true,
            help: '每5秒为周围3×3范围的伙伴各回复28生命。适合密集阵容，单体急救能力较弱。' },
        { role: '星光护盾', kind: 'shielder', cost: 115, deployCooldown: 15, hp: 180, shield: 70, maxShield: 110, period: 6, windup: .6, range: 2.5,
            help: '每6秒为周围3×3范围受威胁的伙伴补充70护盾，上限110。护盾不会无限叠加，不恢复生命。' },
        { role: '应援疗愈', kind: 'healer', cost: 145, deployCooldown: 14, hp: 165, healing: 46, period: 3.2, windup: .6, range: 3.6,
            healHaste: { amount: .18, duration: 3 } },
        { role: '护佑急救', kind: 'healer', cost: 150, deployCooldown: 15, hp: 175, healing: 45, period: 3.5, windup: .6, range: 3.6,
            healShield: 22, maxShield: 66 },
        { role: '星拍指挥', kind: 'beacon', cost: 130, deployCooldown: 16, hp: 160, period: 1, haste: .22, hasteDuration: 1.5 }
    ],
    [
        { role: '坚守前卫', kind: 'guard', cost: 85, deployCooldown: 22, hp: 1100, damage: 10, period: 2.8, windup: .45, range: 1.6,
            guardPeriod: 14, guardDuration: 4, guardReduction: .3, help: '高耐久前排，周期内减伤30%。主要负责拦截，输出较低。' },
        { role: '高墙守护', kind: 'guard', cost: 80, deployCooldown: 24, hp: 1250, damage: 7, period: 3, windup: .45, range: 1.6, tall: true,
            help: '可拦截越障来客。重部署等待较长，搭配治疗延长驻场时间。' },
        { role: '反击前卫', kind: 'guard', cost: 125, deployCooldown: 20, hp: 800, damage: 24, period: 2, windup: .45, range: 1.6,
            special: { every: 4, type: 'stun', duration: 1 }, help: '牺牲部分耐久换取输出，每第4击短暂束缚。首领会缩短控制时间。' },
        { role: '屏障迎击', kind: 'guard', cost: 120, deployCooldown: 22, hp: 750, damage: 12, period: 2.5, windup: .45, range: 1.6,
            barrier: { hits: 2, period: 12 } },
        { role: '邻阵庇护', kind: 'guard', cost: 135, deployCooldown: 23, hp: 900, damage: 10, period: 2.6, windup: .45, range: 1.6,
            protection: .15 },
        { role: '自愈守卫', kind: 'guard', cost: 120, deployCooldown: 25, hp: 780, damage: 8, period: 2.8, windup: .45, range: 1.6,
            selfHeal: { ratio: .12, period: 12 } }
    ],
    [
        { role: '迟缓炼金', kind: 'lobber', cost: 125, deployCooldown: 12, hp: 175, damage: 16, period: 2.3, windup: .4, range: 8, flight: .65,
            onHit: { slow: .3, slowDuration: 3 }, help: '抛物攻击越过障碍，降低目标30%移速3秒。配合后排延长输出窗口。' },
        { role: '削弱炼金', kind: 'lobber', cost: 140, deployCooldown: 12, hp: 175, damage: 18, period: 2.4, windup: .4, range: 8, flight: .65,
            onHit: { weaken: .25, weakenDuration: 4 }, help: '抛物命中降低目标25%攻击4秒。削弱取较强值，适合减轻前排压力。' },
        { role: '束缚炼金', kind: 'lobber', cost: 155, deployCooldown: 14, hp: 165, damage: 19, period: 2.5, windup: .4, range: 8, flight: .65,
            special: { every: 4, type: 'stun', duration: 1.6 }, help: '每第4次投掷短暂束缚目标。控制有间隔，不能代替稳定挡线。' },
        { role: '催化破防', kind: 'lobber', cost: 130, deployCooldown: 12, hp: 155, damage: 15, period: 2.2, windup: .4, range: 8, flight: .65,
            onHit: { vulnerable: .3, vulnerableDuration: 4 } },
        { role: '余烬扩散', kind: 'lobber', cost: 165, deployCooldown: 14, hp: 150, damage: 22, period: 2.5, windup: .4, range: 8, flight: .65,
            onHit: { burn: 7, burnDuration: 3, splash: .8, splashDamage: 12 } },
        { role: '推退药剂', kind: 'lobber', cost: 145, deployCooldown: 13, hp: 160, damage: 17, period: 2.5, windup: .4, range: 8, flight: .65,
            onHit: { knockback: .4, delayAttack: .5 } }
    ]
];

// Same class/element pairs share a budget; changing a costume cannot circumvent it.
export function rosterRule(card) {
    const variant = card.elementId;
    const kit = structuredClone(ROLE_KITS[card.classId][variant]);
    return Object.freeze({ ...kit, id: card.id, name: card.name, family: families[card.classId],
        balanceVersion: 2 });
}
export const EXPANDED_RULES = Object.freeze(Object.fromEntries(ROSTER_INDEX.map(card => [card.id, rosterRule(card)])));
