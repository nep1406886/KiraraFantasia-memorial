import { DefenseStage } from "./stage.js";
import { NativeModel } from "./native-model.js?v=20261129-6";
import { evolutionLoad } from './evolution-load.js';
import { ENEMY_RULES, UNIT_RULES, TICK } from "../data/campaign.js?v=20261129-4";
import { Battle } from "../sim/battle.js?v=20261129-4";
import { RangePreview } from "./range-preview.js";
import { TerrainView } from "./terrain-view.js";
import { TERRAIN_RULES } from "../data/terrain.js";
import * as loader from "../../../core/loader.js";
import { createEnemyMotion } from "../../../core/enemy-motion.js";
import { applyAuthoredMaterials } from "../../../core/model-presentation.js";
import { ICONS } from "../app/icons.js";
import { premultipliedBlend } from "./materials.js";
import { withCardForm } from '../../../core/card-forms.js';

const BURST = "ef_btl_dmg_all_fire_00";
const IMPACT = "ef_btl_dmg_single_00";
const BIRTH = "ef_btl_buff_ring";
const ENEMY_SHOT = "ef_btl_magician_attack_sun_01";
const STATUS_EFFECTS = ["ef_btl_debuff_line", "ef_btl_stun_occur", "ef_btl_buff_line"];
const ELEMENT_BURST = ["fire", "water", "earth", "wind", "moon", "sun"].map(key => `ef_btl_dmg_all_${key}_00`);
// 原作按攻击者属性走不同的受击特效（ef_btl_dmg_all_{element}_00 就是
// 原作「全体伤害」的元素图）。命中特效从攻击者的 elementId 取色，
// 而不是所有人共用一个白色 single_00。
const ELEMENT_IMPACT = ELEMENT_BURST;
const LOADING_PAUSES = new Set(["deploy-load", "enemy-load"]);
const STATUS_BADGES = { slow: ["迟缓", "❄"], stun: ["麻痹", "⚡"], vulnerable: ["易伤", "◆"], weaken: ["虚弱", "▼"], burn: ["灼烧", "✦"] };
const STATUS_KEYS = Object.keys(STATUS_BADGES);
// OS 级「减少动态效果」：经 matchMedia change 监听保持现值。守卫式写法与 rl 的
// damagetext.js 同款——presentation 契约的 harness 只垫 window/location，
// 没有 matchMedia，裸调用会在 import 时 ReferenceError 崩掉全部表现契约。
// 应用内的 reducedMotion 是运行时设置，OS 的与 campaign.js 的 osReducedMotion
// 现算口径一致（页面开着切 OS 也不漂移）；两者任一开启都按减动效处理
// （reducedMotion || OS_REDUCED）。
const reduceMq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
let OS_REDUCED = reduceMq?.matches ?? false;
reduceMq?.addEventListener?.("change", event => { OS_REDUCED = event.matches; });

// 场上的静态设施（应援台 / 稻草人诱饵）：共享网格定位、体心取点、
// 快照与销毁。子类只负责搭自己的 group 和（如果有）动画。
class BoardProp {
    constructor(view, { name, unit, height }) {
        this.THREE = view.stage.THREE;
        this.group = new this.THREE.Group();
        this.group.name = name;
        this.kind = "facility";
        this.unit = unit;
        this.height = height;
        this.platformHeight = 0;
        this.action = "idle";
    }
    place(row, col, rows = 5) {
        this.cell = { row, col };
        this.group.position.set((col - 4) * 1.3, 0, (row - (rows - 1) / 2) * 2.1);
    }
    bodyPoint(lift) { return this.group.position.clone().add(new this.THREE.Vector3(0, lift, -.2)); }
    update() {}
    dispose() { this.group.removeFromParent(); }
    snapshot() { return { id: this.unit.id, kind: "facility", cell: this.cell, position: this.group.position.toArray() }; }
}

export class Facility extends BoardProp {
    constructor(view, type = "F01") {
        super(view, { name: "defense-support-desk", height: .85,
            unit: { id: type, shortName: UNIT_RULES[type].name, name: UNIT_RULES[type].name } });
        const desk = view.desk.group.clone(true);
        desk.visible = true; desk.position.set(0, 0, 0);
        this.group.add(desk);
        // F11 is the bigger night-shift台: an extra desk plus the camp lantern,
        // so the two producers stay apart on sight alone.
        if (type === "F11") {
            const second = view.desk.group.clone(true);
            second.position.set(.62, 0, 0);
            this.group.add(second);
            if (view.lantern) {
                const lamp = view.lantern.group.clone(true);
                lamp.visible = true; lamp.position.set(-.42, .02, -.34);
                this.group.add(lamp);
            }
        } else {
            const book = view.book.group.clone(true);
            book.visible = true; book.position.set(.02, .46, -.08);
            this.group.add(book);
        }
        this.group.traverse(node => {
            if (node.isMesh) { node.userData.authoredRenderOrder = node.renderOrder; }
        });
        this.root = this.group;
    }
    place(row, col, rows = 5) {
        super.place(row, col, rows);
        // 桌台由多块网格拼成，绘制顺序要跟着所在格子走，避免相邻格
        // 的设施互相穿插。
        this.group.traverse(node => {
            if (node.isMesh) { node.renderOrder = 100000000 + row * 100000000 + col * 2000000 + node.userData.authoredRenderOrder; }
        });
    }
    bodyPoint() { return super.bodyPoint(.55); }
}

// F13 稻草人诱饵: the original training scarecrow (スーパーかかしくん rig 5200)
// rendered as a static board prop — the pose stays authored; only the straw
// arms drift, driven by createEnemyMotion's zero-stride profile.
export class Scarecrow extends BoardProp {
    constructor(view) {
        super(view, { name: "defense-scarecrow", height: 1.2,
            unit: { id: "F13", shortName: "训练机关", name: UNIT_RULES.F13.name } });
    }
    async load(view) {
        const loaded = await loader.load("model/enemy/model_en_5200.muast", { kind: "enemy" });
        applyAuthoredMaterials(loaded.scene, view.stage.THREE, view.stage.assets.anisotropy);
        const tilt = new this.THREE.Group();
        tilt.rotation.x = 0;
        this.group.add(tilt);
        tilt.add(loaded.scene);
        this.root = loaded.scene;
        this.mixer = new this.THREE.AnimationMixer(loaded.scene);
        this.motion = createEnemyMotion(view.stage.THREE, loaded.scene, 5200, 1, 1);
        // The rig already faces the guests; no mirror needed (mirrorForLeft
        // is false in the profile for exactly this reason).
    }
    bodyPoint() { return super.bodyPoint(.7); }
    update(dt) { if (this.motion) { this.motion.apply(dt); } if (this.mixer) { this.mixer.update(dt); } }
    dispose() {
        super.dispose();
        if (!this.root) return;
        this.mixer?.stopAllAction(); this.mixer?.uncacheRoot(this.root);
        loader.disposeObject(this.root); this.root = null;
    }
}

export class BattleView {
    static async create(options) {
        const view = new BattleView(options);
        try {
            view.stage = await DefenseStage.createField({ ...options, theme: options.level.theme || "day",
                onFieldInput: cell => view.input(cell.row, cell.col, cell.event.pointerType),
                onFieldHover: (cell, point) => view.hover(cell, point),
                onFieldCancel: () => view.cancelPlacement(),
                onNotice: text => options.onNotice?.(text) });
            view.range = new RangePreview(view.stage, (row, col, y) => view.world(row, col, y));
            if (options.isCurrent && !options.isCurrent()) { throw new Error("本次素材准备已取消"); }
            await view.load();
            return view;
        } catch (error) {
            view.dispose();
            throw error;
        }
    }

    constructor(options) {
        this.options = options;
        this.level = options.level;
        this.catalogue = options.catalogue;
        this.battle = new Battle(options.level, { deck: options.deck, seed: options.seed, evolved:options.evolved });
        this.models = new Map();
        this.allModels = new Set();
        this.unitPools = new Map();
        this.enemyPools = new Map();
        this.enemyLoads = new Map();
        this.heldSpawns = [];
        this._heldDirty = true;
        this.warming = new Map();
        this.retiring = new Set();
        // 外层 group.scale 上有短动画（受击压扁/部署落地）的模型集合，
        // afterFrame 每帧驱动，结束时强制复位（见 updateScaleFx）。
        this.scaleFx = new Set();
        this.spells = new Map();
        this.pickupElements = new Map();
        // 波次/首领登场横幅（cut-in）：当前节点与摘除定时器，一场一张。
        this.cutinBanner = null;
        this.floaters = [];
        this.visualEvents = [];
        this.visualEventSerial = 0;
        this.visualEventCursor = 0;
        this.heldIds = new Set();
        // 每帧重算的「哪几路有敌人」标志。行数固定且很少，用布尔数组
        // 比 Set 少一次哈希，也省掉每帧 clear()。
        this.threatenedRows = [];
        this.throttle = new Map();
        this.selected = null;
        this.recallMode = false;
        this.ready = false;
        this.disposed = false;
        this.loading = false;
        this.visualTime = 0;
        this.lastHud = -1;
        this._lastStatus = -1;
        this.lastTarget = null;
        this.touchTarget = null;
        this.preview = null;
        // 每帧热路径的暂存对象：configureIdle 的选项（IdleMotion.configure
        // 只读字段不保存引用）与悬浮投影的向量，避免 60Hz 分配。
        this._idleOptions = { enabled: false, relaxed: false };
        this._overlayPoint = null;
        this._floaterPoint = null;
        this._projectilePoint = null;
        this._previewSig = null;
    }

    unitData(type) { return this.catalogue.units.find(row => row.id === type); }

    async load() {
        const stage = this.stage;
        stage.selection.visible = false;
        stage.grid.visible = true;
        stage.renderer.domElement.setAttribute("aria-label", "布阵战场。选择卡牌后点空格部署，或使用键盘方向键和回车。");
        stage.battleTick = dt => this.tick(dt);
        stage.afterBattleFrame = dt => this.afterFrame(dt);
        stage.afterRender = () => this.projectOverlay();
        this.desk = stage.props.find(prop => prop.name === "desk");
        this.lantern = stage.props.find(prop => prop.name === "lantern");
        this.book = await stage.loadProp(stage.assets.native.furniture.goods_1083, "producer-book", .32);
        this.book.group.visible = false;
        const tasks = [];
        for (const type of this.battle.deck) {
            if (type.startsWith("U")) {
                const count = type === "U01" ? 2 : 1;
                for (let i = 0; i < count; i++) { tasks.push(() => this.createUnit(type)); }
            }
        }
        for (const [type, count] of this.enemyNeeds()) {
            for (let i = 0; i < count; i++) { tasks.push(() => this.createEnemy(type)); }
        }
        let cursor = 0;
        let complete = 0;
        const workers = Array.from({ length: 4 }, async () => {
            while (cursor < tasks.length && !this.disposed) {
                const task = tasks[cursor++];
                await task();
                complete++;
                this.options.onProgress?.(.12 + complete / tasks.length * .65, `准备原生模型 ${complete} / ${tasks.length}`);
            }
        });
        const results = await Promise.allSettled(workers);
        const failure = results.find(result => result.status === "rejected");
        if (failure) { throw failure.reason; }
        if (this.disposed) { return; }
        this.options.onProgress?.(.8, "准备原生招式特效");
        await stage.effects.prepare([IMPACT, BIRTH, "ef_btl_common_dead", "ef_btl_barrier_00", ...STATUS_EFFECTS, ...ELEMENT_IMPACT], 6);
        if ([...this.battle.deck].some(type => UNIT_RULES[type].kind === "burst" || UNIT_RULES[type].kind === "lobber")) { await stage.items.prepare(); }
        if (this.battle.deck.has("F10")) { await stage.effects.prepare([BURST], 10); }
        if (this.battle.deck.has("F12")) { await stage.effects.prepare([ELEMENT_BURST[1], "ef_btl_stun_occur"], 10); }
        for (const type of this.battle.deck) { await this.prepareUnitEffects(type, type === "U01" ? 5 : 3); }
        // Pre-render the range preview once so the first placement doesn't
        // stall the main thread on a fresh shader; the user sees the grid
        // only when pointing at a cell.
        this.range.show(UNIT_RULES[[...this.battle.deck][0] || "U01"], 0, 0, this.level);
        stage.render();
        this.range.clear();
        await stage.effects.prepare(this.enemyEffects(), 3);
        if (this.battle.terrain?.tiles.some(tile => tile.type === "garden")) {
            await stage.effects.prepare(["ef_btl_recover_00"], 6);
        }
        this.options.onProgress?.(1, "原生模型与招式已就绪");
        this.markBoard();
        this.terrainView = new TerrainView(this);
        this.ready = true;
        stage.startLoop();
        stage.render();
        this.notify();
    }

    // Models each enemy type needs at once: scheduled guests per type, plus
    // summons. Endless mode tops pools up as waves are planned.
    enemyNeeds() {
        const counts = new Map();
        if (this.level.endless) {
            for (const spawn of this.battle.spawns) { counts.set(spawn.type, Math.min(4, (counts.get(spawn.type) || 0) + 1)); }
        } else {
            for (const spawn of this.level.spawns) { counts.set(spawn.type, (counts.get(spawn.type) || 0) + 1); }
        }
        for (const [type, extra] of Object.entries(this.level.extraModels || {})) { counts.set(type, (counts.get(type) || 0) + extra); }
        return counts;
    }

    enemyEffects() {
        const names = new Set();
        const types = this.level.endless ? Object.keys(ENEMY_RULES) : [...this.enemyNeeds().keys()];
        for (const type of types) {
            if (ENEMY_RULES[type].ranged) { names.add(ENEMY_SHOT); }
            if (ENEMY_RULES[type].healer || ENEMY_RULES[type].revive) { names.add("ef_btl_recover_00"); names.add("ef_btl_recover_01"); }
            // バトルクライ用 buff_ring、クッマッマー低吼用 debuff_line。
            if (ENEMY_RULES[type].battleCry) { names.add("ef_btl_buff_ring"); names.add("ef_btl_buff_line"); }
            if (ENEMY_RULES[type].roar) { names.add("ef_btl_debuff_line"); }
        }
        return [...names];
    }

    // 从对象池取一个角色模型；池空就先补建。三处取模型的地方
    // （持卡 ghost、部署、续局复原）共用这一个入口。
    async takeUnitModel(type) {
        if (this.warming.has(type)) { await this.warming.get(type); }
        if (!this.unitPools.get(type)?.length) { await this.createUnit(type); }
        if (this.disposed) { return null; }
        return this.unitPools.get(type).pop() || null;
    }

    async createUnit(type) {
        const unit = this.unitData(type);
        if (!unit) { throw new Error(`未绑定角色卡：${type}`); }
        const model = await NativeModel.player(this.stage.assets, unit);
        try {
            if (this.disposed || this.options.isCurrent && !this.options.isCurrent()) throw new Error("本次素材准备已取消");
            if (UNIT_RULES[type].kind === "lobber") model.trailTexture = await this.stage.items.prepareTrail(unit.elementId);
        } catch (error) { model.dispose(); throw error; }
        if (this.disposed || unit.appearance !== this.unitData(type)?.appearance) {
            model.dispose(); return null;
        }
        this.allModels.add(model);
        if (!this.unitPools.has(type)) this.unitPools.set(type, []);
        this.unitPools.get(type).push(model);
        return model;
    }

    returnUnitModel(type, model) {
        const pool = this.unitPools.get(type) || [];
        if (this.disposed || !this.battle.deck.has(type) || pool.length >= 2
            || model.unit.appearance !== this.unitData(type)?.appearance) {
            model.dispose(); this.allModels.delete(model); return;
        }
        pool.push(model); this.unitPools.set(type, pool);
    }

    trimUnitPools() {
        for (const [type, pool] of this.unitPools) {
            if (this.battle.deck.has(type)) continue;
            for (const model of pool) { model.dispose(); this.allModels.delete(model); }
            this.unitPools.delete(type);
        }
    }

    async evolve(type, options = {}) {
        if (this.loading || this.disposed || !this.ready) return { ok: false, reason: '战场仍在准备中' };
        const quote = this.battle.evolutionQuote(type);
        if (!quote.ok) return quote;
        this.loading = true; this.cancelPlacement(); this.setPaused('evolution-load', true);
        const prepared = [], mounted = [];
        let committed = false, hasForm = false;
        const load = evolutionLoad(options); this.evolutionLoad = load;
        try {
            load.report('正在准备进化光效…');
            await load.wait(this.stage.effects.prepare([BIRTH, 'ef_btl_buff_line'], 3));
            const source = this.unitData(type); hasForm = !!source.forms?.evolved;
            const card = withCardForm(source, hasForm ? 'evolved' : 'base');
            const units = [...this.battle.units.values()].filter(unit => unit.type === type);
            for (const [index, unit] of (hasForm ? units : []).entries()) {
                const label = `正在准备进化模型 ${index + 1}/${units.length}`;
                load.report(`${label}…`);
                const model = await load.wait(NativeModel.player(this.stage.assets, card, {
                    onProgress: value => {
                        if (this.evolutionLoad !== load) return;
                        try { load.report(value === null ? `${label} · 整理动作与材质…` : `${label} · ${Math.round(value * 100)}%`); }
                        catch { /* A cancelled download may still populate the shared cache. */ }
                    }
                }), model => model.dispose());
                prepared.push(model);
                load.check();
                if (UNIT_RULES[type].kind === 'lobber') model.trailTexture = await load.wait(this.stage.items.prepareTrail(card.elementId));
                if (unit.gear) {
                    const weapon = UNIT_RULES[unit.gear]?.weapon;
                    if (weapon) {
                        load.report(`正在保留装备 ${index + 1}/${units.length}…`);
                        await load.wait(model.actor.equip({ resourceIdR: weapon.resourceIdR ?? weapon.resourceIdL }));
                    }
                }
            }
            load.check();
            if (this.disposed || this.options.isCurrent && !this.options.isCurrent()) {
                return { ok: false, reason: '本次巡守已经结束，应援未扣除' };
            }
            // Mount every replacement while paused, keeping the old models intact.
            // If a label, shadow or placement fails, finally restores the old mapping.
            for (const [index, unit] of (hasForm ? units : []).entries()) {
                const model = prepared[index], old = this.models.get(unit.id);
                mounted.push({ id: unit.id, old, model });
                this.addModel(unit.id, model, unit.row, unit.col);
            }
            const result = this.battle.evolve(type);
            if (!result.ok) return result;
            committed = true;
            this.catalogue.units = this.catalogue.units.map(unit => unit.id === type ? card : unit);
            this.planCache?.delete(type);
            for (const model of prepared) this.allModels.add(model);
            prepared.length = 0;
            if (hasForm) {
                for (const model of this.unitPools.get(type) || []) { model.dispose(); this.allModels.delete(model); }
                this.unitPools.set(type, []);
                this.warming.delete(type);
            }
            for (const { old } of mounted) {
                if (old) {
                    old.label?.remove(); old.shadow?.removeFromParent(); this.clearScaleFx(old, false);
                    this.stage.players = this.stage.players.filter(row => row !== old);
                    old.dispose(); this.allModels.delete(old);
                }
            }
            for (const unit of units) {
                const model = this.models.get(unit.id);
                if (!model) continue;
                try {
                    this.emit(BIRTH, model.group.position.clone(), 1.2);
                    this.emit('ef_btl_buff_line', model.group.position.clone(), 1.1);
                    this.floater(model, hasForm ? '进化 · 新的守望' : '强化 · 能力提升', 'heal'); model.play('battle_in', false);
                } catch (error) { console.warn('Evolution celebration:', error); }
            }
            this.options.audio.se('chime', { volume: .4 });
            this.warm(type); this.notify();
            return { ok: true, appearanceChanged: hasForm };
        } catch (error) {
            if (!['AbortError', 'TimeoutError'].includes(error.name)) console.warn('Evolution preparation:', error);
            // A presentation failure after payment cannot undo the simulation's
            // committed growth. The campaign must still synchronize its card bank.
            if (committed) return { ok: true, appearanceChanged: hasForm };
            return { ok: false, reason: error.name === 'AbortError' || error.name === 'TimeoutError'
                ? error.message : '新形态准备失败，应援未扣除。请重试，或返回战场继续巡守。' };
        } finally {
            load.cancel(); load.finish();
            if (this.evolutionLoad === load) this.evolutionLoad = null;
            if (!committed) for (const { id, old, model } of mounted) {
                model.label?.remove(); model.shadow?.removeFromParent(); this.clearScaleFx(model, false);
                this.stage.players = this.stage.players.filter(row => row !== model);
                if (old) this.models.set(id, old); else this.models.delete(id);
            }
            for (const model of prepared) model?.dispose();
            this.loading = false;
            if (!this.disposed) this.setPaused('evolution-load', false);
        }
    }

    async createEnemy(type) {
        const spec = ENEMY_RULES[type];
        const model = await NativeModel.enemy(this.stage.assets, spec);
        if (this.disposed || this.options.isCurrent && !this.options.isCurrent()) {
            model.dispose(); throw new Error("本次素材准备已取消");
        }
        model.gaitRate = spec.speed * 1.3 / Math.max(.01, model.motion.speed || .2);
        this.allModels.add(model);
        if (!this.enemyPools.has(type)) { this.enemyPools.set(type, []); }
        this.enemyPools.get(type).push(model);
        return model;
    }

    // Everything a card can show, prepared before it is placed: the class
    // attack, the original skill its special draws on, and status visuals.
    plans(type) {
        const unit = this.unitData(type);
        const rule = UNIT_RULES[type];
        const attack = this.stage.effects.actionPlan(unit, "attack");
        let skill = null;
        if (rule.special || ["guard", "healer", "shielder", "beacon"].includes(rule.kind)) {
            try { skill = this.stage.effects.actionPlan(unit, "skill"); } catch { skill = null; }
        }
        return { unit, rule, attack, skill };
    }

    async prepareUnitEffects(type, copies) {
        if (!type.startsWith("U")) { return; }
        const { unit, rule, attack, skill } = this.plans(type);
        const names = attack.events.map(event => event.effect);
        if (skill) { names.push(...skill.events.map(event => event.effect)); }
        if ((unit.classId === 3 || unit.classId === 4) && ["shooter", "lobber"].includes(rule.kind)) { names.push(ENEMY_SHOT); }
        if (rule.splash || rule.onHit?.splash || rule.special?.type === "wave") { names.push(ELEMENT_BURST[unit.elementId]); }
        if (["healer", "guard"].includes(rule.kind) || rule.selfHeal) { names.push("ef_btl_recover_00", "ef_btl_recover_01"); }
        if (["shielder", "beacon"].includes(rule.kind) || rule.barrier || rule.guardReduction) { names.push("ef_btl_buff_ring", "ef_btl_buff_line"); }
        if (rule.healShield || rule.barrier || rule.kind === "shielder") { names.push("ef_btl_barrier_00"); }
        // lastStand 免死与 killHaste 击杀提速都要恢复系特效。
        if (rule.lastStand || rule.hasteOnKill) { names.push("ef_btl_recover_00", "ef_btl_recover_01", "ef_btl_buff_line"); }
        await this.stage.effects.prepare(names, copies);
    }

    warm(type) {
        if (!type.startsWith("U") || !this.battle.deck.has(type) || this.warming.has(type) || this.disposed || (this.unitPools.get(type)?.length || 0) > 0) { return; }
        const pending = this.createUnit(type).catch(error => {
            if (!this.disposed) { this.options.onNotice?.(`备用模型准备未完成，下次部署时将重试：${error.message}`); }
        }).finally(() => { if (this.warming.get(type) === pending) this.warming.delete(type); this.trimUnitPools(); });
        this.warming.set(type, pending);
    }

    world(row, col, y = 0) {
        return new this.stage.THREE.Vector3((col + this.level.colOffset - 4) * 1.3, y,
            (row + this.level.rowOffset - (this.stage.rows - 1) / 2) * 2.1);
    }
    worldInto(target, row, col, y = 0) {
        return target.set((col + this.level.colOffset - 4) * 1.3, y,
            (row + this.level.rowOffset - (this.stage.rows - 1) / 2) * 2.1);
    }

    markBoard() {
        const THREE = this.stage.THREE;
        const points = [];
        for (let row = 0; row <= this.level.rows; row++) {
            const start = this.world(row - .5, -.5, .022);
            const end = this.world(row - .5, this.level.cols - .5, .022);
            points.push(...start.toArray(), ...end.toArray());
        }
        for (let col = 0; col <= this.level.cols; col++) {
            points.push(...this.world(-.5, col - .5, .022).toArray(),
                ...this.world(this.level.rows - .5, col - .5, .022).toArray());
        }
        this.stage.grid.visible = false;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
        const material = new THREE.LineBasicMaterial({ ...premultipliedBlend(THREE), color: 0xfff1bf, opacity: .42 });
        const lines = new THREE.LineSegments(geometry, material);
        lines.name = "deployment-board-grid";
        lines.renderOrder = 1500;
        // 格线只在持卡/召回时出现：presentation 契约断言「开局无卡时
        // 棋盘不可见」，这是既定行为，不改成常驻。
        lines.visible = false;
        material.opacity = 0;
        this.stage.environment.add(lines);
        this.board = { lines, peak: .42 };
        this.stage.field.scale.set(this.level.cols / 9, this.level.rows / 5, 1);
        this.stage.field.position.x = this.world(0, (this.level.cols - 1) / 2).x;
        this.stage.field.position.z = this.world((this.level.rows - 1) / 2, 0).z;
        // Gate badges sit left of column 0; enemies appear past the last column.
        this.stage.frame = { xMin: this.world(0, -1.3).x, xMax: this.world(0, this.level.cols + .95).x,
            zMin: this.world(-.5, 0).z, zMax: this.world(this.level.rows - .5, 0).z, headroom: 1.25, padBottom: .12 };
        this.stage.resize();
    }

    select(type) {
        // Gear is carried alongside the roster, not part of battle.deck.
        if (!this.battle.deck.has(type) && UNIT_RULES[type]?.kind !== "gear") { return; }
        if (this.selected === type && !this.recallMode) { this.cancelPlacement(); return; }
        this.clearPreview();
        this.selected = type;
        this.recallMode = false;
        this.syncBoard();
        this.holdGhost(type);
        this.options.onNotice?.(UNIT_RULES[type].help);
        this.notify();
    }

    setRecall(enabled) {
        this.clearPreview();
        this.recallMode = enabled;
        if (enabled) { this.selected = null; this.releaseGhost(); }
        this.syncBoard();
        this.options.onNotice?.(enabled
            ? this.battle.phase === "setup" ? "点选已部署对象，准备阶段召回会退还全部费用。" : "点选要召回的对象。开战后不退还费用。"
            : "选择一张卡，再点空格部署。");
        this.notify();
    }

    clearPreview() {
        if (!this.lastTarget && !this.touchTarget && !this.preview) { return; }
        this.lastTarget = null; this.touchTarget = null; this.preview = null;
        this._previewSig = null;
        this.range?.clear();
        if (this.stage) { this.stage.selection.visible = false; this.stage.requestRender(); }
    }

    // The board lines belong to the act of placing: a held card or the recall
    // tool, including a touch placement awaiting confirmation. Placing,
    // recalling or cancelling puts the card back and the lines fade out.
    boardWanted() {
        return this.ready && (!!this.selected || this.recallMode) && ["setup", "running"].includes(this.battle.phase)
            && [...this.battle.pauses].every(reason => LOADING_PAUSES.has(reason));
    }

    syncBoard(dt = 0) {
        if (!this.board) { return; }
        const { lines, peak } = this.board;
        const target = this.boardWanted() ? peak : 0;
        const opacity = lines.material.opacity;
        // Frames stop while paused, so a fade could never finish there.
        lines.material.opacity = this.options.audio.settings.reducedMotion || OS_REDUCED || this.options.manualClock || this.battle.pauses.size ? target
            : opacity < target ? Math.min(target, opacity + dt * peak / .14) : Math.max(target, opacity - dt * peak / .22);
        lines.visible = lines.material.opacity > 0;
    }

    cancelPlacement() {
        this.clearPreview(); this.recallMode = false; this.selected = null;
        this.releaseGhost();
        this.syncBoard();
        this.options.onNotice?.("已取消部署。选择卡牌可以重新预览。");
        this.notify();
    }

    // The card in hand is the very model that will be planted: it rides the
    // pointer, and deploying hands it to the field instead of loading another.
    async holdGhost(type) {
        this.releaseGhost();
        const token = Symbol(type);
        this.ghostToken = token;
        let model;
        if (type === "F13") {
            const scare = new Scarecrow(this); await scare.load(this); model = scare; this.allModels.add(model);
        } else if (UNIT_RULES[type].kind === "producer") {
            model = new Facility(this, type); this.allModels.add(model);
        } else if (UNIT_RULES[type].kind === "burst") {
            if (!this.stage.items.template) { return; }
            const item = await this.stage.items.bottle(.8);
            model = { kind: "item", item, group: item.group };
        } else if (UNIT_RULES[type].kind === "gear") {
            // 装备卡是对已部署单位使用的，不在场上种植——随光标的 ghost 让它看起来像悬浮卡牌。
            // 这里只放一个透明占位，让 moveGhost 有目标可移，但不创建模型。
            const placeholder = new this.stage.THREE.Group();
            placeholder.name = `ghost-gear-${type}`;
            model = { kind: "ghost-gear", group: placeholder };
        } else {
            try { model = await this.takeUnitModel(type); }
            catch (error) { if (!this.disposed) { this.options.onError?.(error); } return; }
            if (this.disposed || this.ghostToken !== token) { return; }
            if (!model) { return; }
            model.retiring = false;
            model.configureIdle?.({ enabled: false });
            if (model.action !== "idle") { model.play("idle"); }
        }
        if (this.ghostToken !== token || this.disposed) {
            this.returnGhostModel(type, model); return;
        }
        this.ghost = { type, model };
        model.group.visible = false;
        this.stage.scene.add(model.group);
        if (this.ghostPoint) { this.moveGhost(this.ghostPoint); }
        else if (this.lastTarget) { this.moveGhost(this.world(this.lastTarget.row, this.lastTarget.col)); }
    }

    returnGhostModel(type, model) {
        model.group.removeFromParent();
        model.group.visible = true;
        if (model.kind === "facility") { model.dispose(); this.allModels.delete(model); }
        else if (model.kind === "item") { this.stage.items.release(model.item); }
        else if (model.kind === "player") { this.returnUnitModel(type, model); }
    }

    releaseGhost() {
        this.ghostToken = null;
        if (!this.ghost) { return; }
        const { type, model } = this.ghost;
        this.ghost = null;
        this.returnGhostModel(type, model);
    }

    takeGhost(type) {
        if (this.ghost?.type !== type) { return null; }
        const { model } = this.ghost;
        this.ghost = null; this.ghostToken = null;
        model.group.visible = true;
        if (model.kind === "item") { this.stage.items.release(model.item); return null; }
        model.group.removeFromParent();
        return model;
    }

    moveGhost(point) {
        const ghost = this.ghost;
        if (!ghost) { return; }
        if (!point) { ghost.model.group.visible = false; ghost.lastCell = null; this.stage.requestRender(); return; }
        const rows = this.stage.rows;
        const row = point.z / 2.1 + (rows - 1) / 2;
        const col = point.x / 1.3 + 4;
        // 悬停/持有期间 afterFrame 每帧都会带着同一个 ghostPoint 进来：
        // 网格落位只在跨格时重算，浮动起伏只改 position.y。
        const last = ghost.lastCell;
        if (!last || last.row !== row || last.col !== col) {
            ghost.lastCell = { row, col };
            if (ghost.model.place) { ghost.model.place(row, col, rows); }
        }
        const lift = .16 + (this.options.audio.settings.reducedMotion || OS_REDUCED ? 0 : Math.sin(this.visualTime * 5) * .04);
        ghost.model.group.position.set(point.x, lift + (ghost.model.kind === "item" ? .45 : 0), point.z);
        ghost.model.group.visible = true;
    }

    // Touch drag from the card bank. Coordinates are client pixels.
    dragTo(x, y) {
        if (x === null) { this.ghostPoint = null; this.moveGhost(null); this.clearPreview(); this.notify(); return; }
        const point = this.stage.groundAt(x, y);
        this.ghostPoint = point;
        this.moveGhost(point);
        const cell = point && this.stage.cellOf(point);
        if (cell) { this.pointCell(cell.row - this.level.rowOffset, cell.col - this.level.colOffset); }
        else { this.clearPreview(); this.notify(); }
    }

    dropAt(x, y) {
        const point = this.stage.groundAt(x, y);
        const cell = point && this.stage.cellOf(point);
        this.ghostPoint = null;
        if (!cell) { this.moveGhost(null); this.clearPreview(); this.notify(); return null; }
        return this.deployCell(cell.row - this.level.rowOffset, cell.col - this.level.colOffset);
    }

    hover(cell, point = null) {
        if (!this.ready || this.loading || this.touchTarget || this.battle.pauses.size) { return; }
        this.ghostPoint = point;
        this.moveGhost(point);
        if (!cell) {
            // 指针在盘外移动是最频繁的路径：只有真的有预览要撤时才
            // 触发 notify（它会深拷贝整场状态给 HUD）。
            if (this.lastTarget || this.preview || this.touchTarget) { this.clearPreview(); this.notify(); }
            return;
        }
        this.pointCell(cell.row - this.level.rowOffset, cell.col - this.level.colOffset);
    }

    pointCell(row, col) {
        if (!this.ready || (!this.selected && !this.recallMode)
            || row < 0 || row >= this.level.rows || col < 0 || col >= this.level.cols
            || !["setup", "running"].includes(this.battle.phase)) {
            if (this.lastTarget || this.preview || this.touchTarget) { this.clearPreview(); this.notify(); }
            return null;
        }
        // 高分鼠标一次划过会触发成串的 pointermove：同一格、同一张卡、
        // 同一资源/冷却状态下结果不变，直接复用上次预览，跳过 canDeploy、
        // 射程重建、notify（快照）与渲染请求。
        const sig = `${this.selected || ""}|${this.recallMode}|${row}:${col}|${this.battle.phase}`
            + `|${this.battle.resource}|${this.battle.pauses.size}`
            + `|${Math.ceil(Math.max(0, (this.selected && this.battle.readyAt.get(this.selected) || 0) - this.battle.time))}`;
        if (this.preview && this._previewSig === sig && this.lastTarget?.row === row && this.lastTarget?.col === col) {
            return this.preview;
        }
        this._previewSig = sig;
        this.lastTarget = { row, col };
        this.stage.selection.visible = true;
        this.stage.selection.position.copy(this.world(row, col, .027));
        const check = this.recallMode ? { ok: this.battle.occupancy.has(`${row}:${col}`), reason: "这里没有可召回的对象" }
            : this.battle.canDeploy(this.selected, row, col);
        const area = this.recallMode ? null : this.range.show(UNIT_RULES[this.selected], row, col, this.level);
        if (this.recallMode) { this.range.clear(); }
        const tile = this.battle.terrainCells[row * this.level.cols + col];
        const terrain = TERRAIN_RULES[tile?.type];
        this.preview = { row, col, valid: check.ok, reason: check.ok ? "" : check.reason,
            kind: area?.kind || "recall", text: (area?.text || "召回此格的同伴或设施")
                + (terrain ? `。${terrain.name}：${terrain.description}` : ""), cells: area?.cells || [] };
        this.stage.selection.material.color.set(check.ok ? 0xffec89 : 0xd48080);
        if (!this.ghostPoint) { this.moveGhost(this.world(row, col)); }
        this.notify(); this.stage.requestRender();
        return this.preview;
    }

    confirmPlacement() {
        const target = this.touchTarget;
        if (!target || this.loading) { return; }
        return this.deployCell(target.row, target.col);
    }

    async input(displayRow, displayCol, pointerType = "mouse") {
        const row = displayRow - this.level.rowOffset;
        const col = displayCol - this.level.colOffset;
        if (row < 0 || row >= this.level.rows || col < 0 || col >= this.level.cols) {
            this.clearPreview(); this.notify();
            this.options.onNotice?.("这里不在本关的布阵区域内。"); return;
        }
        if (!this.selected && !this.recallMode) { this.options.onNotice?.("请先选择一张卡牌。"); return; }
        if (pointerType === "touch") {
            if (this.touchTarget?.row === row && this.touchTarget?.col === col) { return this.confirmPlacement(); }
            this.touchTarget = { row, col };
            const preview = this.pointCell(row, col);
            this.options.onNotice?.(!preview?.valid ? preview?.reason || "这里无法部署"
                : this.recallMode ? "已选中要召回的对象。再次点同一格或按确认召回。" : "已显示范围。再次点同一格或按确认部署。");
            return;
        }
        return this.deployCell(row, col);
    }

    async deployCell(row, col) {
        if (!this.ready || this.disposed || this.loading) { return { ok: false, reason: "素材准备中" }; }
        if (!this.selected && !this.recallMode) {
            this.options.onNotice?.("请先选择一张卡牌。");
            return { ok: false, reason: "请先选择一张卡牌。" };
        }
        this.pointCell(row, col);
        if (this.recallMode) {
            const refunded = this.battle.phase === "setup";
            const result = this.battle.recall(row, col);
            if (!result.ok) { this.options.onNotice?.(result.reason); }
            else {
                this.clearPreview();
                this.recallMode = false;
                this.syncBoard();
                this.options.audio.se?.("shovel", { volume: 0.6 });
                this.options.onNotice?.(refunded ? "已召回，费用全额退还。" : "已召回。开战后召回不退还费用。");
            }
            this.consumeEvents(); this.notify();
            return result;
        }
        const type = this.selected;
        const check = this.battle.canDeploy(type, row, col);
        const rule = UNIT_RULES[type];
        if (!check.ok) { this.options.onNotice?.(check.reason); return check; }
        this.loading = true;
        this.setPaused("deploy-load", true);
        let model;
        try {
            const held = this.takeGhost(type);
            if (type === "F13") {
                const scare = held || new Scarecrow(this);
                if (!held) { await scare.load(this); }
                model = scare; this.allModels.add(model);
            } else if (rule.kind === "producer") {
                model = held || new Facility(this, type);
                this.allModels.add(model);
            } else if (type.startsWith("U")) {
                if (held) { model = held; }
                else { model = await this.takeUnitModel(type); }
                const active = [...this.battle.units.values()].filter(unit => unit.type === type).length;
                await this.prepareUnitEffects(type, active + 3);
            }
            if (this.disposed) { return { ok: false }; }
            this.setPaused("deploy-load", false);
            const result = this.battle.deploy(type, row, col);
            if (!result.ok) {
                if (model?.kind === "facility") { model.dispose(); this.allModels.delete(model); }
                else if (model) { this.returnUnitModel(type, model); }
                this.options.onNotice?.(result.reason);
                if (this.selected === type) { this.holdGhost(type); }
                return result;
            }
            if (model) { this.addModel(result.id, model, row, col); }
            this.clearPreview();
            this.selected = null;
            this.syncBoard();
            this.options.onNotice?.(`${UNIT_RULES[type].name}已部署在第${row + 1}路第${col + 1}格。`);
            this.consumeEvents();
            this.warm(type);
            this.notify();
            return result;
        } catch (error) {
            if (model && !this.models.has(model.entityId)) {
                if (model.kind === "facility") { model.dispose(); this.allModels.delete(model); }
                else { this.returnUnitModel(type, model); }
            }
            if (!this.disposed) { this.options.onError?.(error); }
            return { ok: false, reason: error.message };
        } finally {
            this.loading = false;
            if (!this.disposed) { this.setPaused("deploy-load", false); this.notify(); }
        }
    }

    addModel(id, model, row, col) {
        model.entityId = id;
        model.retiring = false;
        // 出场前强制复位外层缩放：回池模型不能带着击杀渐缩/受击压扁的
        // 变形体型再出场（授权缩放/镜像在内层 scaled 组，外层恒为 1）。
        model.group.scale.set(1, 1, 1);
        this.clearScaleFx(model, false);
        model.place(row + this.level.rowOffset, col + this.level.colOffset, this.stage.rows);
        if (model.kind !== "facility") { model.play("idle"); }
        this.stage.scene.add(model.group);
        this.stage.makeShadow(model);
        (model.kind === "enemy" ? this.stage.enemies : this.stage.players).push(model);
        this.models.set(id, model);
        this.makeStatus(model);
    }

    makeStatus(model) {
        const button = document.createElement("button");
        button.className = `battle-unit-status ${model.kind}`;
        button.dataset.entity = model.entityId;
        const name = document.createElement("span"); name.className = "battle-unit-name";
        name.textContent = model.unit.name;
        const badges = document.createElement("span"); badges.className = "status-badges";
        const track = document.createElement("span"); track.className = "life-track";
        const fill = document.createElement("span"); fill.className = "life-fill"; track.append(fill);
        const shield = document.createElement("span"); shield.className = "shield-fill"; shield.hidden = true;
        const cycle = document.createElement("span"); cycle.className = "skill-cycle"; cycle.hidden = true;
        const text = document.createElement("span"); text.className = "sr-only";
        button.append(name, badges, track, shield, cycle, text);
        button.addEventListener("click", event => {
            event.stopPropagation();
            const unit = this.battle.units.get(model.entityId) || this.battle.enemies.get(model.entityId);
            if (!unit) { return; }
            // While a card is held, a left click anywhere on the field means
            // "plant here" — the status label must not swallow it into an
            // inspect dialog. `deployCell` still reports why a cell refuses.
            if (this.selected || this.recallMode) {
                this.deployCell(unit.row, unit.col);
                return;
            }
            this.options.onInspect?.(unit, model.kind);
        });
        this.options.labels.append(button);
        model.label = button;
        model.labelAnchor = "head";
        model.hpFill = fill;
        model.shieldFill = shield;
        model.skillCycle = cycle;
        model.badges = badges;
        model.hpText = text;
        model.statusKey = null;
        // 徽章容器是新建的，旧池里的节点已经随旧标签一起被丢弃。
        model.badgePool = null;
        // 新标签元素没有旧元素的位置缓存（模型可能从对象池复用），
        // 强制下一次 renderModel 重新写入。
        model.labelX = undefined; model.labelY = undefined;
    }

    updateStatus(model) {
        const entity = this.battle.units.get(model.entityId) || this.battle.enemies.get(model.entityId);
        if (!entity || !model.label) { return; }
        const time = this.battle.time;
        const ratio = Math.max(0, Math.min(1, entity.hp / entity.maxHp));
        const guard = model.kind === "enemy" ? entity.armor : entity.shield + (entity.barrierHits > 0 ? 1 : 0);
        const guardMax = model.kind === "enemy" ? entity.maxArmor : Math.max(entity.maxShield || 0, entity.barrierHits > 0 ? 1 : 0);
        const statuses = model.statuses || (model.statuses = []);
        statuses.length = 0;
        if (model.kind === "enemy") {
            for (const key of STATUS_KEYS) {
                if ((entity[`${key}Until`] || 0) > time) { statuses.push(key); }
            }
        }
        const hasted = model.kind !== "enemy" && entity.hasteUntil > time;
        const ruleKey = entity.type + ":" + entity.gear;
        if (model.cycleRuleKey !== ruleKey) {
            model.cycleRuleKey = ruleKey;
            const rule = model.kind !== "enemy" && this.battle.unitRule(entity);
            model.cycleEvery = rule && (rule.gearSkill?.every || rule.special?.every);
        }
        const every = model.cycleEvery;
        const count = every ? entity.attacks % every : 0;
        const key = `${Math.round(ratio * 200)}:${Math.round(guard || 0)}:${statuses.join()}:${hasted}:${count}:${every}`;
        if (model.statusKey === key) { return; }
        model.statusKey = key;
        model.hpFill.style.transform = `scaleX(${ratio})`;
        model.label.classList.toggle("critical", ratio <= .25);
        model.label.classList.toggle("shown", !!every || ratio < .999 || statuses.length > 0 || model.kind === "enemy" && entity.maxArmor > 0 && guard < entity.maxArmor);
        model.skillCycle.hidden = !every;
        if (every) {
            model.skillCycle.textContent = count === every - 1 ? "✦ 下击强化" : `✦ ${count} / ${every}`;
            model.skillCycle.classList.toggle("ready", count === every - 1);
            model.skillCycle.style.setProperty("--cycle", `${count / every * 100}%`);
        }
        model.shieldFill.hidden = !(guard > 0);
        model.shieldFill.classList.toggle("armor", model.kind === "enemy");
        if (guard > 0) { model.shieldFill.style.transform = `scaleX(${Math.min(1, guard / Math.max(1, guardMax))})`; }
        this.badgeNodes(model, statuses, hasted);
        const states = statuses.map(status => STATUS_BADGES[status][0]).join("、");
        const text = `${model.unit.name}，第${entity.row + 1}路，生命${Math.ceil(entity.hp)} / ${entity.maxHp}${guard > 0 ? `，${model.kind === "enemy" ? "护甲" : "护盾"}${Math.ceil(guard)}` : ""}${states ? `，${states}` : ""}${ratio <= .25 ? "，危急" : ""}${every ? `，${count === every - 1 ? "下击强化" : `强化进度${count}/${every}`}` : ""}`;
        model.label.setAttribute("aria-label", text);
        model.label.title = text;
        if (model.hpText.textContent !== text) { model.hpText.textContent = text; }
    }

    // 状态徽章按「每个模型自己的小池」复用：状态组合一变就换一批新
    // 节点，会让战斗最激烈的时候持续产生 DOM 垃圾。池子只增不减，
    // 长度上限就是状态种类数（5 种 + 加速）。
    badgeNodes(model, statuses, hasted) {
        const pool = model.badgePool || (model.badgePool = []);
        const wanted = statuses.map(status => status).concat(hasted ? ["haste"] : []);
        while (pool.length < wanted.length) {
            const node = document.createElement("i");
            model.badges.append(node);
            pool.push(node);
        }
        for (let i = 0; i < pool.length; i++) {
            const node = pool[i];
            if (i >= wanted.length) { node.hidden = true; continue; }
            const kind = wanted[i];
            const className = kind === "haste" ? "badge haste" : `badge ${kind}`;
            const label = kind === "haste" ? "»" : STATUS_BADGES[kind][1];
            if (node.hidden) { node.hidden = false; }
            if (node.className !== className) { node.className = className; }
            if (node.textContent !== label) { node.textContent = label; }
        }
    }

    consumeEvents() {
        for (const event of this.battle.drainEvents()) {
            this.present(event);
            this.options.onEvent?.(event);
        }
    }

    // One visual answer per simulation event; the simulation never waits on these.
    async present(event) {
        const model = this.models.get(event.id);
        switch (event.type) {
        case "spawned": this.spawnModel(event); break;
        case "pickup": {
            const button = document.createElement("button"); button.className = "resource-pickup";
            button.innerHTML = ICONS.crea; button.append(`+${event.amount}`); button.dataset.pickup = event.id;
            button.setAttribute("aria-label", `收取${event.amount}クリエ`);
            button.addEventListener("click", click => { click.stopPropagation(); this.battle.collect(event.id); this.consumeEvents(); this.notify(); });
            this.options.overlay.append(button);
            this.pickupElements.set(event.id, button);
            break;
        }
        case "collected":
            this.pickupElements.get(event.id)?.remove(); this.pickupElements.delete(event.id);
            // 收クリエ：原作 pickup 声。限流一次一声，多路同时收取不成串响。
            this.seOnce("collect", .12, "pickup", 0.5);
            break;
        case "deployed": if (model) {
            this.emit(BIRTH, model.group.position.clone(), .65);
            if (model.kind !== "facility") { this.options.audio.se?.("plant", { volume: 0.7 }); }
            // 部署落地：0.25s 自 0.6 格高度落下→压扁→回弹，触地那拍在
            // 落点补一圈尘环（updateScaleFx 里发）。reduced-motion 直接就位。
            this.startLanding(model);
        } break;
        case "gearApplied":
            if (model) {
                this.emit("ef_btl_recover_00", model.group.position.clone(), model.scale || .7);
                this.emit("ef_btl_recover_01", model.group.position.clone(), model.scale || .7);
                this.equipGear(model, event.gear);
                if (event.label) { this.floater(model, event.label, "gear"); }
                this.options.audio.se?.("gear", { volume: 0.6 });
            }
            break;
        case "unitAction": this.unitAction(event); break;
        case "enemyAttack": this.enemyAttack(event, model); break;
        // 原作「バトルクライ」：第一次望见同伴时嗥叫，周围来客提速。
        case "battleCry": this.battleCry(event, model); break;
        case "enemyRoar": this.enemyRoar(event, model); break;
        case "lastStand": this.lastStand(model); break;
        case "killHaste": this.killHaste(event); break;
        case "projectile": this.projectile(event); break;
        case "projectileRemoved": this.projectileRemoved(event); break;
        case "lob": this.lob(event); break;
        case "enemyHurt":
            if (model) {
                // 受击压扁：外层短动画，会心一档更狠（burn 高频跳字不抖）。
                if (event.source !== "burn") { this.startSquash(model, event.critical ? 1 : .7); }
                if (event.source !== "burn") { this.emit(this.impactFor(event.source), model.bodyPoint(), event.critical ? .9 : .6); }
                if (event.amount > 0) { this.floater(model, String(event.amount), event.critical ? "critical" : event.source === "burn" ? "burn" : "damage"); }
                else if (event.absorbed > 0) { this.floater(model, "护甲", "armor"); }
                // 战斗命中音：会心一击用 crit，普通伤害用 hit。burn 走 tick
                // 高频，只在会心时出声，其余交给视觉。10U 类单位出手很密，
                // hit 用 once() 限流防机枪化。
                if (event.critical) {
                    this.options.audio.se?.("crit", { volume: 0.55 });
                    // 会心定帧＋小幅震屏：定帧只做字段赋值（观察模式的桩
                    // stage 没有对应机制也无害），震屏走可选调用并限频，
                    // 弹幕会心不会把画面抖成筛子。减动效（应用内或 OS 级）
                    // 一律不定帧；震屏的开关由 stage.shake 自己判。
                    if (!(this.options.audio.settings.reducedMotion || OS_REDUCED)) { this.stage.hitStopFrames = 3; }
                    if (this.once("shake:crit", .3)) { this.stage.shake?.(.03, 15); }
                }
                else if (event.source !== "burn") { this.seOnce("enemy-hit", .09, "hit", 0.4); }
                // 灼烧持续伤害的原作表现：火元素全体伤害图按 tick 抖动，
                // 音效静默（灼烧的火声在点燃那一下，不在每跳）。
                if (event.source === "burn" && this.once(`burnfx:${event.id}`, .5)) {
                    this.emit(ELEMENT_IMPACT[0], model.bodyPoint(), .45);
                }
            }
            break;
        case "unitHurt":
            if (model) {
                if (event.protected && this.once(`protection:${event.id}`, 1)) {
                    this.emit("ef_btl_barrier_00", model.bodyPoint(), .5);
                    this.floater(model, "营地守护", "shield");
                }
                // 同伴被打：同样按攻击者（来客）属性取元素受击图。原作里
                // 来客各带属性，受击不应是一张白图。
                this.startSquash(model, .8);
                this.emit(this.impactFor(event.source), model.bodyPoint(), .6);
                if (model.action === "idle" && model.kind !== "facility") { model.play("damage", false); }
                if (event.kind === "thorns") { this.floater(model, `反伤 ${event.amount}`, "hurt"); }
                // 敌方攻击同伴：轻微 hit，音量压低避免双倍噪音（敌方攻击
                // 事件本身也会播 hit 类音效时以低音量区分主体）。
                this.seOnce(`hurt:${event.id}`, .25, "hit", 0.25);
            }
            break;
        case "terrainShift":
            this.options.onNotice?.(`${event.phase ? "月" : "日"}灯点亮：对应灯位的同伴行动间隔缩短 30%。`);
            for (const tile of this.battle.terrain.tiles.filter(tile => TERRAIN_RULES[tile.type].bank === event.phase).slice(0, 4)) {
                this.emit(BIRTH, this.world(tile.row, tile.col), .42);
            }
            break;
        case "terrainHealed":
            if (model && this.once(`terrain-heal:${event.id}`, 2.5)) {
                this.emit("ef_btl_recover_00", model.group.position.clone(), .45);
                this.floater(model, `花圃 +${event.amount}`, "heal");
            }
            break;
        case "healed":
            if (model) {
                const scale = model.scale || .6;
                this.emit("ef_btl_recover_00", model.group.position.clone(), scale);
                this.emit("ef_btl_recover_01", model.group.position.clone(), scale);
                this.floater(model, `+${event.amount}`, "heal");
            }
            break;
        case "shielded":
            if (model) { this.emit("ef_btl_barrier_00", model.bodyPoint(), .7, { facing: model.kind === "enemy" ? 1 : -1 }); this.floater(model, `护盾 ${event.shield}`, "shield"); this.seOnce(`shield:${event.id}`, .3, "guard", 0.4); }
            break;
        case "blocked":
            if (model && this.ready && this.once(`block:${event.id}`, .35)) { this.emit("ef_btl_barrier_00", model.bodyPoint(), .8, { facing: model.kind === "enemy" ? 1 : -1 }); this.floater(model, "格挡", "shield"); this.options.audio.se?.("guard", { volume: 0.5 }); }
            break;
        case "beaconPulse": this.beacon(event, model); break;
        case "status": this.status(event, model); break;
        case "armorBroken":
            if (model && this.once(`armor:${event.id}`, 1)) { this.emit("ef_btl_debuff_line", model.group.position.clone(), .7); this.floater(model, "碎甲", "armor"); }
            break;
        case "enemyHop":
            if (model) { model.hop = { start: this.visualTime, duration: .7, from: this.world(this.battle.enemies.get(event.id)?.row ?? 0, event.from).x }; }
            break;
        // 复起来客的首杀不走 retire（它会再起来），这里同样补一记小爆点，
        // 让「打倒了」有反馈。
        case "enemyDown": if (model) { model.walking = false; model.play("dead", false);
            this.emit("ef_btl_common_dead", model.bodyPoint(), .45);
            this.floater(model, "还会起来……", "armor"); } break;
        case "enemyRevived":
            if (model) {
                model.play("idle");
                this.emit("ef_btl_recover_00", model.group.position.clone(), .7);
                this.emit("ef_btl_recover_01", model.group.position.clone(), .7);
            }
            break;
        case "enemySpores":
            if (model) {
                model.play("skill_1", false);
                // 孢子飘散的原作恢复读法：每只被治的来客亮 recover 粒子。
                // 只有真治到人才出声（healed 空时不响）。
                for (const healed of event.healed.slice(0, 4)) {
                    const other = this.models.get(healed.id);
                    if (other) { this.emit("ef_btl_recover_00", other.group.position.clone(), .6); this.floater(other, `+${healed.amount}`, "enemy-heal"); }
                }
                if (event.healed.length) { this.seOnce(`spores:${event.id}`, 1, "magic", 0.3); }
            }
            break;
        case "summon":
            if (model) {
                model.play("skill_1", false);
                // 召唤的原作读法：施法者脚下亮 buff_ring（原作增益环），
                // 手下从光里冒出来。比一条通知直观。
                this.emit("ef_btl_buff_ring", model.group.position.clone(), 1.1);
                this.options.audio.se?.("magic", { volume: 0.4 });
                this.options.onNotice?.(`${ENEMY_RULES[this.battle.enemies.get(event.id)?.type || "E13"].name}召唤了手下！`);
            }
            break;
        case "unitRemoved": case "enemyRemoved": this.retire(event.id, event.reason); break;
        case "gate":
            this.emit("ef_btl_barrier_00", this.world(event.row, -.4), 1.2);
            this.options.audio.se?.("gate", { volume: 0.8 });
            this.options.onNotice?.(`第${event.row + 1}路的紧急结界已消耗。下一次突破将失守。`);
            break;
        case "warning":
            this.options.onWarning?.(event);
            // 来客预告：一声短促的号角感提示（原作战前注意的听感），
            // 同一时刻多路预警只响一次。
            this.seOnce("warning", 2.5, "chime", 0.35);
            // 波次登场横幅：warning 逐 spawn 发且 payload 不带修饰词，
            // 用 once() 按波去重（同刻多路预警只出一张横幅）；修饰词从
            // sim 的 waveBounds 取——它只在 endless 局上初始化，关卡波
            // 用可选链兜底，只报波数。
            if (this.once(`cutin:wave:${event.wave}`, 2)) {
                const label = this.battle.waveBounds?.get(event.wave)?.modifier?.label;
                this.showCutin("wave", "来客预告", label ? `第${event.wave}波·${label}来袭` : `第${event.wave}波来袭`);
            }
            if (this.level.endless) { this.ensureEnemies(); }
            break;
        case "restockEarned":
            this.options.onNotice?.(
                `第${event.wave}波守完，获得一次换卡机会（打开「换卡」按钮使用）。`);
            // 城镇素材：掉落走 onRestock 落库存档，奖励文案随后补上。
            this.options.onRestock?.(event);
            break;
        case "waveCleared": this.options.onNotice?.(
            event.modifier
                ? `第${event.wave}波·${event.modifier === "boss" ? "BOSS" : event.modifier === "elite" ? "精英" : event.modifier === "rush" ? "急袭" : "群袭"}已守完，应援 +${event.bonus || 0}。`
                : `第${event.wave}波来客已全部击退。`); break;
        case "burst": {
            const item = this.spells.get(event.id);
            if (item) { this.stage.items.release(item); this.spells.delete(event.id); }
            // 原作元素图：F10 爆破是火系 dmg_all_fire；F12 冻结走水图
            // （原作冰属水的视觉家族），冻结再补麻痹星光。轰鸣声对
            // 冻结改成更「脆」的水爆。
            const art = event.freeze ? ELEMENT_BURST[1] : BURST;
            this.options.audio.se?.(event.freeze ? "shoot_water" : "gate", { volume: event.freeze ? 0.8 : 1 });
            // F10/F12 爆破命中：3 帧定帧强调（sim 不停，只停画面动画）。
            // 减动效（应用内或 OS 级）一律不定帧。
            if (!(this.options.audio.settings.reducedMotion || OS_REDUCED)) { this.stage.hitStopFrames = 3; }
            for (let row = Math.max(0, event.row - 1); row <= Math.min(this.level.rows - 1, event.row + 1); row++) {
                for (let col = Math.max(0, event.col - 1); col <= Math.min(this.level.cols - 1, event.col + 1); col++) {
                    this.emit(art, this.world(row, col, .22), 1);
                }
            }
            if (event.freeze) {
                // 一次遍历取每行最近的那只（原来每行都展开全部敌人再 find）。
                const perRow = new Map();
                for (const enemy of this.battle.enemies.values()) {
                    if (Math.abs(enemy.row - event.row) > 1 || Math.abs(enemy.x - event.col) > 1.5) { continue; }
                    const best = perRow.get(enemy.row);
                    if (!best || Math.abs(enemy.x - event.col) < Math.abs(best.x - event.col)) { perRow.set(enemy.row, enemy); }
                }
                for (const enemy of perRow.values()) {
                    const other = this.models.get(enemy.id);
                    if (other) { this.emit("ef_btl_stun_occur", other.bodyPoint(), .9); this.floater(other, "冻结", "stun"); }
                }
            }
            break;
        }
        case "spellCast": {
            const item = await this.stage.items.bottle(.8);
            item.group.position.copy(this.world(event.row, event.col, .48));
            this.stage.scene.add(item.group); this.spells.set(event.id, item);
            this.options.onNotice?.("爆破药瓶将在1秒后生效。");
            break;
        }
        case "finished":
            this.clearPreview();
            this.releaseGhost(); this.selected = null; this.recallMode = false;
            this.syncBoard();
            for (const item of this.spells.values()) { this.stage.items.release(item); }
            this.spells.clear();
            this.visualEvents = [];
            this.visualEventCursor = 0;
            this.visualEventSerial = 0;
            this.stage.effects.reset();
            this.stage.items.reset();
            this.pickupElements.forEach(element => element.remove()); this.pickupElements.clear();
            this.clearCutin();
            // 结算提示：胜利是上行 chime，失守低落。
            this.options.audio.se?.(event.result === "won" ? "chime" : "ui_cancel", { volume: 0.6 });
            for (const player of this.stage.players) {
                if (!player.retiring && player.actor && event.result === "won") { player.play("win_st_0", false); }
            }
            this.options.onFinished?.(event);
            break;
        default: break;
        }
    }

    // 原作「バトルクライ」：狼嚎为周围同伴提速。
    battleCry(event, model) {
        if (!model) { return; }
        model.play("skill_1", false);
        this.emit("ef_btl_buff_ring", model.group.position.clone(), .9);
        this.floater(model, "群行号令", "enemy-heal");
        this.seOnce("enemy-rally", 1.2, "enemy_rally", .36);
        for (const id of event.boosted.slice(0, 6)) {
            const other = this.models.get(id);
            if (other) { this.emit("ef_btl_buff_line", other.bodyPoint(), .6); }
        }
    }

    // 原作「クッマッマー」：周期低吼，推迟相邻同伴的出手。
    enemyRoar(event, model) {
        if (!model) { return; }
        model.play("skill_1", false);
        this.emit("ef_btl_debuff_line", model.group.position.clone(), 1);
        this.seOnce("enemy-roar", 1.2, "enemy_roar", .35);
        for (const id of event.affected.slice(0, 6)) {
            const other = this.models.get(id);
            // 迟缓统一走 slow 观感（与 status() 的 STATUS_BADGES 路径同族，
            // 不再借用受击红）。
            if (other) { this.floater(other, "迟缓", "slow"); }
        }
    }

    // 原作「1回だけHPが1残り全回復」：濒死免死一次并全恢复。
    lastStand(model) {
        if (!model) { return; }
        this.emit("ef_btl_recover_00", model.group.position.clone(), model.scale || .7);
        this.emit("ef_btl_recover_01", model.group.position.clone(), model.scale || .7);
        this.floater(model, "千载一击·挺住了！", "shield");
        // 免死时刻：原作 levelup 的上行琶音短促版本，不是胜利号角。
        this.options.audio.se?.("levelup", { volume: 0.45 });
    }

    killHaste(event) {
        const other = this.models.get(event.id);
        if (other) { this.emit("ef_btl_buff_line", other.bodyPoint(), .5); }
    }

    // 命中特效按攻击者属性取原作元素图。玩家单位从 catalogue 拿
    // elementId；来客模型带的是 ENEMY_RULES 条目（.id 直查），除 E39
    // （原作土属性）外全部是原作炎属性。查不到攻击者（burn tick、结界
    // 等无主伤害）才退回通用 single_00。
    impactFor(sourceId) {
        const attacker = this.models.get(sourceId);
        if (!attacker) { return IMPACT; }
        const element = attacker.unit?.elementId;
        if (Number.isInteger(element) && element >= 0) { return ELEMENT_IMPACT[element]; }
        const spec = attacker.unit?.id ? ENEMY_RULES[attacker.unit.id] : null;
        return spec ? ELEMENT_IMPACT[spec.elementId ?? 0] : IMPACT;
    }

    emit(name, point, scale = 1, extra = {}) {
        if (!this.stage.effects.pools.has(name)) { return null; }
        return this.stage.effects.emit(name, { from: point, scale, ...extra });
    }

    // 外层 group.scale 上的两种短动画：受击压扁与部署落地。授权缩放/
    // 镜像在内层 scaled 组（native-model.js 构造时 set 一次），外层恒为
    // 1，动画结束或回池前强制复位，池化模型不会以变形体型再出场。
    // reduced-motion 一律不启动，直接就位/保持原样。
    startSquash(model, strength = 1) {
        if (!model?.group || model.retiring || this.options.audio.settings.reducedMotion || OS_REDUCED) { return; }
        if (model.scaleFx?.kind === "landing") { return; }
        model.scaleFx = { kind: "squash", start: this.visualTime, duration: .18, strength };
        this.scaleFx.add(model);
    }

    startLanding(model) {
        if (!model?.group || this.options.audio.settings.reducedMotion || OS_REDUCED) { return; }
        model.scaleFx = { kind: "landing", start: this.visualTime, duration: .25, land: .48,
            drop: .6, baseY: model.group.position.y, landed: false };
        this.scaleFx.add(model);
    }

    clearScaleFx(model, reset = true) {
        if (!this.scaleFx.delete(model)) { return; }
        model.scaleFx = null;
        if (reset) { model.group.scale.set(1, 1, 1); }
    }

    // 每帧在 afterFrame 驱动。t 用 visualTime 计——与 retire/飘字同一
    // 时钟；落地在触地那拍补一圈 ef_btl_buff_ring 尘环。
    updateScaleFx() {
        for (const model of this.scaleFx) {
            const fx = model.scaleFx;
            if (!fx || model.retiring) { this.clearScaleFx(model, false); continue; }
            const t = (this.visualTime - fx.start) / fx.duration;
            if (fx.kind === "landing") {
                if (t >= 1) { model.group.position.y = fx.baseY; this.clearScaleFx(model); continue; }
                if (t < fx.land) {
                    // 自 0.6 格高度落下：ease-in，越落越快。
                    const k = t / fx.land;
                    model.group.position.y = fx.baseY + fx.drop * (1 - k * k);
                } else {
                    if (!fx.landed) {
                        fx.landed = true;
                        model.group.position.y = fx.baseY;
                        this.emit(BIRTH, model.group.position.clone(), .9);
                    }
                    // 压扁 0.9 → 回弹 1：缓出包络，前快后慢。
                    const k = Math.min(1, (t - fx.land) / (1 - fx.land));
                    const rebound = 1 - (1 - k) * (1 - k);
                    model.group.scale.set(1 + .08 * (1 - rebound), .9 + .1 * rebound, 1 + .08 * (1 - rebound));
                }
            } else {
                if (t >= 1) { this.clearScaleFx(model); continue; }
                // 受击压扁：从最深一档线性回弹，会心压得更狠。
                const dip = .14 * fx.strength * (1 - t);
                model.group.scale.set(1 + dip * .75, 1 - dip, 1 + dip * .75);
            }
        }
    }

    once(key, seconds) {
        const last = this.throttle.get(key);
        if (last !== undefined && this.visualTime - last < seconds) { return false; }
        this.throttle.set(key, this.visualTime);
        // 键里带事件 id（hurt:enemy-123），无尽模式跑几十分钟会累积上万
        // 条永不再命中的记录。超过阈值就丢掉已过期的那些——仍在节流
        // 窗口内的保留，行为不变。
        if (this.throttle.size > 512) { this.pruneThrottle(); }
        return true;
    }

    pruneThrottle() {
        // 最长窗口是语音的 6 秒；超过 8 秒的记录再也不可能触发节流。
        const cutoff = this.visualTime - 8;
        for (const [key, at] of this.throttle) {
            if (at < cutoff) { this.throttle.delete(key); }
        }
    }

    // 限流音效：命中/受击/发射这类事件一秒能来十几次，全部走
    // once() 的节流后只放行一声。
    seOnce(key, seconds, name, volume) {
        if (!this.once(key, seconds)) { return false; }
        this.options.audio.se?.(name, { volume });
        return true;
    }

    plan(type) {
        this.planCache ??= new Map();
        if (!this.planCache.has(type)) { this.planCache.set(type, this.plans(type)); }
        return this.planCache.get(type);
    }

    scheduleVisualEvent(event) {
        event.order = this.visualEventSerial++;
        const queue = this.visualEvents;
        if (this.visualEventCursor === queue.length) { queue.length = 0; this.visualEventCursor = 0; }
        const last = queue[queue.length - 1];
        if (!last || last.at < event.at || last.at === event.at && last.order < event.order) {
            queue.push(event);
            return;
        }
        let low = this.visualEventCursor;
        let high = queue.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            const current = queue[middle];
            if (current.at < event.at || current.at === event.at && current.order < event.order) { low = middle + 1; }
            else { high = middle; }
        }
        queue.splice(low, 0, event);
    }

    unitAction(event) {
        const model = this.models.get(event.id);
        if (!model || model.retiring || !model.actor) { return; }
        const { rule, attack, skill } = this.plan(model.unit.id);
        const useSkill = skill && event.action !== "attack";
        const plan = useSkill ? skill : attack;
        try { model.play(plan.action, false); } catch { model.play("attack", false); }
        const melee = rule.kind === "fighter" || rule.kind === "guard";
        const supportAction = ["heal", "shield"].includes(event.action);
        // 挥击音：近战每次出手带短促的破空声（限流 0.2s），远处的
        // 枪声/魔弹声由 projectile() 负责，这里不重复。
        if (melee && event.action === "attack" && this.once(`swing:${event.id}`, .2)) {
            this.options.audio.se?.("swing", { volume: 0.3 });
        }
        if (supportAction && this.once(`cast:${event.id}`, .4)) {
            this.options.audio.se?.("magic", { volume: 0.3 });
        }
        for (const effect of plan.events) {
            if (/Attach|Trail/.test(effect.kind)) { continue; }
            if (effect.kind === "Support" && supportAction) { continue; }
            const projectile = /Projectile/.test(effect.kind);
            if (projectile && !melee) { continue; }
            this.scheduleVisualEvent({ at: this.battle.time + effect.frame / 30, run: () => {
                const live = this.models.get(event.id);
                if (!live || live.retiring) { return; }
                if (projectile) {
                    const target = this.models.get(event.target);
                    if (!target) { return; }
                    this.emit(effect.effect, live.bodyPoint(), live.scale, { to: target.bodyPoint(), flight: .22, facing: -1 });
                    return;
                }
                const receiver = effect.kind === "Support" && effect.anchor === "ally" ? this.models.get(event.target) || live : live;
                this.emit(effect.effect, receiver.group.position.clone(), live.scale, { facing: -1 });
            } });
        }
        if (event.action === "barrier") { this.emit("ef_btl_barrier_00", model.bodyPoint(), .9, { facing: model.kind === "enemy" ? 1 : -1 }); this.floater(model, `屏障×${this.battle.units.get(event.id)?.barrierHits || 0}`, "shield"); }
        if (event.special === "critical" || event.special === "power") { this.emit("ef_btl_buff_line", model.group.position.clone(), model.scale, { facing: model.kind === "enemy" ? 1 : -1 }); }
        // Periodic skills use their SE. The original ultimate scene owns its
        // complete voice timeline; isolated dialogue fragments do not belong here.
    }

    projectile(event) {
        const model = this.models.get(event.source);
        if (!model) { return; }
        const { attack, skill } = this.plan(model.unit.id);
        const penetrate = event.wave && skill?.events.find(effect => /Projectile/.test(effect.kind));
        const graphic = penetrate || attack.events.find(effect => /Projectile/.test(effect.kind))
            || (model.unit.classId === 3 || model.unit.classId === 4
                // Knight and Alchemist attack graphs carry no native projectile
                // (only the Magician line does); their ranged adaptations borrow
                // the prepared sun-bolt effect so the shot still reads on screen.
                ? { effect: ENEMY_SHOT, kind: "EffectProjectile_Straight" } : null);
        if (!graphic) { throw new Error("远程攻击没有精确原生投射物绑定"); }
        const from = model.muzzlePoint();
        const scale = model.scale * (event.critical ? 1.6 : event.wave && !penetrate ? 1.5 : 1);
        let destination = this.models.get(event.targetId)?.bodyPoint() || this.world(event.row, this.level.cols, .4);
        const startX = event.x;
        // 发射音：元素按角色的属性取音色（水更闷、风更利），必杀波
        // 用低频轰出。限流 0.25s——远程普攻连射很快。
        {
            const shot = { fire: "shoot_fire", water: "shoot_water", earth: "shoot_earth", wind: "shoot_wind", moon: "shoot_moon", sun: "shoot_sun" }[["fire", "water", "earth", "wind", "moon", "sun"][model.unit.elementId]] || "shoot_wind";
            if (event.wave) { this.seOnce(`wave:${event.id}`, .5, "shoot_wave", 0.6); }
            else { this.seOnce(`shot:${event.source}`, .25, shot, 0.35); }
        }
        // 定帧期间的停拍位置：每颗投射物一份（emit 时建一次，不在帧循环
        // 里分配对象）。
        const frozenAt = { point: null };
        this.stage.effects.emit(graphic.effect, { from, scale, facing: -1,
            position: () => {
                const projectile = this.battle.projectiles.get(event.id);
                if (!projectile) { return null; }
                // 会心/爆破定帧期间投射物同步停拍：冻结的第一帧算好位置
                // 记住，之后整段冻结直接返回它，不再重算（粒子时间线本身
                // 已 0 步进）；解冻后清掉恢复跟踪——sim 不停，画面停。
                const frozen = this.stage.hitStopFrames > 0;
                if (!frozen) { frozenAt.point = null; }
                else if (frozenAt.point) { return frozenAt.point; }
                const position = frozen
                    ? (frozenAt.point = new this.stage.THREE.Vector3())
                    : (this._projectilePoint ||= new this.stage.THREE.Vector3());
                const target = this.battle.enemies.get(event.targetId);
                if (target && !event.pierce) {
                    const model = this.models.get(target.id);
                    if (model) { model.bodyPointInto(destination); }
                }
                const logicalEnd = event.pierce ? this.level.cols + 1.4 : target?.x ?? this.level.cols;
                const fraction = Math.max(0, Math.min(1, (projectile.x - startX) / Math.max(.1, logicalEnd - startX)));
                // 每帧每颗子弹跑一次：终点向量在创建时分配一次、此后原地
                // 更新；路径插值写进暂存向量（placeCentered 只读取、不保存它）。
                position.copy(from).lerp(destination, Math.min(1, fraction * (event.pierce ? 3 : 1)));
                position.x = (projectile.x + this.level.colOffset - 4) * 1.3;
                return position;
            } });
        // NativeEffects keeps a small projectile silhouette when rich slots are busy.
    }

    projectileRemoved(event) {
        if (!event.hit) { return; }
        const target = this.models.get(event.hit);
        const source = this.models.get(this.battle.projectiles.get(event.id)?.source) || null;
        const rule = source ? UNIT_RULES[source.unit.id] : null;
        if (target && rule?.splash) { this.emit(ELEMENT_BURST[source.unit.elementId], target.group.position.clone(), .55); }
    }

    lob(event) {
        const model = this.models.get(event.source);
        const target = this.models.get(event.targetId);
        if (!model || !target || !model.trailTexture) { return; }
        const { rule, attack } = this.plan(model.unit.id);
        const attached = attack.events.find(effect => effect.kind === "EffectAttach")?.effect;
        const element = model.unit.elementId;
        this.stage.items.launch({ model, to: target.bodyPoint(), attached, texture: model.trailTexture,
            onImpact: point => {
                if (this.disposed) { return; }
                this.emit(ELEMENT_BURST[element], point, .8);
                if (rule.onHit?.splash) { this.emit(ELEMENT_BURST[element], point.clone().setY(.1), .6); }
                if (event.special === "stun") { this.emit("ef_btl_stun_occur", point, .8); }
            } });
    }

    enemyAttack(event, model) {
        if (!model) { return; }
        // 敌方出手音：远程敌人放弹的吐息声（限流 0.4s，敌群不能齐鸣）；
        // 近战敌人挥击的破空声比玩家侧更闷。命中那一刻的 hit 在
        // unitHurt 事件里，这里只是「起手」。
        if (event.ranged) {
            this.seOnce("enemy-shot", .16, "enemy_shot", .22);
            model.play("skill_1", false);
            const target = this.models.get(event.target);
            if (target) { this.emit(ENEMY_SHOT, model.bodyPoint(), .75, { to: target.bodyPoint(), flight: Math.max(.2, event.windup - .05), facing: 1 }); }
        } else {
            this.seOnce("enemy-swipe", .16, "enemy_swipe", .18);
            model.play("skill_0", false);
        }
    }

    beacon(event, model) {
        if (!model || !this.once(`beacon:${event.id}`, 3)) { return; }
        const { skill, attack } = this.plan(model.unit.id);
        try { model.play((skill || attack).action, false); } catch { model.play("attack", false); }
        this.emit("ef_btl_buff_ring", model.group.position.clone(), model.scale);
        for (const id of event.boosted.slice(0, 4)) {
            const ally = this.models.get(id);
            if (ally) { this.emit("ef_btl_buff_line", ally.group.position.clone(), .7); }
        }
    }

    status(event, model) {
        if (!model) { return; }
        for (const status of event.statuses) {
            if (status === "stun") {
                this.emit("ef_btl_stun_occur", model.bodyPoint(), .8); this.floater(model, "麻痹", "stun");
                // 麻痹：原作击晕的短促「噔」。限流防连发。
                this.seOnce(`stun:${event.id}`, 1, "ui_cancel", 0.35);
            }
            else if (["slow", "vulnerable", "weaken"].includes(status) && this.once(`${status}:${event.id}`, 1.4)) {
                this.emit("ef_btl_debuff_line", model.group.position.clone(), .7);
                this.floater(model, STATUS_BADGES[status][0], status);
            } else if (status === "knockback") { this.floater(model, "击退", "status"); }
        }
    }

    // Swap the model's hand weapon to the gear's original model so combatants
    // read as holding the same 圣武器 / 职业武器 they were assigned in the
    // original game. Reset the weapon request counter so this overrides the
    // class default loaded at boot. Errors are logged; the sim outcome is
    // unaffected if a weapon GLB fails to load.
    equipGear(model, gearId) {
        if (!model?.actor) { return; }
        const spec = UNIT_RULES[gearId]?.weapon;
        if (!spec || !Number.isInteger(spec.resourceIdR ?? spec.resourceIdL)) { return; }
        const mode = { resourceIdR: spec.resourceIdR ?? spec.resourceIdL };
        model.actor.cancelEquip();
        model.actor.equip(mode).catch(error => {
            console.warn(`装备换武失败 ${gearId}`, error);
        });
    }

    // Floating combat numbers: a small pool of DOM nodes projected each frame.
    floater(model, text, kind) {
        if (!this.options.overlay) return;
        const numeric = ['damage', 'critical', 'burn', 'heal'].includes(kind) && /^\+?\d+$/.test(text);
        if (numeric) {
            const previous = this.floaters.find(row => row.source === model && row.kind === kind && this.visualTime - row.start < .18);
            if (previous) {
                previous.amount += Number(text);
                previous.element.textContent = (kind === 'heal' ? '+' : '') + previous.amount;
                return;
            }
        }
        if (this.floaters.length >= (this.stage?.effects.quality.numbers || 28)) return;
        const element = document.createElement("span");
        element.className = `battle-floater ${kind}`;
        element.textContent = text;
        element.setAttribute("aria-hidden", "true");
        this.options.overlay.append(element);
        const point = model.bodyPoint();
        point.y += .35;
        this.floaters.push({ element, point, start: this.visualTime, jitter: (this.floaters.length % 5 - 2) * 7,
            source: model, kind, amount: numeric ? Number(text) : 0 });
    }

    // 波次/首领登场横幅（cut-in）：挂在战斗 overlay 顶层的一场一张横幅，
    // 后到的直接取代先到的（首领登场不与波次预告叠映）。摘除一律走
    // setTimeout——shell.css 对应用内与 OS 两种减动效都是全局
    // animation:none，animationend 根本不会触发，不能指望它收尾。
    showCutin(kind, kicker, main) {
        const overlay = this.options.overlay;
        if (!overlay) { return; }
        this.clearCutin();
        const element = document.createElement("div");
        element.className = `battle-cutin ${kind}`;
        element.setAttribute("aria-hidden", "true");
        const head = document.createElement("span");
        head.className = "battle-cutin-kicker";
        head.textContent = kicker;
        const text = document.createElement("strong");
        text.className = "battle-cutin-text";
        text.textContent = main;
        element.append(head, text);
        overlay.append(element);
        const still = this.options.audio.settings.reducedMotion || OS_REDUCED;
        // 减动效下没有入场/退场动画：静态字牌停留约 0.4s；正常演出约
        // 2.2s（与 battle.css 的 cutin-sweep 时长一致）。
        this.cutinBanner = { element, timer: setTimeout(() => this.clearCutin(), still ? 400 : 2200) };
    }

    clearCutin() {
        if (!this.cutinBanner) { return; }
        clearTimeout(this.cutinBanner.timer);
        this.cutinBanner.element.remove();
        this.cutinBanner = null;
    }

    // 模型还没就位的来客：挂起整条战斗等它装好，而不是让一个看不见的
    // 客人照常走道。模型缺失和晚到都走这一条路。
    holdSpawn(event) {
        this.heldSpawns.push(event);
        this.heldIds.add(event.id);
        this._heldDirty = true;
        this.setPaused("enemy-load", true);
        this.loadEnemy(event.enemyType).then(() => this.releaseHeld())
            .catch(error => { if (!this.disposed) { this.options.onError?.(error); } });
    }

    spawnModel(event) {
        const model = this.enemyPools.get(event.enemyType)?.shift();
        if (model) { this.placeEnemy(event, model); return; }
        this.holdSpawn(event);
    }

    placeEnemy(event, model) {
        model.retiring = false; model.hop = null;
        // 与 addModel 同一套复位纪律：来客从对象池出场必须是无变形体型。
        model.group.scale.set(1, 1, 1);
        this.clearScaleFx(model, false);
        this.addModel(event.id, model, event.row, event.x);
        model.group.position.y = 0;
        model.beginWalk();
        if (event.summoned) { this.emit("ef_btl_common_dead", model.bodyPoint(), .55); }
        // 首领/精英登场读法：原作里 BOSS 换阶段有 boss_phase 低钟——
        // 登场同用一次；脚下亮增益环（与召唤同族），浮字报名。精英
        // 只亮环不响钟。登场横幅单独一张（showCutin 先摘旧横幅，不与
        // 波次预告叠映）。
        if (event.boss) {
            this.emit("ef_btl_buff_ring", model.group.position.clone(), 1.4);
            this.floater(model, "首领来袭！", "enemy-heal");
            this.options.audio.se?.("boss_phase", { volume: 0.7 });
            this.showCutin("boss", ENEMY_RULES[event.enemyType]?.name || "首领", "首领来袭");
        } else if (event.elite) {
            this.emit("ef_btl_buff_ring", model.group.position.clone(), 1.1);
            this.floater(model, "精英", "enemy-heal");
            this.showCutin("elite", "精英", `${ENEMY_RULES[event.enemyType]?.name || "来客"}来袭`);
        }
    }

    loadEnemy(type) {
        if (!this.enemyLoads.has(type)) {
            this.enemyLoads.set(type, this.createEnemy(type).finally(() => this.enemyLoads.delete(type)));
        }
        return this.enemyLoads.get(type);
    }

    releaseHeld() {
        if (this.disposed) { return; }
        while (this.heldSpawns.length) {
            const event = this.heldSpawns[0];
            if (!this.battle.enemies.has(event.id)) { this.heldSpawns.shift(); this.heldIds.delete(event.id); this._heldDirty = true; continue; }
            const model = this.enemyPools.get(event.enemyType)?.shift();
            if (!model) { this.loadEnemy(event.enemyType).then(() => this.releaseHeld()).catch(error => this.options.onError?.(error)); return; }
            this.heldSpawns.shift();
            this.heldIds.delete(event.id);
            this._heldDirty = true;
            this.placeEnemy(event, model);
        }
        this.setPaused("enemy-load", false);
    }

    // Endless: keep a model ready for each guest announced but not yet arrived.
    ensureEnemies() {
        const upcoming = new Map();
        for (const spawn of this.battle.spawns.slice(this.battle.spawnIndex, this.battle.spawnIndex + 12)) {
            upcoming.set(spawn.type, (upcoming.get(spawn.type) || 0) + 1);
        }
        for (const [type, count] of upcoming) {
            const ready = (this.enemyPools.get(type)?.length || 0) + (this.enemyLoads.has(type) ? 1 : 0);
            if (ready < Math.min(count, 4)) { this.loadEnemy(type).catch(error => { if (!this.disposed) { this.options.onNotice?.(`魔物模型准备失败，将在出现时重试：${error.message}`); } }); }
        }
    }

    retire(id, reason) {
        const model = this.models.get(id);
        if (!model) { return; }
        // 击退来客：death 短促低落。同伴倒下音量更低——那是失分事件，
        // 不能比击退来客更响。召回不响（那是玩家自己的决定）。
        if (reason === "defeated" && (model.kind === "enemy" || model.kind === "player")) {
            this.seOnce("dissolve", .12, "death", model.kind === "enemy" ? .28 : .2);
        }
        model.retiring = true;
        model.retireTime = this.visualTime;
        // 击杀收尾：渐缩到 0.7 由 afterFrame 的 retiring 循环驱动；recall/
        // gate 走原样（battle_out/dead 动画自己会收），压扁中的受击动画作废。
        model.retireShrink = reason === "defeated";
        if (!model.retireShrink) { this.clearScaleFx(model); }
        if (reason === "defeated") {
            // 击杀爆点：common_dead 是常备池的消散图，与渐缩同拍读「消灭」。
            this.emit("ef_btl_common_dead", model.bodyPoint(), .55);
            // 首领倒地：更沉的一档震屏，once() 限频防连续倒地成地震。
            if (model.kind === "enemy" && ENEMY_RULES[model.unit.id]?.boss && this.once("shake:boss", .8)) {
                this.stage.shake?.(.06, 15);
            }
        }
        model.label?.remove(); model.label = null; model.statusKey = null;
        if (model.kind === "facility") {
            this.emit("ef_btl_common_dead", model.bodyPoint(), .6);
        } else {
            const clip = reason === "recall" && model.actor ? "battle_out" : "dead";
            if (!(model.kind === "enemy" && model.action === "dead")) { model.play(clip, false); }
            if (reason === "gate") { this.emit("ef_btl_common_dead", model.bodyPoint(), .6); }
        }
        this.retiring.add(model);
    }

    tick(dt) {
        if (!this.ready || this.disposed) { return; }
        try {
            const threatenedRows = this.threatenedRows;
            threatenedRows.length = this.level.rows;
            threatenedRows.fill(false);
            for (const enemy of this.battle.enemies.values()) { threatenedRows[enemy.row] = true; }
            for (const model of this.stage.players) {
                const unit = this.battle.units.get(model.entityId);
                const threatened = unit && threatenedRows[unit.row];
                this._idleOptions.enabled = !this.options.audio.settings.reducedMotion && !OS_REDUCED && !model.retiring && !threatened;
                this._idleOptions.relaxed = this.battle.phase === "setup";
                model.configureIdle?.(this._idleOptions);
            }
            this.battle.step(dt);
            this.consumeEvents();
            // 定帧时钟：会心/爆破命中那一帧消费的事件里置了 hitStopFrames，
            // 就从这一帧起把 visualTime 与画面动画（stage 的 vdt）一起冻住
            // ——飘字出生点、hop 起点、压扁包络停在同一拍，恢复时一起动。
            // 此前 visualTime 在帧顶先加，比 vdt 的 0 少冻一帧，会出现
            // 「模型停了、飘字还在飘」的错位。减动效下 hitStopFrames 恒为
            // 0，这里每帧照常累加。
            const frozen = this.stage.hitStopFrames > 0;
            if (!frozen) { this.visualTime += dt; }
            // 敌人 x 插值与 hop 乘同一冻结系数：定帧期间来客也停在原地。
            const vdt = frozen ? 0 : dt;
            const queue = this.visualEvents;
            while (this.visualEventCursor < queue.length && queue[this.visualEventCursor].at <= this.battle.time) {
                queue[this.visualEventCursor++].run();
            }
            if (this.visualEventCursor > 64 && this.visualEventCursor * 2 >= queue.length) {
                queue.splice(0, this.visualEventCursor);
                this.visualEventCursor = 0;
            }
            // heldIds 只在挂起队列真的变动时才重建：正常战斗中它是空的，
            // 每帧清空+重填纯属白做，而它又挡在热路径最前面。
            if (this._heldDirty) {
                this._heldDirty = false;
                this.heldIds.clear();
                for (const event of this.heldSpawns) { this.heldIds.add(event.id); }
            }
            for (const enemy of this.battle.enemies.values()) {
                if (this.heldIds.has(enemy.id)) { continue; }
                const model = this.models.get(enemy.id);
                if (!model) {
                    // 以前这里直接 throw「魔物逻辑没有对应模型」把整场巡守
                    // 打进错误弹窗。但这个状态本就有成熟的兜底——装载中
                    // 的魔物走 heldSpawns 挂起整条战斗。
                    this.holdSpawn({ id: enemy.id, enemyType: enemy.type, row: enemy.row, x: enemy.x });
                    continue;
                }
                // 与 world().x 同式：只取 x 就不要为每只魔物分配一个向量。
                const target = (enemy.x + this.level.colOffset - 4) * 1.3;
                const position = model.group.position;
                if (model.hop) {
                    // hop 插值用 visualTime 计时：定帧期间时钟冻住，t 不
                    // 前进，抛物线顶点原地停拍。
                    const t = Math.min(1, (this.visualTime - model.hop.start) / model.hop.duration);
                    position.x = model.hop.from + (target - model.hop.from) * t;
                    position.y = Math.sin(Math.PI * t) * 1.2;
                    if (t >= 1) { model.hop = null; position.y = 0; }
                } else if (vdt > 0) {
                    if (Math.abs(position.x - target) > .06) {
                        position.x += (target - position.x) * Math.min(1, vdt * 12);
                    } else { position.x = target; }
                }
                model.cell.col = enemy.x + this.level.colOffset;
                if (enemy.state === "reviving") { model.walking = false; continue; }
                if (enemy.state === "stunned") {
                    model.walking = false;
                    if (model.action !== "abnormal") { model.play("abnormal", true); }
                    continue;
                }
                if (model.action === "abnormal" || model.action === "dead") { model.play("idle"); }
                if (enemy.state === "walking" && model.action === "idle") { model.beginWalk(); }
                else if (enemy.state !== "walking") { model.walking = false; }
            }
            if (this.visualTime - this.lastHud > .08) { this.notify(); this.lastHud = this.visualTime; }
        } catch (error) {
            this.setPaused("error", true);
            this.options.onError?.(error);
        }
    }

    afterFrame(dt) {
        this.syncBoard(dt);
        this.terrainView?.update(dt, this.options.audio.settings.reducedMotion || OS_REDUCED);
        this.updateScaleFx();
        if (this.ghost?.model.group.visible) {
            this.ghost.model.update?.(dt);
            this.moveGhost(this.ghostPoint || (this.lastTarget ? this.world(this.lastTarget.row, this.lastTarget.col) : null));
        }
        for (const item of this.spells.values()) {
            item.turn.rotation.z = this.options.audio.settings.reducedMotion || OS_REDUCED ? 0 : Math.sin(this.visualTime * 9) * .07;
        }
        for (const model of this.retiring) {
            const elapsed = this.visualTime - model.retireTime;
            // 击杀渐缩：0.28s 缓出缩到 0.7，与 retire() 的爆点同拍。只动
            // 外层 group.scale（授权缩放在内层 scaled 组），回池前会复位。
            if (model.retireShrink) {
                const t = Math.min(1, elapsed / .28);
                const k = 1 - .3 * (1 - (1 - t) * (1 - t));
                model.group.scale.set(k, k, k);
            }
            if (model.kind === "facility" ? elapsed >= .4 : model.finishedAction === "dead" || elapsed > 1.6 || elapsed > .2 && model.action === "idle") {
                this.retiring.delete(model);
                this.models.delete(model.entityId);
                const list = model.kind === "enemy" ? this.stage.enemies : this.stage.players;
                const index = list.indexOf(model); if (index >= 0) { list.splice(index, 1); }
                model.group.removeFromParent(); model.shadow?.removeFromParent(); model.shadow = null;
                // 归池复位：渐缩/压扁都不能带进池里，否则同一模型下次
                // 部署会以变形体型出场。
                model.group.scale.set(1, 1, 1);
                this.clearScaleFx(model, false);
                if (model.kind === "player") {
                    this.returnUnitModel(model.unit.id, model);
                }
                else if (model.kind === "facility") { this.allModels.delete(model); }
                else if (model.kind === "enemy") {
                    model.hop = null; model.group.position.y = 0;
                    model.play("idle");
                    this.enemyPools.get(model.unit.id)?.push(model);
                }
            }
        }
        // updateStatus 与 HUD 同步拍（12.5Hz）跑：血条/状态徽章对 80ms
        // 延迟不敏感，却免掉每帧每模型的键串构建与 DOM 比对。
        // 注意用独立时钟——lastHud 在同帧的 tick() 里先被重置。
        if (this.visualTime - this._lastStatus > .08) {
            this._lastStatus = this.visualTime;
            for (const model of this.models.values()) { this.updateStatus(model); }
        }
    }

    projectOverlay() {
        if (!this.stage || this.disposed) { return; }
        const point = this._overlayPoint ||= new this.stage.THREE.Vector3();
        for (const [id, element] of this.pickupElements) {
            const pickup = this.battle.pickups.get(id);
            if (!pickup) { continue; }
            this.worldInto(point, pickup.row, pickup.col, pickup.source === "natural" ? 1 : .9);
            point.project(this.stage.camera);
            element.style.left = `${(point.x + 1) * this.stage.width / 2}px`;
            element.style.top = `${(1 - point.y) * this.stage.height / 2}px`;
        }
        const still = this.options.audio.settings.reducedMotion || OS_REDUCED;
        const floatPoint = this._floaterPoint ||= new this.stage.THREE.Vector3();
        this.floaters = this.floaters.filter(floater => {
            const age = this.visualTime - floater.start;
            if (age > .9 || this.disposed) { floater.element.remove(); return false; }
            floatPoint.copy(floater.point).project(this.stage.camera);
            floater.element.style.left = `${(floatPoint.x + 1) * this.stage.width / 2 + floater.jitter}px`;
            floater.element.style.top = `${(1 - floatPoint.y) * this.stage.height / 2 - (still ? 0 : age * 34)}px`;
            floater.element.style.opacity = String(Math.min(1, (0.9 - age) * 3.2));
            return true;
        });
    }

    notify() {
        if (this.preview) {
            const { row, col } = this.preview;
            const check = this.recallMode ? { ok: this.battle.occupancy.has(`${row}:${col}`), reason: "这里没有可召回的对象" }
                : this.battle.canDeploy(this.selected, row, col);
            this.preview.valid = check.ok; this.preview.reason = check.ok ? "" : check.reason;
            this.stage.selection.material.color.set(check.ok ? 0xffec89 : 0xd48080);
        }
        this.options.onState?.(this.battle.snapshot(), { selected: this.selected, recall: this.recallMode,
            loading: this.loading, preview: this.preview, touchConfirm: !!this.touchTarget });
    }
    start() {
        if (this.ready && !this.loading && !this.battle.pauses.size && this.battle.start()) {
            // 开打换战斗曲。夜间章用同曲库里更紧张的 battle_2，让三、四章
            // 和前两章的战斗有听感区别；黎明章起用原作 adv 曲 bgm_adv_9。
            const theme = this.level.theme;
            this.options.audio.setTrack(theme === "night" ? "bgm_battle_2"
                : theme === "dawn" ? "bgm_adv_9" : "bgm_battle_1");
            this.consumeEvents(); this.notify();
        }
    }
    collectAll() { this.battle.collectAll(); this.consumeEvents(); this.notify(); }
    // resume-from-cache: rebuild the visual model for a sim-side unit that
    // the auto-cache restored directly into this.battle.units. Mirrors the
    // live deployCell path but skips battle.deploy (the sim already owns it).
    async applyDeploymentVisual(unit) {
        const type = unit.type;
        const rule = UNIT_RULES[type];
        if (!rule) { return; }
        let model;
        if (type === "F13") { const scare = new Scarecrow(this); await scare.load(this); model = scare; this.allModels.add(model); }
        else if (rule.kind === "producer") { model = new Facility(this, type); this.allModels.add(model); }
        else if (type.startsWith("U")) {
            model = await this.takeUnitModel(type);
            if (this.disposed || !model) { return; }
            const active = [...this.battle.units.values()].filter(row => row.type === type).length;
            await this.prepareUnitEffects(type, active + 3);
        } else { return; }
        if (this.disposed || !model) { return; }
        this.addModel(unit.id, model, unit.row, unit.col);
        if (unit.gear) { this.equipGear(model, unit.gear); }
        this.warm(type);
    }
    setPaused(reason, paused) {
        if (paused && !LOADING_PAUSES.has(reason)) { this.clearPreview(); }
        this.battle.pause(reason, paused);
        this.stage?.setPaused(reason, paused);
        this.syncBoard();
        this.notify();
    }
    reviewStep(seconds) {
        if (!Number.isFinite(seconds) || seconds < 0 || seconds > 30) { throw new Error("验收步长必须为0-30秒"); }
        for (let remaining = seconds; remaining > 1e-8; remaining -= TICK) { this.stage.update(Math.min(TICK, remaining)); }
        this.stage.render();
        return this.snapshot();
    }
    snapshot() {
        return { ...this.battle.snapshot(), ready: this.ready, loading: this.loading, selected: this.selected, recall: this.recallMode,
            preview: this.preview, touchConfirm: !!this.touchTarget,
            ghost: this.ghost ? { type: this.ghost.type, visible: this.ghost.model.group.visible, position: this.ghost.model.group.position.toArray() } : null,
            boardGrid: this.board ? { wanted: this.boardWanted(), visible: this.board.lines.visible, opacity: this.board.lines.material.opacity } : null,
            spellItems: [...this.spells].map(([id, item]) => ({ id, item: "wpn_1400", position: item.group.position.toArray() })),
            models: [...this.models.values()].map(model => ({ entityId: model.entityId, retiring: model.retiring, ...model.snapshot() })),
            effects: { active: this.stage?.effects.active.size || 0, recent: this.stage?.effects.history.slice() || [] },
            floaters: this.floaters.map(floater => floater.element.textContent),
            heldSpawns: this.heldSpawns.length, viewsPending: this.warming.size };
    }
    dispose() {
        if (this.disposed) { return; }
        this.evolutionLoad?.cancel();
        this.disposed = true;
        this.ghost = null;
        this.clearCutin();
        for (const model of this.allModels) { model.dispose(); }
        this.allModels.clear();
        this.range?.dispose();
        this.terrainView?.dispose();
        this.stage?.dispose();
        this.pickupElements.forEach(element => element.remove());
        this.pickupElements.clear();
        this.floaters.forEach(floater => floater.element.remove()); this.floaters = [];
        this.models.clear(); this.retiring.clear(); this.scaleFx.clear();
    }
}
