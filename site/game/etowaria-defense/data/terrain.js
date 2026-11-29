// Simulation, map preview and battlefield share the same tiles and timing.
export const TERRAIN_RULES = Object.freeze({
    spring: Object.freeze({ name: "应援泉", symbol: "泉", color: "#c89747", income: 1.4,
        description: "此格的应援设施产量 +40%。前置经济需要有人保护。" }),
    garden: Object.freeze({ name: "疗愈花圃", symbol: "花", color: "#ce7c9c", healing: .018,
        description: "每 3 秒回复此格同伴或设施 1.8% 最大生命。" }),
    lookout: Object.freeze({ name: "风铃台", symbol: "铃", color: "#8d89bb", cadence: .85,
        description: "此格攻击、治疗与护盾的行动间隔缩短 15%；设施产量不变。" }),
    shoal: Object.freeze({ name: "浅滩", symbol: "水", color: "#58a9bf", blocked: true, speed: .7,
        description: "不能部署同伴或设施；经过的来客移速降低 30%，可施放术式。" }),
    hedge: Object.freeze({ name: "花篱小径", symbol: "篱", color: "#789864", blocked: true,
        description: "留给来客通行的窄径，不能部署同伴或设施；攻击和术式可以穿过。" }),
    sun: Object.freeze({ name: "日灯", symbol: "日", color: "#d6a255", bank: 0, cadence: .7,
        description: "亮起时，攻击、治疗与护盾的行动间隔缩短 30%。与月灯交替点亮；叠加加速时，间隔最低为原本的 35%。" }),
    moon: Object.freeze({ name: "月灯", symbol: "月", color: "#9294cf", bank: 1, cadence: .7,
        description: "亮起时，攻击、治疗与护盾的行动间隔缩短 30%。熄灯不影响部署；叠加加速时，间隔最低为原本的 35%。" })
});

const symbols = { s: "spring", g: "garden", h: "lookout", "~": "shoal", "#": "hedge", A: "sun", B: "moon" };
export function field(name, tip, layout, cycle = 0) {
    const tiles = layout.flatMap((line, row) => [...line].flatMap((symbol, col) =>
        symbols[symbol] ? [Object.freeze({ row, col, type: symbols[symbol] })] : []));
    return Object.freeze({ name, tip, cycle, layout: Object.freeze(layout), tiles: Object.freeze(tiles) });
}

export const FIELDS = Object.freeze({
    garden: field("花圃回廊", "花圃前排能缓慢自愈；应援泉在中段，先守路，再扩张经济。", [
        "...s.g...", ".h#...g..", "s..h.g...", ".h#...g..", "...s.g..."
    ]),
    creek: field("溪桥两岸", "六条道路。水道只能施法，减速也挡不住跳客；桥上的来客会更早抵达。", [
        "s...~..~.", ".h..~.g..", "..s..g...", "..s..g...", ".h..~.g..", "s...~..~."
    ]),
    lantern: field("双灯驿站", "日月灯每 24 秒换班。两侧都留输出，临近换灯时再补强下一组。", [
        "s.A.Bg...", "..B.A.g..", "..A.B.g..", "s.B.Ag..."
    ], 24),
    thicket: field("林间窄道", "花篱切开布阵空间。每路的空地不同，远程与跨路支援要错位布置。", [
        "s.#hg...", "s.h#..g.", ".s..hg..", "s.h#..g.", "s.#hg..."
    ]),
    terrace: field("风铃高台", "前方风铃台火力更快，也更容易被远程来客盯上；护盾和治疗要跟上。", [
        "...s.h.g.", "..h.~.h..", "s..g.h...", "..h.~.h..", "...s.h.g."
    ]),
    courtyard: field("星灯庭院", "每 18 秒轮换星灯。中央迎击首领，上下两侧清增援，浅滩留给范围术式。", [
        "s.A.~.g..", ".h#B.g...", "s.B.Ag...", ".h#A.g...", "s.B.~.g.."
    ], 18)
});

// Introduce benefits gradually; existing saved deployments remain valid.
export const CAMPAIGN_FIELDS = Object.freeze({
    "1-4": field("花径的应援泉", "金色泉眼适合应援台，把后排空地用于持续补给。", [
        "s........", ".........", "s........", ".........", "s........"
    ]),
    "2-3": field("营地花圃", "把守备同伴放到花圃上；持续回复可以减轻治疗压力。", [
        ".....g...", "....g....", ".....g...", "....g....", ".....g..."
    ]),
    "3-3": field("夜风铃台", "把主力和支援放在风铃台上；跨路射手可以照顾更多道路。", [
        "..h......", ".........", "..h......", ".........", "..h......"
    ]),
    "4-4": field("星灯前哨", "日月灯每 24 秒交替，留意换班倒计时，避免把火力全放在同一组。", [
        "..A......", "..B......", "..A......", "..B......", "..A......"
    ], 24),
    "5-3": field("黎明花园", "花圃稳住前排，风铃台让后排持续压制魔偶的再生护甲。", [
        "..h..g...", ".....g...", "..h..g...", ".....g...", "..h..g..."
    ])
});

export function terrainFor(level) { return level.terrain || CAMPAIGN_FIELDS[level.id] || null; }
export function terrainPhase(terrain, time) {
    return terrain?.cycle ? Math.floor((time + 1e-8) / terrain.cycle) % 2 : 0;
}
export function terrainActive(tile, terrain, time) {
    const bank = TERRAIN_RULES[tile?.type]?.bank;
    return bank == null || bank === terrainPhase(terrain, time);
}
export function terrainStatus(terrain, time) {
    if (!terrain) { return null; }
    return { name: terrain.name, phase: terrainPhase(terrain, time),
        remaining: terrain.cycle ? Math.ceil(terrain.cycle - (time + 1e-8) % terrain.cycle) : 0 };
}
