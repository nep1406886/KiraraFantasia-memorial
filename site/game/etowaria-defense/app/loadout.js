import { DECK_SIZE, UNIT_RULES } from '../data/campaign.js';
import { LoadoutState, STANDARD_DECK, cleanDeck, filterCards, teamSummary } from './loadout-state.js';

const PAGE_SIZE = 24;
const KEY = 'etowaria-defense.loadouts.v1';
const make = (tag, className, text) => {
    const el = document.createElement(tag); el.className = className;
    if (text !== undefined) el.textContent = text;
    if (tag === 'button') el.type = 'button';
    return el;
};

// Owns only selection and browsing. Campaign owns saves, launching and combat.
export class Loadout {
    constructor({ host, catalogue, art, inspect, onChange, storage = globalThis.localStorage }) {
        Object.assign(this, { host, catalogue, art, inspect, onChange, storage });
        this.units = new Map(catalogue.units.map(unit => [unit.id, unit]));
        this.state = new LoadoutState(); this.filters = {}; this.page = 0; this.focus = 'U01';
        this.favorites = new Set(); this.presets = [[], [], []];
        try {
            const data = JSON.parse(storage?.getItem(KEY) || 'null');
            if (data) { this.favorites = new Set(cleanFavorites(data.favorites)); this.presets = [0, 1, 2].map(i => cleanDeck(data.presets?.[i])); }
        } catch { /* Browsing remains available without storage. */ }
        host.classList.add('loadout');
        host.dataset.view = 'library';
        this.scrollHost = host.closest('.campaign-map');
        this.scrollPositions = { library: 0, team: 0 };
        host.innerHTML = `
          <header class="loadout-head"><div><span class="loadout-eyebrow">出发准备 · 阵容工坊</span><h3 data-loadout="title">无尽巡守</h3></div><p data-loadout="coverage"></p><button class="native-button compact" data-action="deck-back">返回选关</button></header>
          <div class="loadout-navigation"><nav class="loadout-views" aria-label="编队视图"><button type="button" data-loadout-view="library" aria-pressed="true">伙伴目录</button><button type="button" data-loadout-view="team" aria-pressed="false">出战阵容 <span data-loadout="team-count"></span></button></nav><div class="loadout-notice" data-loadout="notice" hidden><p data-loadout="edit-hint" role="status"></p><button type="button" class="text-button" data-loadout="cancel">取消替换</button></div></div>
          <div class="loadout-body">
            <section class="loadout-library" aria-label="可用角色与设施">
              <div class="loadout-toolbar"><label class="loadout-search"><span aria-hidden="true">⌕</span><input type="search" placeholder="寻找伙伴、作品或战术" aria-label="搜索布阵卡牌"></label><button class="loadout-favorites" aria-pressed="false" type="button">☆ 收藏</button>
                <details class="loadout-filter-menu"><summary>筛选 <span data-loadout="filter-count"></span></summary><div class="loadout-filter-panel"><div class="loadout-filters"><label>职业<select aria-label="按职业筛选卡牌" data-filter="family"></select></label><label>作品<select aria-label="按作品筛选卡牌" data-filter="work"></select></label><label>属性<select aria-label="按属性筛选卡牌" data-filter="element"></select></label><label>排序<select aria-label="卡牌排序" data-filter="sort"></select></label></div><div class="loadout-filter-actions"><button class="text-button" data-loadout="filter-reset" type="button">清除筛选</button><button class="native-button compact" data-loadout="filter-done" type="button">查看伙伴</button></div></div></details>
              </div>
              <div class="loadout-results"><span data-loadout="results" role="status"></span><button class="text-button" data-loadout="reset" type="button" hidden>重置筛选</button></div>
              <div class="loadout-scroll"><div class="loadout-grid" data-role="deck-grid"></div><p class="loadout-empty" data-loadout="empty" hidden>没有找到符合条件的伙伴。可以重置筛选，或试试作品名。</p></div>
              <nav class="loadout-pagination" aria-label="角色目录分页"><button type="button" data-loadout="previous">← 上一页</button><span data-loadout="page"></span><button type="button" data-loadout="next">下一页 →</button></nav>
            </section>
            <aside class="loadout-team" aria-label="本次出战阵容">
              <header><div><span class="loadout-eyebrow">与你一起守望</span><h4>本次阵容 <b data-role="deck-count"></b></h4></div></header>
              <p class="loadout-replace" data-loadout="replace" role="status"></p>
              <div class="loadout-slots" data-role="deck-chosen"></div>
              <div class="loadout-summary" data-loadout="summary"></div>
              <div class="loadout-extras"><details class="loadout-presets"><summary>推荐阵容与我的预设</summary><div data-loadout="recommended"></div><div class="loadout-saves" data-loadout="saves"></div></details>
              <details class="loadout-info"><summary>当前卡牌的战术</summary><div class="loadout-detail" data-role="deck-detail"></div></details></div>
            </aside>
          </div>
          <footer class="loadout-departure"><div class="loadout-departure-copy"><p data-loadout="checkpoint"></p><small data-loadout="selection">先自由部署，确认后再开始来袭。</small></div><div class="loadout-departure-actions"><button class="native-button compact" data-action="endless-resume" hidden>继续上次巡守</button><button class="native-button primary" data-action="deck-start">开始布阵 →</button></div></footer>`;
        this.get = name => host.querySelector(`[data-loadout="${name}"]`);
        this.role = name => host.querySelector(`[data-role="${name}"]`);
        this.input = host.querySelector('input');
        this.filterMenu = host.querySelector('.loadout-filter-menu');
        this.get('filter-done').addEventListener('click', () => {
            this.filterMenu.open = false; this.filterMenu.querySelector('summary').focus();
        });
        for (const button of host.querySelectorAll('[data-loadout-view]')) {
            button.addEventListener('click', () => this.showView(button.dataset.loadoutView));
        }
        host.addEventListener('click', event => {
            if (!this.filterMenu.contains(event.target)) this.filterMenu.open = false;
        });
        this.input.addEventListener('input', () => { this.filters.query = this.input.value; this.refreshFilter(); });
        const options = {
            family: [['', '全部职业 / 设施'], ...['设施', '战士', '魔法使', '骑士', '僧侣', '炼金术士'].map(value => [value, value])],
            work: [['', '全部作品'], ...[...new Set(catalogue.units.map(unit => unit.work))].sort((a, b) => a.localeCompare(b, 'zh-CN')).map(value => [value, value])],
            element: [['', '全部属性'], ...['火', '水', '土', '风', '月', '阳'].map((value, i) => [String(i), value + '属性'])],
            sort: [['catalogue', '推荐顺序'], ['cost', '部署费用 ↑'], ['name', '角色名称']]
        };
        for (const select of host.querySelectorAll('[data-filter]')) {
            for (const [value, label] of options[select.dataset.filter]) { const option = make('option', '', label); option.value = value; select.append(option); }
            select.addEventListener('change', () => { this.filters[select.dataset.filter] = select.value; this.refreshFilter(); });
        }
        host.querySelector('.loadout-favorites').addEventListener('click', event => {
            this.onlyFavorites = !this.onlyFavorites; event.currentTarget.setAttribute('aria-pressed', String(this.onlyFavorites)); this.refreshFilter();
        });
        const resetFilters = () => {
            this.filters = {}; this.input.value = ''; this.onlyFavorites = false;
            for (const select of host.querySelectorAll('select')) select.selectedIndex = 0;
            host.querySelector('.loadout-favorites').setAttribute('aria-pressed', 'false'); this.refreshFilter();
        };
        this.get('reset').addEventListener('click', resetFilters);
        this.get('filter-reset').addEventListener('click', resetFilters);
        this.get('previous').addEventListener('click', () => this.turnPage(-1));
        this.get('next').addEventListener('click', () => this.turnPage(1));
        this.get('cancel').addEventListener('click', () => { this.state.cancel(); this.renderTeam(); this.syncCards(); });
        host.addEventListener('keydown', event => {
            if (event.key === 'Escape' && this.filterMenu.open) {
                event.preventDefault(); event.stopPropagation(); this.filterMenu.open = false;
                this.filterMenu.querySelector('summary').focus(); return;
            }
            if (event.key === 'Escape' && (this.state.pending || this.state.slot !== null)) {
                event.preventDefault(); event.stopPropagation(); this.state.cancel(); this.renderTeam(); this.syncCards();
            }
        });
    }
    showView(view, focus = false, reset = false) {
        const previous = this.host.dataset.view;
        if (this.scrollHost && previous !== view) this.scrollPositions[previous] = this.scrollHost.scrollTop;
        if (reset) this.scrollPositions[view] = 0;
        this.host.dataset.view = view;
        this.filterMenu.open = false;
        for (const button of this.host.querySelectorAll('[data-loadout-view]')) {
            button.setAttribute('aria-pressed', String(button.dataset.loadoutView === view));
        }
        if (this.scrollHost && (previous !== view || reset)) this.scrollHost.scrollTop = this.scrollPositions[view];
        if (focus) this.host.querySelector(`[data-loadout-view="${view}"]`)?.focus({ preventScroll: true });
    }
    persist() {
        try { this.storage?.setItem(KEY, JSON.stringify({ favorites: [...this.favorites], presets: this.presets })); }
        catch { this.get('replace').textContent = '浏览器暂不能保存偏好，本次编队仍可使用。'; }
    }
    open(level, deck, checkpoint) {
        this.level = level; this.state.use(deck?.length ? deck : level.recommended || STANDARD_DECK);
        this.showView('library', false, true);
        this.scrollPositions.team = 0;
        this.get('title').textContent = level.endless ? '无尽巡守' : `${level.id} · ${level.title}`;
        const coverage = this.catalogue.coverage;
        this.get('coverage').textContent = `${coverage?.characters || ''} 位角色 · ${this.catalogue.units.length} 张卡全部可用`;
        this.get('checkpoint').textContent = checkpoint ? `上次守到第 ${checkpoint.wave} 波。新巡守会替换这份进度。` : `初始 ${level.startResource} 应援 · 最多 ${DECK_SIZE} 张卡`;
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
        this.page = 0; this.renderGrid();
    }
    turnPage(delta) {
        this.page = Math.max(0, Math.min(Math.ceil(this.ids.length / PAGE_SIZE) - 1, this.page + delta));
        this.renderGrid();
        this.host.querySelector('.loadout-scroll').scrollIntoView({ block: 'start' });
        this.role('deck-grid').querySelector('.deck-card')?.focus({ preventScroll: true });
    }
    toggle(id) {
        this.focus = id; this.state.choose(id); this.changed();
        if (this.state.pending) this.showView('team', true, true);
    }
    changed() { this.onChange([...this.state.deck]); this.renderTeam(); this.syncCards(); }
    syncCards() {
        for (const button of this.role('deck-grid').querySelectorAll('.deck-card')) {
            const selected = this.state.deck.includes(button.dataset.card), pending = this.state.pending === button.dataset.card;
            button.setAttribute('aria-pressed', String(selected)); button.classList.toggle('pending', pending);
            button.querySelector('.loadout-add').textContent = selected ? '✓ 已入队' : pending ? '选择替换位' : '+ 加入队伍';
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
            const name = make('strong', 'loadout-name', rule.name);
            const cost = make('b', 'loadout-cost', `${rule.cost}`); cost.title = '部署所需应援';
            button.append(art, cost, name, make('span', 'loadout-role', rule.role), make('span', 'loadout-add'));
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
        this.get('results').textContent = `${this.ids.length} 张可选 · 点击卡牌加入队伍`;
        this.get('page').textContent = `${this.page + 1} / ${pages}`;
        this.get('previous').disabled = this.page === 0; this.get('next').disabled = this.page + 1 >= pages;
        this.get('empty').hidden = this.ids.length > 0;
        this.syncCards();
    }
    renderTeam() {
        const focus = document.activeElement?.dataset.slotFocus;
        const { deck, pending, slot } = this.state;
        this.role('deck-count').textContent = `${deck.length} / ${DECK_SIZE}`;
        this.get('team-count').textContent = `${deck.length}/${DECK_SIZE}`;
        this.get('notice').hidden = !pending && slot === null;
        this.get('replace').textContent = pending ? `点一个队伍位置，替换为「${UNIT_RULES[pending].name}」`
            : slot !== null ? `正在编辑第 ${slot + 1} 位，点击目录中的伙伴替换` : '点队伍位置可直接换人，× 移除';
        this.get('selection').textContent = pending || slot !== null ? this.get('replace').textContent : `已选 ${deck.length} / ${DECK_SIZE} · 先布阵，再迎接来袭`;
        this.get('edit-hint').textContent = this.get('replace').textContent;
        const slots = this.role('deck-chosen'); slots.replaceChildren();
        for (let i = 0; i < DECK_SIZE; i++) {
            const id = deck[i], rule = UNIT_RULES[id], tile = make('div', 'loadout-slot');
            tile.classList.toggle('is-replacing', !!pending || slot === i);
            const select = make('button', 'loadout-slot-main'); select.dataset.slotFocus = `slot-${i}`;
            select.setAttribute('aria-label', `${pending ? '替换' : '编辑'}第${i + 1}位${rule ? '：' + rule.name : '空位'}`);
            select.setAttribute('aria-pressed', String(slot === i));
            const number = make('span', 'loadout-slot-number', String(i + 1)); select.append(number);
            if (id) { select.append(this.art(id), make('span', 'loadout-slot-name', rule.name), make('span', 'loadout-slot-role', rule.role), make('small', '', `${rule.cost} 应援`)); }
            else select.append(make('span', 'loadout-slot-empty', '+'), make('span', 'loadout-slot-name', '待加入'));
            select.addEventListener('click', () => {
                const replacing = !!this.state.pending;
                this.state.selectSlot(i); if (id) this.focus = id; this.changed();
                if (!replacing && this.state.slot !== null) this.showView('library', true);
            });
            tile.append(select);
            if (id) {
                const remove = make('button', 'loadout-remove', '×'); remove.dataset.slotFocus = `remove-${i}`;
                remove.setAttribute('aria-label', `移出${rule.name}`);
                remove.addEventListener('click', () => { this.state.remove(i); this.changed(); }); tile.append(remove);
            }
            slots.append(tile);
        }
        const summary = teamSummary(deck), box = this.get('summary'); box.replaceChildren();
        const tags = make('div', 'loadout-coverage');
        for (const [key, label] of [['economy', '经济'], ['frontline', '前排'], ['damage', '输出'], ['support', '支援']]) {
            const tag = make('span', summary[key] ? 'covered' : '', `${summary[key] ? '✓' : '○'} ${label}`); tags.append(tag);
        }
        box.append(tags, make('p', '', summary.warnings[0] || `阵容职能齐备 · 平均部署 ${summary.average} 应援`));
        const detail = this.role('deck-detail'); detail.replaceChildren();
        const selected = UNIT_RULES[this.focus];
        if (selected) {
            detail.append(make('strong', '', selected.name + ' · ' + selected.role), make('p', '', selected.help));
            if (this.units.has(this.focus)) {
                const preview = make('button', 'text-button', '查看卡面与成长 ↗'); preview.addEventListener('click', () => this.inspect(this.focus)); detail.append(preview);
            }
        }
        this.host.querySelector('[data-action="deck-start"]').disabled = !deck.length || !!pending;
        if (focus) this.host.querySelector(`[data-slot-focus="${focus}"]`)?.focus({ preventScroll: true });
    }
    renderPresets() {
        const host = this.get('recommended'); host.replaceChildren();
        const presets = [['本关推荐', this.level.recommended || STANDARD_DECK], ['均衡守望', STANDARD_DECK], ['稳守反击', ['F01', 'F11', 'U12', 'U15', 'U02', 'U10', 'U06', 'F12']]];
        for (const [label, deck] of presets) {
            const button = make('button', 'native-button compact', label); button.addEventListener('click', () => { this.state.use(deck); this.changed(); }); host.append(button);
        }
        const saves = this.get('saves'); saves.replaceChildren();
        this.presets.forEach((deck, i) => {
            const row = make('div', 'loadout-save');
            const load = make('button', 'native-button compact', `预设 ${i + 1}${deck.length ? ' · ' + deck.length + ' 张' : ' · 空'}`); load.disabled = !deck.length;
            load.addEventListener('click', () => { this.state.use(this.presets[i]); this.changed(); });
            const save = make('button', 'text-button', '保存当前'); save.setAttribute('aria-label', `保存当前队伍到预设${i + 1}`);
            save.addEventListener('click', () => { if (!this.state.deck.length) return; this.presets[i] = [...this.state.deck]; this.persist(); this.renderPresets(); this.get('replace').textContent = `已保存到预设 ${i + 1}`; });
            row.append(load, save); saves.append(row);
        });
    }
}

function cleanFavorites(value) { return Array.isArray(value) ? [...new Set(value)].filter(id => UNIT_RULES[id]?.kind !== 'gear' && UNIT_RULES[id]) : []; }
