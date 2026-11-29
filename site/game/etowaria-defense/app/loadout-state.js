import { DECK_ORDER, DECK_SIZE, UNIT_RULES } from '../data/campaign.js?v=20261129-4';

export const STANDARD_DECK = ['F01', 'U01', 'U02', 'U12', 'U10', 'U06', 'U15', 'F10'];
export const TACTICAL_PRESETS = [
    ['破甲束缚', ['F01', 'U01', 'U11', 'U10', 'U24', 'U15', 'U21', 'F12']],
    ['三路合奏', ['F01', 'U01', 'U30', 'U16', 'U18', 'U12', 'U19', 'F10']],
    ['易伤连射', ['F01', 'U01', 'U05', 'U21', 'U13', 'U15', 'U02', 'F10']]
];
const allowed = new Set(DECK_ORDER);
export const cleanDeck = value => Array.isArray(value)
    ? [...new Set(value)].filter(id => allowed.has(id)).slice(0, DECK_SIZE) : [];

export class LoadoutState {
    constructor(deck = STANDARD_DECK) { this.deck = cleanDeck(deck); this.pending = null; this.slot = null; }
    choose(id) {
        if (!allowed.has(id)) return false;
        const current = this.deck.indexOf(id);
        if (current >= 0) {
            const target = this.slot;
            this.cancel();
            if (target === null || target >= this.deck.length || target === current) return false;
            return this.swap(current, target);
        }
        if (this.slot !== null && this.slot < this.deck.length) this.deck[this.slot] = id;
        else if (this.deck.length < DECK_SIZE) this.deck.push(id);
        else { this.pending = this.pending === id ? null : id; return false; }
        this.cancel(); return true;
    }
    selectSlot(index) {
        if (!Number.isInteger(index) || index < 0 || index >= DECK_SIZE) return false;
        index = Math.min(index, this.deck.length);
        if (this.pending) {
            if (index > this.deck.length) return false;
            this.deck[index] = this.pending; this.cancel(); return true;
        }
        this.slot = this.slot === index ? null : index; return false;
    }
    remove(index) {
        if (!Number.isInteger(index) || index < 0 || index >= this.deck.length) return false;
        this.deck.splice(index, 1); this.cancel(); return true;
    }
    swap(from, to) {
        if (![from, to].every(index => Number.isInteger(index) && index >= 0 && index < this.deck.length) || from === to) return false;
        [this.deck[from], this.deck[to]] = [this.deck[to], this.deck[from]];
        this.cancel(); return true;
    }
    cancel() { this.pending = null; this.slot = null; }
    use(deck) { this.deck = cleanDeck(deck); this.cancel(); }
}

export function filterCards(units, { query = '', family = '', work = '', element = '', favorites = null, sort = 'catalogue' } = {}) {
    const byId = new Map(units.map(unit => [unit.id, unit]));
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const ids = DECK_ORDER.filter(id => {
        const unit = byId.get(id), rule = UNIT_RULES[id];
        const search = `${rule.name} ${unit?.originalName || ''} ${unit?.work || '设施'} ${rule.family} ${rule.role} ${rule.help} ${unit?.forms?.base.cardId || ''}`.toLocaleLowerCase();
        return (!family || rule.family === family) && (!work || unit?.work === work)
            && (!element || String(unit?.elementId) === element)
            && (!favorites || favorites.has(id)) && words.every(word => search.includes(word));
    });
    if (sort === 'cost') ids.sort((a, b) => UNIT_RULES[a].cost - UNIT_RULES[b].cost);
    if (sort === 'name') ids.sort((a, b) => UNIT_RULES[a].name.localeCompare(UNIT_RULES[b].name, 'zh-CN'));
    return ids;
}

export function teamSummary(deck) {
    const rules = cleanDeck(deck).map(id => UNIT_RULES[id]);
    const economy = rules.some(rule => rule.kind === 'producer');
    const frontline = rules.some(rule => rule.kind === 'guard');
    const damage = rules.some(rule => rule.damage > 0 && ['fighter', 'shooter', 'lobber'].includes(rule.kind));
    const support = rules.some(rule => ['healer', 'shielder', 'beacon'].includes(rule.kind));
    return { economy, frontline, damage, support,
        average: rules.length ? Math.round(rules.reduce((sum, rule) => sum + rule.cost, 0) / rules.length) : 0,
        warnings: [!economy && '缺少经济设施，后续扩建会较慢', !damage && '缺少持续输出，难以清理来客',
            !frontline && '缺少拦截前排，需要更积极地控制来客'].filter(Boolean) };
}
