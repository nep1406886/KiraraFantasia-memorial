import { DECK_SIZE, UNIT_RULES } from '../data/campaign.js';
import { LoadoutState, STANDARD_DECK, cleanDeck, filterCards, teamSummary } from './loadout-state.js';

const PAGE_SIZE = 12;
const KEY = 'etowaria-defense.loadouts.v1';
const make = (tag, className, text) => {
    const el = document.createElement(tag); el.className = className;
    if (text !== undefined) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
};

// Owns selection and browsing. Campaign owns saves, launching and combat.
export class Loadout {
    constructor({ host, catalogue, art, inspect, onChange, storage = globalThis.localStorage }) {
        Object.assign(this, { host, catalogue, art, inspect, onChange, storage });
        this.units = new Map(catalogue.units.map(unit => [unit.id, unit]));
        this.state = new LoadoutState(); this.filters = {}; this.page = 0;
        this.history = []; this.message = ''; this.favorites = new Set(); this.presets = [[], [], []];
        try {
            const data = JSON.parse(storage?.getItem(KEY) || 'null');
            if (data) { this.favorites = new Set(cleanFavorites(data.favorites)); this.presets = [0, 1, 2].map(i => cleanDeck(data.presets?.[i])); }
        } catch { /* Browsing remains available without storage. */ }
        host.classList.add('loadout');
        this.scrollHost = host.closest('.campaign-map');
        host.innerHTML = `
          <header class="loadout-head"><div><span class="loadout-eyebrow">出发准备 · 阵容工坊</span><h3 data-loadout="title">无尽巡守</h3></div><p data-loadout="coverage"></p><button class="native-button compact" data-action="deck-back">返回选关</button></header>
          <div class="loadout-roster" data-loadout="roster" aria-label="当前阵容，点击位置换人"></div>
          <div class="loadout-navigation">
            <div class="loadout-team-bar"><p><strong>出战阵容 <span data-role="deck-count"></span></strong><span class="loadout-dock-help">点头像换人 · 可横向滑动</span></p><div><button type="button" class="text-button" data-loadout="find">寻找伙伴</button><button type="button" class="native-button compact" data-loadout="manage">整理阵容</button></div></div>
            <div class="loadout-notice" data-loadout="notice" hidden><p data-loadout="edit-hint" role="status"></p><button type="button" class="text-button" data-loadout="cancel">取消换人</button></div>
          </div>
          <section class="loadout-library" aria-label="可用角色与设施">
            <div class="loadout-toolbar"><label class="loadout-search"><span aria-hidden="true">⌕</span><input type="search" placeholder="角色、作品、战术或卡牌编号" aria-label="搜索布阵卡牌"></label><button class="loadout-favorites" aria-pressed="false" type="button">☆ 收藏</button>
              <details class="loadout-filter-menu"><summary>更多筛选 <span data-loadout="filter-count"></span></summary><div class="loadout-filter-panel"><div class="loadout-filters"><label>职业<select aria-label="按职业筛选卡牌" data-filter="family"></select></label><label>作品<select aria-label="按作品筛选卡牌" data-filter="work"></select></label><label>属性<select aria-label="按属性筛选卡牌" data-filter="element"></select></label><label>排序<select aria-label="卡牌排序" data-filter="sort"></select></label></div><div class="loadout-filter-actions"><button class="text-button" data-loadout="filter-reset" type="button">清除筛选</button><button class="native-button compact" data-loadout="filter-done" type="button">查看伙伴</button></div></div></details>
            </div>
            <nav class="loadout-families" data-loadout="families" aria-label="快速选择职业"></nav>
            <div class="loadout-results"><span data-loadout="results" role="status"></span><button class="text-button" data-loadout="reset" type="button" hidden>重置筛选</button></div>
            <nav class="loadout-pagination" aria-label="角色目录顶部翻页"><button type="button" data-page-step="-1">← 上一页</button><label>第 <select data-loadout="page-select" aria-label="跳转到目录页"></select> 页</label><button type="button" data-page-step="1">下一页 →</button></nav>
            <div class="loadout-scroll"><div class="loadout-grid" data-role="deck-grid"></div><p class="loadout-empty" data-loadout="empty" hidden>没有找到符合条件的伙伴。可以重置筛选，或试试作品名。</p></div>
            <nav class="loadout-pagination" aria-label="角色目录底部翻页"><button type="button" data-page-step="-1">← 上一页</button><span data-loadout="page"></span><button type="button" data-page-step="1">下一页 →</button></nav>
          </section>
          <footer class="loadout-departure"><div class="loadout-departure-copy"><p data-loadout="checkpoint"></p><small data-loadout="selection" role="status"></small></div><div class="loadout-departure-actions"><button class="text-button" data-loadout="undo" disabled>撤销</button><button class="native-button compact" data-action="endless-resume" hidden>继续上次巡守</button><button class="native-button primary" data-action="deck-start">开始布阵 →</button></div></footer>
          <dialog class="loadout-team-dialog" aria-labelledby="loadout-team-title">
            <header class="loadout-dialog-head"><div><span class="loadout-eyebrow">与你一起守望</span><h4 id="loadout-team-title" data-loadout="team-title">调整出战阵容</h4></div><button class="native-button compact" data-loadout="team-close">返回选人</button></header>
            <section class="loadout-team" aria-label="本次出战阵容">
              <div class="loadout-candidate" data-loadout="candidate" hidden></div>
              <div class="loadout-team-tools"><p class="loadout-replace" data-loadout="replace" role="status"></p><button type="button" class="text-button" data-loadout="team-undo" disabled>撤销</button></div>
              <div class="loadout-slots" data-role="deck-chosen"></div>
              <div class="loadout-summary" data-loadout="summary"></div>
              <details class="loadout-presets"><summary>推荐阵容与我的预设</summary><div data-loadout="recommended"></div><div class="loadout-saves" data-loadout="saves"></div></details>
            </section>
          </dialog>`;
        this.get = name => host.querySelector(`[data-loadout="${name}"]`);
        this.role = name => host.querySelector(`[data-role="${name}"]`);
        this.input = host.querySelector('input'); this.dialog = host.querySelector('.loadout-team-dialog');
        this.filterMenu = host.querySelector('.loadout-filter-menu');
        this.get('filter-done').addEventListener('click', () => {
            this.filterMenu.open = false; this.filterMenu.querySelector('summary').focus();
        });
        this.get('find').addEventListener('click', () => this.findCards());
        this.get('manage').addEventListener('click', () => this.openTeam());
        this.get('team-close').addEventListener('click', () => this.closeTeam());
        this.dialog.addEventListener('cancel', event => { event.preventDefault(); this.closeTeam(); });
        this.dialog.addEventListener('click', event => { if (event.target === this.dialog) this.closeTeam(); });
        this.dialog.addEventListener('close', () => {
            // Campaign also closes dialogs when leaving a screen.
            if (!this.dialog.open) {
                if (this.state.pending) this.cancelEdit();
                this.scrollHost?.classList.remove('loadout-modal-open');
            }
        });
        host.addEventListener('click', event => {
            if (!this.filterMenu.contains(event.target)) this.filterMenu.open = false;
        });
        this.input.addEventListener('input', () => { this.filters.query = this.input.value; this.refreshFilter(); });
        const families = ['设施', '战士', '魔法使', '骑士', '僧侣', '炼金术士'];
        const options = {
            family: [['', '全部职业 / 设施'], ...families.map(value => [value, value])],
            work: [['', '全部作品'], ...[...new Set(catalogue.units.map(unit => unit.work))].sort((a, b) => a.localeCompare(b, 'zh-CN')).map(value => [value, value])],
            element: [['', '全部属性'], ...['火', '水', '土', '风', '月', '阳'].map((value, i) => [String(i), value + '属性'])],
            sort: [['catalogue', '推荐顺序'], ['cost', '部署费用 ↑'], ['name', '角色名称']]
        };
        for (const select of host.querySelectorAll('[data-filter]')) {
            for (const [value, label] of options[select.dataset.filter]) { const option = make('option', '', label); option.value = value; select.append(option); }
            select.addEventListener('change', () => { this.filters[select.dataset.filter] = select.value; this.refreshFilter(); });
        }
        for (const family of ['', ...families]) {
            const button = make('button', '', family || '全部'); button.dataset.family = family;
            button.addEventListener('click', () => {
                this.filters.family = family; host.querySelector('[data-filter="family"]').value = family; this.refreshFilter();
            }); this.get('families').append(button);
        }
        host.querySelector('.loadout-favorites').addEventListener('click', event => {
            this.onlyFavorites = !this.onlyFavorites; event.currentTarget.setAttribute('aria-pressed', String(this.onlyFavorites)); this.refreshFilter();
        });
        const resetFilters = () => {
            this.filters = {}; this.input.value = ''; this.onlyFavorites = false;
            for (const select of host.querySelectorAll('[data-filter]')) select.selectedIndex = 0;
            host.querySelector('.loadout-favorites').setAttribute('aria-pressed', 'false'); this.refreshFilter();
        };
        this.get('reset').addEventListener('click', resetFilters);
        this.get('filter-reset').addEventListener('click', resetFilters);
        for (const button of host.querySelectorAll('[data-page-step]')) button.addEventListener('click', () => this.turnPage(this.page + Number(button.dataset.pageStep)));
        this.get('page-select').addEventListener('change', event => this.turnPage(Number(event.target.value)));
        this.get('cancel').addEventListener('click', () => this.cancelEdit());
        this.get('undo').addEventListener('click', () => this.undo());
        this.get('team-undo').addEventListener('click', () => this.undo());
        host.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || this.dialog.open) return;
            if (this.filterMenu.open) {
                event.preventDefault(); event.stopPropagation(); this.filterMenu.open = false; this.filterMenu.querySelector('summary').focus();
            } else if (this.state.pending || this.state.slot !== null) {
                event.preventDefault(); event.stopPropagation(); this.cancelEdit(); this.get('manage').focus({ preventScroll: true });
            }
        });
        // Text scaling and checkpoint buttons may change the space needed at both edges.
        this.resizeObserver = new ResizeObserver(() => {
            host.style.setProperty('--loadout-footer-height', `${host.querySelector('.loadout-departure').offsetHeight}px`);
            this.scrollHost?.style.setProperty('--loadout-footer-height', `${host.querySelector('.loadout-departure').offsetHeight}px`);
            this.scrollHost?.style.setProperty('--loadout-nav-height', `${host.querySelector('.loadout-navigation').offsetHeight}px`);
        });
        this.resizeObserver.observe(host.querySelector('.loadout-departure'));
        this.resizeObserver.observe(host.querySelector('.loadout-navigation'));
    }
    findCards() {
        this.host.querySelector('.loadout-library').scrollIntoView({ block: 'start' });
        this.input.focus({ preventScroll: true });
    }
    openTeam() {
        if (this.dialog.open) return;
        this.returnFocus = document.activeElement; this.returnScroll = this.scrollHost?.scrollTop;
        this.renderTeam(); this.dialog.showModal(); this.dialog.scrollTop = 0;
        this.scrollHost?.classList.add('loadout-modal-open');
        this.get('team-close').focus({ preventScroll: true });
    }
    closeTeam() {
        if (!this.dialog.open) return;
        if (this.state.pending) this.cancelEdit();
        this.dialog.close(); this.scrollHost?.classList.remove('loadout-modal-open');
        if (this.scrollHost) this.scrollHost.scrollTop = this.returnScroll;
        if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
        else this.get('manage').focus({ preventScroll: true });
    }
    cancelEdit() { this.state.cancel(); this.renderTeam(); this.syncCards(); }
    dispose() { this.resizeObserver.disconnect(); this.closeTeam(); }
    persist() {
        try {
            if (!this.storage) throw new Error('Storage unavailable');
            this.storage.setItem(KEY, JSON.stringify({ favorites: [...this.favorites], presets: this.presets })); return true;
        } catch { this.message = '浏览器暂不能保存偏好，本次编队仍可使用。'; this.renderTeam(); return false; }
    }
    open(level, deck, checkpoint) {
        this.closeTeam(); this.level = level; this.state.use(deck?.length ? deck : level.recommended || STANDARD_DECK);
        this.history = []; this.message = '';
        if (this.scrollHost) this.scrollHost.scrollTop = 0;
        this.get('title').textContent = level.endless ? '无尽巡守' : `${level.id} · ${level.title}`;
        this.get('coverage').textContent = `${this.catalogue.coverage?.characters || ''} 位角色 · ${this.catalogue.units.length} 张卡全部可用`;
        this.get('checkpoint').textContent = checkpoint ? `上次守到第 ${checkpoint.wave} 波 · 新巡守会替换进度` : `初始 ${level.startResource} 应援 · 最多 ${DECK_SIZE} 张卡`;
        this.host.querySelector('[data-action="endless-resume"]').hidden = !checkpoint;
        this.host.querySelector('[data-action="deck-start"]').textContent = checkpoint ? '开始新巡守 →' : '开始布阵 →';
        this.renderPresets(); this.refreshFilter(); this.renderTeam();
    }
    refreshFilter() {
        this.ids = filterCards(this.catalogue.units, { ...this.filters, favorites: this.onlyFavorites ? this.favorites : null });
        const count = ['family', 'work', 'element'].filter(key => this.filters[key]).length;
        this.get('filter-count').textContent = count ? `· ${count}` : '';
        this.get('reset').hidden = !count && !this.filters.query && !this.onlyFavorites && (!this.filters.sort || this.filters.sort === 'catalogue');
        this.get('filter-reset').disabled = this.get('reset').hidden;
        for (const button of this.get('families').children) button.setAttribute('aria-pressed', String(button.dataset.family === (this.filters.family || '')));
        this.page = 0; this.renderGrid();
    }
    turnPage(page) {
        this.page = Math.max(0, Math.min(Math.ceil(this.ids.length / PAGE_SIZE) - 1, page));
        this.renderGrid(); this.host.querySelector('.loadout-pagination').scrollIntoView({ block: 'start' });
        this.get('page-select').focus({ preventScroll: true });
    }
    mutate(action, message) {
        const before = [...this.state.deck]; action();
        if (before.join('|') !== this.state.deck.join('|')) {
            this.history.push(before); if (this.history.length > 20) this.history.shift();
            this.message = message; this.onChange([...this.state.deck]);
        }
        this.renderTeam(); this.syncCards();
    }
    undo() {
        const previous = this.history.pop(); if (!previous) return;
        this.state.use(previous); this.message = '已撤销上一步阵容调整。';
        this.onChange([...this.state.deck]); this.renderTeam(); this.syncCards();
    }
    toggle(id) {
        const current = this.state.deck.indexOf(id), target = this.state.slot, name = UNIT_RULES[id].name;
        if (current >= 0 && target === null) {
            this.message = `「${name}」已在第 ${current + 1} 位，可在阵容面板换人或移出。`;
            this.openTeam(); return;
        }
        this.mutate(() => this.state.choose(id), current >= 0 ? '已交换两张卡牌的位置。' : `「${name}」已${target === null ? '加入阵容' : '放入第 ' + (target + 1) + ' 位'}。`);
        if (this.state.pending) this.openTeam();
    }
    selectSlot(index) {
        const pending = this.state.pending;
        this.mutate(() => this.state.selectSlot(index), pending ? `「${UNIT_RULES[pending].name}」已替换到第 ${index + 1} 位。` : '');
        this.closeTeam();
        if (!pending && this.state.slot !== null) {
            this.get('cancel').focus({ preventScroll: true });
            if (this.scrollHost && this.scrollHost.scrollTop < this.host.querySelector('.loadout-library').offsetTop) this.findCards();
        }
    }
    syncCards() {
        for (const button of this.role('deck-grid').querySelectorAll('.deck-card')) {
            const index = this.state.deck.indexOf(button.dataset.card), pending = this.state.pending === button.dataset.card;
            button.setAttribute('aria-pressed', String(index >= 0)); button.classList.toggle('pending', pending);
            button.querySelector('.loadout-add').textContent = index >= 0
                ? this.state.slot !== null && this.state.slot < this.state.deck.length && index !== this.state.slot ? `↔ 与第 ${this.state.slot + 1} 位交换` : `✓ 阵容第 ${index + 1} 位 · 查看`
                : pending ? '选择替换位置' : this.state.slot !== null ? `放入第 ${this.state.slot + 1} 位` : this.state.deck.length === DECK_SIZE ? '选择换入 →' : '+ 加入队伍';
        }
    }
    renderGrid() {
        const grid = this.role('deck-grid'); grid.replaceChildren();
        for (const id of this.ids.slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE)) {
            const unit = this.units.get(id), rule = UNIT_RULES[id];
            const entry = make('article', 'loadout-entry'); entry.dataset.card = id;
            const button = make('button', 'deck-card'); button.dataset.card = id;
            button.setAttribute('aria-label', `${rule.name}，${unit ? unit.className + '，' + unit.elementName + '，' : ''}${rule.role}，费用${rule.cost}`);
            const art = make('span', 'loadout-art'); art.append(this.art(id));
            button.append(art, make('b', 'loadout-cost', `${rule.cost} 应援`), make('strong', 'loadout-name', rule.name),
                make('span', 'loadout-role', unit ? `${unit.className} · ${unit.elementName} · ${rule.role}` : rule.role),
                make('span', 'loadout-work', unit?.work || '守望设施'), make('span', 'loadout-add'));
            button.addEventListener('click', () => this.toggle(id));
            const favorite = make('button', 'loadout-star', this.favorites.has(id) ? '★' : '☆');
            favorite.setAttribute('aria-label', `收藏${rule.name}`); favorite.setAttribute('aria-pressed', String(this.favorites.has(id)));
            favorite.addEventListener('click', () => {
                this.favorites.has(id) ? this.favorites.delete(id) : this.favorites.add(id); this.persist();
                favorite.textContent = this.favorites.has(id) ? '★' : '☆'; favorite.setAttribute('aria-pressed', String(this.favorites.has(id)));
                if (this.onlyFavorites) this.refreshFilter();
            });
            const inspect = make('button', 'loadout-inspect', unit ? '战术与卡面 ↗' : '使用说明 ↗');
            inspect.setAttribute('aria-label', `查看${rule.name}的战术与资料`);
            inspect.addEventListener('click', () => this.inspect(id));
            entry.append(button, favorite, inspect); grid.append(entry);
        }
        const pages = Math.max(1, Math.ceil(this.ids.length / PAGE_SIZE));
        this.get('results').textContent = `${this.ids.length} 张可选 · 每页 ${PAGE_SIZE} 张`;
        this.get('page').textContent = `${this.page + 1} / ${pages}`;
        const select = this.get('page-select'); select.replaceChildren();
        for (let i = 0; i < pages; i++) { const option = make('option', '', `${i + 1} / ${pages}`); option.value = i; select.append(option); }
        select.value = this.page; select.disabled = pages === 1;
        for (const button of this.host.querySelectorAll('[data-page-step]')) button.disabled = button.dataset.pageStep === '-1' ? this.page === 0 : this.page + 1 >= pages;
        this.get('empty').hidden = this.ids.length > 0; this.syncCards();
    }
    renderTeam() {
        const focus = document.activeElement?.dataset.slotFocus, roster = this.get('roster'), rosterScroll = roster.scrollLeft;
        const { deck, pending, slot } = this.state;
        this.role('deck-count').textContent = `${deck.length} / ${DECK_SIZE}`;
        this.get('notice').hidden = slot === null;
        const hint = pending ? `选择一个位置，换入「${UNIT_RULES[pending].name}」`
            : slot !== null ? `选择伙伴，${slot < deck.length ? '替换第 ' + (slot + 1) + ' 位「' + UNIT_RULES[deck[slot]].name + '」' : '加入空位'}` : '';
        this.get('edit-hint').textContent = hint;
        this.get('selection').textContent = hint || this.message || `已选 ${deck.length} / ${DECK_SIZE} · 先布阵，再迎接来袭`;
        this.get('replace').textContent = pending ? '点击要换下的伙伴，其余位置保持原样。' : this.message || '点卡牌换人；箭头调整卡牌顺序，移出单独操作。';
        this.get('team-title').textContent = pending ? '选择替换位置' : `调整出战阵容 · ${deck.length}/${DECK_SIZE}`;
        this.host.querySelector('.loadout-presets').hidden = !!pending;
        const candidate = this.get('candidate'); candidate.replaceChildren(); candidate.hidden = !pending;
        if (pending) {
            const rule = UNIT_RULES[pending], copy = make('div', '');
            copy.append(make('small', '', '即将换入'), make('strong', '', rule.name), make('p', '', `${rule.role} · ${rule.cost} 应援`));
            candidate.append(this.art(pending), copy);
        }
        const slots = this.role('deck-chosen'); slots.replaceChildren(); roster.replaceChildren();
        for (let i = 0; i < DECK_SIZE; i++) {
            const id = deck[i], rule = UNIT_RULES[id];
            const dock = make('button', 'loadout-roster-slot'); dock.dataset.slotFocus = `dock-${i}`;
            dock.setAttribute('aria-label', `${rule ? '更换第' : '加入第'}${i + 1}位${rule ? '：' + rule.name : '空位'}`);
            dock.setAttribute('aria-pressed', String(slot === i));
            dock.append(make('span', 'loadout-roster-number', i + 1), id ? this.art(id) : make('span', 'loadout-roster-empty', '+'), make('span', 'loadout-roster-name', rule?.name || '加入伙伴'));
            dock.addEventListener('click', () => this.selectSlot(i)); roster.append(dock);
            const tile = make('div', 'loadout-slot'); tile.classList.toggle('is-replacing', !!pending || slot === i);
            const select = make('button', 'loadout-slot-main'); select.dataset.slotFocus = `slot-${i}`;
            select.setAttribute('aria-label', `${pending ? '替换' : '更换'}第${i + 1}位${rule ? '：' + rule.name : '空位'}`);
            select.setAttribute('aria-pressed', String(slot === i));
            const copy = make('span', 'loadout-slot-copy');
            copy.append(make('strong', 'loadout-slot-name', rule?.name || '加入伙伴'), make('span', 'loadout-slot-role', rule ? `${rule.role} · ${rule.cost} 应援` : '选择一张伙伴或设施卡'), make('small', '', pending ? '换入此位置 →' : '点击更换 →'));
            select.append(make('span', 'loadout-slot-number', i + 1), id ? this.art(id) : make('span', 'loadout-slot-empty', '+'), copy);
            select.addEventListener('click', () => this.selectSlot(i)); tile.append(select);
            if (id && !pending) {
                const controls = make('div', 'loadout-slot-actions');
                for (const [step, label] of [[-1, '前移'], [1, '后移']]) {
                    const move = make('button', '', `${step === -1 ? '←' : '→'} ${label}`); move.dataset.slotFocus = `${step === -1 ? 'prev' : 'next'}-${i}`;
                    move.setAttribute('aria-label', `${rule.name}${label}一位`); move.disabled = i + step < 0 || i + step >= deck.length;
                    move.addEventListener('click', () => this.mutate(() => this.state.swap(i, i + step), `已将「${rule.name}」${label}一位。`)); controls.append(move);
                }
                const remove = make('button', 'loadout-remove', '移出'); remove.dataset.slotFocus = `remove-${i}`; remove.setAttribute('aria-label', `移出${rule.name}`);
                remove.addEventListener('click', () => this.mutate(() => this.state.remove(i), `已移出「${rule.name}」，可以撤销。`)); controls.append(remove); tile.append(controls);
            }
            slots.append(tile);
        }
        roster.scrollLeft = rosterScroll;
        const summary = teamSummary(deck), box = this.get('summary'); box.replaceChildren();
        const tags = make('div', 'loadout-coverage');
        for (const [key, label] of [['economy', '经济'], ['frontline', '前排'], ['damage', '输出'], ['support', '支援']]) tags.append(make('span', summary[key] ? 'covered' : '', `${summary[key] ? '✓' : '○'} ${label}`));
        box.append(tags, make('p', '', summary.warnings[0] || `阵容职能齐备 · 平均部署 ${summary.average} 应援`));
        this.get('undo').disabled = !this.history.length;
        this.get('team-undo').disabled = !this.history.length || !!pending;
        for (const save of this.get('saves').querySelectorAll('.text-button')) save.disabled = !deck.length;
        this.host.querySelector('[data-action="deck-start"]').disabled = !deck.length || !!pending;
        if (focus) {
            const target = this.host.querySelector(`[data-slot-focus="${focus}"]`)
                || this.host.querySelector(`[data-slot-focus="slot-${focus.split('-').at(-1)}"]`);
            target?.focus({ preventScroll: true });
        }
    }
    renderPresets() {
        const host = this.get('recommended'); host.replaceChildren();
        const presets = [['本关推荐', this.level.recommended || STANDARD_DECK], ['均衡守望', STANDARD_DECK], ['稳守反击', ['F01', 'F11', 'U12', 'U15', 'U02', 'U10', 'U06', 'F12']]];
        for (const [label, deck] of presets) {
            const button = make('button', 'native-button compact', label); button.addEventListener('click', () => this.mutate(() => this.state.use(deck), `已使用「${label}」，可以撤销。`)); host.append(button);
        }
        const saves = this.get('saves'); saves.replaceChildren();
        this.presets.forEach((deck, i) => {
            const row = make('div', 'loadout-save');
            const load = make('button', 'native-button compact', `预设 ${i + 1}${deck.length ? ' · ' + deck.length + ' 张' : ' · 空'}`); load.disabled = !deck.length;
            load.addEventListener('click', () => this.mutate(() => this.state.use(this.presets[i]), `已载入预设 ${i + 1}，可以撤销。`));
            const save = make('button', 'text-button', '保存当前'); save.disabled = !this.state.deck.length; save.setAttribute('aria-label', `保存当前队伍到预设${i + 1}`);
            save.addEventListener('click', () => {
                if (!this.state.deck.length) return; this.presets[i] = [...this.state.deck];
                if (this.persist()) this.message = `已保存到预设 ${i + 1}`;
                this.renderPresets(); this.renderTeam();
            }); row.append(load, save); saves.append(row);
        });
    }
}

function cleanFavorites(value) { return Array.isArray(value) ? [...new Set(value)].filter(id => UNIT_RULES[id]?.kind !== 'gear' && UNIT_RULES[id]) : []; }
