import { terrainFor, terrainActive, terrainStatus, TERRAIN_RULES } from "../data/terrain.js";

export function renderTerrainMap(host, level, time = 0) {
    host.replaceChildren();
    const terrain = terrainFor(level);
    host.hidden = !terrain;
    if (!terrain) { return; }
    host.classList.add("terrain-map");
    const status = terrainStatus(terrain, time);
    const head = document.createElement("div"); head.className = "terrain-map-head";
    const title = document.createElement("strong"); title.textContent = terrain.name;
    const direction = document.createElement("span"); direction.textContent = "结界在左 · 来客从右侧进入 ←";
    head.append(title, direction);
    const grid = document.createElement("div"); grid.className = "terrain-diagram";
    grid.style.setProperty("--map-cols", level.cols);
    grid.setAttribute("aria-label", "地图预览，点选有标记的格子查看地形说明");
    const tiles = new Map(terrain.tiles.map(tile => [`${tile.row}:${tile.col}`, tile]));
    const caption = document.createElement("p"); caption.className = "terrain-caption";
    caption.textContent = terrain.tip;
    const detail = document.createElement("p"); detail.className = "terrain-detail";
    detail.setAttribute("aria-live", "polite");
    detail.textContent = terrain.cycle ? `当前${status.phase ? "月" : "日"}灯点亮，${status.remaining} 秒后换班。点选格子查看效果。`
        : "点选带字的格子或下方图例，查看效果与部署规则。";
    const select = (type, position = "") => {
        const rule = TERRAIN_RULES[type];
        detail.textContent = `${position}${rule.name}：${rule.description}`;
        for (const button of host.querySelectorAll("button[data-terrain]")) {
            button.setAttribute("aria-pressed", String(button.dataset.terrain === type));
        }
    };
    for (let row = 0; row < level.rows; row++) {
        const label = document.createElement("span"); label.className = "terrain-lane"; label.textContent = `${row + 1}路`; grid.append(label);
        for (let col = 0; col < level.cols; col++) {
            const tile = tiles.get(`${row}:${col}`);
            const cell = document.createElement(tile ? "button" : "span"); cell.className = "terrain-cell";
            if (tile) {
                const rule = TERRAIN_RULES[tile.type];
                cell.type = "button"; cell.dataset.terrain = tile.type;
                cell.style.setProperty("--terrain-color", rule.color);
                cell.textContent = rule.symbol;
                cell.classList.toggle("is-dim", !terrainActive(tile, terrain, time));
                cell.setAttribute("aria-label", `第${row + 1}路，第${col + 1}格，${rule.name}${rule.bank != null ? terrainActive(tile, terrain, time) ? "，点亮" : "，熄灯" : ""}`);
                cell.setAttribute("aria-pressed", "false");
                cell.addEventListener("click", () => select(tile.type, `第${row + 1}路，第${col + 1}格 · `));
            } else { cell.textContent = "·"; cell.setAttribute("aria-hidden", "true"); }
            grid.append(cell);
        }
    }
    const legend = document.createElement("div"); legend.className = "terrain-legend"; legend.setAttribute("aria-label", "地形图例");
    for (const type of new Set(terrain.tiles.map(tile => tile.type))) {
        const rule = TERRAIN_RULES[type];
        const button = document.createElement("button"); button.type = "button"; button.dataset.terrain = type;
        button.style.setProperty("--terrain-color", rule.color);
        button.textContent = `${rule.symbol} · ${rule.name}`; button.setAttribute("aria-pressed", "false");
        button.addEventListener("click", () => select(type)); legend.append(button);
    }
    host.append(head, grid, legend, detail, caption);
}
