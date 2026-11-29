// The same rule fields drive combat, catalogue summaries and detailed numbers.
const n = value => Number(Number(value).toFixed(2));
const pct = value => `${n(value * 100)}%`;

// Explicit sidegrade corrections; stable IDs and authored skill identities stay intact.
const ADJUSTMENTS = {
    U05: { cost: 175 }, U06: { cost: 180 },
    U07: { cost: 100, damage: 30, special: { every: 4, type: 'expose', damage: 48, vulnerable: .2, duration: 4 } },
    U08: { cost: 150, damage: 28, period: 1.6, special: { every: 4, type: 'knockback', distance: .6 } },
    U09: { period: .8 }, U10: { damage: 36, period: 1.4, stunBonus: 1.6 },
    U12: { cost: 80, hp: 1250 }, U14: { selfHeal: { ratio: .12, period: 12 } },
    U18: { cost: 135, haste: .24 }, U30: { cost: 220, multi: { rows: 1, gap: .1 } },
    U32: { cost: 160, healing: 84, period: 3.6 }, U34: { damage: 29, period: .95 },
    U37: { cost: 145, healing: 34, period: 4.8 }, U39: { cost: 190 },
    U41: { healing: 52, period: 3.2, special: null, healHaste: { amount: .12, duration: 3 } },
    U42: { haste: .24, special: null, protection: .06 }, U47: { cost: 140 },
    U70: { damage: 30, period: 1.3 }, U88: { damage: 30, period: 1.2 }, U97: { cost: 110, damage: 30, period: 1.25 }
};

export function rangeLabel(r) {
    if (r.kind === 'producer') return '本格产出';
    if (r.kind === 'gear') return '装备给一位伙伴';
    if (r.kind === 'burst') return `相邻三路 · 前后${r.radius}格`;
    if (r.area || ['shielder', 'beacon'].includes(r.kind)) return '周围3×3';
    return `${r.multi ? `${r.multi.rows * 2 + 1}路` : '同路'}${r.range}格`;
}

export function cardSummary(r) {
    if (r.kind === 'producer') return `产出${r.income} / ${r.incomePeriod}秒`;
    if (r.kind === 'healer') return `治疗${r.healing} / ${r.period}秒${r.area ? ' · 群疗' : ''}`;
    if (r.kind === 'shielder') return `护盾${r.shield} / ${r.period}秒`;
    if (r.kind === 'beacon') return `间隔−${pct(r.haste)} · 周围3×3`;
    if (r.kind === 'guard') return `生命${r.hp}${r.tall ? ' · 防越障' : ''}`;
    if (r.kind === 'burst') return `伤害${r.damage} · ${r.windup}秒生效`;
    if (r.kind === 'gear') return r.gear.label;
    return `伤害${r.damage}${r.volley ? `×${r.volley}` : ''} / ${r.period}秒`;
}

export function tacticalAdvice(r) {
    if (r.kind === 'producer') return { synergy: '放在后排，先用低费输出稳住第一路，再扩充经济。', tradeoff: '占用一个布阵格，投资不会立即回本，也不能攻击。' };
    if (r.kind === 'burst') return { synergy: '留作漏怪或密集波次的救场手段，等敌人进入覆盖范围再施放。', tradeoff: `只生效一次，${r.deployCooldown}秒冷却期间需要常驻防线。` };
    if (r.kind === 'gear') return { synergy: '装备给能发挥加成的伙伴；专属装备只适用于对应角色。', tradeoff: '每位伙伴只能佩戴一件，占用的应援也可以用于扩充防线。' };
    if (r.kind === 'beacon') return { synergy: '放在两到三位输出或治疗的中间，阵容越集中，支援收益越高。', tradeoff: '自己不攻击、不治疗；相同加速取最强值，不叠加。' };
    if (r.kind === 'healer') return { synergy: r.area ? '照顾相邻三路的多个前排，分散承伤时比单体治疗划算。' : '站在骑士身后，同路持续照顾生命比例最低的伙伴。', tradeoff: r.area ? '单个目标的回复较少，难以独自救回被集中攻击的前排。' : '只治疗本路；没有受伤目标时保留治疗，不能直接清敌。' };
    if (r.kind === 'shielder') return { synergy: '提前保护即将接敌的前排，配合治疗抵抗集中攻击。', tradeoff: `不会回复已损失生命；护盾上限${r.maxShield}，不能无限积累。` };
    if (r.kind === 'guard') return { synergy: r.barrier ? '屏障适合接住慢速重击；身后安排治疗和稳定输出。' : r.protection ? '与附近伙伴组成防线，减伤支援相邻两路。' : r.selfHeal ? '适合独守压力较小的一路，为治疗省出位置。' : '在敌人接近时挡住前线，配合群攻或持续治疗。', tradeoff: r.barrier ? '频繁小伤害会迅速耗尽屏障，剩余生命低于纯耐久骑士。' : r.selfHeal ? '自愈有间隔，集中重击仍需治疗或护盾。' : '输出低、再部署慢；仅堆前排不能清理持续增援。' };
    if (r.onHit?.vulnerable || r.special?.type === 'expose') return { synergy: '先给厚血目标附加易伤，再让单体输出集中攻击。', tradeoff: '自身输出让渡给支援；相同易伤只取最强值。' };
    if (r.onHit?.weaken) return { synergy: '让药剂命中重击敌人，配合骑士和治疗降低承伤。', tradeoff: '削攻不减速，也不会替你解决漏怪。' };
    if (r.cleave || r.splash || r.onHit?.splash) return { synergy: '让骑士聚拢敌人，再用范围攻击清场；减速能延长敌人停留时间。', tradeoff: '面对落单目标，费用效率通常不及单体输出。' };
    if (r.pierce || r.multi) return { synergy: r.multi ? '放在中间一路，同时支援相邻两路，减少每路单独部署的压力。' : '在同一路积累多个敌人时发挥贯穿收益，搭配前排或减速。', tradeoff: '单个目标的伤害较低，多目标覆盖才能补回部署成本。' };
    if (r.onHit?.slow || r.special?.type === 'stun' || r.onHit?.knockback || r.special?.type === 'knockback') return { synergy: '为后排争取攻击时间；束缚可以配合对受控敌人有加成的近战。', tradeoff: '首领抵抗控制；控制有间隔，不能代替持续伤害。' };
    if (r.pierceArmor) return { synergy: '专门处理带护甲的目标，配合束缚让近战安全输出。', tradeoff: '攻击距离短，需要前排保护；对无甲敌人的优势较小。' };
    if (r.tempo) return { synergy: '提早部署在能持续接敌的位置，让出手次数积累起来。', tradeoff: '启动较慢；撤回或被击倒会丢失本次部署的攻速积累。' };
    return { synergy: r.kind === 'fighter' ? '站在骑士身后或侧近位置，利用近距离高伤害击败厚血目标。' : '建立后排，配合易伤或减速稳定清理同路敌人。', tradeoff: r.kind === 'fighter' ? '需要敌人靠近才能输出，不能像远程一样提前清敌。' : '优先攻击本路最靠近防线的敌人，需要前排抵挡。' };
}

function specialText(s, r) {
    const lead = `每第${s.every}次${r.kind === 'lobber' ? '投掷' : '攻击'}`;
    if (s.type === 'wave') return `${lead}释放贯穿本路的${s.damage}伤害波。`;
    if (s.type === 'power' || s.type === 'critical') return `${lead}造成${s.multiplier}倍伤害（每击${Math.round(r.damage * s.multiplier)}）。`;
    if (s.type === 'expose') return `${lead}${s.damage ? `造成${s.damage}伤害，并` : ''}使目标受到的伤害提高${pct(s.vulnerable)}，持续${s.duration}秒。`;
    if (s.type === 'stun') return `${lead}束缚目标${s.duration}秒，阻止移动与攻击；首领时长为45%。`;
    if (s.type === 'knockback') return `${lead}击退目标${s.distance}格；首领距离为45%。`;
    return '';
}

export function cardEffects(r) {
    const parts = [];
    if (r.kind === 'gear') return [r.help];
    if (r.kind === 'producer') parts.push(`部署${r.firstIncome}秒后首次产出${r.income}应援，此后每${r.incomePeriod}秒产出一次。`);
    else if (r.kind === 'burst') parts.push(`部署${r.windup}秒后造成${r.damage}伤害，覆盖${rangeLabel(r)}。`);
    else if (r.kind === 'healer') parts.push(`每${r.period}秒治疗${r.area ? '周围3×3内全部受伤伙伴' : `同路${r.range}格内生命比例最低的一位伙伴`}${r.healing}生命；没有受伤目标时不消耗出手机会。`);
    else if (r.kind === 'shielder') parts.push(`每${r.period}秒为周围3×3内一位受威胁伙伴增加${r.shield}护盾，上限${r.maxShield}。优先照顾生命比例较低的目标。`);
    else if (r.kind === 'beacon') parts.push(`每${r.period}秒让周围3×3内其他伙伴的出手间隔缩短${pct(r.haste)}，持续${r.hasteDuration}秒；同类加速不叠加。`);
    else if (r.damage) parts.push(`每${r.period}秒${r.kind === 'lobber' ? '越过前排抛投' : '攻击'}，${r.volley ? `连发${r.volley}次，每发` : '每次'}造成${r.damage}伤害；${rangeLabel(r)}。`);
    else parts.push('不攻击，负责承受敌人的伤害。');
    if (r.special) parts.push(specialText(r.special, r));
    if (r.pierce) parts.push('普通弹道贯穿本路敌人，每个目标只结算一次。');
    if (r.multi) parts.push(`同时攻击本路及上下各${r.multi.rows}路有目标的路线；每一路独立发射。`);
    if (r.cleave) parts.push('每击命中同路近战范围内的全部敌人。');
    if (r.pierceArmor) parts.push('攻击伤害无视护甲，并同时削去等量护甲。');
    if (r.stunBonus) parts.push(`对已被束缚的目标造成${r.stunBonus}倍伤害。`);
    const hit = r.onHit || {};
    for (const [key, label, duration] of [['slow', '移动速度降低', 'slowDuration'], ['weaken', '攻击降低', 'weakenDuration'], ['vulnerable', '受到伤害提高', 'vulnerableDuration']]) {
        if (hit[key]) parts.push(`命中使目标${label}${pct(hit[key])}，持续${hit[duration]}秒，同类取最强值${key === 'slow' ? '；首领减速幅度为45%' : ''}。`);
    }
    if (hit.burn) parts.push(`命中后每秒灼烧${hit.burn}伤害，持续${hit.burnDuration}秒，同类取最强值。`);
    if (hit.knockback) parts.push(`命中击退${hit.knockback}格，首领距离为45%。`);
    if (hit.delayAttack) parts.push(`命中让敌人下一次出手至少延后${hit.delayAttack}秒，首领时长为45%。`);
    if (r.splash || hit.splash) parts.push(`落点前后${r.splash || hit.splash}格、相邻三路的其他敌人受到${r.splashDamage || hit.splashDamage}溅射伤害${hit.splash && hit.slow ? '，并受到同样的减速' : ''}。`);
    if (r.tall) parts.push('能够拦截试图越过前排的敌人。');
    if (r.guardPeriod) parts.push(`受伤且接敌时，每${r.guardPeriod}秒可进入减伤${pct(r.guardReduction)}的守势，持续${r.guardDuration}秒；发动时暂停攻击2.4秒。`);
    if (r.barrier) parts.push(`部署时及每${r.barrier.period}秒重置为${r.barrier.hits}次屏障，每次抵挡一次完整伤害。`);
    if (r.selfHeal) parts.push(`首次等待${r.selfHeal.period}秒，此后受伤时每${r.selfHeal.period}秒回复自身最大生命的${pct(r.selfHeal.ratio)}。`);
    if (r.protection) parts.push(`周围3×3内其他伙伴受到伤害降低${pct(r.protection)}；同类取最强值。`);
    if (r.healHaste) parts.push(`有效治疗后，使被治疗者的出手间隔缩短${pct(r.healHaste.amount)}，持续${r.healHaste.duration}秒。`);
    if (r.healShield) parts.push(`有效治疗同时补充${r.healShield}护盾，上限${r.maxShield}。`);
    if (r.tempo) parts.push(`每次出手让间隔缩短${pct(r.tempo.per)}，最多${pct(r.tempo.max)}；与其他加速取最强值。`);
    if (r.lastStand) parts.push('每次部署可抵挡一次致命伤，并恢复全部生命。');
    if (r.hasteOnKill) parts.push(`击杀后，下一次出手提前基础攻击间隔的${pct(r.hasteOnKill)}。`);
    if (r.freeze) parts.push(`束缚范围内幸存敌人${r.freeze.duration}秒；首领时长为45%。`);
    return parts.filter(Boolean);
}

export function finalizeCard(source) {
    const patch = ADJUSTMENTS[source.id];
    const rule = { ...source, ...patch };
    if (patch?.special && source.special?.skill) rule.special = { ...patch.special, skill: source.special.skill };
    if (rule.kind !== 'gear') rule.help = `${rule.cost}应援 · 冷却${rule.deployCooldown}秒${rule.hp ? ` · 生命${rule.hp}` : ''}。${cardEffects(rule).join('')}`;
    return Object.freeze(rule);
}
