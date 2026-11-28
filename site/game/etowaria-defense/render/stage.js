import * as loader from "../../../core/loader.js";
import * as nativeScene from "../../../core/uniqueskill.js";
import { installModelRenderOrder } from "../../../core/model-render-order.js";
import { loadRuntimeAssets, siteUrl } from "../app/assets.js";
import { NativeModel, PITCH } from "./native-model.js";
import { posedBounds } from "../../../core/model-presentation.js";
import { NativeEffects } from "./native-effects.js";
import { NativeItems } from "./native-items.js";
import { createCaptureTarget, readTargetPng, restoreRendererState, saveRendererState } from "./capture.js";
import { premultipliedBlend } from "./materials.js";
import { createAmbience } from "../../../core/ambience.js";
import { readDisplaySettings, QUALITY } from '../app/display-settings.js';

// OS 级「减少动态效果」：经 matchMedia change 监听保持现值（与 campaign.js
// 的 osReducedMotion 现算口径一致）。守卫式写法与 battle-view.js 同款（也同
// rl damagetext.js）——presentation 契约的 harness 只垫 window/location，
// 没有 matchMedia，裸调用会在 import 时崩。
const reduceMq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
let OS_REDUCED = reduceMq?.matches ?? false;
reduceMq?.addEventListener?.("change", event => { OS_REDUCED = event.matches; });

const ENEMIES = [
    { id: "E01", resourceId: 10000, name: "小黑怪", height: 0.82 },
    { id: "E02", resourceId: 10100, name: "松鼠", height: 0.92 },
    { id: "E04", resourceId: 10200, name: "土台", height: 0.82 }
];
const PLACEMENT = { U01: [0, 2], U07: [2, 4], U11: [0, 5], U12: [2, 5], U15: [2, 2], U19: [4, 2] };
const THEMES = {
    // field: 共享沙地颗粒底图上乘的色调。草地偏暖绿、营地偏土黄、水边偏
    // 冷青、夜战压暗但保持暖底（原作夜景也是亮的）。
    day: { title: "里口花径", caption: "里外的花径", rows: 5, art: "day", field: 0xa8cf62 },
    camp: { title: "星灯营地", caption: "营灯点亮之后", rows: 5, art: "camp", field: 0xc8b273 },
    water: { title: "浅湾合宿", caption: "先准备好落脚的地方", rows: 6, art: "water", field: 0x9fc9c4 },
    // Chapter 3-4 use the night palette; it shares the camp's art but lights
    // its fire and lantern, so every theme key resolves to real scenery.
    night: { title: "夜火集结", caption: "深夜的守望", rows: 5, art: "camp", field: 0x8f8467 },
    // Chapter 5 runs the day scenery one shade before sunrise: same art, warm
    // pre-dawn sand tint on the field.
    dawn: { title: "黎明巡守", caption: "天亮前的最后一段路", rows: 5, art: "day", field: 0xd9a06b }
};

export class DefenseStage {
    static async create(options) {
        const assets = await loadRuntimeAssets();
        const stage = new DefenseStage(assets, options);
        try {
            await stage.load();
            return stage;
        } catch (error) {
            stage.dispose();
            throw error;
        }
    }

    static async createField(options) {
        const assets = await loadRuntimeAssets();
        const stage = new DefenseStage(assets, { ...options, units: [] });
        try {
            await stage.loadScenery();
            if (options.isCurrent && !options.isCurrent()) { throw new Error("本次场地准备已取消"); }
            await stage.setTheme(options.theme || "day");
            return stage;
        } catch (error) {
            stage.dispose();
            throw error;
        }
    }

    constructor(assets, options) {
        this.assets = assets;
        this.THREE = assets.THREE;
        this.options = options;
        this.audio = options.audio;
        this.host = options.host;
        this.viewport = this.host.parentElement;
        this.labels = options.labels;
        this.theme = "day";
        this.rows = 5;
        this.players = [];
        this.enemies = [];
        this.props = [];
        this.platforms = [];
        this.events = [];
        this.pauseReasons = new Set();
        this.time = 0;
        this.frames = 0;
        this.labelPoint = new this.THREE.Vector3();
        this.demo = false;
        this.epoch = 0;
        this.disposed = false;
        this.busy = false;
        this.selected = options.units[0]?.id;
        const THREE = this.THREE;
        // WebGL contexts are capped per page (~16 in Chrome) and some GPUs
        // refuse specific attribute combos. A failed creation used to throw
        // straight out of the constructor as "Error creating WebGL context";
        // fall back to plainer contexts first so the field still opens.
        let renderer = null;
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
        } catch {
            renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
        }
        this.renderer = renderer;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.NoToneMapping;
        // 1.5 is the sweet spot for this stylized scene: retina-sharp on phones,
        // ~44% fewer fragments than a 2× ratio on desktops.
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.domElement.tabIndex = 0;
        this.renderer.domElement.setAttribute("aria-label", "原生模型场景：点击伙伴选择，点击空格试摆");
        this.host.replaceChildren(this.renderer.domElement);
        // GPU driver resets / hibernate / tab discard kill the context. The
        // canvas goes silent with no error — freeze the battle and tell the
        // player instead of letting a dead field keep ticking.
        this.onContextLost = event => {
            event.preventDefault();
            this.pauseReasons.add("webgl-lost");
            this.audio.suspend(true);
            this.options.onNotice?.("显卡上下文丢失（驱动重置或系统休眠）。请刷新页面后继续。");
        };
        this.renderer.domElement.addEventListener("webglcontextlost", this.onContextLost);
        assets.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        this.scene = new THREE.Scene();
        this.ambience = createAmbience(THREE, { width: 20, depth: 16, x: -10, z: -8, count: 40 });
        this.scene.add(this.ambience.object);
        this.camera = new THREE.OrthographicCamera(-8, 8, 3.2, -3.2, 0.1, 100);
        this.camera.position.set(0, 18.55, 18 / Math.tan(PITCH));
        this.camera.lookAt(0, 0.55, 0);
        // 会心定帧与震屏状态：hitStopFrames 由 battle-view 在会心/F10/F12
        // 爆破命中时置 3，update() 的 vdt 门逐帧消费；shake 由 render()
        // 消费，帧尾把相机平移复原，capture() 的克隆相机始终在基准位姿。
        this.hitStopFrames = 0;
        this.shakePower = 0;
        this.shakeFrames = 0;
        this.shakeOffset = new THREE.Vector3();
        this.environment = new THREE.Group();
        this.scene.add(this.environment);
        this.effects = new NativeEffects(assets, this.scene);
        this.applyDisplay = () => {
            const settings = readDisplaySettings();
            this.effects.setQuality(settings.quality);
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY[settings.quality].pixels));
            if (this.camera && this.width) this.resize();
        };
        this.applyDisplay();
        window.addEventListener('defense-display-change', this.applyDisplay);
        this.items = new NativeItems(this);
        this.removeSort = installModelRenderOrder(this.renderer, this.scene, THREE, {
            getAuthoredOrder: mesh => mesh.userData.authoredRenderOrder ?? mesh.renderOrder,
            frameStamp: () => this.frames
        });
        this.ray = new THREE.Raycaster();
        this.ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        this.pointer = new THREE.Vector2();
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(this.viewport);
        this.pointerDown = event => {
            this.down = { x: event.clientX, y: event.clientY };
            this.renderer.domElement.focus({ preventScroll: true });
        };
        this.pointerUp = event => {
            if (!this.down || Math.hypot(event.clientX - this.down.x, event.clientY - this.down.y) > 8) { return; }
            this.down = null;
            this.pick(event);
        };
        this.pointerCancel = () => { this.down = null; };
        this.pointerMove = event => {
            // 高分鼠标一秒能打几百次 pointermove：只记下最新坐标，
            // 统一在下一帧的循环里解算（raycast + 布阵预览）。
            if (event.pointerType !== "touch" && !event.buttons && this.options.onFieldHover) {
                this.pendingHover = { x: event.clientX, y: event.clientY };
            }
        };
        this.pointerLeave = event => {
            this.down = null;
            this.pendingHover = null;
            if (event.pointerType !== "touch") { this.options.onFieldHover?.(null, null); }
        };
        this.contextMenu = event => {
            if (this.options.onFieldCancel) { event.preventDefault(); this.options.onFieldCancel(); }
        };
        this.renderer.domElement.addEventListener("pointerdown", this.pointerDown);
        this.renderer.domElement.addEventListener("pointerup", this.pointerUp);
        this.renderer.domElement.addEventListener("pointercancel", this.pointerCancel);
        this.renderer.domElement.addEventListener("pointermove", this.pointerMove);
        this.renderer.domElement.addEventListener("pointerleave", this.pointerLeave);
        this.renderer.domElement.addEventListener("contextmenu", this.contextMenu);
        this.makeGroundHelpers();
        this.resize();
    }

    async load() {
        const tasks = [
            ...this.options.units.map(unit => async () => {
                const model = await NativeModel.player(this.assets, unit);
                if (this.disposed) { model.dispose(); return; }
                this.players.push(model);
                this.scene.add(model.group);
                this.makeLabel(model);
                this.makeShadow(model);
            }),
            ...ENEMIES.map(spec => async () => {
                const model = await NativeModel.enemy(this.assets, spec);
                if (this.disposed) { model.dispose(); return; }
                this.enemies.push(model);
                this.scene.add(model.group);
                this.makeShadow(model);
            }),
            () => this.loadScenery()
        ];
        let complete = 0;
        const results = await Promise.allSettled(tasks.map(async task => {
            await task();
            complete++;
            this.options.onProgress?.(complete / tasks.length, `模型、场地与表情 ${complete} / ${tasks.length}`);
        }));
        const failed = results.find(result => result.status === "rejected");
        if (failed) { throw failed.reason; }
        this.players.sort((a, b) => this.options.units.indexOf(a.unit) - this.options.units.indexOf(b.unit));
        this.enemies.sort((a, b) => ENEMIES.indexOf(a.unit) - ENEMIES.indexOf(b.unit));
        this.resetPositions();
        await this.setTheme("day");
        const primary = this.players.find(model => model.unit.id === "U01") || this.players[0];
        const plan = this.effects.actionPlan(primary.unit, "attack");
        await this.effects.prepare(plan.events.map(event => event.effect));
        this.options.onProgress?.(1, "原生场景已准备好");
        this.select(this.selected);
        this.render();
        this.startLoop();
    }

    startLoop() {
        this.lastFrame = performance.now();
        const frame = now => {
            if (this.disposed) { return; }
            const dt = Math.min(0.08, Math.max(0, (now - this.lastFrame) / 1000));
            this.lastFrame = now;
            this.flushPointerHover();
            this.update(dt);
            this.render();
            this.raf = requestAnimationFrame(frame);
        };
        if (!this.options.manualClock) { this.raf = requestAnimationFrame(frame); }
    }

    // 把合并的 pointermove 解算成盘面悬停事件。每帧至多一次 raycast，
    // 替代过去每个硬件事件一次。
    flushPointerHover() {
        const pending = this.pendingHover;
        if (!pending) { return; }
        this.pendingHover = null;
        const point = this.groundAt(pending.x, pending.y);
        this.options.onFieldHover?.(point && this.cellOf(point), point);
    }

    // rAF 循环活跃时事件路径的渲染请求合并到下一帧（循环每帧必渲染）；
    // 循环未启动（装载中）或 manualClock 模式则立即渲染。
    requestRender() {
        if (this.raf) { return; }
        this.render();
    }

    makeGroundHelpers() {
        const THREE = this.THREE;
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 64;
        const context = canvas.getContext("2d");
        const shade = context.createRadialGradient(32, 32, 2, 32, 32, 31);
        shade.addColorStop(0, "rgba(35,42,20,.55)");
        shade.addColorStop(.55, "rgba(35,42,20,.22)");
        shade.addColorStop(1, "rgba(35,42,20,0)");
        context.fillStyle = shade;
        context.fillRect(0, 0, 64, 64);
        this.shadowTexture = new THREE.CanvasTexture(canvas);
        this.shadowMaterial = new THREE.MeshBasicMaterial({ ...premultipliedBlend(THREE),
            map: this.shadowTexture, side: THREE.DoubleSide });
        this.shadowGeometry = new THREE.PlaneGeometry(1, 1);
        this.selection = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 2), new THREE.MeshBasicMaterial({
            ...premultipliedBlend(THREE), color: 0xffec89, opacity: 0.08, side: THREE.DoubleSide }));
        this.selection.rotation.x = -Math.PI / 2;
        this.selection.renderOrder = 1000;
        const outline = new THREE.LineSegments(new THREE.EdgesGeometry(this.selection.geometry),
            new THREE.LineBasicMaterial({ ...premultipliedBlend(THREE), color: 0xfff4be, opacity: .85 }));
        outline.renderOrder = 1100;
        this.selection.add(outline);
        this.environment.add(this.selection);
        this.grid = new THREE.Group();
        this.environment.add(this.grid);
        this.grid.visible = false;
        this.buildGrid();
    }

    buildGrid() {
        for (const child of this.grid.children.slice()) {
            child.geometry.dispose(); child.material.dispose(); this.grid.remove(child);
        }
        const points = [];
        for (let col = 0; col <= 9; col++) {
            const x = (col - 4.5) * 1.3;
            points.push(x, 0.015, -this.rows * 1.05, x, 0.015, this.rows * 1.05);
        }
        for (let row = 0; row <= this.rows; row++) {
            const z = (row - this.rows / 2) * 2.1;
            points.push(-5.85, 0.015, z, 5.85, 0.015, z);
        }
        const geometry = new this.THREE.BufferGeometry();
        geometry.setAttribute("position", new this.THREE.Float32BufferAttribute(points, 3));
        const material = new this.THREE.LineBasicMaterial({ color: 0xebe8be, opacity: .56,
            transparent: false, depthWrite: false, blending: this.THREE.CustomBlending,
            blendSrc: this.THREE.SrcAlphaFactor, blendDst: this.THREE.OneMinusSrcAlphaFactor,
            blendSrcAlpha: this.THREE.OneFactor, blendDstAlpha: this.THREE.OneMinusSrcAlphaFactor });
        const lines = new this.THREE.LineSegments(geometry, material);
        lines.renderOrder = 1500;
        this.grid.add(lines);
    }

    makeLabel(model) {
        const label = document.createElement("span");
        label.className = "actor-label";
        label.textContent = model.unit.name;
        this.labels.append(label);
        model.label = label;
        // 新标签元素没有旧元素的位置缓存，强制下一次 renderModel 重新写入。
        model.labelX = undefined; model.labelY = undefined;
    }

    makeShadow(model) {
        const shadow = new this.THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
        shadow.rotation.x = -Math.PI / 2;
        // 原作 EnemyResourceList.m_ShadowScale：每只来客的影子是逐体调的
        // （小怪 1.0-1.75，首领 2.4-5.0）。以 E01 的 1.75 为基准归一，让
        // 现有小怪不变、首领/巨型来客的影子按原作放大。玩家侧维持 0.7。
        const perEnemy = model.kind === "enemy" ? (model.unit.shadowScale || 1.75) / 1.75 : 1;
        const base = model.kind === "player" ? .7 : .62;
        shadow.scale.set(base * perEnemy, .38 * perEnemy, 1);
        shadow.renderOrder = 900;
        this.environment.add(shadow);
        model.shadow = shadow;
    }

    async loadProp(entry, name, height) {
        const loaded = await nativeScene.loadSceneEntry(entry);
        if (this.disposed) { nativeScene.disposeScene(loaded.scene, this.THREE); return null; }
        const group = new this.THREE.Group();
        const tilt = new this.THREE.Group();
        group.name = name;
        tilt.rotation.x = -PITCH;
        group.add(tilt);
        tilt.add(loaded.scene);
        const box = posedBounds(this.THREE, loaded.scene);
        if (box.isEmpty() || box.max.y <= box.min.y) {
            nativeScene.disposeScene(loaded.scene, this.THREE);
            throw new Error(`原场景物件不可见：${name}`);
        }
        const scale = height / (box.max.y - box.min.y);
        tilt.scale.setScalar(scale);
        const scaled = posedBounds(this.THREE, loaded.scene);
        tilt.position.set(-(scaled.max.x + scaled.min.x) / 2, -scaled.min.y, 0);
        loaded.scene.traverse(mesh => { if (mesh.isMesh) { mesh.renderOrder = 5000 + Math.abs(mesh.renderOrder % 1000); } });
        this.environment.add(group);
        const prop = { name, group, root: loaded.scene, height };
        this.props.push(prop);
        return prop;
    }

    async loadScenery() {
        const THREE = this.THREE;
        const textureLoader = new THREE.TextureLoader();
        const themes = await Promise.all(Object.keys(THEMES).map(async key => {
            const art = THEMES[key].art || key;
            const texture = await textureLoader.loadAsync(new URL(`../assets/stage/${art}.webp`, import.meta.url).href);
            texture.colorSpace = THREE.SRGBColorSpace;
            return [key, texture];
        }));
        this.backgrounds = Object.fromEntries(themes);
        // 战场地面：原来直接用 `<theme>-field.webp`，但那几张是近乎纯色的
        // 平涂（day-field 实测只有极淡的横向条纹），铺满整块战场后毫无
        // 质感。这里改用原作的真实地表素材 sand-surface（1024² 的细沙颗粒
        // + 散点高光）作为共享底图，再乘上每主题的色调，让草地/营地/水边
        // 仍然可区分，但表面都有颗粒与光影。
        const grain = await textureLoader.loadAsync(new URL("../assets/stage/sand-surface.webp", import.meta.url).href);
        grain.colorSpace = THREE.SRGBColorSpace;
        grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
        grain.repeat.set(3, 3);
        grain.anisotropy = this.assets.anisotropy;
        this.fieldTextures = {};
        for (const key of Object.keys(THEMES)) {
            this.fieldTextures[key] = grain;
        }
        this.fieldTints = Object.fromEntries(Object.keys(THEMES).map(key => [key, THEMES[key].field || 0xffffff]));
        // 战场地面原来是一块硬边矩形，压在背景插画上像贴了一张纸。
        // 生成一张径向 alpha 遮罩（中心 1、边缘 0，四边留出内收距离），
        // 让地面从四周柔化进背景的草地/道路里。
        const fade = document.createElement("canvas");
        fade.width = fade.height = 256;
        const fadeCtx = fade.getContext("2d");
        const ramp = fadeCtx.createRadialGradient(128, 128, 40, 128, 128, 128);
        ramp.addColorStop(0, "#fff");
        ramp.addColorStop(0.62, "#fff");
        ramp.addColorStop(1, "#000");
        fadeCtx.fillStyle = ramp;
        fadeCtx.fillRect(0, 0, 256, 256);
        const fadeMap = new THREE.CanvasTexture(fade);
        this.fieldFade = fadeMap;
        this.field = new THREE.Mesh(new THREE.PlaneGeometry(11.7, 10.5), new THREE.MeshBasicMaterial({
            ...premultipliedBlend(THREE), map: this.fieldTextures.day,
            color: this.fieldTints.day, alphaMap: fadeMap, opacity: .96 }));
        this.field.rotation.x = -Math.PI / 2;
        this.field.position.y = .001;
        this.field.renderOrder = -200;
        this.environment.add(this.field);
        const waterTexture = await textureLoader.loadAsync(new URL("../assets/stage/water-surface.webp", import.meta.url).href);
        waterTexture.colorSpace = THREE.SRGBColorSpace;
        waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
        waterTexture.repeat.set(5, 1);
        const sandTexture = await textureLoader.loadAsync(new URL("../assets/stage/sand-surface.webp", import.meta.url).href);
        sandTexture.colorSpace = THREE.SRGBColorSpace;
        sandTexture.wrapS = sandTexture.wrapT = THREE.RepeatWrapping;
        sandTexture.repeat.set(8, .15);
        this.water = new THREE.Group();
        this.environment.add(this.water);
        const surface = new THREE.Mesh(new THREE.PlaneGeometry(28, 4.2), new THREE.MeshBasicMaterial({ map: waterTexture }));
        surface.rotation.x = -Math.PI / 2;
        surface.position.y = .004;
        surface.renderOrder = -100;
        this.water.add(surface);
        for (const z of [-2.21, 2.21]) {
            const bank = new THREE.Mesh(new THREE.PlaneGeometry(28, .24), new THREE.MeshBasicMaterial({ map: sandTexture }));
            bank.rotation.x = -Math.PI / 2;
            bank.position.set(0, .009, z);
            bank.renderOrder = -90;
            this.water.add(bank);
        }
        this.water.visible = false;
        const entries = this.assets.rooms;
        const native = this.assets.native;
        const jobs = [
            [entries.desk_1001, "desk", .57],
            [entries.goods_1001, "plant", .7],
            [entries.goods_1043, "tent", 1.35],
            [entries.hobby_1014, "float", .25],
            [native.furniture.goods_1041, "fire", .5],
            [native.furniture.goods_1072, "lantern", .5]
        ];
        const results = await Promise.allSettled(jobs.map(([entry, name, height]) => this.loadProp(entry, name, height)));
        const failure = results.find(result => result.status === "rejected");
        if (failure) { throw failure.reason; }
        this.floatTemplate = this.props.find(prop => prop.name === "float");
        this.floatTemplate.group.visible = false;
    }

    async setTheme(theme) {
        if (!THEMES[theme]) { return; }
        this.closeCinematic();
        this.demo = false;
        this.events = [];
        this.items.reset();
        this.effects.reset();
        this.theme = theme;
        const art = THEMES[theme].art || theme;
        this.rows = THEMES[theme].rows;
        this.scene.background = this.backgrounds[art] || null;
        this.host.style.backgroundImage = `url("${new URL(`../assets/stage/${art}.webp`, import.meta.url).href}")`;
        this.water.visible = theme === "water";
        this.field.material.map = this.fieldTextures[art];
        // 共享沙地底图靠 color 乘出主题色调：MeshBasicMaterial 的 color 与
        // map 相乘，所以每主题只需一个色调值。
        this.field.material.color.setHex(this.fieldTints?.[theme] ?? 0xffffff);
        this.field.material.needsUpdate = true;
        this.field.scale.y = this.rows / 5;
        for (const prop of this.props) {
            prop.group.visible = prop.name !== "float";
            const positions = { house: [-7.1, -2.9], desk: [-6.8, 4.3], plant: [-7.7, 5.2],
                tent: [-7, 4.3], fire: [-6.5, 5.7], lantern: [-7.2, 1.9] };
            if (positions[prop.name]) { prop.group.position.set(positions[prop.name][0], 0, positions[prop.name][1]); }
            if (prop.name === "house" || prop.name === "desk" || prop.name === "plant") { prop.group.visible = theme === "day" || theme === "dawn"; }
            if (prop.name === "tent") { prop.group.visible = theme !== "day" && theme !== "dawn"; }
            if (prop.name === "fire" || prop.name === "lantern") { prop.group.visible = theme === "camp" || theme === "night"; }
        }
        this.buildGrid();
        this.resetPositions();
        this.options.onTheme?.(THEMES[theme]);
        // 布阵阶段保持进场前的曲子（选关曲/上一首）——换曲是 view.start()
        // 开打时的事。setTheme 在每次进场时都会跑，若在这里 playTheme，
        // 选关的 questselect 曲会被城镇曲盖掉，进关前后听感断裂。
        // 仅当当前完全没有在播的曲（首次入场）才按主题起曲。
        if (!this.audio.track) { this.audio.playTheme(theme); }
        this.resize();
        this.render();
    }

    refreshPlatforms() {
        for (const platform of this.platforms) { platform.removeFromParent(); }
        this.platforms = [];
        for (const model of this.players) {
            const wet = this.theme === "water" && (model.cell.row === 2 || model.cell.row === 3);
            const cell = model.cell;
            model.place(cell.row, cell.col, this.rows, wet ? .12 : 0);
            if (wet) {
                const platform = this.floatTemplate.group.clone(true);
                platform.visible = true;
                platform.position.set(model.group.position.x, 0, model.group.position.z);
                this.environment.add(platform);
                this.platforms.push(platform);
            }
        }
    }

    resetPositions() {
        this.demo = false;
        this.events = [];
        this.items.reset();
        this.effects.reset();
        this.epoch++;
        const occupied = new Set();
        for (let i = 0; i < this.players.length; i++) {
            const model = this.players[i];
            const defaultCell = PLACEMENT[model.unit.id] || [Math.floor(i / 2) * 2, i % 2 ? 5 : 2];
            let row = Math.min(defaultCell[0], this.rows - 1);
            let col = defaultCell[1];
            while (occupied.has(`${row}:${col}`)) { col = col >= 6 ? 1 : col + 1; }
            occupied.add(`${row}:${col}`);
            model.place(row, col, this.rows);
            model.play("idle");
        }
        for (let i = 0; i < this.enemies.length; i++) {
            const model = this.enemies[i];
            const lane = this.theme === "water" ? [0, 1, 5][i] : Math.min(i * 2, this.rows - 1);
            model.place(lane, 7.1 + i * .32, this.rows);
            model.play("idle");
        }
        if (this.floatTemplate) { this.refreshPlatforms(); }
        this.select(this.selected);
        this.options.onDemo?.(false);
        this.render();
    }

    select(id) {
        const model = this.players.find(player => player.unit.id === id) || this.players[0];
        if (!model) { return; }
        this.selected = model.unit.id;
        for (const player of this.players) { player.label.classList.toggle("selected", player === model); }
        this.selection.position.set(model.group.position.x, .02, model.group.position.z);
        this.options.onSelect?.(model.unit);
        this.render();
    }

    setPaused(reason, paused) {
        if (paused) { this.pauseReasons.add(reason); }
        else { this.pauseReasons.delete(reason); }
        this.audio.suspend(this.pauseReasons.size > 0);
        this.lastFrame = performance.now();
        this.render();
    }

    toggleGrid(value) { this.grid.visible = value; this.render(); }

    async preparePlan(model, plan) {
        await this.effects.prepare(plan.events.map(event => event.effect));
        if (model.unit.classId === 4) {
            model.trailTexture = await this.items.prepareTrail(model.unit.elementId);
            await this.effects.prepare(["ef_btl_dmg_single_00"]);
        }
    }

    async playSelected(kind) {
        const model = this.players.find(player => player.unit.id === this.selected);
        if (!model || this.busy || this.cinematic || this.disposed) { return; }
        if (this.pauseReasons.size) { this.options.onNotice?.("先继续场景，再查看动作。"); return; }
        if (this.demo) { this.stopDemo(); }
        if (kind === "damage" || kind === "win") {
            model.presentationSequence = (model.presentationSequence || 0) + 1;
            model.play(kind === "damage" ? "damage" : "win_st_0", false);
            this.options.onNotice?.(`${model.unit.name}：原作${kind === "damage" ? "受击" : "胜利"}动作`);
            return;
        }
        this.busy = true;
        const epoch = this.epoch;
        try {
            const plan = this.effects.actionPlan(model.unit, kind);
            this.options.onNotice?.(`准备${model.unit.name}的原作招式…`);
            await this.preparePlan(model, plan);
            if (this.disposed || epoch !== this.epoch) { return; }
            this.scheduleAction(model, plan);
            this.options.onNotice?.(`${model.unit.name}：${plan.skillName || "普通攻击"}`);
        } finally { this.busy = false; }
    }

    scheduleAction(model, plan) {
        model.presentationSequence = (model.presentationSequence || 0) + 1;
        const sequence = model.presentationSequence;
        model.play(plan.action, false);
        const target = this.enemies.find(enemy => enemy.cell.row === model.cell.row);
        const ally = this.players.find(player => player !== model && player.unit.classId === 3
            && player.cell.row === model.cell.row) || model;
        const melee = model.unit.classId === 0 || model.unit.classId === 3;
        const closeTarget = target && target.group.position.x >= model.group.position.x
            && target.group.position.x - model.group.position.x <= 1.3 * 1.6;
        for (const event of plan.events) {
            // The original ribbon follows the weapon, not a standalone effect
            // scene. Its texture is attached to the bottle at the release frame.
            if (event.kind === "TrailAttach") { continue; }
            this.events.push({ at: this.time + event.frame / 30, run: () => {
                if (model.presentationSequence !== sequence) { return; }
                if (model.unit.classId === 4 && event.kind === "EffectAttach") {
                    if (!target) { return; }
                    this.items.launch({ model, to: target.bodyPoint(), attached: event.effect, texture: model.trailTexture,
                        onImpact: point => {
                            if (this.disposed) { return; }
                            this.effects.emit("ef_btl_dmg_single_00", { from: point, scale: .8 });
                            target.play("damage", false);
                        } });
                    return;
                }
                if (event.kind === "Support") {
                    const receiver = event.anchor === "ally" ? ally : model;
                    const point = receiver.group.position.clone();
                    point.y += .04;
                    this.effects.emit(event.effect, { from: point, scale: receiver.scale });
                    return;
                }
                const projectile = /Projectile|Attach/.test(event.kind);
                if (projectile) {
                    if (!target) { return; }
                    const entry = this.assets.native.effects[event.effect];
                    const flight = Math.max(.15, Math.min(.6, (entry.duration || .8) * .7));
                    this.effects.emit(event.effect, { from: model.muzzlePoint(), to: target.bodyPoint(), flight,
                        arc: model.unit.classId === 4 ? .7 : 0, scale: model.scale, facing: -1,
                        onImpact: () => { if (!this.disposed) { target.play("damage", false); } } });
                } else {
                    // eSkillActionEffectPosType: 0=self, 1/3=opponent,
                    // 2/4=own party. Origin is not the weapon locator.
                    const receiver = event.target === 1 || event.target === 3 ? target
                        : event.target === 2 || event.target === 4 ? ally : model;
                    if (!receiver) { return; }
                    const point = event.locator === -1 ? receiver.group.position.clone() : receiver.bodyPoint();
                    this.effects.emit(event.effect, { from: point, scale: model.scale,
                        facing: receiver.kind === "player" ? -1 : 1 });
                    if (melee && closeTarget) {
                        this.events.push({ at: this.time + .28, run: () => {
                            if (model.presentationSequence === sequence) { target.play("damage", false); }
                        } });
                    }
                }
            } });
        }
    }

    stopDemo() {
        this.demo = false;
        this.events = [];
        this.items.reset();
        this.effects.reset();
        for (const enemy of this.enemies) {
            if (enemy.walking) { enemy.play("idle"); }
        }
        this.options.onDemo?.(false);
        this.audio.playTheme(this.theme);
    }

    async startDemo() {
        if (this.busy || this.cinematic || this.disposed) { return; }
        if (this.pauseReasons.size) { this.options.onNotice?.("先继续场景，再开始试演。"); return; }
        if (this.demo) { this.stopDemo(); return; }
        this.busy = true;
        const epoch = this.epoch;
        try {
            const plans = this.players.map(model => ({ model,
                plan: this.effects.actionPlan(model.unit, model.unit.classId === 2 || model.unit.classId === 3 ? "skill" : "attack") }));
            await Promise.all(plans.map(({ model, plan }) => this.preparePlan(model, plan)));
            if (this.disposed || epoch !== this.epoch) { return; }
            this.resetPositions();
            this.demo = true;
            for (const enemy of this.enemies) { enemy.beginWalk(); }
            for (let round = 0; round < 3; round++) {
                plans.forEach(({ model, plan }, index) => {
                    this.events.push({ at: this.time + 2 + round * 4.5 + index * .24,
                        run: () => this.scheduleAction(model, plan) });
                });
            }
            this.events.push({ at: this.time + 16.5, run: () => {
                this.demo = false;
                for (const enemy of this.enemies) { if (enemy.walking) { enemy.play("idle"); } }
                this.options.onDemo?.(false);
                this.options.onNotice?.("试演结束。可以选伙伴单独查看动作，或调整站位。");
                this.audio.playTheme(this.theme);
            } });
            this.options.onDemo?.(true);
            this.options.onNotice?.("按原骨架补充的行进动作，配合原生攻击、治疗与增益演出。");
            this.audio.setTrack("bgm_battle_1");
        } finally { this.busy = false; }
    }

    async playUltimate() {
        const model = this.players.find(player => player.unit.id === this.selected);
        if (!model || this.busy || this.cinematic || this.pauseReasons.size) { return; }
        if (!model.unit.ultimateScene) {
            const binding = this.assets.playback[String(model.unit.cardId)]?.ultimate;
            if (binding?.action) { model.play(binding.action, false); this.options.onNotice?.('这张卡以原职业动作演出招式。'); }
            return;
        }
        this.busy = true;
        const epoch = this.epoch;
        this.options.onNotice?.("正在准备原作とっておき场景…");
        try {
            const { createCinematic } = await import("./cinematic.js");
            const cinematic = await createCinematic(this.assets, model.unit, this.audio);
            if (this.disposed || epoch !== this.epoch) { cinematic.dispose(); return; }
            this.cinematic = cinematic;
            this.options.onCinematic?.(true, model.unit.skills[0].name);
            this.resize();
        } finally { this.busy = false; }
    }

    closeCinematic() {
        if (!this.cinematic) { return; }
        this.cinematic.dispose();
        this.cinematic = null;
        this.options.onCinematic?.(false);
        this.resize();
        this.lastFrame = performance.now();
        this.render();
    }

    groundAt(clientX, clientY) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) { return null; }
        this.pointer.set((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
        this.ray.setFromCamera(this.pointer, this.camera);
        // 返回共享暂存向量：调用方都在当帧内立即消费（cellOf/移动鬼影），
        // 不保存引用。省掉每个硬件事件一次的 Vector3 分配。
        this.groundPoint ||= new this.THREE.Vector3();
        return this.ray.ray.intersectPlane(this.ground, this.groundPoint);
    }

    cellOf(point) {
        const col = Math.round(point.x / 1.3 + 4);
        const row = Math.round(point.z / 2.1 + (this.rows - 1) / 2);
        return row < 0 || row >= this.rows || col < 0 || col > 8 ? null : { row, col };
    }

    cellAt(event) {
        const point = this.groundAt(event.clientX, event.clientY);
        return point && this.cellOf(point);
    }

    pick(event) {
        if (event.button !== 0 || this.busy || this.cinematic || this.demo || this.pauseReasons.size) { return; }
        const cell = this.cellAt(event);
        if (!cell) { return; }
        const { row, col } = cell;
        if (this.options.onFieldInput) {
            this.options.onFieldInput({ row, col, event });
            return;
        }
        const occupant = this.players.find(player => player.cell.row === row && player.cell.col === col);
        if (occupant) { this.select(occupant.unit.id); return; }
        if (this.enemies.some(enemy => enemy.cell.row === row && Math.abs(enemy.cell.col - col) < .6)) {
            this.options.onNotice?.("这里留给来袭魔物，请选择其他空格。"); return;
        }
        const model = this.players.find(player => player.unit.id === this.selected);
        model.place(row, col, this.rows);
        this.refreshPlatforms();
        this.select(model.unit.id);
        this.options.onNotice?.(`${model.unit.name}：第 ${row + 1} 路，第 ${col + 1} 格。`);
    }

    update(dt) {
        if (this.pauseReasons.size || this.busy) { return; }
        if (this.cinematic) {
            this.cinematic.update(dt);
            if (this.cinematic.finished) { this.closeCinematic(); }
            return;
        }
        this.time += dt;
        this.ambience.update(dt, this.audio.settings.reducedMotion || OS_REDUCED);
        if (this.battleTick) {
            this.battleTick(dt);
            // 会心定帧门：hitStopFrames>0 时视觉层吃 vdt=0（模型动画、
            // 粒子、投射物停拍），而 battleTick(dt) 已经照常跑完——
            // 画面停拍、sim 不停。字段由 battle-view 只做赋值。
            const vdt = this.hitStopFrames > 0 ? (this.hitStopFrames--, 0) : dt;
            for (const model of this.players) { model.update(vdt); }
            for (const model of this.enemies) { model.update(vdt); }
            this.items.update(vdt);
            this.effects.update(vdt);
            this.afterBattleFrame?.(dt);
            return;
        }
        // 事件表按 at 升序入队：原地切分已到期的一段，省掉每帧两个
        // 新数组。到期事件先跑完再截断，run() 里可能追加新事件。
        let due = 0;
        while (due < this.events.length && this.events[due].at <= this.time) { due++; }
        if (due) {
            const ready = this.events.slice(0, due);
            this.events.splice(0, due);
            for (const event of ready) { event.run(); }
        }
        for (const enemy of this.enemies) {
            if (this.demo && enemy.action === "idle") { enemy.walking = true; }
            if (enemy.walking) {
                const limit = (5.5 - 4) * 1.3;
                enemy.group.position.x = Math.max(limit, enemy.group.position.x - enemy.motion.speed * dt);
                enemy.cell.col = enemy.group.position.x / 1.3 + 4;
                if (enemy.group.position.x <= limit) { enemy.play("skill_0", false); }
            }
            enemy.update(dt);
        }
        // 选项对象每帧复用：IdleMotion.configure 只读字段、不保存引用。
        const idleOptions = this._idleOptions || (this._idleOptions = { enabled: true, relaxed: true });
        idleOptions.enabled = !this.audio.settings.reducedMotion && !OS_REDUCED;
        idleOptions.relaxed = !this.demo;
        for (const player of this.players) {
            player.configureIdle?.(idleOptions);
            player.update(dt);
        }
        this.items.update(dt);
        this.effects.update(dt);
    }

    resize() {
        if (this.disposed) { return; }
        const width = Math.max(1, this.viewport.clientWidth);
        const height = Math.max(1, this.viewport.clientHeight);
        this.width = width; this.height = height;
        this.renderer.setSize(width, height, false);
        const aspect = width / height;
        this.frameCamera(this.camera, aspect);
        const background = this.scene.background;
        if (background?.isTexture && background.image) {
            const sourceAspect = background.image.width / background.image.height;
            if (aspect > sourceAspect) {
                background.repeat.set(1, sourceAspect / aspect);
                background.offset.set(0, (1 - background.repeat.y) / 2);
            } else {
                background.repeat.set(aspect / sourceAspect, 1);
                background.offset.set((1 - background.repeat.x) / 2, 0);
            }
            background.updateMatrix();
        }
        this.render();
    }

    // Fit a ground rectangle (world x/z, plus the height of a back-row
    // character) into the view. Without a frame the observation scene keeps
    // its authored composition.
    frameCamera(camera, aspect) {
        const frame = this.frame;
        if (!frame) {
            const span = Math.max(this.rows === 6 ? 7.45 : 6.4, 16.2 / aspect);
            camera.left = -span * aspect / 2; camera.right = span * aspect / 2;
            camera.top = span / 2; camera.bottom = -span / 2;
            camera.updateProjectionMatrix();
            return;
        }
        const up = Math.cos(Math.atan2(18.55 - .55, 18 / Math.tan(PITCH)));
        const depth = Math.sin(Math.atan2(18.55 - .55, 18 / Math.tan(PITCH)));
        const target = .55 * up;
        const bottom = -frame.zMax * depth - target - frame.padBottom;
        const top = -frame.zMin * depth + frame.headroom - target;
        const height = top - bottom;
        const width = frame.xMax - frame.xMin;
        const span = Math.max(height, width / aspect);
        const centerX = (frame.xMin + frame.xMax) / 2;
        const centerY = (top + bottom) / 2;
        camera.left = centerX - span * aspect / 2; camera.right = centerX + span * aspect / 2;
        camera.top = centerY + span / 2; camera.bottom = centerY - span / 2;
        camera.updateProjectionMatrix();
    }

    renderModel(model) {
        if (model.shadow) {
            model.shadow.position.set(model.group.position.x, .019 + model.platformHeight, model.group.position.z);
        }
        if (!model.label) { return; }
        this.labelPoint.copy(model.group.position);
        if (model.labelAnchor === "head") {
            const top = (model.height || 1) * 1.04 + .06;
            this.labelPoint.y += top * Math.cos(PITCH);
            this.labelPoint.z -= top * Math.sin(PITCH);
        } else { this.labelPoint.y -= .035; }
        this.labelPoint.project(this.camera);
        // 战斗相机是固定正交机位，已部署的同伴根本不动：写入前先比对
        // 上次值（0.1px 容差），静止的标签就不再产生字符串和样式写入。
        const left = (this.labelPoint.x + 1) / 2 * this.width;
        const top = (1 - this.labelPoint.y) / 2 * this.height + (model.labelAnchor === "head" ? 0 : 4);
        const moved = model.labelX === undefined || model.labelY === undefined
            || Math.abs(left - model.labelX) > .1 || Math.abs(top - model.labelY) > .1;
        if (moved) {
            model.labelX = left; model.labelY = top;
            model.label.style.left = `${left}px`;
            model.label.style.top = `${top}px`;
        }
    }

    // 震屏登记：power 是世界单位的幅度上限（会心小抖 .03 / 首领倒地
    // 大抖 .06，clamp 到 .06）；render 无 dt，衰减按帧计——每帧 ×0.82
    // 指数衰减、约 15 帧收敛。应用内与 OS 级减动效都直接忽略；
    // battle-view 一律 shake?.() 可选调用，观察模式与 presentation 桩上
    // 没有这个方法也安全。
    shake(power = .03, frames = 15) {
        if (this.disposed || this.audio?.settings?.reducedMotion || OS_REDUCED) { return; }
        this.shakePower = Math.max(this.shakePower, Math.min(.06, power));
        this.shakeFrames = Math.max(this.shakeFrames, frames);
    }

    render() {
        if (this.disposed) { return; }
        this.frames++;
        if (this.cinematic) { this.cinematic.render(this.renderer); return; }
        for (const model of this.players) { this.renderModel(model); }
        for (const model of this.enemies) { this.renderModel(model); }
        // 震屏：渲染前给相机加纯平移偏移、渲染后立刻复原。标签投影、
        // overlay 跟随与 capture() 的克隆相机都发生在基准位姿上，
        // 固定时钟截图因此不会有残偏移。
        let shaken = false;
        if (this.shakeFrames > 0 && this.shakePower > 0) {
            const angle = this.frames * 2.39996;
            this.shakeOffset.set(Math.cos(angle), 0, Math.sin(angle)).multiplyScalar(this.shakePower);
            this.camera.position.add(this.shakeOffset);
            shaken = true;
            this.shakePower *= .82;
            if (--this.shakeFrames <= 0) { this.shakePower = 0; this.shakeFrames = 0; }
        }
        this.renderer.render(this.scene, this.camera);
        if (shaken) { this.camera.position.sub(this.shakeOffset); }
        this.afterRender?.();
    }

    capture(width, height) {
        if (!Number.isInteger(width) || !Number.isInteger(height) || width < 320 || height < 180 || width > 2400 || height > 1600) {
            throw new Error("验收图尺寸超出允许范围");
        }
        const THREE = this.THREE;
        const target = createCaptureTarget(THREE, width, height);
        const state = saveRendererState(this.renderer, THREE);
        const scene = this.cinematic?.scene || this.scene;
        const camera = (this.cinematic?.camera || this.camera).clone();
        const background = scene.background?.isTexture ? scene.background : null;
        const repeat = background?.repeat.clone();
        const offset = background?.offset.clone();
        const aspect = width / height;
        try {
            if (!this.cinematic) {
                this.frameCamera(camera, aspect);
                if (background) {
                    const sourceAspect = background.image.width / background.image.height;
                    background.repeat.set(aspect > sourceAspect ? 1 : aspect / sourceAspect,
                        aspect > sourceAspect ? sourceAspect / aspect : 1);
                    background.offset.set((1 - background.repeat.x) / 2, (1 - background.repeat.y) / 2);
                    background.updateMatrix();
                }
            }
            this.frames++;
            this.renderer.setRenderTarget(target);
            this.renderer.setScissorTest(false);
            this.renderer.setViewport(0, 0, width, height);
            if (this.cinematic) {
                // 演出自带固定画幅：保留目标的整块背景，把画面按原生比例
                // 居中 letterbox 进去，两边留深色。
                const nativeAspect = (camera.right - camera.left) / (camera.top - camera.bottom);
                const viewWidth = Math.min(width, height * nativeAspect);
                const viewHeight = viewWidth / nativeAspect;
                this.renderer.setClearColor(0x171d25, 1);
                this.renderer.clear();
                this.renderer.setViewport((width - viewWidth) / 2, (height - viewHeight) / 2, viewWidth, viewHeight);
                this.renderer.setScissor((width - viewWidth) / 2, (height - viewHeight) / 2, viewWidth, viewHeight);
                this.renderer.setScissorTest(true);
            }
            this.renderer.render(scene, camera);
            return readTargetPng(this.renderer, target, width, height);
        } finally {
            if (background) {
                background.repeat.copy(repeat); background.offset.copy(offset); background.updateMatrix();
            }
            restoreRendererState(this.renderer, state);
            target.dispose();
            this.render();
        }
    }

    snapshot() {
        return { phase: "P0 visual study", theme: this.theme, rows: this.rows, frames: this.frames,
            time: this.time, paused: [...this.pauseReasons], busy: this.busy, demo: this.demo,
            selected: this.selected, viewport: [this.width, this.height],
            players: this.players.map(model => model.snapshot()), enemies: this.enemies.map(model => model.snapshot()),
            effects: { active: this.effects.active.size, recent: this.effects.history.slice() },
            items: { airborne: this.items.flights.size, recent: this.items.history.slice() },
            renderer: { calls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
                textures: this.renderer.info.memory.textures, geometries: this.renderer.info.memory.geometries },
            cinematic: this.cinematic ? { frame: this.cinematic.player.frame, frames: this.cinematic.timeline.frames,
                weaponVisible: this.cinematic.weaponVisible } : null };
    }

    dispose() {
        if (this.disposed) { return; }
        this.disposed = true;
        this.epoch++;
        cancelAnimationFrame(this.raf);
        this.resizeObserver.disconnect();
        this.cinematic?.dispose();
        this.items.dispose();
        this.effects.dispose();
        window.removeEventListener('defense-display-change', this.applyDisplay);
        this.ambience.dispose();
        this.removeSort?.();
        for (const model of [...this.players, ...this.enemies]) { model.dispose(); }
        loader.disposeObject(this.environment);
        this.shadowTexture?.dispose();
        // 四个主题共享同一张沙地底图，按 Set 去重，避免重复 dispose。
        for (const texture of new Set(Object.values(this.fieldTextures || {}))) { texture.dispose(); }
        for (const background of Object.values(this.backgrounds || {})) { background.dispose(); }
        this.renderer.domElement.removeEventListener("pointerdown", this.pointerDown);
        this.renderer.domElement.removeEventListener("pointerup", this.pointerUp);
        this.renderer.domElement.removeEventListener("pointercancel", this.pointerCancel);
        this.renderer.domElement.removeEventListener("pointermove", this.pointerMove);
        this.renderer.domElement.removeEventListener("pointerleave", this.pointerLeave);
        this.renderer.domElement.removeEventListener("contextmenu", this.contextMenu);
        this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
        this.renderer.dispose();
        // renderer.dispose() only frees three's GPU resources; the NATIVE
        // context stays alive until GC. Browsers hard-cap live contexts
        // (~16 on Chrome) — a long session that opens a battlefield per level
        // then hits "Error creating WebGL context" on level 17. Forcing the
        // loss releases the native context immediately.
        try { this.renderer.forceContextLoss?.(); } catch { /* already gone */ }
        this.renderer.domElement.remove();
        this.labels.replaceChildren();
    }
}
