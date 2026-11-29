export function evolutionChoice(card, base, grown, siteUrl) {
    const form = card.forms?.evolved;
    const stats = [['生命上限', base.hp, grown.hp]];
    for (const [key, label] of [['damage', '每击伤害'], ['healing', '每次治疗'], ['shield', '每次护盾'], ['healShield', '治疗附盾'], ['splashDamage', '溅射伤害']]) {
        if (base[key]) stats.push([label, base[key], grown[key]]);
    }
    if (base.special?.damage) stats.push(['技能伤害', base.special.damage, grown.special.damage]);
    if (base.onHit?.splashDamage) stats.push(['溅射伤害', base.onHit.splashDamage, grown.onHit.splashDamage]);
    if (base.onHit?.burn) stats.push(['每秒灼烧', base.onHit.burn, grown.onHit.burn]);
    return {
        id: card.id, name: card.name, currency: '应援', action: form ? '进化' : '强化', stats,
        detail: `${card.rarity}★ · ${card.elementName} · ${card.className}`,
        before: siteUrl(card.forms.base.card), after: form ? siteUrl(form.card) : null,
        appearance: form ? '切换原作进化后卡面、头像与战场模型。'
            : '原作没有这张卡的进化形态：保留当前卡面与模型，仍可获得同等能力强化。',
        benefits: '生命上限 +15% · 伤害、治疗与护盾数值 +12%（取整）。攻速与控制时长保持。'
    };
}
