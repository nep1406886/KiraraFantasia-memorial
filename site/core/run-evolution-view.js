// A run owns the quote, payment, model preparation and save transaction.
export function showRunEvolution({ title, description, choices, quote, confirm, onClose }) {
    const node = (tag, cls, text) => {
        const el = document.createElement(tag); el.className = cls;
        if (text) el.textContent = text;
        if (tag === 'button') el.type = 'button';
        return el;
    };
    const previousFocus = document.activeElement;
    const dialog = node('dialog', 'run-evolution'); dialog.setAttribute('aria-label', title);
    const header = node('header', 'run-evolution-header'), close = node('button', 'ad-button', '返回战场');
    header.append(node('h2', '', title), close);
    const intro = node('p', 'run-evolution-intro', description);
    const list = node('div', 'run-evolution-choices'); list.setAttribute('aria-label', '选择进化伙伴');
    const pair = node('div', 'run-evolution-art');
    const images = ['进化前的身影', '进化后的身影'].map(text => {
        const figure = node('figure', ''), image = node('img', ''); image.alt = text;
        const retry = node('button', 'run-evolution-art-retry', '卡面暂未载入 · 点击重试'); retry.hidden = true;
        image.addEventListener('load', () => { image.hidden = false; retry.hidden = true; });
        image.addEventListener('error', () => { image.hidden = true; retry.hidden = false; });
        retry.addEventListener('click', () => { retry.hidden = true; image.src = image.getAttribute('src'); });
        figure.append(image, node('figcaption', '', text), retry); pair.append(figure); return image;
    });
    const name = node('h3', ''), progress = node('progress', ''), status = node('p', 'run-evolution-status');
    progress.setAttribute('aria-label', '本局成长进度'); status.setAttribute('role', 'status');
    const benefits = node('p', 'run-evolution-benefits', '生命上限 +15% · 攻击、治疗与护盾能力 +12%');
    const appearance = node('p', 'run-evolution-appearance');
    const stats = node('dl', 'run-evolution-stats'); stats.setAttribute('aria-label', '成长前后基础数值');
    const cost = node('button', 'ad-button ad-button-primary'); cost.dataset.action = 'evolve-run';
    const footer = node('p', 'run-evolution-note', '上方为无装备基础数值。仅本局生效；生命比例、装备与技能冷却保留。资源准备完成后才扣费。');
    let selected = choices[0], busy = false, closed = false;
    const controller = new AbortController();
    function sync() {
        if (!selected) { name.textContent = '先部署一位伙伴'; cost.disabled = true; pair.hidden = true; return; }
        const state = quote(selected.id);
        name.textContent = selected.name;
        for (const [i, path] of [selected.before, selected.after].entries()) {
            images[i].parentElement.hidden = !path;
            if (path && images[i].getAttribute('src') !== path) {
                images[i].hidden = false; images[i].parentElement.lastElementChild.hidden = true; images[i].src = path;
            }
        }
        pair.classList.toggle('single-form', !selected.after);
        images[0].nextElementSibling.textContent = selected.after ? '进化前' : '原作卡面 · 外观保留';
        images[1].nextElementSibling.textContent = '进化后';
        progress.max = state.needed; progress.value = state.progress;
        status.textContent = state.evolved ? `本局已${selected.action || '进化'}，后续部署也会继承成长。`
            : state.reason || `成长已就绪 · 持有 ${state.owned} ${selected.currency}`;
        benefits.textContent = selected.benefits || '生命上限 +15% · 攻击、治疗与护盾能力 +12%';
        appearance.textContent = selected.appearance || '';
        stats.replaceChildren();
        for (const [label, before, after] of selected.stats || []) {
            const row = node('div', ''), value = node('dd', '');
            value.append(node('span', '', String(before)), node('span', '', '→'), node('strong', '', String(after)));
            row.append(node('dt', '', label), value); stats.append(row);
        }
        const action = selected.action || '进化';
        cost.textContent = state.evolved ? `本局已${action}` : `使用 ${state.cost} ${selected.currency} · ${action}`;
        cost.disabled = !state.ok || busy;
        for (const button of list.children) button.setAttribute('aria-pressed', String(button.dataset.id === String(selected.id)));
    }
    for (const choice of choices) {
        const button = node('button', 'run-evolution-choice'); button.dataset.id = choice.id;
        button.append(node('span', '', choice.name));
        if (choice.detail) button.append(node('small', '', choice.detail));
        button.addEventListener('click', () => { if (!busy) { selected = choice; sync(); } }); list.append(button);
    }
    list.hidden = choices.length < 2;
    close.addEventListener('click', dispose);
    dialog.addEventListener('cancel', event => { event.preventDefault(); dispose(); });
    dialog.addEventListener('keydown', event => event.stopPropagation());
    function dispose() {
        if (closed) return;
        closed = true; controller.abort(); dialog.close(); dialog.remove(); onClose?.();
        if (previousFocus?.isConnected) previousFocus.focus();
    }
    dialog.addEventListener('close', dispose, { once: true });
    cost.addEventListener('click', async () => {
        if (busy || !selected || !quote(selected.id).ok) return;
        busy = true; cost.disabled = true; close.textContent = '取消并返回';
        dialog.setAttribute('aria-busy', 'true'); status.textContent = '正在准备新的身影…';
        for (const button of list.children) button.disabled = true;
        try {
            const result = await confirm(selected.id, controller.signal, text => { if (!closed) status.textContent = text; });
            if (closed) return;
            if (result?.ok) { dispose(); return; }
            busy = false; sync(); status.textContent = result?.reason || '准备未完成，资源未扣除，可以重试。';
        } catch (error) {
            console.warn('Run evolution:', error);
            if (!closed) { busy = false; sync(); status.textContent = '操作未完成，请检查当前状态后重试。'; }
        }
        finally {
            busy = false; close.textContent = '返回战场'; dialog.setAttribute('aria-busy', 'false');
            for (const button of list.children) button.disabled = false;
        }
    });
    const body = node('div', 'run-evolution-body'), info = node('section', 'run-evolution-info');
    info.append(name, progress, status, appearance, stats, benefits, footer); body.append(pair, info);
    const content = node('div', 'run-evolution-content'); content.append(intro, list, body);
    const actions = node('footer', 'run-evolution-actions'); actions.append(cost);
    dialog.append(header, content, actions);
    try { document.body.append(dialog); sync(); dialog.showModal(); }
    catch (error) { dispose(); throw error; }
    return { close: dispose, dispose };
}
