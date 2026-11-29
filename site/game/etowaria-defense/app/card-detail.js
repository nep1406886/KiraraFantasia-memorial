import { cardEffects, cardSummary, rangeLabel, tacticalAdvice } from '../data/card-rules.js';
import { DEFENSE_EVOLUTION_SECONDS, EVOLUTION_POWER, EVOLUTION_HEALTH, defenseEvolutionCost } from '../../../core/evolution.js';

const make = (tag, className, text) => {
    const node = document.createElement(tag); node.className = className;
    if (text !== undefined) node.textContent = text;
    if (tag === 'button') node.type = 'button';
    return node;
};

export function showCardDetail(dialog, unit, rule, siteUrl) {
    if (!rule) return;
    const header = make('header', 'card-detail-head');
    const titles = make('div', '');
    titles.append(make('span', 'card-detail-kicker', unit ? `${unit.work} · ${unit.className} · ${unit.elementName}` : '守望设施'));
    const heading = make('h2', '', rule.name); heading.id = 'card-detail-title';
    titles.append(heading, make('p', 'card-detail-role', rule.role));
    const close = make('button', 'native-button compact', '关闭'); close.addEventListener('click', () => dialog.close());
    header.append(titles, close);
    const body = make('div', 'card-detail-body');
    const gallery = make('div', 'card-detail-gallery');
    const stage = make('div', 'card-detail-stage');
    const controls = make('div', 'card-form-controls');
    gallery.append(stage, controls);
    let formName = 'base', attempt = 0;
    const showArt = () => {
        const form = unit?.forms?.[formName];
        const path = unit ? form?.card : `game/etowaria-defense/assets/items/${rule.id}.png`;
        stage.replaceChildren(); stage.setAttribute('aria-busy', 'true');
        const image = make('img', 'card-form-art'); image.alt = `${rule.name} · ${formName === 'base' ? '进化前' : '进化后'}完整卡面`; image.draggable = false;
        const status = make('p', 'card-art-status', '正在载入完整卡面…'); status.setAttribute('role', 'status');
        const retry = make('button', 'native-button compact card-art-retry', '重新加载卡面'); retry.hidden = true;
        retry.addEventListener('click', () => { attempt++; showArt(); });
        image.addEventListener('load', () => {
            if (!image.isConnected) return;
            stage.setAttribute('aria-busy', 'false'); status.hidden = true;
        });
        const unavailable = () => {
            if (!image.isConnected) return;
            stage.setAttribute('aria-busy', 'false'); image.hidden = true;
            status.textContent = '完整卡面暂时未能载入，角色数值和技能仍可查看。'; retry.hidden = false;
        };
        image.addEventListener('error', unavailable);
        stage.append(image, status, retry);
        if (path) image.src = siteUrl(path) + (attempt ? `?retry=${attempt}` : '');
        else unavailable();
        for (const button of controls.children) button.setAttribute('aria-pressed', String(button.dataset.form === formName));
    };
    for (const [form, label] of [['base', '进化前卡面'], ['evolved', '进化后卡面']]) {
        if (!unit?.forms?.[form]) continue;
        const button = make('button', 'native-button compact', label); button.dataset.form = form;
        button.addEventListener('click', () => { formName = form; attempt = 0; showArt(); }); controls.append(button);
    }
    const copy = make('section', 'card-detail-copy');
    if (unit) {
        const identity = unit.profileBrief || `${unit.characterName || unit.name}，来自《${unit.work}》。本次以${unit.className}身份参与守望，承担${rule.role}的职责。`;
        copy.append(make('p', 'card-detail-profile', identity));
    }
    const stats = make('dl', 'card-detail-stats');
    const numbers = [['部署费用', `${rule.cost} 应援`], ['再部署冷却', `${rule.deployCooldown} 秒`],
        ['生命', rule.hp ? String(rule.hp) : '一次性术式'], ['基础作用', cardSummary(rule)], ['作用范围', rangeLabel(rule)]];
    for (const [label, value] of numbers) {
        const item = make('div', ''); item.append(make('dt', '', label), make('dd', '', value)); stats.append(item);
    }
    copy.append(stats, make('h3', '', '攻击与技能'));
    const effects = make('ul', 'card-detail-effects');
    for (const effect of cardEffects(rule)) effects.append(make('li', '', effect));
    const advice = tacticalAdvice(rule);
    copy.append(effects, make('h3', '', '怎么搭配'), make('p', 'card-detail-synergy', advice.synergy),
        make('h3', '', '需要留意'), make('p', 'card-detail-tradeoff', advice.tradeoff));
    if (unit) copy.append(make('p', 'card-detail-growth', `以上为进化前、无装备的基础数值。驻场${DEFENSE_EVOLUTION_SECONDS}秒后，可消耗${defenseEvolutionCost(rule.cost)}应援进化：生命提高${Math.round((EVOLUTION_HEALTH - 1) * 100)}%，伤害、治疗和护盾数值提高${Math.round((EVOLUTION_POWER - 1) * 100)}%。切换卡面只作预览。`));
    const footer = make('footer', 'card-detail-footer');
    const back = make('button', 'native-button primary', '返回编队'); back.addEventListener('click', () => dialog.close()); footer.append(back);
    body.append(gallery, copy);
    dialog.replaceChildren(header, body, footer); dialog.classList.toggle('is-facility', !unit);
    dialog.setAttribute('aria-labelledby', heading.id); dialog.scrollTop = 0;
    if (!dialog.open) dialog.showModal();
    showArt();
}
